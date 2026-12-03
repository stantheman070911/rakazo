import { Trans, useLingui } from "@lingui/react/macro";
import type { McpSourcePreset, PluginMarketplaceEntry } from "@stewie/contracts";
import { SUBMIT_PLUGIN_URL } from "@stewie/contracts";
import type { CatalogMcpServer } from "@stewie/core";
import {
  addedMcpEndpoints,
  browseMcpPresets,
  catalogMcpServers,
  isRecommendedPlugin,
  OTHER_PLUGINS,
  publicMcpCatalogQuery,
} from "@stewie/core";
import { Button, SectionHeading, Spinner } from "@stewie/ui-web";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import type { PluginSelection } from "../../components/integrations/plugin-marketplace";
import { PluginRow, pluginSelection } from "../../components/integrations/plugin-marketplace";
import { useSpaceQueries } from "../../lib/query/query";
import type { CatalogBrowse } from "./use-catalog-browse";
import { PLUGIN_PAGE_SIZE } from "./use-catalog-browse";
import type { PluginConnections } from "./use-plugin-connections";

const SECTION_SIZE = 6;

/** The browse page under the search: MCP presets, plugin sections or matches, and public MCP search. */
export function PluginBrowse({
  browse,
  state,
  onOpenPlugin,
  publicTerm,
  onSearchPublic,
  onOpenPreset,
  onOpenMcp,
}: {
  browse: CatalogBrowse;
  state: PluginConnections;
  onOpenPlugin: (selection: PluginSelection) => void;
  publicTerm: string;
  onSearchPublic: (term: string) => void;
  onOpenPreset: (preset: McpSourcePreset) => void;
  onOpenMcp: (server: CatalogMcpServer) => void;
}) {
  const { t } = useLingui();
  const { catalogLoaded, pluginCatalog, pluginInstalls, sourcePresets } = state;
  const {
    query,
    category,
    setCategory,
    pluginCount,
    setPluginCount,
    catalogEntries,
    catalogsReady,
    plugins,
    categoryLabel,
    categories,
    searching,
    pluginMatches,
  } = browse;
  const search = publicMcpCatalogQuery(query, publicTerm);
  const term = search.input.query;
  const directReady = !state.loading && !state.mcpQuery.isPending;
  const browsePublic = directReady && !category && search.eligible;
  const searchingPublic = browsePublic && search.requested;
  const queries = useSpaceQueries();
  const publicCatalog = useQuery({
    ...queries.capabilities.catalogSearch.queryOptions({ input: search.input }),
    enabled: searchingPublic,
    staleTime: 60_000,
    retry: false,
  });
  const presets = category || !directReady ? [] : browseMcpPresets(sourcePresets, term);
  const remoteMatches =
    searchingPublic && publicCatalog.data
      ? catalogMcpServers(publicCatalog.data.results, {
          excludedNames: presets.map(({ name }) => name),
        })
      : [];
  const addedEndpoints = addedMcpEndpoints(state.sources, state.mcpServers);
  const waitingForPublic = searchingPublic && publicCatalog.isFetching;

  const installedPlugin = (installedSource: string) =>
    pluginInstalls.find((row) => row.source === installedSource);

  function renderPluginRow(entry: PluginMarketplaceEntry) {
    const selection = pluginSelection(entry);
    return (
      <PluginRow
        key={entry.id}
        name={entry.displayName}
        description={entry.description}
        logo={entry.logo}
        site={selection.site}
        installed={Boolean(installedPlugin(entry.installedSource))}
        onOpen={() => onOpenPlugin(selection)}
      />
    );
  }

  function renderPluginSections() {
    if (pluginCatalog.isPending)
      return (
        <div className="grid place-items-center py-8">
          <Spinner className="size-5 text-muted-foreground" aria-label={t`Loading plugins…`} />
        </div>
      );
    const unavailable =
      pluginCatalog.error || pluginCatalog.data?.unavailableRegistries.length ? (
        <div role="alert" className="mt-6 flex items-center gap-3 text-body text-muted-foreground">
          <Trans>Some plugins could not be loaded.</Trans>
          <Button variant="outline" size="sm" onClick={() => void pluginCatalog.refetch()}>
            <Trans>Retry</Trans>
          </Button>
        </div>
      ) : null;
    return (
      <>
        {unavailable}
        {renderPluginResults()}
      </>
    );
  }

  function renderPluginResults() {
    if (category || searching)
      return pluginMatches.length ? (
        <section data-testid="plugin-results" className="mt-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {pluginMatches.slice(0, pluginCount).map(renderPluginRow)}
          </div>
          {pluginCount < pluginMatches.length ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPluginCount((count) => count + PLUGIN_PAGE_SIZE)}
              >
                <Trans>Show more</Trans>
              </Button>
            </div>
          ) : null}
        </section>
      ) : null;
    const recommended = catalogEntries
      .filter((entry) => isRecommendedPlugin(entry) && entry.hasConnector)
      .slice(0, SECTION_SIZE);
    const uncategorized = plugins.filter((entry) => !entry.category);
    const sections: Array<[string, string, PluginMarketplaceEntry[]]> = [
      ...categories.map((name): [string, string, PluginMarketplaceEntry[]] => [
        name,
        categoryLabel(name),
        plugins.filter((entry) => entry.category === name),
      ]),
      ...(uncategorized.length
        ? [[OTHER_PLUGINS, t`More`, uncategorized] as [string, string, PluginMarketplaceEntry[]]]
        : []),
    ].filter(([, , entries]) => entries.length);
    return (
      <>
        {recommended.length ? (
          <section data-testid="plugin-section" className="mt-8">
            <SectionHeading as="h2" className="mb-2 px-2.5">
              <Trans>Recommended</Trans>
            </SectionHeading>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {recommended.map(renderPluginRow)}
            </div>
          </section>
        ) : null}
        {sections.map(([name, label, entries]) => (
          <section key={name} data-testid="plugin-section" className="mt-8">
            <div className="mb-2 flex items-center justify-between px-2.5">
              <SectionHeading as="h2">{label}</SectionHeading>
              {entries.length > SECTION_SIZE ? (
                <Button variant="text" size="sm" onClick={() => setCategory(name)}>
                  <Trans>View all</Trans>
                </Button>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {entries.slice(0, SECTION_SIZE).map(renderPluginRow)}
            </div>
          </section>
        ))}
      </>
    );
  }

  return (
    <>
      {presets.length ? (
        <div className="my-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {presets.map((preset) => (
            <PluginRow
              key={preset.id}
              name={preset.name}
              description=""
              installed={Boolean(preset.url && addedEndpoints.has(preset.url))}
              onOpen={() => onOpenPreset(preset)}
            />
          ))}
        </div>
      ) : null}

      {searchingPublic && publicCatalog.isError && !waitingForPublic ? (
        <p role="status" className="pt-6 text-center text-body text-muted-foreground">
          <Trans>Could not load MCP servers.</Trans>
        </p>
      ) : null}
      {catalogsReady &&
      !waitingForPublic &&
      !(searchingPublic && publicCatalog.isError) &&
      !presets.length &&
      !remoteMatches.length &&
      searching &&
      !pluginMatches.length ? (
        <p className="pt-6 text-center text-body text-muted-foreground/80" role="status">
          {browsePublic && !searchingPublic ? (
            <Trans>No matches in your current catalogs.</Trans>
          ) : (
            <Trans>No apps match your search.</Trans>
          )}
        </p>
      ) : null}
      {renderPluginSections()}

      {searching && remoteMatches.length ? (
        <section data-testid="public-mcp-results" className="mt-8">
          <SectionHeading as="h2" className="mb-2 px-2.5">
            <Trans>Public MCP directory</Trans>
          </SectionHeading>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {remoteMatches.map((server) => {
              const host = new URL(server.source).host;
              return (
                <PluginRow
                  key={server.source}
                  name={server.name}
                  description={host === server.name ? "" : host}
                  site={server.source}
                  installed={addedEndpoints.has(server.source)}
                  onOpen={() => onOpenMcp(server)}
                />
              );
            })}
          </div>
        </section>
      ) : null}
      {searching &&
      browsePublic &&
      (!searchingPublic || publicCatalog.isError || waitingForPublic) ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            size="sm"
            disabled={waitingForPublic}
            onClick={() => {
              if (searchingPublic) void publicCatalog.refetch();
              else onSearchPublic(term);
            }}
          >
            {waitingForPublic ? (
              <Trans>Searching…</Trans>
            ) : (
              <Trans>Search public MCP directory for “{term}”</Trans>
            )}
          </Button>
        </div>
      ) : null}
      {catalogLoaded && !category ? (
        <div className="mt-10 flex justify-center">
          <a
            href={SUBMIT_PLUGIN_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-body-sm text-muted-foreground hover:text-foreground"
          >
            <Trans>Submit a plugin</Trans>
            <ArrowUpRight size={14} />
          </a>
        </div>
      ) : null}
    </>
  );
}
