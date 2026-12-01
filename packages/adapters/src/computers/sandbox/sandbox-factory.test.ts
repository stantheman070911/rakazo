import { describe, expect, it } from "vitest";
import { NO_SANDBOX_MESSAGE } from "../../providers/computer/none/none-sandbox.js";
import { createSandboxProvider } from "./sandbox-factory.js";
import { knownSandboxKinds } from "./sandbox-kind-capabilities.js";

const ctx = {
  operationId: "op",
  traceId: "tr",
  spaceId: "ws",
  userId: "user",
  signal: new AbortController().signal,
};

describe("createSandboxProvider", () => {
  it("returns fake sandbox when explicitly requested", async () => {
    const sandbox = await createSandboxProvider("fake", {});
    expect(sandbox.describe().id).toBe("fake");
  });

  it("returns none when requested or when the kind is empty", async () => {
    expect((await createSandboxProvider("none", {})).describe().id).toBe("none");
    expect((await createSandboxProvider("", {})).describe().id).toBe("none");
    await expect(
      (await createSandboxProvider("none", {})).provision({ botId: "b", homePath: "/tmp" }, ctx),
    ).rejects.toThrow(NO_SANDBOX_MESSAGE);
  });

  it("throws on unknown provider", async () => {
    await expect(createSandboxProvider("bogus", {})).rejects.toThrow(
      'Unknown SANDBOX_PROVIDER "bogus". Use none | docker | fake.',
    );
  });

  it("accepts only sandbox kinds, including none", async () => {
    expect(knownSandboxKinds).toContain("none");
    for (const kind of knownSandboxKinds) {
      await expect(createSandboxProvider(kind, {})).resolves.toBeDefined();
    }
    await expect(createSandboxProvider("not-a-provider", {})).rejects.toThrow(
      /Unknown SANDBOX_PROVIDER/,
    );
  });
});
