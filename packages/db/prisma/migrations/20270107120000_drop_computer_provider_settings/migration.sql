-- deferred
-- Only Docker computers remain, and Settings has no other provider to choose or sign in to.
ALTER TABLE "deployment_settings" DROP COLUMN IF EXISTS "computerProvider";
ALTER TABLE "deployment_settings" DROP COLUMN IF EXISTS "computerProviderCipher";
