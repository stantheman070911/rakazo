import type * as Db from "@stewie/db";
import { describe, expect, it, vi } from "vitest";
import type { AccountStatusDeps } from "./account-status.js";
import { endDeactivatedAccess } from "./account-status.js";

vi.mock("@stewie/db", async (original) => ({
  ...(await original<typeof Db>()),
  cancelDeactivatedAccountRuns: vi.fn(
    async (_prisma: unknown, events: { notify(threadId: string, seq: number): Promise<void> }) => {
      await events.notify("thread-1", 4);
      return 1;
    },
  ),
  leaveInvitedSpaces: vi.fn(
    async (_prisma: unknown, _userId: string, onDeparture: (d: { spaceId: string }) => unknown) => {
      await onDeparture({ spaceId: "space-2" });
      return [];
    },
  ),
}));

describe("ending a deactivated account's access", () => {
  it("tries every step when one fails, then reports the failure", async () => {
    const calls: string[] = [];
    const step = (name: string, fail = false) =>
      vi.fn(async () => {
        calls.push(name);
        if (fail) throw new Error(`${name} failed`);
        return { count: 0 };
      });
    const deps = {
      prisma: {
        session: { deleteMany: step("sessions", true) },
        messagingLinkCode: { deleteMany: step("link codes") },
        bot: { updateMany: step("screens") },
      },
      events: { notify: step("notify") },
      afterDeparture: step("left space-2"),
    } as unknown as AccountStatusDeps;

    await expect(endDeactivatedAccess(deps, "user-1")).rejects.toThrow(AggregateError);
    expect(calls).toEqual(["sessions", "link codes", "screens", "left space-2", "notify"]);
  });
});
