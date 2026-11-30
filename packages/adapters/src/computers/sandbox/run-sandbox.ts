import type { SandboxProvider, SecretStore } from "@rakazo/adapter-kit";
import type { PrismaClient } from "@rakazo/db";
import { draftRecordingsOfLease, runAsSystem } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import { computerProviderDescriptor } from "../computer-provider-registry.js";
import { computerSignInClient } from "../sign-in/computer-sign-in.js";
import { computerSignInToken } from "../sign-in/computer-sign-in-token.js";
import {
  ConfiguredSandbox,
  computerCreatedOnOwnConnection,
  loadComputerOwnerSettings,
  loadComputerProviderSelection,
} from "./configured-sandbox.js";
import type { SandboxProviderOptions } from "./sandbox-factory.js";
import { createSandboxProvider } from "./sandbox-factory.js";

export async function createRunSandbox(
  kind: string,
  opts: SandboxProviderOptions & {
    prisma?: PrismaClient;
    secrets?: Pick<SecretStore, "load" | "put" | "onChange">;
  },
): Promise<SandboxProvider> {
  const base = await createBaseRunSandbox(kind, opts);
  // With the database at hand, Settings can send computers elsewhere: an admin's choice for
  // everyone, or an account's own provider.
  if (!opts.prisma || !opts.secrets || kind === "fake") return base;
  const { prisma, secrets } = opts;
  const configured = new ConfiguredSandbox(
    base,
    () => loadComputerProviderSelection(prisma, secrets, true),
    {
      onSecretChange: secrets.onChange?.bind(secrets),
      loadOwn: (homeKey) => loadComputerOwnerSettings(prisma, secrets, homeKey, true),
      createdOnOwnConnection: (computer) => computerCreatedOnOwnConnection(prisma, computer),
      createProvider: (settings) => {
        const descriptor = computerProviderDescriptor(settings.provider);
        const { grant, secretId } = settings;
        const connection =
          grant && secretId
            ? descriptor.signedInOptions(
                computerSignInToken(
                  { prisma, secrets, client: computerSignInClient(settings.provider, opts) },
                  { ...settings, grant, secretId },
                ),
              )
            : descriptor.verify(settings.values);
        return createBaseRunSandbox(settings.provider, { ...opts, ...connection });
      },
    },
  );
  // Startup never waits on the secret store or a saved provider: routing rereads them on first use.
  await configured
    .refresh()
    .catch((error) => getLogger().warn("computer_provider.load_failed", { error }));
  return configured;
}

async function createBaseRunSandbox(
  kind: string,
  opts: SandboxProviderOptions & { prisma?: PrismaClient },
): Promise<SandboxProvider> {
  const prisma = opts.prisma;
  return createSandboxProvider(kind, {
    ...opts,
    referenceInUse: prisma
      ? async (computer) =>
          (await runAsSystem("check whether another computer shares a provider resource", () =>
            prisma.computer.count({
              where: {
                kind: computer.kind,
                providerRef: computer.providerRef,
                homeKey: { not: computer.botId },
                // One still saving its workspace needs the desktop until it finishes.
                state: { in: ["booting", "running", "suspending"] },
              },
            }),
          )) > 0
      : opts.referenceInUse,
    onUnsafeStop: opts.prisma
      ? async (providerRef) => {
          // Quarantine ends any person's control; a recording made under it ends with it.
          const held = await opts.prisma!.computer.findMany({
            where: { kind, providerRef, controlLeaseId: { not: null } },
            select: { spaceId: true, controlLeaseId: true },
          });
          const quarantined = await opts.prisma!.computer.updateMany({
            where: { kind, providerRef },
            data: {
              state: "quarantined",
              screenUrl: null,
              screenGeneration: { increment: 1 },
              controlFence: { increment: 1 },
              controlHolder: "none",
              controlLeaseId: null,
              controlUserId: null,
              controlLeaseExpiresAt: null,
              controlBotId: null,
            },
          });
          if (quarantined.count === 0)
            throw new Error("Computer recovery requirement could not be recorded");
          for (const { spaceId, controlLeaseId } of held) {
            await draftRecordingsOfLease(opts.prisma!, { spaceId, leaseId: controlLeaseId! });
          }
        }
      : opts.onUnsafeStop,
  });
}
