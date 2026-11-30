-- deferred
-- The desktop app is gone: nothing pairs a device, offers "Use my computer" or chooses this Mac.
-- Dropping user_devices drops its two triggers; their function goes next.
DROP TABLE IF EXISTS "user_device_connections";
DROP TABLE IF EXISTS "user_devices";
DROP FUNCTION IF EXISTS clear_routine_computer_on_device_change();
-- PL/pgSQL references are not tracked, so the trigger must go before the column it reads.
DROP TRIGGER IF EXISTS routines_clear_computer_prompt_hash ON "routines";
DROP FUNCTION IF EXISTS clear_routine_computer_prompt_hash();
ALTER TABLE "routines" DROP COLUMN IF EXISTS "computerPromptHash";
ALTER TABLE "deployment_settings" DROP COLUMN IF EXISTS "computerHost";
