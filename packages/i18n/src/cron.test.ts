import { i18n } from "@lingui/core";
import { formatCron } from "@stewie/core";
import { describe, expect, it } from "vitest";
import { cronLabels } from "./cron";

describe("cronLabels", () => {
  it("keeps English schedules readable, including an interval of one", () => {
    const labels = cronLabels("en");
    expect(formatCron("*/1 * * * *", labels)).toBe("Every 1 minute");
    expect(formatCron("0 8 * * 1-5", labels)).toBe("Weekdays at 8:00 AM");
    expect(formatCron("43 */2 * * *", labels)).toBe("Every 2 hours at :43");
  });

  it("writes times the way the language does, even before its words are translated", () => {
    i18n.activate("en");
    expect(formatCron("0 21 * * 1-5", cronLabels("es"))).toBe("Weekdays at 21:00");
    expect(formatCron("30 7 1 * *", cronLabels("es"))).toBe("Monthly on day 1 at 7:30");
    expect(formatCron("15 */2 * * *", cronLabels("es"))).toBe("Every 2 hours at :15");
  });

  it("localizes each clock in a list of run times", () => {
    i18n.activate("en");
    expect(formatCron("0 9,17 * * 1-5", cronLabels("es"))).toBe("Weekdays at 9:00 and 17:00");
  });
});
