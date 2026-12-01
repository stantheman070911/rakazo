import type { AutoReviewProvider, AutoReviewRequest, AutoReviewResult } from "@stewie/adapter-kit";
import type { LlmAutoReviewOptions } from "./auto-review.js";
import { LlmAutoReviewProvider, resolveAutoReviewProviderKind } from "./auto-review.js";
import { AutoReviewSetupError } from "./auto-review-failures.js";
import { ScriptedAutoReviewProvider } from "./scripted-auto-review.js";

export type CreateAutoReviewProviderOptions = {
  env?: NodeJS.ProcessEnv;
  llm?: LlmAutoReviewOptions;
  scripted?: AutoReviewResult | ((request: AutoReviewRequest) => AutoReviewResult);
};

/**
 * Construct the Auto Review adapter selected by `STEWIE_AUTO_REVIEW_PROVIDER`.
 * `llm` wraps the existing JSON judge; `scripted` is offline.
 */
export function createAutoReviewProvider(
  kind?: string,
  options: CreateAutoReviewProviderOptions = {},
): AutoReviewProvider {
  const env = options.env ?? process.env;
  switch (kind ?? resolveAutoReviewProviderKind(env)) {
    case "scripted":
      return new ScriptedAutoReviewProvider(options.scripted);
    case "llm":
      if (!options.llm)
        throw new AutoReviewSetupError("LLM auto-review requires a runtime checker");
      return new LlmAutoReviewProvider(options.llm);
    default:
      throw new AutoReviewSetupError(`Unknown auto-review provider "${kind}". Use llm | scripted.`);
  }
}
