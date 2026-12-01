import { computerProviders, isKnownSandboxKind } from "../computer-providers.js";

/** An empty provider, or one the environment cannot run, becomes none so services can boot for signup. */
export function resolveSandboxProvider(source: NodeJS.ProcessEnv = process.env): string {
  const configured = source.SANDBOX_PROVIDER;
  if (configured !== undefined && !configured.trim()) return "none";
  const requested = configured?.trim() || "docker";
  if (!isKnownSandboxKind(requested)) return requested;
  return computerProviders[requested].unavailable?.(source) ? "none" : requested;
}
