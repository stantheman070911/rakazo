import * as z from "zod";

export const IntegrationCatalogSurfaceSchema = z.object({
  kind: z.enum(["mcp", "openapi", "graphql", "cli"]),
  slug: z.string(),
  source: z.string().nullable(),
  auth: z
    .object({
      /** OAuth is a remote MCP server's own browser sign-in. */
      type: z.enum(["none", "bearer", "header", "oauth"]),
      headerName: z.string().nullable(),
      note: z.string().nullable(),
    })
    .nullable(),
});
export type IntegrationCatalogSurface = z.infer<typeof IntegrationCatalogSurfaceSchema>;

/** The shortest query clients send to the public integration catalog. */
export const CATALOG_SEARCH_QUERY_MIN_LENGTH = 2;
/** The longest query the integration catalog search accepts. */
export const CATALOG_SEARCH_QUERY_MAX_LENGTH = 253;

export const IntegrationCatalogResultSchema = z.object({
  domain: z.string(),
  name: z.string(),
  description: z.string(),
  pageUrl: z.string().nullable(),
  surfaces: z.array(IntegrationCatalogSurfaceSchema),
});
export type IntegrationCatalogResult = z.infer<typeof IntegrationCatalogResultSchema>;
