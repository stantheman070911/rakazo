import type { ComputerRef, SandboxProvider } from "@rakazo/adapter-kit";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeBoatProvider as fakeBoat,
  routeFakeBoatDownloads,
} from "../../providers/computer/boat/boat-sandbox.test-support.js";
import { fakeBoxdProvider } from "../../providers/computer/boxd/boxd-sandbox.test-support.js";
import { emulatedCreateOS } from "../../providers/computer/createos/createos-sandbox.test-support.js";
import { emulatedDaytona } from "../../providers/computer/daytona/daytona-sandbox.test-support.js";
import { DockerSandboxProvider } from "../../providers/computer/docker/docker-sandbox.js";
import { emulatedDockerSupervisor } from "../../providers/computer/docker/docker-sandbox.test-support.js";
import { E2BSandboxProvider } from "../../providers/computer/e2b/e2b-sandbox.js";
import { FakeSandboxProvider } from "../../providers/computer/fake/fake-sandbox.js";
import { emulatedIncus } from "../../providers/computer/incus/incus-sandbox.test-support.js";
import { emulatedInstabox } from "../../providers/computer/instabox/instabox-sandbox.test-support.js";
import { emulatedKubernetes } from "../../providers/computer/kubernetes/kubernetes-sandbox.test-support.js";
import {
  fakeCli,
  removeFakeClis,
} from "../../providers/computer/local-vm/apple-container-sandbox.test-support.js";
import {
  emulatedNovita,
  fakeNovita,
} from "../../providers/computer/novita/novita-sandbox.test-support.js";
import { emulatedRailway } from "../../providers/computer/railway/railway-sandbox.test-support.js";
import { FakeWuyingDesktop } from "../../providers/computer/wuying/wuying-sandbox.test-support.js";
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
beforeEach(() => {
  routeFakeBoatDownloads();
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
  boat: { provider: () => fakeBoat(), workspace: true, unsetEnv: true },
  boxd: { provider: () => fakeBoxdProvider(), workspace: true, unsetEnv: true },
  novita: { provider: () => emulatedNovita().provider(), workspace: true, unsetEnv: true },
  instabox: { provider: () => emulatedInstabox().provider(), workspace: true, unsetEnv: true },
  wuying: { provider: () => new FakeWuyingDesktop().provider(), workspace: true, unsetEnv: false },
  e2b: {
    // E2B and Novita share the remote desktop adapter, so one in-memory SDK serves both.
    provider: () => new E2BSandboxProvider("test-e2b-key", fakeNovita().sdk),
    workspace: true,
    unsetEnv: true,
  },
  incus: { provider: () => emulatedIncus().provider, workspace: true, unsetEnv: true },
  kubernetes: { provider: () => emulatedKubernetes().provider, workspace: true, unsetEnv: true },
  createos: { provider: () => emulatedCreateOS().provider, workspace: false, unsetEnv: true },
  docker: {
    provider: () => new DockerSandboxProvider(supervisor.url, "test-supervisor-token"),
    workspace: false,
    unsetEnv: true,
  },
  daytona: { provider: () => emulatedDaytona().provider, workspace: true, unsetEnv: true },
  railway: { provider: () => emulatedRailway().provider, workspace: false, unsetEnv: true },
  "local-vm": { provider: () => fakeCli().provider, workspace: false, unsetEnv: false },
};

const running = Object.entries(fixtures).flatMap(([kind, fixture]) =>
  "refusesComputers" in fixture ? [] : [{ kind, ...fixture }],
);

afterAll(() => {
  removeFakeClis();
});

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
      vi.stubEnv("RAKAZO_COMMAND_UNSET_TEST", "fake-host-value");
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
            argv: ["printenv", "RAKAZO_COMMAND_UNSET_TEST"],
            env: { RAKAZO_COMMAND_UNSET_TEST: "fake-request-value" },
            unsetEnv: ["RAKAZO_COMMAND_UNSET_TEST"],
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
