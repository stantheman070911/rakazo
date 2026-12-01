-- deferred
-- No external memory provider remains: bots keep only their memory documents.
DROP TABLE IF EXISTS "space_memory_configs";
ALTER TABLE "bots" DROP COLUMN IF EXISTS "memoryScope";
