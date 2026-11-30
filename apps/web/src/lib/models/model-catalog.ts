import type { ModelCatalogEntry, ModelCredential } from "@stewie/contracts";
import type { ConnectedModelChoice } from "@stewie/core";
import { connectedModelChoices } from "@stewie/core";
import { localizeModelEntry } from "@stewie/i18n/model-provider";

export { modelOptionKey, parseModelOptionKey } from "@stewie/core";

/** The models the connected credentials can run, as one list for a picker. */
export function connectedModelOptions(
  credentials: ModelCredential[],
  catalog: ModelCatalogEntry[],
): ConnectedModelChoice[] {
  return connectedModelChoices(credentials, catalog.map(localizeModelEntry));
}
