import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  EncryptedSecretStore,
  InstalledConnectorProvider,
  ThirdPartyConnectorEmulator,
} from "@stewie/adapters";
import type { createApp } from "@stewie/api/app";
import { appliedModelRole, runAsSystem, runAsTenant, updateModelRole } from "@stewie/db";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { sessionCookieHeader } from "../index.js";
import { asSystem } from "../system-db.js";

type App = { request: (input: string, init?: RequestInit) => Response | Promise<Response> };
type AppHandles = Awaited<ReturnType<typeof createApp>>;
type Actor = { spaceId: string; userId: string };

process.env.WAKEUP_DRIVER = "memory";
process.env.SANDBOX_PROVIDER = "fake";
process.env.AGENT_RUNTIME = "scripted";

const hasDb = process.env.VERIFY_DATABASE === "1" && Boolean(process.env.DATABASE_URL);
const describeWithDatabase = hasDb ? describe : describe.skip;
const TEST_ENCRYPTION_KEY = "offline-connector-test-encryption-key";

describeWithDatabase("Installed connectors", () => {
  let handles: AppHandles;
  let app: App;
  let thirdParties: ThirdPartyConnectorEmulator;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let dataDir = "";

  beforeAll(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), "stewie-connections-"));
    const { createApp } = await import("@stewie/api/app");
    thirdParties = new ThirdPartyConnectorEmulator();
    handles = await createApp({
      databaseUrl: process.env.DATABASE_URL!,
      dataDir,
      sandboxProvider: "fake",
      agentRuntime: "scripted",
      remoteConnectors: {
        fetch: thirdParties.fetch,
        resolveHostname: thirdParties.resolveHostname,
      },
      encryptionKey: TEST_ENCRYPTION_KEY,
      signupsEnabled: "true",
    });
    app = handles.app;
  });

  afterAll(async () => {
    try {
      await handles?.stop();
    } finally {
      if (dataDir) rmSync(dataDir, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serializes overlapping backup replacements without mixing users or orders", async () => {
    const ownerCookie = await signup(app, `backup-owner-${stamp}@stewie.test`, "Owner");
    const otherCookie = await signup(app, `backup-other-${stamp}@stewie.test`, "Other");
    const owner = await rpc<Actor>(app, ownerCookie, "me");
    const other = await rpc<Actor>(app, otherCookie, "me");
    const first = [{ provider: "provider-a", modelId: "first" }];
    const second = [
      { provider: "provider-b", modelId: "second" },
      { provider: "provider-c", modelId: "third" },
    ];
    const replace = (actor: Actor, backups: typeof first) =>
      runAsTenant(actor, () => updateModelRole(handles.prisma, actor, "main", { backups }));
    const backups = async (actor: Actor) =>
      (await runAsTenant(actor, () => appliedModelRole(handles.prisma, actor, "main"))).backups;
    await replace(other, first);
    await Promise.all([replace(owner, first), replace(owner, second)]);
    expect([first, second]).toContainEqual(await backups(owner));
    expect(await backups(other)).toEqual(first);
  });

  it("installs Treg, Executor, and custom MCP sources and routes their calls", async () => {
    const cookie = await signup(app, `mcp-connectors-${stamp}@stewie.test`, "MCP Connectors");
    const actor = await rpc<Actor>(app, cookie, "me");
    const tregCredential = "fake-treg-credential-value";
    const treg = await rpc<{ id: string; secretConfigured: boolean }>(
      app,
      cookie,
      "capabilities/install",
      {
        kind: "mcp",
        name: "Treg",
        source: "https://treg.to/mcp/",
        credential: tregCredential,
        config: { preset: "treg", auth: { type: "bearer" } },
      },
    );
    const custom = await rpc<{ id: string; secretConfigured: boolean }>(
      app,
      cookie,
      "capabilities/install",
      {
        kind: "mcp",
        name: "Custom MCP",
        source: "https://mcp.example.test/mcp",
        config: { preset: "custom", auth: { type: "none" } },
      },
    );
    const executorCredential = "fake-executor-credential-value";
    const executor = await rpc<{ id: string; secretConfigured: boolean }>(
      app,
      cookie,
      "capabilities/install",
      {
        kind: "mcp",
        name: "Executor",
        source: "https://executor.example.test/mcp",
        credential: executorCredential,
        config: { preset: "custom", auth: { type: "bearer" } },
      },
    );
    expect(treg.secretConfigured).toBe(true);
    expect(custom.secretConfigured).toBe(false);
    expect(executor.secretConfigured).toBe(true);
    expect(JSON.stringify(treg)).not.toContain(tregCredential);
    expect(JSON.stringify(executor)).not.toContain(executorCredential);

    const provider = new InstalledConnectorProvider(
      handles.prisma,
      new EncryptedSecretStore(TEST_ENCRYPTION_KEY),
      { fetch: thirdParties.fetch, resolveHostname: thirdParties.resolveHostname },
    );
    const context = {
      operationId: "mcp-product-test",
      traceId: "mcp-product-test",
      spaceId: actor.spaceId,
      userId: actor.userId,
      signal: new AbortController().signal,
    };
    // The executor calls installed connectors from the run.continue job.
    await runAsSystem("background job run.continue", async () => {
      const tools = await provider.discoverTools(context);
      // All three installs expose the same MCP tool name, so approval kinds are disambiguated.
      expect(tools.filter((tool) => tool.route?.toolName === "notes.write")).toHaveLength(3);
      expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
      for (const install of [treg, executor, custom]) {
        const tool = tools.find((candidate) => candidate.route?.resourceId === install.id);
        expect(tool?.name).toBe(`installed__${install.id}__notes.write`);
        const events = [];
        for await (const event of provider.execute(
          {
            tool: tool!.name,
            args: { text: `mcp-${install.id}` },
            executionId: `mcp-${install.id}`,
            route: tool!.route,
          },
          context,
        )) {
          events.push(event);
        }
        expect(events).toContainEqual(expect.objectContaining({ type: "result" }));
      }
    });
    expect(thirdParties.records).toContainEqual(
      expect.objectContaining({ provider: "mcp", operation: "notes.write", host: "treg.to" }),
    );
    expect(thirdParties.records).toContainEqual(
      expect.objectContaining({
        provider: "mcp",
        operation: "notes.write",
        host: "executor.example.test",
        authenticated: true,
      }),
    );
    expect(JSON.stringify(thirdParties.records)).not.toContain(executorCredential);
    expect(thirdParties.records).toContainEqual(
      expect.objectContaining({
        provider: "mcp",
        operation: "notes.write",
        host: "mcp.example.test",
      }),
    );
  });

  it("imports an OpenAPI connector, keeps its credential encrypted, and routes calls", async () => {
    const cookie = await signup(app, `api-connector-${stamp}@stewie.test`, "API Connector");
    const actor = await rpc<Actor>(app, cookie, "me");
    const credential = "test-connector-secret-value";
    const install = await rpc<{
      id: string;
      config: Record<string, unknown>;
      secretConfigured: boolean;
    }>(app, cookie, "capabilities/install", {
      kind: "api",
      name: "CRM API",
      source: "https://api.example.test/openapi.json",
      credential,
      config: { openApi: true, auth: { type: "bearer" } },
    });
    expect(install.secretConfigured).toBe(true);
    expect(JSON.stringify(install)).not.toContain(credential);

    const storedInstall = await asSystem(handles.prisma).capabilityInstall.findUniqueOrThrow({
      where: { id: install.id },
    });
    const storedSecret = await asSystem(handles.prisma).secret.findUniqueOrThrow({
      where: { id: storedInstall.secretId! },
    });
    expect(storedSecret.ciphertext).not.toContain(credential);

    const provider = new InstalledConnectorProvider(
      handles.prisma,
      new EncryptedSecretStore(TEST_ENCRYPTION_KEY),
      { fetch: thirdParties.fetch, resolveHostname: thirdParties.resolveHostname },
    );
    const adapterContext = {
      operationId: "api-connector-test",
      traceId: "api-connector-test",
      spaceId: actor.spaceId,
      userId: actor.userId,
      signal: new AbortController().signal,
    };
    const events: unknown[] = [];
    // The executor calls installed connectors from the run.continue job.
    await runAsSystem("background job run.continue", async () => {
      const tools = await provider.discoverTools(adapterContext);
      const tool = tools.find((candidate) => candidate.route?.toolName === "getContact");
      expect(tool).toMatchObject({
        name: "getContact",
        readOnly: true,
      });
      for await (const event of provider.execute(
        {
          tool: tool!.name,
          args: { contactId: "contact-1" },
          executionId: "api-call-1",
          route: tool!.route,
        },
        adapterContext,
      )) {
        events.push(event);
      }
    });
    expect(JSON.stringify(events)).toContain("contact-1");
    expect(JSON.stringify(events)).not.toContain(credential);
    expect(thirdParties.records).toContainEqual(
      expect.objectContaining({
        provider: "openapi",
        path: "/v1/contacts/contact-1",
        authenticated: true,
      }),
    );

    await rpc(app, cookie, "capabilities/remove", { id: install.id });
    await expect(
      asSystem(handles.prisma).secret.findUnique({ where: { id: storedSecret.id } }),
    ).resolves.toBeNull();
  });

  it("imports a GraphQL connector, introspects operations, and routes calls", async () => {
    const cookie = await signup(app, `graphql-connector-${stamp}@stewie.test`, "GraphQL Connector");
    const actor = await rpc<Actor>(app, cookie, "me");
    const install = await rpc<{
      id: string;
      config: Record<string, unknown>;
      secretConfigured: boolean;
    }>(app, cookie, "capabilities/install", {
      kind: "graphql",
      name: "Star Wars API",
      source: "https://graphql.example.test/graphql",
      config: { auth: { type: "none" } },
    });
    expect(install.secretConfigured).toBe(false);
    expect(Array.isArray((install.config as { operations?: unknown[] }).operations)).toBe(true);
    expect((install.config as { operations: unknown[] }).operations.length).toBeGreaterThan(0);

    const provider = new InstalledConnectorProvider(
      handles.prisma,
      new EncryptedSecretStore(TEST_ENCRYPTION_KEY),
      { fetch: thirdParties.fetch, resolveHostname: thirdParties.resolveHostname },
    );
    const adapterContext = {
      operationId: "graphql-connector-test",
      traceId: "graphql-connector-test",
      spaceId: actor.spaceId,
      userId: actor.userId,
      signal: new AbortController().signal,
    };
    const events: unknown[] = [];
    await runAsSystem("background job run.continue", async () => {
      const tools = await provider.discoverTools(adapterContext);
      const tool = tools.find((candidate) => candidate.route?.toolName === "query_hero");
      expect(tool).toMatchObject({
        name: "hero",
        readOnly: true,
      });
      for await (const event of provider.execute(
        {
          tool: tool!.name,
          args: { episode: "EMPIRE" },
          executionId: "graphql-call-1",
          route: tool!.route,
        },
        adapterContext,
      )) {
        events.push(event);
      }
    });
    expect(JSON.stringify(events)).toContain("ok");
    expect(thirdParties.records).toContainEqual(
      expect.objectContaining({
        provider: "graphql",
        authenticated: false,
      }),
    );

    await rpc(app, cookie, "capabilities/remove", { id: install.id });
  });
});

async function signup(app: App, email: string, name: string) {
  const response = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://127.0.0.1:5173",
    },
    body: JSON.stringify({ email, password: "password12", name }),
  });
  if (!response.ok) throw new Error(`signup failed ${response.status}: ${await response.text()}`);
  return sessionCookieHeader(response);
}

async function rpc<T>(app: App, cookie: string, procedure: string, body: unknown = {}): Promise<T> {
  const response = await app.request(`/rpc/${procedure}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie,
      origin: "http://127.0.0.1:5173",
    },
    body: JSON.stringify({ json: body }),
  });
  const text = await response.text();
  const parsed = JSON.parse(text) as { json?: T; error?: { message?: string } };
  if (!response.ok || parsed.error) {
    throw new Error(`${procedure} ${response.status}: ${parsed.error?.message ?? text}`);
  }
  return parsed.json as T;
}
