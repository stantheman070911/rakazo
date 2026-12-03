import type { PrismaClient } from "@stewie/db";
import { describe, expect, it, vi } from "vitest";
import { createSecretMigrationRepository } from "./secret-migration.js";

function fixture() {
  const tables = {
    secret: Array.from({ length: 101 }, (_, i) => ({
      id: `row-${String(i).padStart(3, "0")}`,
      ciphertext: `fake-ref-${i}`,
    })),
    botSecret: [{ id: "bot-row", ciphertext: "fake-bot-ref" }],
    vaultCredential: [
      { id: "vault-row", ciphertext: "fake-vault-ref", updatedAt: new Date("2026-09-01") },
    ],
    integrationProviderConfig: [{ id: "composio", ciphertext: "fake-config-ref" }],
  };
  const client = Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [
      name,
      {
        findMany: vi.fn(
          async (args: {
            where?: { id: { gt: string } };
            take: number;
            orderBy: { id: string };
          }) => {
            expect(args.orderBy).toEqual({ id: "asc" });
            return rows
              .filter((row) => !args.where || row.id > args.where.id.gt)
              .slice(0, args.take);
          },
        ),
        updateMany: vi.fn(
          async (args: {
            where: { id: string; ciphertext: string };
            data: { ciphertext: string };
          }) => {
            const row = rows.find(
              (row) => row.id === args.where.id && row.ciphertext === args.where.ciphertext,
            );
            if (!row) return { count: 0 };
            row.ciphertext = args.data.ciphertext;
            return { count: 1 };
          },
        ),
      },
    ]),
  );
  return {
    tables,
    client,
    updateMany: (table: keyof typeof tables) =>
      (client[table] as { updateMany: ReturnType<typeof vi.fn> }).updateMany,
    repository: createSecretMigrationRepository(client as unknown as PrismaClient),
  };
}

describe("migration persistence", () => {
  it("paginates every credential table and binds config ids", async () => {
    const f = fixture();
    const rows = [];
    for await (const row of f.repository.rows()) rows.push(row);
    expect(rows).toHaveLength(104);
    expect(rows[0]).toMatchObject({ id: "row-000", label: "secret" });
    expect(rows.at(-1)).toMatchObject({
      id: "composio",
      recordId: "integration-provider:composio",
      ref: "fake-config-ref",
    });
    expect(rows.find((row) => row.id === "bot-row")?.recordId).toBe("bot-row");
    expect(rows.find((row) => row.id === "vault-row")?.recordId).toBe("vault-row");
  });

  it("compares the original ref so a concurrent update or delete wins", async () => {
    const f = fixture();
    const row = (await f.repository.rows()[Symbol.asyncIterator]().next()).value!;
    expect(await f.repository.replace(row, "fake-next")).toBe(true);
    expect(await f.repository.replace(row, "fake-stale")).toBe(false);
    f.tables.secret.splice(0, 1);
    expect(await f.repository.replace(row, "fake-deleted")).toBe(false);
  });

  it("keeps a vault item's date, which a pending card approval checks", async () => {
    const f = fixture();
    const rows = [];
    for await (const row of f.repository.rows()) rows.push(row);
    const vault = rows.find((row) => row.id === "vault-row")!;
    // The row carries its date, so the scan keeps nothing per row beyond its batch.
    const other = createSecretMigrationRepository(f.client as unknown as PrismaClient);
    expect(await other.replace(vault, "fake-moved")).toBe(true);
    const updatedAt = new Date("2026-09-01");
    expect(f.updateMany("vaultCredential")).toHaveBeenCalledWith({
      where: { id: "vault-row", ciphertext: "fake-vault-ref", updatedAt },
      data: { ciphertext: "fake-moved", updatedAt },
    });
  });
});
