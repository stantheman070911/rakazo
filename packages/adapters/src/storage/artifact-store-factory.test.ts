import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AdapterContext } from "@stewie/adapter-kit";
import type { PrismaClient } from "@stewie/db";
import { afterEach, describe, expect, it } from "vitest";
import { createArtifactStore, DeploymentArtifactStore } from "./artifact-store-factory.js";
import { LocalArtifactStore } from "./artifacts.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
const context = (spaceId = "space-1"): AdapterContext => ({
  spaceId,
  userId: "user-1",
  operationId: "test",
  traceId: "test",
  signal: new AbortController().signal,
});
const artifact = (bytes = Buffer.from("private artifact")) => ({
  bytes,
  name: "file.bin",
  mimeType: "application/octet-stream",
});

describe("deployment artifacts", () => {
  it("stores, reads, and removes local artifacts", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "artifact-routing-"));
    dirs.push(root);
    const local = new LocalArtifactStore(root);
    const store = new DeploymentArtifactStore(local);
    const saved = await store.put(artifact(), context());
    expect(await store.get(saved.id, context())).toEqual(new Uint8Array(artifact().bytes));
    await store.remove(saved.id, context());
    await expect(local.get(saved.id, context())).rejects.toThrow();
  });

  it("creates a local artifact store", () => {
    const db = {} as PrismaClient;
    expect(createArtifactStore("unused", db).describe().id).toBe("local-artifacts");
  });
});
