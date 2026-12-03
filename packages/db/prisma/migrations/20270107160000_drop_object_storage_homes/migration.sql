-- deferred
-- No object-storage provider remains: homes stay on local disk without stored versions or retention notices.
DROP TABLE IF EXISTS "computer_home_versions";
DROP TABLE IF EXISTS "home_deletion_notices";
DROP TABLE IF EXISTS "agent_homes";
ALTER TABLE "computers"
  DROP COLUMN IF EXISTS "homeStorageId",
  DROP COLUMN IF EXISTS "homeStorageKey",
  DROP COLUMN IF EXISTS "homeStorageRevision";
