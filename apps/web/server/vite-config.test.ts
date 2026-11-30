import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ProxyOptions, UserConfig } from "vite";
import { loadConfigFromFile } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

const configFile = path.resolve(import.meta.dirname, "../vite.config.ts");
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  try {
    await Promise.all(cleanup.splice(0).map((close) => close()));
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  }
});

describe("vite.config", () => {
  it.each([undefined, "6300"])(
    "reads the root environment port, with shell override %s",
    async (shellPort) => {
      const mode = `port-test-${randomUUID()}`;
      const envFile = path.resolve(path.dirname(configFile), `../../.env.${mode}`);
      cleanup.push(() => rm(envFile, { force: true }));
      await writeFile(envFile, "WEB_PORT=6200\n", { flag: "wx" });
      vi.stubEnv("WEB_PORT", shellPort);
      vi.spyOn(process, "cwd").mockReturnValue(path.dirname(configFile));

      const loaded = await loadConfigFromFile({ command: "serve", mode }, configFile);
      expect(loaded?.config.server?.port).toBe(shellPort ? 6300 : 6200);
      expect(loaded?.config.preview?.port).toBe(shellPort ? 6300 : 6200);
    },
  );

  it("forwards API routes without WebSocket upgrades", async () => {
    const loaded = await loadConfigFromFile({ command: "serve", mode: "production" }, configFile);
    const config = loaded?.config as UserConfig;
    for (const proxy of [config.server?.proxy, config.preview?.proxy]) {
      const upgrades = Object.entries(proxy ?? {})
        .filter(([, options]) => (options as ProxyOptions).ws)
        .map(([context]) => context);
      expect(upgrades).toEqual([]);
      expect(proxy).toHaveProperty("/api");
    }
  });
});
