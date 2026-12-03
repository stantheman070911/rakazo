import { describe, expect, it } from "vitest";
import { ComputerStatusSchema } from "../computers/computer.js";
import { SandboxKind } from "../ids.js";

const status = {
  botId: "bot-1",
  mode: "team",
  state: "stopped",
  controlHolder: "none",
  controlBotId: null,
  takeoverRequested: false,
  screenAvailable: false,
  screenWidth: 1280,
  screenHeight: 800,
  homeRevision: null,
  busyBotName: null,
  canUpdate: true,
  terminalAvailable: false,
};

describe("provider ids are opaque strings", () => {
  it.each(["docker", "a-provider-added-later", "a-provider-since-removed"])(
    "carries the computer kind %s unchanged",
    (kind) => {
      expect(SandboxKind.parse(kind)).toBe(kind);
      expect(ComputerStatusSchema.parse({ ...status, kind }).kind).toBe(kind);
    },
  );

  it("still refuses a computer kind that is not a name", () => {
    for (const kind of ["", 7, null, undefined])
      expect(ComputerStatusSchema.safeParse({ ...status, kind }).success).toBe(false);
  });
});
