import type { ComputerRef, SandboxProvider } from "@stewie/adapter-kit";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DockerSandboxProvider } from "../../providers/computer/docker/docker-sandbox.js";
import { emulatedDockerSupervisor } from "../../providers/computer/docker/docker-sandbox.test-support.js";
import { FakeSandboxProvider } from "../../providers/computer/fake/fake-sandbox.js";
import { createSandboxProvider } from "./sandbox-factory.js";
import type { KnownSandboxKind } from "./sandbox-kind-capabilities.js";
import { assertSandboxWorkspaceContract, provisionPrepared } from "./sandbox-test-support.js";

let supervisor: Awaited<ReturnType<typeof emulatedDockerSupervisor>>;
beforeAll(async () => {
  supervisor = await emulatedDockerSupervisor();
});
afterAll(async () => {
  await supervisor.close();
});

const ctx = {
  operationId: "1",
  traceId: "1",
  spaceId: "w",
  userId: "u",
  signal: new AbortController().signal,
};

async function drain(provider: SandboxProvider, computer: ComputerRef) {
  let stdout = "";
  for await (const event of provider.execute(computer, { argv: ["echo", "graphical-ok"] }, ctx)) {
    if (event.type === "stdout") stdout += event.data;
    if (event.type === "exit") expect(event.code).toBe(0);
  }
  return stdout;
}

/** An offline provider for the shared suite, or what a provider that cannot run computers does. */
type SandboxConformanceFixture =
  | {
      provider(): SandboxProvider;
      /** Files, screen actions and workspace export, beyond the lifecycle every provider runs. */
      workspace: boolean;
      /** Whether its emulated shell can show explicit unsets winning over the request's. */
      unsetEnv: boolean;
    }
  | { refusesComputers: true };

/** Keyed by every provider id, so a provider without an offline fixture fails typecheck. */
const fixtures: Record<KnownSandboxKind, SandboxConformanceFixture> = {
  none: { refusesComputers: true },
  fake: { provider: () => new FakeSandboxProvider(), workspace: true, unsetEnv: true },
  docker: {
    provider: () => new DockerSandboxProvider(supervisor.url, "test-supervisor-token"),
    workspace: false,
    unsetEnv: true,
  },
};

const running = Object.entries(fixtures).flatMap(([kind, fixture]) =>
  "refusesComputers" in fixture ? [] : [{ kind, ...fixture }],
);

describe.each(running)("$kind sandbox conformance", (fixture) => {
  it("provisions, runs a command, and treats a repeated destroy as success", async () => {
    const provider = fixture.provider();
    const computer = await provisionPrepared(
      provider,
      { botId: `${fixture.kind}-a`, homePath: `/tmp/${fixture.kind}-a` },
      ctx,
    );
    expect(await drain(provider, computer)).toContain("graphical-ok");
    await provider.destroy(computer, ctx);
    await expect(provider.destroy(computer, ctx)).resolves.toBeUndefined();
  });

  it.runIf(fixture.workspace)(
    "offers the shared observation, action and workspace contract",
    async () => {
      const provider = fixture.provider();
      const computer = await provisionPrepared(
        provider,
        { botId: `${fixture.kind}-portable`, homePath: `/tmp/${fixture.kind}-portable` },
        ctx,
      );
      await assertSandboxWorkspaceContract(provider, computer, ctx);
      await provider.destroy(computer, ctx);
    },
  );

  it.runIf(fixture.unsetEnv)(
    "lets explicit unsets win over inherited and request variables",
    async () => {
      vi.stubEnv("STEWIE_COMMAND_UNSET_TEST", "fake-host-value");
      try {
        const provider = fixture.provider();
        const computer = await provider.provision(
          { botId: `${fixture.kind}-unset`, homePath: "/unused" },
          ctx,
        );
        const events = [];
        for await (const event of provider.execute(
          computer,
          {
            argv: ["printenv", "STEWIE_COMMAND_UNSET_TEST"],
            env: { STEWIE_COMMAND_UNSET_TEST: "fake-request-value" },
            unsetEnv: ["STEWIE_COMMAND_UNSET_TEST"],
          },
          ctx,
        ))
          events.push(event);
        expect(events).toEqual([{ type: "exit", code: 1 }]);
        await provider.destroy(computer, ctx);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});

it("refuses computers on a provider that has none", async () => {
  for (const [kind, fixture] of Object.entries(fixtures)) {
    if (!("refusesComputers" in fixture)) continue;
    const provider = await createSandboxProvider(kind, {});
    await expect(provider.provision({ botId: "b", homePath: "/unused" }, ctx)).rejects.toThrow();
  }
});
