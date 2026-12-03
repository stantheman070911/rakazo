import type { SecretMigrationRepository, SecretMigrationRow } from "@stewie/adapters";
import type { PrismaClient } from "@stewie/db";

const tables = ["secret", "botSecret", "vaultCredential", "integrationProviderConfig"] as const;

export function createSecretMigrationRepository(prisma: PrismaClient): SecretMigrationRepository {
  return {
    async *rows() {
      for (const label of tables) {
        let cursor: string | undefined;
        while (true) {
          const delegate = prisma[label];
          const batch = (await Reflect.apply(delegate.findMany, delegate, [
            {
              orderBy: { id: "asc" },
              take: 100,
              ...(cursor ? { where: { id: { gt: cursor } } } : {}),
            },
          ])) as Array<{
            id: string;
            ciphertext: string;
            updatedAt?: Date;
          }>;
          for (const row of batch) {
            yield {
              id: row.id,
              label,
              ref: row.ciphertext,
              recordId:
                label === "integrationProviderConfig" ? `integration-provider:${row.id}` : row.id,
              ...(label === "vaultCredential" && row.updatedAt ? { updatedAt: row.updatedAt } : {}),
            };
          }
          if (batch.length < 100) break;
          cursor = batch.at(-1)?.id;
        }
      }
    },
    async replace(row: SecretMigrationRow, ref: string) {
      const delegate = prisma[row.label as (typeof tables)[number]];
      // A card approval checks its vault item's date, so moving the value keeps it.
      const kept =
        row.label === "vaultCredential" && row.updatedAt ? { updatedAt: row.updatedAt } : {};
      const result = (await Reflect.apply(delegate.updateMany, delegate, [
        { where: { id: row.id, ciphertext: row.ref, ...kept }, data: { ciphertext: ref, ...kept } },
      ])) as { count: number };
      return result.count === 1;
    },
  };
}
