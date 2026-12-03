import type { CapabilityInstall, PluginMarketplaceEntry } from "@stewie/contracts";
import { describe, expect, it } from "vitest";
import {
  comparePlugins,
  filterPlugins,
  installedPluginParts,
  matchesPluginQuery,
  matchesWordPrefixes,
  OTHER_PLUGINS,
  pluginCategories,
  pluginCategory,
  pluginSite,
  selectPluginInstall,
} from "./plugin-catalog.js";

function entry(
  overrides: Partial<PluginMarketplaceEntry> & { name: string },
): PluginMarketplaceEntry {
  return {
    id: `Cursor:${overrides.name}`,
    displayName: overrides.name,
    description: "",
    keywords: [],
    category: null,
    logo: null,
    homepage: null,
    domains: [],
    registry: "Cursor",
    source: `https://github.com/example/${overrides.name}`,
    installedSource: `https://github.com/example/${overrides.name}`,
    hasConnector: true,
    skillCount: 0,
    ...overrides,
  };
}

describe("pluginCategory", () => {
  it("places known brands before the registry's own label", () => {
    expect(pluginCategory({ name: "hubspot", category: "integrations" })).toBe("sales");
    expect(pluginCategory({ name: "figma", category: "development" })).toBe("design");
    expect(pluginCategory({ name: "stripe", category: "development" })).toBe("finance");
  });
  it("maps the registries' technical labels and drops generic ones", () => {
    expect(pluginCategory({ name: "railway", category: "deployment" })).toBe("ops");
    expect(pluginCategory({ name: "neon", category: "database" })).toBe("data");
    expect(pluginCategory({ name: "advisor", category: "developer-tools" })).toBe("code");
    expect(pluginCategory({ name: "something-new", category: "integrations" })).toBeNull();
    expect(pluginCategory({ name: "something-new", category: null })).toBeNull();
  });
});

describe("comparePlugins", () => {
  it("lists recommended brands first, then plugins with a logo and description", () => {
    const sorted = [
      entry({ name: "aardvark" }),
      entry({ name: "zebra", logo: "https://example.test/zebra.svg", description: "Zebras" }),
      entry({ name: "sentry" }),
      entry({ name: "github" }),
    ].sort(comparePlugins);
    expect(sorted.map((row) => row.name)).toEqual(["github", "sentry", "zebra", "aardvark"]);
  });
});

describe("matchesPluginQuery", () => {
  const calcom = entry({
    name: "calcom",
    displayName: "Calcom",
    description: "Cal.com scheduling integration",
    domains: ["cal.com"],
    category: "productivity",
  });
  it("matches the start of any word, including domains and the category label", () => {
    expect(matchesPluginQuery(calcom, "cal")).toBe(true);
    expect(matchesPluginQuery(calcom, "sched")).toBe(true);
    expect(matchesPluginQuery(calcom, "CALCOM")).toBe(true);
    expect(matchesPluginQuery(calcom, "work", "Productivity work")).toBe(true);
    expect(matchesPluginQuery(calcom, "")).toBe(true);
  });
  it("does not match the middle of a word", () => {
    expect(matchesPluginQuery(calcom, "endar")).toBe(false);
    expect(matchesPluginQuery(calcom, "cal invoices")).toBe(false);
  });
  it.each(["Caf\u00e9 Tools", "Cafe\u0301 Tools"])(
    "matches canonically equivalent accented prefixes in %s",
    (displayName) => {
      const plugin = entry({ name: "example", displayName });
      expect(matchesPluginQuery(plugin, "CAF\u00c9 too")).toBe(true);
      expect(matchesPluginQuery(plugin, "CAFE\u0301 too")).toBe(true);
      expect(matchesPluginQuery(plugin, "cafe too")).toBe(false);
    },
  );
});

describe("matchesWordPrefixes", () => {
  it("matches word starts and joined names but not the middle of a word", () => {
    expect(matchesWordPrefixes("Google Calendar", "cal")).toBe(true);
    expect(matchesWordPrefixes("Google Calendar", "googlecal")).toBe(true);
    expect(matchesWordPrefixes("Tailscale", "cal")).toBe(false);
    expect(matchesWordPrefixes("Recall.ai", "cal")).toBe(false);
  });
});

describe("browsing plugins", () => {
  const sentry = entry({ name: "sentry", description: "Error monitoring", category: "ops" });
  const calcom = entry({ name: "calcom", keywords: ["scheduling"], category: "productivity" });
  const loose = entry({ name: "loose" });
  const label = (name: string) => (name === "ops" ? "Security & Ops" : name);

  it("lists only present categories in product order", () => {
    expect(pluginCategories([sentry, calcom, loose])).toEqual(["productivity", "ops"]);
  });

  it("filters by category, the uncategorized filter, and the category label", () => {
    const plugins = [calcom, sentry, loose];
    const names = (rows: { name: string }[]) => rows.map((row) => row.name);
    expect(names(filterPlugins(plugins, "cal sched", null, label))).toEqual(["calcom"]);
    expect(names(filterPlugins(plugins, "", "productivity", label))).toEqual(["calcom"]);
    expect(names(filterPlugins(plugins, "", OTHER_PLUGINS, label))).toEqual(["loose"]);
    expect(names(filterPlugins(plugins, "secu", null, label))).toEqual(["sentry"]);
    expect(filterPlugins(plugins, "error", "productivity", label)).toEqual([]);
  });
});

describe("installedPluginParts", () => {
  it("reads chosen parts and treats older installs as complete", () => {
    expect(installedPluginParts({ parts: ["skills"] })).toEqual(["skills"]);
    expect(installedPluginParts({})).toEqual(["connector", "skills"]);
  });
});

describe("pluginSite", () => {
  it("uses the product's own site for an icon, never GitHub's", () => {
    expect(pluginSite(entry({ name: "a", domains: ["cal.com/app"] }))).toBe("https://cal.com");
    expect(pluginSite(entry({ name: "a", homepage: "https://sentry.io/for/ai" }))).toBe(
      "https://sentry.io",
    );
    expect(pluginSite(entry({ name: "a", homepage: "https://github.com/acme/plugin" }))).toBeNull();
    expect(
      pluginSite(entry({ name: "a", homepage: "https://github.com./acme/plugin" })),
    ).toBeNull();
    expect(pluginSite(entry({ name: "a", homepage: "https://docs.github.com/acme" }))).toBeNull();
    expect(pluginSite(entry({ name: "a", homepage: "https://notgithub.com/acme" }))).toBe(
      "https://notgithub.com",
    );
    expect(pluginSite(entry({ name: "a", homepage: "not a url" }))).toBeNull();
  });
});

it("finds a reinstalled plugin in its original scope when the old ID is gone", () => {
  const replacement: CapabilityInstall = {
    id: "replacement",
    kind: "plugin",
    name: "Example",
    source: "https://example.com/plugin",
    version: null,
    digest: null,
    secretConfigured: false,
    config: {},
    organization: true,
    createdAt: "2026-01-01",
  };
  const personal = { ...replacement, id: "personal", organization: false };
  expect(selectPluginInstall([personal, replacement], [replacement.source], "removed", true)).toBe(
    replacement,
  );
});
