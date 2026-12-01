import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AdapterContext, SandboxProvider } from "@stewie/adapter-kit";
import { SandboxDamagedError } from "@stewie/adapter-kit";
import type { PrismaClient, ThreadEvents } from "@stewie/db";
import { createLogger, createTestSink, installLogger } from "@stewie/logging";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSandboxProvider } from "../providers/computer/fake/fake-sandbox.js";
import { InMemoryJobQueue } from "../runs/wakeups/wakeup.js";
import { LocalAgentHomeStore } from "../storage/home.js";
import { ComputerRecoveryRequiredError, provisionComputer } from "./computer-lifecycle.js";

const context = {
  operationId: "auto-recover",
  traceId: "auto-recover",
  spaceId: "space",
  userId: "user",
  botId: "bot",
  signal: new AbortController().signal,
} satisfies AdapterContext;
const roots: string[] = [];
const text = (content: Uint8Array) => new TextDecoder().decode(content);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  installLogger(createLogger({ service: "test", level: "off", sinks: [] }));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/**
 * A running computer whose last save holds `saved.txt`. Then its system breaks: it fails to
 * start programs until a stop heals it, or for good.
 */
async function damagedComputer(damage: "resume_heals" | "persists" = "resume_heals") {
  const root = await mkdtemp(path.join(tmpdir(), "stewie-auto-recover-"));
  roots.push(root);
  const sandbox = new FakeSandboxProvider();
  const home = new LocalAgentHomeStore(path.join(root, "homes"));
  const first = await sandbox.provision({ botId: "bot", homePath: root }, context);
  await home.writeFile("bot", "saved.txt", "saved.txt", context);
  const homeRevisionAt = new Date();
  vi.setSystemTime(Date.now() + 60_000);
  let damaged = true;
  const stopFake = sandbox.stop.bind(sandbox);
  const stop = vi.spyOn(sandbox as SandboxProvider, "stop").mockImplementation(async (ref, ctx) => {
    if (damage === "resume_heals") damaged = false;
    return stopFake(ref, ctx);
  });
  const prepare = vi.spyOn(sandbox, "prepare").mockImplementation(async () => {
    if (damaged) throw new SandboxDamagedError();
  });

  const row = {
    id: "computer",
    spaceId: "space",
    userId: "user",
    homeKey: "bot",
    scope: "dedicated",
    state: "running",
    providerRef: first.providerRef as string | null,
    kind: "fake",
    controlHolder: "none",
    controlLeaseId: null,
    maintenanceId: null as string | null,
    homeRevision: "saved",
    homeRevisionAt,
    autoRecoveredAt: null as Date | null,
    runningSince: new Date(0),
    updatedAt: new Date(),
  };
  const computer = {
    findUnique: vi.fn().mockResolvedValue(null),
    findUniqueOrThrow: vi.fn(async () => ({ ...row })),
    updateMany: vi.fn(async ({ where, data }) => {
      const matches = ["id", "state", "providerRef", "kind", "updatedAt"].every(
        (key) => !(key in where) || where[key] === row[key as keyof typeof row],
      );
      if (!matches) return { count: 0 };
      Object.assign(row, { updatedAt: new Date(row.updatedAt.getTime() + 1) }, data);
      return { count: 1 };
    }),
  };
  const prisma = {
    computer,
    computerExecutionLease: { findFirst: vi.fn().mockResolvedValue(null) },
    computerRun: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    run: { findFirst: vi.fn().mockResolvedValue(null) },
    space: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  const deps = {
    prisma: prisma as unknown as PrismaClient,
    sandbox,
    home,
    jobs: new InMemoryJobQueue(),
    events: {} as ThreadEvents,
    dataDir: root,
  };
  return { sandbox, deps, row, first, stop, prepare };
}

function recoverySteps(sink: ReturnType<typeof createTestSink>) {
  return sink.events
    .filter((event) => event.message === "computer.auto_recover")
    .map((event) => [event.level, event.step]);
}

describe("a computer whose system is damaged", () => {
  it("is stopped without saving and started again", async () => {
    const sink = createTestSink();
    installLogger(createLogger({ service: "test", sinks: [sink] }));
    const { deps, row, first, stop } = await damagedComputer();

    const ref = await provisionComputer(deps, row.id, context);

    expect(ref).toMatchObject({ providerRef: first.providerRef, fresh: false });
    expect(stop).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: first.id }),
      expect.anything(),
      { discardUnsaved: true },
    );
    expect(row).toMatchObject({ state: "running", providerRef: first.providerRef });
    expect(row.autoRecoveredAt).toBeInstanceOf(Date);
    expect(recoverySteps(sink)).toEqual([
      ["warn", "stop"],
      ["warn", "recovered"],
    ]);
  });

  it("is replaced by one new computer when the one it just created is damaged", async () => {
    const { sandbox, deps, row, first, stop } = await damagedComputer("persists");
    await sandbox.destroy(first, context);
    row.providerRef = null;
    const destroy = vi.spyOn(sandbox, "destroy");
    // The replacement starts healthy.
    vi.spyOn(sandbox, "prepare")
      .mockRejectedValueOnce(new SandboxDamagedError())
      .mockResolvedValue(undefined);

    const ref = await provisionComputer(deps, row.id, context);

    expect(destroy).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
    expect(ref.fresh).toBe(true);
    expect(row.providerRef).toBe(ref.providerRef);
    expect(text(await sandbox.readFile(ref, "saved.txt", context))).toBe("saved.txt");
  });

  it("is stopped and left to Recover when it comes back damaged, without trying again", async () => {
    const sink = createTestSink();
    installLogger(createLogger({ service: "test", sinks: [sink] }));
    const { deps, row, first, stop, prepare } = await damagedComputer("persists");

    await expect(provisionComputer(deps, row.id, context)).rejects.toBeInstanceOf(
      SandboxDamagedError,
    );
    expect(recoverySteps(sink)).toEqual([
      ["warn", "stop"],
      ["warn", "failed"],
    ]);
    // Nothing is saved from it over the stored workspace, and it does not bill while it waits.
    expect(row).toMatchObject({
      state: "quarantined",
      providerRef: first.providerRef,
      restorePending: true,
    });
    const stops = stop.mock.calls.length;
    const prepares = prepare.mock.calls.length;

    await expect(provisionComputer(deps, row.id, context)).rejects.toBeInstanceOf(
      ComputerRecoveryRequiredError,
    );
    expect(stop).toHaveBeenCalledTimes(stops);
    expect(prepare).toHaveBeenCalledTimes(prepares);
    expect(recoverySteps(sink)).toHaveLength(2);
  });

  it("lets go of screen control when it is left to Recover, so Recover is not held off", async () => {
    const { deps, row } = await damagedComputer("persists");
    const draftRecordingsOfLease = vi.fn(async () => undefined);
    deps.events = { draftRecordingsOfLease } as unknown as ThreadEvents;
    Object.assign(row, {
      controlHolder: "user",
      controlLeaseId: "lease-1",
      controlUserId: "user",
      controlLeaseExpiresAt: new Date(Date.now() + 60_000),
    });

    await expect(provisionComputer(deps, row.id, context)).rejects.toBeInstanceOf(
      SandboxDamagedError,
    );

    expect(row).toMatchObject({
      state: "quarantined",
      controlHolder: "none",
      controlLeaseId: null,
      controlUserId: null,
      controlLeaseExpiresAt: null,
    });
    expect(draftRecordingsOfLease).toHaveBeenCalledWith({ spaceId: "space", leaseId: "lease-1" });
  });

  it("is recovered once when it starts damaged from a stop, then left to Recover", async () => {
    const { sandbox, deps, row, first, prepare } = await damagedComputer("persists");
    await sandbox.stop(first, context);
    row.state = "stopped";

    await expect(provisionComputer(deps, row.id, context)).rejects.toBeInstanceOf(
      SandboxDamagedError,
    );

    expect(prepare).toHaveBeenCalledTimes(2);
    expect(row).toMatchObject({ state: "quarantined", restorePending: true });
  });

  it("is recovered again once a save after the last recovery shows it worked", async () => {
    const { deps, row } = await damagedComputer();
    row.autoRecoveredAt = new Date(row.homeRevisionAt.getTime() - 60_000);

    await expect(provisionComputer(deps, row.id, context)).resolves.toMatchObject({
      providerRef: row.providerRef,
    });
    expect(row.autoRecoveredAt.getTime()).toBeGreaterThan(row.homeRevisionAt.getTime());
  });
});
