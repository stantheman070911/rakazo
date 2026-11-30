import { isIP } from "node:net";
import {
  BOT_MCP_ISSUER_METADATA_PATH,
  BOT_MCP_RESOURCE_METADATA_PATH,
} from "@rakazo/contracts/mcp-paths";
import type { ProxyOptions } from "vite";
import { appendForwardedFor } from "./forwarded-for.js";

/** The path prefixes the web server forwards to the API. None of them upgrades. */
export const API_ROUTES: readonly string[] = [
  "/api",
  "/rpc",
  BOT_MCP_ISSUER_METADATA_PATH,
  BOT_MCP_RESOURCE_METADATA_PATH,
];

/** Whether the API takes this request. */
export function forwardsToApi(url: string | undefined): boolean {
  return url !== undefined && API_ROUTES.some((route) => url.startsWith(route));
}

/** The API routes as Vite proxy options, for development and `vite preview` deployments. */
export function apiProxy(target: string): Record<string, ProxyOptions> {
  const options: ProxyOptions = {
    target,
    changeOrigin: true,
    // Append the hop this proxy saw, so the API never mistakes a caller's own header for its
    // address. The API reads past this hop only when it is listed in TRUSTED_PROXIES.
    configure: (proxy) => {
      proxy.on("proxyReq", (proxyReq, req) => {
        proxyReq.setHeader("x-forwarded-for", appendForwardedFor(req));
      });
    },
  };
  return Object.fromEntries(API_ROUTES.map((route) => [route, options]));
}

/** Vite's own Host check for plain requests (isHostAllowedInternal), which it doesn't export. */
export function hostAllowed(host: string | undefined, allowedHosts: readonly string[]): boolean {
  if (host === undefined) return true;
  if (/^(?:file|.+-extension):/i.test(host)) return true;
  const trimmed = host.trim();
  if (trimmed[0] === "[") {
    const end = trimmed.indexOf("]");
    return end >= 0 && isIP(trimmed.slice(1, end)) === 6;
  }
  const colon = trimmed.indexOf(":");
  const hostname = colon === -1 ? trimmed : trimmed.slice(0, colon);
  if (isIP(hostname) === 4) return true;
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return true;
  return allowedHosts.some(
    (allowed) =>
      allowed === hostname ||
      (allowed[0] === "." && (allowed.slice(1) === hostname || hostname.endsWith(allowed))),
  );
}
