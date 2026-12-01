-- deferred
-- No kept voice provider takes a speech model override.
ALTER TABLE "user_voice_preferences" DROP COLUMN IF EXISTS "speechModel";
ALTER TABLE "space_voice_preferences" DROP COLUMN IF EXISTS "speechModel";
