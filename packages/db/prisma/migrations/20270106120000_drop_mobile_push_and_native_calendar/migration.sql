-- deferred
-- The mobile app is gone: its push registrations, call devices, live status cards and phone
-- calendar requests have no reader left.
DROP TABLE IF EXISTS "push_registrations";
DROP TABLE IF EXISTS "call_push_devices";
DROP TABLE IF EXISTS "work_activity_tokens";
DROP TABLE IF EXISTS "work_activity_start_tokens";
DROP TABLE IF EXISTS "native_calendar_requests";
ALTER TABLE "messages" DROP COLUMN IF EXISTS "nativeCalendarSessionId",
    DROP COLUMN IF EXISTS "nativeCalendarDeviceDigest";
