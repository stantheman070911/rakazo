import { i18n } from "@lingui/core";
import { importChunk } from "../platform/preload-recovery";

export { i18n };

type CatalogMessages = Parameters<typeof i18n.load>[1];

/** The UI ships English only. A catalog that fails to load still activates English, so the app starts. */
export async function bootstrapI18n(): Promise<void> {
  let messages: CatalogMessages = {};
  try {
    ({ messages } = await importChunk(
      () => import("@stewie/i18n/locales/en/messages.po") as Promise<{ messages: CatalogMessages }>,
    ));
  } catch {
    // Start with an empty catalog rather than not at all.
  }
  i18n.load("en", messages);
  i18n.activate("en");
}
