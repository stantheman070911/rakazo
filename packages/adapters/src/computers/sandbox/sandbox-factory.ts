import type { SandboxProvider } from "@stewie/adapter-kit";
import { NoneSandboxProvider } from "../../providers/computer/none/none-sandbox.js";
import type { SandboxProviderOptions } from "../computer-provider-descriptor.js";
import { computerProviders, isKnownSandboxKind, knownSandboxKinds } from "../computer-providers.js";

export type { SandboxProviderOptions } from "../computer-provider-descriptor.js";

export async function createSandboxProvider(
  kind: string,
  opts: SandboxProviderOptions,
): Promise<SandboxProvider> {
  if (kind === "") return new NoneSandboxProvider();
  if (!isKnownSandboxKind(kind)) {
    throw new Error(`Unknown SANDBOX_PROVIDER "${kind}". Use ${knownSandboxKinds.join(" | ")}.`);
  }
  return computerProviders[kind].create(opts);
}
