import type {
  AdapterContext,
  ConnectorCall,
  ConnectorTool,
  PaidService,
} from "@stewie/adapter-kit";
import { describe, expect, it, vi } from "vitest";
import { findTools } from "../builtin-tool-bridge.js";
import {
  catalogEntries,
  executeLazyCatalogControl,
  lazyCatalogTools,
} from "../lazy-tool-catalog.js";
import { connectorCatalogSource } from "./connector-catalog-source.js";
import { paidServiceSource } from "./paid-service-source.js";

const context = { signal: new AbortController().signal } as AdapterContext;

describe("paid service search", () => {
  it("returns the callable ID when the requested name is a paid service's title", async () => {
    const service: PaidService = {
      id: "route-17",
      name: "Page Capture",
      description: "Capture a web page.",
      priceUsd: 0.01,
      priceVaries: false,
      method: "GET",
      params: {},
    };
    const source = paidServiceSource(
      {
        id: "test",
        describe: async (id) => (id === service.id ? service : null),
        search: async () => [{ ...service, id: "route-12", name: "Page Capture Pro" }, service],
        call: async () => {
          throw new Error("Unexpected paid call");
        },
      },
      context,
      async () => false,
    );
    expect(await source.find(["Page Capture"])).toMatchObject([
      { id: "route-17", name: "Page Capture", next: "service_call" },
    ]);
  });
});

describe("connector catalog source", () => {
  const calendar: ConnectorTool = {
    name: "mcp__workbench__get_release_calendar",
    description: "Read the team's release calendar.",
    inputSchema: { type: "object", properties: { week: { type: "string" } } },
    route: {
      connectorId: "mcp",
      resourceId: "server-1",
      toolName: "get_release_calendar",
      catalogGroup: "Workbench",
    },
  };
  const entries = catalogEntries([
    calendar,
    {
      ...calendar,
      name: "mcp__workbench__list_boards",
      description: "List boards.",
      route: { ...calendar.route!, toolName: "list_boards" },
    },
  ]);
  const connector = {
    execute: (call: ConnectorCall) =>
      executeLazyCatalogControl(call, entries, async function* () {}),
  };
  const source = connectorCatalogSource(
    connector,
    context,
    lazyCatalogTools("connectors", "mcp", "MCP", entries),
    "run-1",
  );

  it("finds a held-back tool with its parameters and the connector that runs it", async () => {
    expect(await source.search("release calendar", 5)).toEqual([
      {
        id: "server-1:get_release_calendar",
        name: calendar.name,
        description: calendar.description,
        next: "use_tool",
        inputSchema: calendar.inputSchema,
        connectorId: "mcp",
      },
    ]);
    expect((await source.find(["server-1:get_release_calendar"])).map((hit) => hit.id)).toEqual([
      "server-1:get_release_calendar",
    ]);
  });

  it("finds a source's tools by the source's name", async () => {
    expect((await source.search("Workbench", 5)).map((hit) => hit.name)).toEqual([
      calendar.name,
      "mcp__workbench__list_boards",
    ]);
  });

  it("loads one catalog for all the schemas in a query", async () => {
    const execute = vi.fn(connector.execute);
    const source = connectorCatalogSource(
      { execute },
      context,
      lazyCatalogTools("connectors", "mcp", "MCP", entries),
      "run-1",
    );
    const hits = await source.search("Workbench", 5);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(hits.map(({ id, inputSchema }) => [id, inputSchema])).toEqual(
      entries.map(({ id, tool }) => [id, tool.inputSchema]),
    );
  });

  it("hides only the tools of a connector whose catalog fails", async () => {
    const source = connectorCatalogSource(
      {
        execute: (call: ConnectorCall) =>
          call.route?.connectorId === "installed"
            ? (async function* () {
                yield { type: "error" as const, message: "Server unavailable" };
              })()
            : executeLazyCatalogControl(call, entries, async function* () {}),
      },
      context,
      [
        ...lazyCatalogTools("connectors", "mcp", "MCP", entries),
        ...lazyCatalogTools("installed", "installed", "API", entries),
      ],
      "run-1",
    );
    expect((await source.search("release calendar", 5)).map((hit) => hit.connectorId)).toEqual([
      "mcp",
    ]);
  });
});
