import type { SandboxKindCapabilities, SandboxProvider } from "@stewie/adapter-kit";

/** What the process wires into a computer provider when it creates one. */
export interface SandboxProviderOptions {
  supervisorUrl?: string;
  supervisorToken?: string;
}

/** One computer provider: everything the factory, environment and tests read about it. */
export interface ComputerProviderDefinition {
  capabilities: SandboxKindCapabilities;
  /** Whether the environment leaves the provider unable to run. */
  unavailable?(source: NodeJS.ProcessEnv): boolean;
  /** Loads the provider's module only when it is used. */
  create(options: SandboxProviderOptions): Promise<SandboxProvider>;
}

export function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}
