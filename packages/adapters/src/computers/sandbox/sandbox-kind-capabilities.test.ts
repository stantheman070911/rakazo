import type { SandboxKindCapabilities } from "@stewie/adapter-kit";
import { describe, expect, it } from "vitest";
import type { KnownSandboxKind } from "./sandbox-kind-capabilities.js";
import {
  isKnownSandboxKind,
  knownSandboxKinds,
  sandboxKindCapabilities,
  sandboxKindsWhere,
} from "./sandbox-kind-capabilities.js";

const DEFAULT_SCREEN = { width: 1280, height: 800 };

type Row = [
  terminal: boolean,
  inPlaceUpdate: boolean,
  screen: { width: number; height: number },
  serverHomeMount: SandboxKindCapabilities["serverHomeMount"],
];

const EXPECTED: Record<KnownSandboxKind, Row> = {
  none: [false, false, DEFAULT_SCREEN, "never"],
  docker: [true, true, DEFAULT_SCREEN, "always"],
  fake: [true, true, DEFAULT_SCREEN, "never"],
};
const UNDECLARED: Row = [false, true, DEFAULT_SCREEN, "never"];

function capabilities([
  terminal,
  inPlaceUpdate,
  screen,
  serverHomeMount,
]: Row): SandboxKindCapabilities {
  return { terminal, inPlaceUpdate, screen, serverHomeMount };
}

describe("sandbox kind capabilities", () => {
  it("declares every kind and no other", () => {
    expect([...knownSandboxKinds].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(knownSandboxKinds)("%s declares the pinned values", (kind) => {
    expect(sandboxKindCapabilities(kind)).toEqual(capabilities(EXPECTED[kind]));
  });

  it.each(["unknown", "", null, undefined])("reads undeclared kind %j as before", (kind) => {
    expect(sandboxKindCapabilities(kind)).toEqual(capabilities(UNDECLARED));
  });

  it("knows its own kinds and no other", () => {
    expect(isKnownSandboxKind("fake")).toBe(true);
    for (const kind of ["unknown", "", "toString", "__proto__", null, undefined])
      expect(isKnownSandboxKind(kind)).toBe(false);
  });

  it("lists the kinds with a capability", () => {
    expect(sandboxKindsWhere((entry) => entry.serverHomeMount === "always")).toEqual(["docker"]);
  });
});
