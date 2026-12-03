import type { ToolSearchHit, ToolSearchRequest } from "@stewie/adapter-kit";
import { connectorCatalogSource } from "../../tools/tool-search/connector-catalog-source.js";
import { paidServiceSource } from "../../tools/tool-search/paid-service-source.js";
import type { ToolSearchSource } from "../../tools/tool-search/tool-search.js";
import { searchToolSources } from "../../tools/tool-search/tool-search.js";
import type { RunContext } from "../assembly/run-context.js";
import { markReadOutsideContent } from "../assembly/run-context.js";
import { modelCreditBillingEnabled } from "../turn/run-model.js";

/**
 * find_tool's search beyond the listed tools, over what this run was offered: a connector's held
 * back tools and paid services when service_call is offered.
 */
export async function searchRunTools(
  ctx: RunContext,
  request: ToolSearchRequest,
): Promise<ToolSearchHit[]> {
  const hits = await searchToolSources(runSearchSources(ctx), request);
  // Held-back tool and service descriptions come from outside; hits the runtime passed alongside
  // were already in front of the model.
  const alongside = new Set("alongside" in request ? request.alongside : []);
  const outside = hits.filter((hit) => !alongside.has(hit));
  if (outside.length) await markReadOutsideContent(ctx, outside);
  return hits;
}

function runSearchSources(ctx: RunContext): ToolSearchSource[] {
  const { deps, context, runId } = ctx;
  const offered = (name: string) => ctx.tools.offered.some((tool) => tool.name === name);
  const sources: ToolSearchSource[] = [];
  if (deps.connector)
    sources.push(
      connectorCatalogSource(deps.connector, context, ctx.tools.offered, `find-tool:${runId}`),
    );
  const paid = ctx.providers.paidServices;
  if (paid && offered("service_call"))
    sources.push(paidServiceSource(paid, context, () => modelCreditBillingEnabled(deps)));
  return sources;
}
