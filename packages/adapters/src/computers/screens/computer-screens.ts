import type { AdapterContext } from "@rakazo/adapter-kit";

/** How the page browser helper's own failures begin, which the failure log reads. */
export const PAGE_BROWSER_TIMED_OUT = "Page browser timed out";
export const PAGE_BROWSER_INTERRUPTED = "Page browser unavailable or interrupted";

export const COMPUTER_SCREEN_UNAVAILABLE =
  "The computer screen is temporarily busy. Retry in a moment. File and shell tools still work.";

/** No screen is free. The message is written for the person, so it never carries provider text. */
export class ComputerScreenUnavailableError extends Error {
  /**
   * @param teamScreenLimit set when an operator's cap on a Team Computer's screens was reached,
   * `null` when the cap's size is unknown
   */
  constructor(readonly teamScreenLimit?: number | null) {
    super(
      teamScreenLimit === undefined
        ? COMPUTER_SCREEN_UNAVAILABLE
        : `All ${teamScreenLimit ? `${teamScreenLimit} ` : ""}Team Computer screens are in use (SANDBOX_TEAM_SCREEN_LIMIT)`,
    );
    this.name = "ComputerScreenUnavailableError";
  }
}

/** The browser stopped, but clearing its screen slot failed afterward. */
export class BrowserStoppedReleaseError extends Error {
  constructor(message = "browser stopped") {
    super(message);
    this.name = "BrowserStoppedReleaseError";
  }
}

/** A browser was open again on a profile a save was about to copy, so the save waits. */
export class BrowserStillRunningError extends Error {
  constructor(message = "browser still running") {
    super(message);
    this.name = "BrowserStillRunningError";
  }
}

export function screenSessionKey(context: AdapterContext): string {
  return context.botId ?? "default";
}

export async function withComputerScreenAvailability<T>(
  work: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ComputerScreenUnavailableError) return { error: error.message };
    throw error;
  }
}
