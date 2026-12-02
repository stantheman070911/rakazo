import type { PrismaClient } from "@stewie/db";
import { runAsTenant } from "@stewie/db";

type SignInRows = Pick<PrismaClient, "modelOAuthSession">;
export type RowRef = { id: string; userId: string; spaceId: string };

/** A sign-in whose process stops renewing this long is reported as interrupted. */
const SIGN_IN_LEASE_MS = 30_000;
/** How long a sign-in that hands back a code stays open, on any API process. */
export const PASTED_CODE_TTL_SECONDS = 15 * 60;

export function rowOf(ref: RowRef) {
  return { id: ref.id, userId: ref.userId, spaceId: ref.spaceId };
}

export function unclaimedRow(ref: RowRef) {
  return { ...rowOf(ref), status: "pending", leaseExpiresAt: null };
}

export function leaseEnd(): Date {
  return new Date(Date.now() + SIGN_IN_LEASE_MS);
}

export function pastedCodeCutoff(): Date {
  return new Date(Date.now() - PASTED_CODE_TTL_SECONDS * 1000);
}

/** A new sign-in replaces a pending one for the same connection, or for a new connection. */
export function oauthScopeKey(
  userId: string,
  spaceId: string,
  provider: string,
  credentialId?: string | null,
): string {
  return JSON.stringify([userId, spaceId, provider, credentialId ?? null]);
}

/** How every scope key for one connection ends, whichever member and Space started it. */
export function oauthScopeConnectionSuffix(credentialId: string): string {
  return `,${JSON.stringify(credentialId)}]`;
}

// Begins and disconnect cancellation share one lock per user+provider so a
// mid-flight begin cannot install a session after disconnect retires them.
export function oauthProviderKey(userId: string, provider: string): string {
  return JSON.stringify([userId, provider]);
}

/** Whether another process still exchanges this device-code sign-in with the provider. */
export async function deviceCodeHeldElsewhere(prisma: SignInRows, ref: RowRef): Promise<boolean> {
  const row = await runAsTenant(ref, () =>
    prisma.modelOAuthSession.findFirst({
      where: {
        ...rowOf(ref),
        status: { in: ["pending", "saving"] },
        ciphertext: null,
        leaseExpiresAt: { gt: new Date() },
      },
      select: { id: true },
    }),
  );
  return row !== null;
}
