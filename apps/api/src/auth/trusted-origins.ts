import { buildTrustedOrigins } from "@rakazo/auth";
import type { AppEnv } from "../env.js";

type OriginEnv = Pick<AppEnv, "webOrigin" | "apiUrl" | "authUrl"> & {
  extraAuthOrigins?: string[];
};

export function isTrustedOrigin(origin: string, env: OriginEnv) {
  if (!origin) return true;
  return new Set(trustedRequestOrigins(env)).has(origin);
}

export function trustedRequestOrigins(env: OriginEnv) {
  return buildTrustedOrigins({
    origins: [env.webOrigin, env.apiUrl, env.authUrl],
    // Exactly as configured, like Better Auth's extraOrigins: no loopback twins.
    extraOrigins: env.extraAuthOrigins,
    requestOrigins: true,
  });
}
