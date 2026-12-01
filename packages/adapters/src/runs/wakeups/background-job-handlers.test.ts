import type {
  AgentHomeStore,
  AgentRuntime,
  ArtifactStore,
  JobPublisher,
  JobQueueOrder,
  SandboxProvider,
} from "@stewie/adapter-kit";
import { SandboxUnresponsiveError } from "@stewie/adapter-kit";
import type { PrismaClient, ThreadEvents } from "@stewie/db";
import { currentDbContext } from "@stewie/db";
import { createLogger, createTestSink, installLogger } from "@stewie/logging";
import { describe, expect, it, vi } from "vitest";
import type * as ComputerControl from "../../computers/screens/computer-control.js";
import { expireComputerControl } from "../../computers/screens/computer-control.js";
import { compactHistory } from "../../runtime/context/history-compaction.js";
import type { EncryptedSecretStore } from "../../secrets/secrets.js";
import { createRunExecutor } from "../executor/executor.js";
import { createBackgroundJobHandlers } from "./background-job-handlers.js";

vi.mock("../../runtime/context/history-compaction.js", () => ({
  compactHistory: vi.fn(async () => undefined),
}));
vi.mock("../../computers/screens/computer-control.js", async (importOriginal) => ({
  ...(await importOriginal<typeof ComputerControl>()),
  expireComputerControl: vi.fn(async () => false),
}));

const owner = { spaceId: "space-1", userId: "user-1" };
const owned = () => ({ findUnique: vi.fn(async () => owner) });

describe("createBackgroundJobHandlers", () => {
  function chatHandlers() {
    const order: string[] = [];
    const continueRun = vi.fn(async () => {
      order.push("continue");
    });
    const publishSpaceChange = vi.fn(async (_spaceId: string, kind: string) => {
      order.push(`signal:${kind}`);
    });
    const delivery = {
      deliverRun: vi.fn(async (runId: string, _options?: { progress?: boolean }) => {
        order.push(`deliver:${runId}`);
      }),
      sendJob: vi.fn(async () => undefined),
      drainAll: vi.fn(async () => {
        order.push("drain");
      }),
      reportFailure: vi.fn(),
    };
    const teamChat = {
      engageJob: vi.fn(async () => undefined),
      ambientJob: vi.fn(async () => undefined),
    };
    const handlers = createBackgroundJobHandlers({
      executor: { continueRun },
      prisma: { run: owned() },
      events: { publishSpaceChange },
      workerId: "worker-1",
      messagingDelivery: delivery,
      teamChat,
    } as unknown as Parameters<typeof createBackgroundJobHandlers>[0]);
    return { handlers, delivery, teamChat, order, continueRun, publishSpaceChange };
  }

  it("sends what a run said once its turn ends, without failing the run when sending fails", async () => {
    const { handlers, delivery, order } = chatHandlers();
    await handlers["run.continue"]({ runId: "run-1" });
    expect(order).toEqual(["continue", "signal:runs", "deliver:run-1"]);

    const failure = new Error("chat app unavailable");
    delivery.deliverRun.mockRejectedValueOnce(failure);
    await expect(handlers["run.continue"]({ runId: "run-2" })).resolves.toBeUndefined();
    expect(delivery.reportFailure).toHaveBeenCalledExactlyOnceWith(
      "messaging reply delivery error",
      failure,
    );
  });

  it("signals the run's Space even when its turn throws", async () => {
    const { handlers, continueRun, publishSpaceChange } = chatHandlers();
    continueRun.mockRejectedValueOnce(new Error("setup failed"));
    await expect(handlers["run.continue"]({ runId: "run-1" })).rejects.toThrow("setup failed");
    expect(publishSpaceChange).toHaveBeenCalledExactlyOnceWith(owner.spaceId, "runs");
  });

  it("sends a recorded chat message from its backup job with the job's attempt", async () => {
    const { handlers, delivery } = chatHandlers();
    await handlers["messaging.send"]({ outboundId: "outbound-1" }, undefined, {
      number: 2,
      max: 5,
    });
    expect(delivery.sendJob).toHaveBeenCalledExactlyOnceWith("outbound-1", { number: 2, max: 5 });
  });

  it("sends an ended run's reply from its backup job", async () => {
    const { handlers, delivery } = chatHandlers();
    await handlers["messaging.reply"]({ runId: "run-1" });
    expect(delivery.deliverRun).toHaveBeenCalledExactlyOnceWith("run-1");
  });

  it("drains the previous release's delivery jobs through the new path", async () => {
    const { handlers, delivery, order } = chatHandlers();
    await handlers["messaging.deliver"]({ runId: "run-1" });
    await handlers["messaging.deliver"]({});
    expect(order).toEqual(["deliver:run-1", "drain", "drain"]);

    await handlers["messaging.progress"]({ runId: "run-2" });
    expect(delivery.deliverRun).toHaveBeenLastCalledWith("run-2", { progress: true });
  });

  it("hands team-chat engagement and ambient decisions to team chat", async () => {
    const { handlers, teamChat } = chatHandlers();
    await handlers["team_chat.engage"]({ externalMessageId: "external-1" });
    await handlers["team_chat.ambient"]({ conversationId: "conversation-1" });
    expect(teamChat.engageJob).toHaveBeenCalledExactlyOnceWith("external-1");
    expect(teamChat.ambientJob).toHaveBeenCalledExactlyOnceWith("conversation-1");
  });

  it("compacts the requested thread with the runtime, job publisher, and model key it was given", async () => {
    const prisma = { thread: owned() } as unknown as PrismaClient;
    const runtime = {} as unknown as AgentRuntime;
    const jobs = {} as unknown as JobPublisher & JobQueueOrder;
    const secretStore = {} as unknown as EncryptedSecretStore;
    const resolveModel = vi.fn();
    const handlers = createBackgroundJobHandlers({
      executor: { resolveModel, contextStrategy: "current" } as unknown as ReturnType<
        typeof createRunExecutor
      >,
      prisma,
      sandbox: {} as unknown as SandboxProvider,
      home: {} as unknown as AgentHomeStore,
      artifacts: {} as unknown as ArtifactStore,
      jobs,
      events: {} as unknown as ThreadEvents,
      workerId: "worker-1",
      runtime,
      secretStore,
      deploymentModelKey: "openrouter-key",
      deploymentModelConfigured: true,
    });

    await handlers["history.compact"]({ threadId: "thread-1", userId: "user-1" });

    expect(compactHistory).toHaveBeenCalledWith(
      {
        prisma,
        runtime,
        jobs,
        deploymentModelKey: "openrouter-key",
        deploymentModelConfigured: true,
        resolveModel,
      },
      "thread-1",
      "user-1",
    );
  });

  it.each([undefined, "retrieval", "snapshots", "cache-aware"] as const)(
    "does not spend on a queued legacy compaction after switching to %s",
    async (contextStrategy) => {
      vi.mocked(compactHistory).mockClear();
      const runtime = { run: vi.fn() } as unknown as AgentRuntime;
      const handlers = createBackgroundJobHandlers({
        executor:
          contextStrategy === undefined
            ? createRunExecutor({ prisma: {} as PrismaClient } as Parameters<
                typeof createRunExecutor
              >[0])
            : ({ contextStrategy } as ReturnType<typeof createRunExecutor>),
        prisma: { thread: owned() } as unknown as PrismaClient,
        sandbox: {} as unknown as SandboxProvider,
        home: {} as unknown as AgentHomeStore,
        artifacts: {} as unknown as ArtifactStore,
        jobs: {} as unknown as JobPublisher & JobQueueOrder,
        events: {} as unknown as ThreadEvents,
        workerId: "worker-fixture",
        runtime,
        secretStore: {} as unknown as EncryptedSecretStore,
      });

      await handlers["history.compact"]({ threadId: "thread-fixture" });

      expect(compactHistory).not.toHaveBeenCalled();
      expect(runtime.run).not.toHaveBeenCalled();
    },
  );

  it("runs a job as the tenant of the row it acts for, and skips one whose row is gone", async () => {
    const seen: unknown[] = [];
    const continueRun = vi.fn(async () => {
      seen.push(currentDbContext());
    });
    const lookups = { findUnique: vi.fn(async () => owner) };
    const handlers = createBackgroundJobHandlers({
      executor: { continueRun } as unknown as ReturnType<typeof createRunExecutor>,
      prisma: { run: lookups } as unknown as PrismaClient,
      sandbox: {} as unknown as SandboxProvider,
      home: {} as unknown as AgentHomeStore,
      artifacts: {} as unknown as ArtifactStore,
      jobs: {} as unknown as JobPublisher & JobQueueOrder,
      events: {} as unknown as ThreadEvents,
      workerId: "worker-1",
      runtime: {} as unknown as AgentRuntime,
      secretStore: {} as unknown as EncryptedSecretStore,
    });

    await handlers["run.continue"]({ runId: "run-1" });
    expect(seen).toEqual([{ kind: "tenant", ...owner }]);
    expect(lookups.findUnique).toHaveBeenCalledWith({
      where: { id: "run-1" },
      select: { spaceId: true, userId: true },
    });

    const onRunStarted = vi.fn();
    await handlers["run.continue"]({ runId: "run-1" }, { onRunStarted });
    expect(continueRun).toHaveBeenLastCalledWith("run-1", "worker-1", onRunStarted);

    lookups.findUnique.mockResolvedValueOnce(null as never);
    await handlers["run.continue"]({ runId: "run-gone" });
    expect(continueRun).toHaveBeenCalledTimes(2);
  });

  it("tries a control release again later when the computer provider is unreachable", async () => {
    const sink = createTestSink();
    installLogger(createLogger({ service: "stewie-worker", sinks: [sink] }));
    vi.mocked(expireComputerControl).mockRejectedValueOnce(
      new SandboxUnresponsiveError("Boat could not be reached"),
    );
    const enqueue = vi.fn(async () => undefined);
    const handlers = createBackgroundJobHandlers({
      executor: {} as unknown as ReturnType<typeof createRunExecutor>,
      prisma: {
        computer: owned(),
        taughtSkill: { findFirst: vi.fn(async () => null) },
      } as unknown as PrismaClient,
      sandbox: {} as unknown as SandboxProvider,
      home: {} as unknown as AgentHomeStore,
      artifacts: {} as unknown as ArtifactStore,
      jobs: { enqueue } as unknown as JobPublisher & JobQueueOrder,
      events: {} as unknown as ThreadEvents,
      workerId: "worker-1",
      runtime: {} as unknown as AgentRuntime,
      secretStore: {} as unknown as EncryptedSecretStore,
    });

    await handlers["computer.control-expire"]({ computerId: "computer-1", leaseId: "lease-1" });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "computer.control-expire",
        payload: { computerId: "computer-1", leaseId: "lease-1" },
      }),
    );
    expect(sink.events.map((event) => [event.level, event.message])).toEqual([
      ["warn", "computer.control_expire_deferred"],
    ]);
  });

  it("resolves the deployment model when no user credential is configured", async () => {
    const prisma = {
      userModelPreference: { findFirst: vi.fn(async () => null) },
      spaceMember: { findUnique: vi.fn(async () => null) },
      spaceSettingOverride: { findUnique: vi.fn(async () => null) },
      userModelRoleChoice: { findMany: vi.fn(async () => []) },
      userModelCredential: { findFirst: vi.fn(async () => null) },
      deploymentSettings: { findUnique: vi.fn(async () => null) },
    } as unknown as PrismaClient;
    const executor = createRunExecutor({
      prisma,
      deploymentModelKey: "deployment-key",
      deploymentModelConfigured: true,
    } as Parameters<typeof createRunExecutor>[0]);

    await expect(
      executor.resolveModel({ userId: "user-1", spaceId: "workspace-1" }),
    ).resolves.toEqual({
      provider: "openrouter",
      id: "anthropic/claude-haiku-5.5",
      apiKey: "deployment-key",
      baseUrl: undefined,
      thinkingLevel: null,
      oauth: undefined,
      billing: "deployment",
    });
  });

  it("preserves a configured local model when resolving background compaction", async () => {
    const prisma = {
      userModelPreference: { findFirst: vi.fn(async () => null) },
      spaceMember: { findUnique: vi.fn(async () => null) },
      spaceSettingOverride: { findUnique: vi.fn(async () => null) },
      userModelRoleChoice: { findMany: vi.fn(async () => []) },
      userModelCredential: { findFirst: vi.fn(async () => null) },
      deploymentSettings: {
        findUnique: vi.fn(async () => ({
          defaultModelProvider: "local",
          defaultModelId: "qwen3:4b",
        })),
      },
    } as unknown as PrismaClient;
    const executor = createRunExecutor({
      prisma,
    } as Parameters<typeof createRunExecutor>[0]);

    await expect(
      executor.resolveModel({ userId: "user-1", spaceId: "workspace-1" }),
    ).resolves.toEqual({
      provider: "local",
      id: "qwen3:4b",
      apiKey: undefined,
      baseUrl: undefined,
      thinkingLevel: null,
      oauth: undefined,
      billing: "deployment",
    });
  });
});

it("retries a secret cleanup without deleting a reference that is in use again", async () => {
  const remove = vi.fn(async () => undefined);
  const findUnique = vi.fn(async () => ({ ciphertext: "active-ref" }));
  const handlers = createBackgroundJobHandlers({
    prisma: { messagingInstallation: { findUnique }, secret: { findUnique } },
    secretStore: { delete: remove },
  } as unknown as Parameters<typeof createBackgroundJobHandlers>[0]);
  const cleanup = { kind: "secret_row", recordId: "secret-a" } as const;
  await handlers["secret.cleanup"]({ ...cleanup, ref: "active-ref" });
  expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "secret-a" } }));
  expect(remove).not.toHaveBeenCalled();
  await handlers["secret.cleanup"]({ ...cleanup, ref: "retired-ref" });
  expect(remove).toHaveBeenCalledWith(
    "retired-ref",
    expect.objectContaining({ recordId: "secret-a" }),
  );
  remove.mockRejectedValueOnce(new Error("secret store temporarily unavailable") as never);
  await expect(handlers["secret.cleanup"]({ ...cleanup, ref: "retired-ref" })).rejects.toThrow(
    "temporarily unavailable",
  );
});

it("drains the previous release's messaging credential cleanup jobs the same way", async () => {
  const remove = vi.fn(async () => undefined);
  const findUnique = vi.fn(async () => ({ ciphertext: "active-ref" }));
  const handlers = createBackgroundJobHandlers({
    prisma: { messagingInstallation: { findUnique } },
    secretStore: { delete: remove },
  } as unknown as Parameters<typeof createBackgroundJobHandlers>[0]);
  await handlers["messaging.credential-cleanup"]({
    installationId: "install-a",
    ref: "active-ref",
  });
  expect(remove).not.toHaveBeenCalled();
  await handlers["messaging.credential-cleanup"]({
    installationId: "install-a",
    ref: "retired-ref",
  });
  expect(findUnique).toHaveBeenLastCalledWith(
    expect.objectContaining({ where: { id: "install-a" } }),
  );
  expect(remove).toHaveBeenCalledWith(
    "retired-ref",
    expect.objectContaining({ recordId: "install-a" }),
  );
});

describe("lifecycle email job", () => {
  const job = {
    kind: "model-connection",
    organizationId: "org-1",
    userId: "user-1",
    message: { subject: "Subject", text: "Text" },
  } as const;
  const handlers = (lifecycleEmail?: (payload: typeof job) => Promise<void>) =>
    createBackgroundJobHandlers({ lifecycleEmail } as unknown as Parameters<
      typeof createBackgroundJobHandlers
    >[0]);

  it("is dropped where account mail is not configured", async () => {
    await expect(handlers()["email.lifecycle"](job)).resolves.toBeUndefined();
  });

  it("hands the job to the sender outside any Space", async () => {
    const sent = vi.fn(async (_payload: typeof job) => {
      expect(currentDbContext()).toMatchObject({ kind: "system" });
    });
    await handlers(sent)["email.lifecycle"](job);
    expect(sent).toHaveBeenCalledWith(job);
  });
});
