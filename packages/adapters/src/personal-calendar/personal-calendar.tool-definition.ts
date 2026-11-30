import type { ConnectorTool } from "@rakazo/adapter-kit";
import { CalendarActions } from "@rakazo/contracts";
import * as z from "zod";

const descriptions: Record<keyof typeof CalendarActions, string> = {
  list_calendars:
    "List the owner's connected calendars with their account identities and write permissions.",
  list_calendar_events:
    "List upcoming calendar occurrences in a date/time window of up to 31 days. Use an exact calendar reference returned by list_calendars.",
  create_calendar_event:
    "Create an event in one explicitly chosen writable calendar. Use list_calendars for its exact reference. Timed events use offset ISO timestamps and an IANA time zone. All-day events use dates with an exclusive end. Supports daily or weekly recurrence. If the selected calendar is unavailable, ask before choosing another. If the result is uncertain, check before trying again.",
};

export const personalCalendarTools: ConnectorTool[] = Object.entries(CalendarActions).map(
  ([name, schema]) => ({
    name,
    description: descriptions[name as keyof typeof CalendarActions],
    inputSchema: z.toJSONSchema(schema, { io: "input" }),
    readOnly: name.startsWith("list_"),
  }),
);
