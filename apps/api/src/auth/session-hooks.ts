import { removePiUserSessions } from "@stewie/adapters";
import type { AuthEnv } from "@stewie/auth";
import type { ThreadEvents } from "@stewie/db";
import { fullMembershipOrganizationIds } from "@stewie/db";
import { bestEffort } from "@stewie/logging";
import { deleteAccountContent } from "../account/account-deletion.js";
import type { BillingService } from "../billing/billing.js";
import type { SpaceDeletionDeps } from "../spaces/space-deletion.js";

type AccountDeletionDeps = {
  spaceDeletion: SpaceDeletionDeps;
  events: ThreadEvents;
  billing: BillingService | undefined;
};

/** The same teardown and seat reconciliation for self-service and operator deletion. */
export function accountDeletionHooks(
  deps: AccountDeletionDeps,
): Required<Pick<AuthEnv, "beforeDeleteUser" | "afterDeleteUser">> {
  const { spaceDeletion, billing } = deps;
  const { prisma, dataDir } = spaceDeletion;
  // Keep the account's full memberships until it is gone so surviving organizations recount seats.
  const seatsAfterDeletion = new Map<string, string[]>();
  return {
    beforeDeleteUser: async (userId) => {
      // Calendar cleanup and billing run under the Space claims, before content teardown.
      await deleteAccountContent({ ...spaceDeletion, events: deps.events, billing }, userId);
      await removePiUserSessions(dataDir, userId);
      if (billing)
        seatsAfterDeletion.set(userId, await fullMembershipOrganizationIds(prisma, userId));
    },
    // Its memberships went with it, including its seat in an organization it co-owned.
    afterDeleteUser: async (userId) => {
      const organizationIds = seatsAfterDeletion.get(userId) ?? [];
      seatsAfterDeletion.delete(userId);
      for (const organizationId of organizationIds)
        await bestEffort(
          "seat count after an account deletion",
          billing?.syncSeats(organizationId),
        );
    },
  };
}
