import type { PluginMarketplaceEntry } from "@stewie/contracts";
import { filterPlugins, pluginCategories } from "@stewie/core";
import { pluginCategoryLabel } from "@stewie/i18n/plugin-catalog";
import { useMemo, useState } from "react";
import type { PluginConnections } from "./use-plugin-connections";

const NO_PLUGINS: PluginMarketplaceEntry[] = [];
export const PLUGIN_PAGE_SIZE = 24;

export type CatalogBrowse = ReturnType<typeof useCatalogBrowse>;

/** The browse page's search, category, and paging over the plugin marketplace. */
export function useCatalogBrowse({
  catalogLoaded,
  loadError,
  pluginCatalog,
}: {
  catalogLoaded: boolean;
  loadError: string | null;
  pluginCatalog: PluginConnections["pluginCatalog"];
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pluginCount, setPluginCount] = useState(PLUGIN_PAGE_SIZE);

  const catalogEntries = pluginCatalog.data?.entries ?? NO_PLUGINS;
  const catalogsReady =
    catalogLoaded &&
    !loadError &&
    pluginCatalog.isSuccess &&
    !pluginCatalog.data?.unavailableRegistries.length;
  const plugins = useMemo(
    () => catalogEntries.filter((entry) => entry.hasConnector),
    [catalogEntries],
  );
  const categories: string[] = pluginCategories(plugins);
  const searching = query.trim().length > 0;
  const pluginMatches = filterPlugins(plugins, query, category, pluginCategoryLabel);

  return {
    query,
    setQuery,
    category,
    setCategory,
    pluginCount,
    setPluginCount,
    catalogEntries,
    catalogsReady,
    plugins,
    categoryLabel: pluginCategoryLabel,
    categories,
    searching,
    pluginMatches,
  };
}
