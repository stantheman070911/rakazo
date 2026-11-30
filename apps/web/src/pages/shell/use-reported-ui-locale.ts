import { bestEffort } from "@stewie/logging/best-effort";
import { useEffect } from "react";
import { browserLocale } from "../../lib/locale/ui-locale";
import type { createSpaceRpc } from "../../lib/query/rpc";

/**
 * Keeps the account's saved language on the browser's, so emails and the computer use it.
 * `saved` is undefined until the bootstrap arrives, and on servers that predate it.
 */
export function useReportedUiLocale(
  rpc: ReturnType<typeof createSpaceRpc>,
  saved: string | null | undefined,
): void {
  useEffect(() => {
    if (saved === undefined) return;
    const locale = browserLocale();
    if (locale === saved) return;
    void bestEffort("save the account language", rpc.preferences.update({ locale }));
  }, [rpc, saved]);
}
