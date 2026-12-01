import { dockerComputer } from "../providers/computer/docker/docker-computer.js";
import { fakeComputer } from "../providers/computer/fake/fake-computer.js";
import { noneComputer } from "../providers/computer/none/none-computer.js";
import type { ComputerProviderDefinition } from "./computer-provider-descriptor.js";

/**
 * Every computer provider this build has, by id. The factory, the environment, Settings, kind
 * capabilities and the conformance fixtures all read from here. Settings lists them in this order.
 */
export const computerProviders = {
  none: noneComputer,
  docker: dockerComputer,
  fake: fakeComputer,
} satisfies Record<string, ComputerProviderDefinition>;

/** A kind this build has a provider for. Outside adapters a kind is an opaque string. */
export type KnownSandboxKind = keyof typeof computerProviders;

export const knownSandboxKinds = Object.keys(computerProviders) as KnownSandboxKind[];

export function isKnownSandboxKind(kind: string | null | undefined): kind is KnownSandboxKind {
  return !!kind && Object.hasOwn(computerProviders, kind);
}
