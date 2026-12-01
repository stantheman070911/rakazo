import type { WebProvider } from "@stewie/adapter-kit";
import { FakeWebProvider } from "../providers/web/fake/fake-web.js";
import { KeylessHttpWebProvider } from "../providers/web/keyless-http/keyless-http-web.js";

/**
 * Pi 0.84 exposes no provider-neutral native-search API, so web tools use keyless HTTP search and
 * core runs with no hosted search vendor. Tests ask for the fake.
 */
export function createWebProvider(
  kind: "keyless-http" | "fake" = "keyless-http",
  options?: ConstructorParameters<typeof KeylessHttpWebProvider>[0],
): WebProvider {
  return kind === "fake" ? new FakeWebProvider() : new KeylessHttpWebProvider(options);
}
