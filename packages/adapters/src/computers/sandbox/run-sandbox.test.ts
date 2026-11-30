import type { ComputerRef } from "@stewie/adapter-kit";
import type { PrismaClient } from "@stewie/db";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DockerSandboxProvider } from "../../providers/computer/docker/docker-sandbox.js";
import { ComputerBrowserProvider } from "../screens/computer-browser.js";
import { createRunSandbox } from "./run-sandbox.js";

const ctx = {
  operationId: "1",
  traceId: "1",
  spaceId: "w",
  userId: "u",
  signal: new AbortController().signal,
};

describe("run sandbox", () => {
  afterEach(() => vi.restoreAllMocks());

  it("exposes and routes page commands through the production Docker wrapper", async () => {
    const result = {
      ok: true,
      url: "https://example.test",
      title: "Page",
      tree: "Page",
      elements: [],
    };
    const pageBrowser = vi
      .spyOn(DockerSandboxProvider.prototype, "pageBrowser")
      .mockResolvedValue(result);
    const sandbox = await createRunSandbox("docker", {
      prisma: { deploymentSettings: { findUnique: vi.fn() } } as unknown as PrismaClient,
    });
    const browser = new ComputerBrowserProvider({ sandbox });
    const computer: ComputerRef = {
      id: "computer",
      providerRef: "computer",
      botId: "home",
      kind: "docker",
    };
    expect(browser.describe().capabilities.page).toBe(true);
    expect(await browser.snapshot(computer, {}, ctx)).toMatchObject({
      title: "Page",
      tree: "Page",
    });
    expect(pageBrowser).toHaveBeenCalledWith(computer, { command: "snapshot" }, ctx);
  });

  it("starts even when the saved computer settings cannot be read", async () => {
    const sandbox = await createRunSandbox("docker", {
      prisma: {
        deploymentSettings: {
          findUnique: vi.fn(async () => ({
            computerProvider: "wuying",
            computerProviderCipher: "c",
          })),
        },
      } as unknown as PrismaClient,
      secrets: {
        load: async () => {
          throw new Error("secret store unavailable");
        },
        put: async () => {
          throw new Error("secret store unavailable");
        },
        onChange: () => () => {},
      },
    });
    expect(sandbox.describe().id).toBe("docker");
  });
});
