import { AppLocaleSchema } from "@rakazo/contracts";
import { matchUiLocale } from "@rakazo/core";

export type AppLocale = (typeof AppLocaleSchema.options)[number];

/**
 * The browser's language among the app languages, else English. The UI is English only; this
 * is the language the account's emails and computer use.
 */
export function browserLocale(
  nav: Pick<Navigator, "language" | "languages"> | null = typeof navigator === "undefined"
    ? null
    : navigator,
): AppLocale {
  return matchUiLocale(nav?.language || nav?.languages?.[0], AppLocaleSchema.options);
}
