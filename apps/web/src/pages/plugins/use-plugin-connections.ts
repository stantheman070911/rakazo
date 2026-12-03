import { useLingui } from "@lingui/react/macro";
import type { CapabilityInstall, McpSourcePreset } from "@stewie/contracts";
import { fetchFresh, writeSaved } from "@stewie/core/query";
import { queryOptions, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { optionalCatalogFeedProbe } from "../../lib/integrations/optional-catalog-feed";
import { useSpaceQueries } from "../../lib/query/query";
import { useSpaceRpc } from "../../lib/query/space-rpc";
import { errorText } from "../../lib/query/user-error";

const NO_SOURCES: CapabilityInstall[] = [];
const NO_PRESETS: McpSourcePreset[] = [];

export type PluginConnections = ReturnType<typeof usePluginConnections>;

/**
 * The integrations the overlay lists (MCP servers, tool sources, plugins) and the
 * actions that refresh them. Every view reads the same state.
 */
export function usePluginConnections({ activeBotId }: { activeBotId?: string }) {
  const { t } = useLingui();
  const [pending, setPending] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const queries = useSpaceQueries();
  const spaceRpc = useSpaceRpc();
  const queryClient = useQueryClient();
  const mcpOptions = queries.mcp.servers.list.queryOptions();
  const mcpQuery = useQuery(mcpOptions);
  const mcpServers = mcpQuery.data ?? [];
  const sourcePresets =
    useQuery(queries.capabilities.sourcePresets.queryOptions()).data ?? NO_PRESETS;
  const mcpError = mcpQuery.error ? errorText(mcpQuery.error, t`Could not load MCP servers`) : null;
  async function loadIntegrations() {
    const [installs, catalogFeed] = await Promise.all([
      spaceRpc.capabilities.list(),
      optionalCatalogFeedProbe(spaceRpc.capabilities.catalogSearch({ query: "" })),
    ]);
    return {
      sources: installs.filter(
        (install) => install.kind === "mcp" || install.kind === "api" || install.kind === "graphql",
      ),
      plugins: installs.filter((install) => install.kind === "plugin"),
      catalogFeedEnabled: catalogFeed.enabled,
    };
  }
  const integrationsOptions = queryOptions({
    queryKey: [...queries.capabilities.list.queryKey(), "integrations"],
    queryFn: loadIntegrations,
  });
  const integrations = useQuery(integrationsOptions);
  const catalogLoaded = integrations.data !== undefined;
  const loading = !catalogLoaded && integrations.isFetching;
  const sources = integrations.data?.sources ?? NO_SOURCES;
  const pluginInstalls = integrations.data?.plugins ?? NO_SOURCES;
  const pluginCatalog = useQuery(
    queries.marketplace.catalog.queryOptions({ input: { query: "" }, staleTime: 60_000 }),
  );
  const assignmentsQuery = useQuery(
    queries.mcp.assignments.list.queryOptions({
      input: activeBotId ? { botId: activeBotId } : skipToken,
    }),
  );
  const assigned = useMemo(
    () => new Set((assignmentsQuery.data ?? []).map((row) => row.serverId)),
    [assignmentsQuery.data],
  );
  const catalogFeedEnabled = integrations.data?.catalogFeedEnabled ?? false;
  const loadError = integrations.error
    ? errorText(integrations.error, t`Could not load integrations`)
    : null;

  function updateIntegrations(
    update: (
      current: NonNullable<typeof integrations.data>,
    ) => NonNullable<typeof integrations.data>,
  ) {
    return writeSaved(queryClient, integrationsOptions.queryKey, (current) =>
      update(
        current ?? {
          sources: NO_SOURCES,
          plugins: NO_SOURCES,
          catalogFeedEnabled: false,
        },
      ),
    );
  }

  /** Reads integrations again with requests sent after a change. */
  async function refresh() {
    void fetchFresh(queryClient, mcpOptions).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: queries.mcp.assignments.key() });
    await fetchFresh(queryClient, {
      queryKey: integrationsOptions.queryKey,
      queryFn: loadIntegrations,
    });
  }

  return {
    mcpQuery,
    mcpServers,
    sourcePresets,
    mcpError,
    integrations,
    catalogLoaded,
    loading,
    sources,
    pluginInstalls,
    pluginCatalog,
    assigned,
    catalogFeedEnabled,
    loadError,
    updateIntegrations,
    refresh,
    pending,
    setPending,
    catalogError,
    setCatalogError,
  };
}
