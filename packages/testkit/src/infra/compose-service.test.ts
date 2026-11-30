import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

interface ComposeService {
  image?: string;
  profiles?: string[];
  ports?: unknown[];
  networks?: string[];
  volumes?: string[];
  environment?: Record<string, string>;
  env_file?: unknown;
  command?: unknown;
  user?: string;
  build?: unknown;
}

const composeDir = path.resolve(import.meta.dirname, "../../../../infra/compose");
const composeFile = path.join(composeDir, "docker-compose.prod.yml");
const compose = parse(readFileSync(composeFile, "utf8"), { merge: true }) as {
  services: Record<string, ComposeService>;
  networks: Record<string, unknown>;
};

describe("the production computer provider", () => {
  it.each(["api", "worker"])("lets .env select the %s provider with an E2B default", (name) => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the literal Compose expression
    expect(compose.services[name]?.environment?.SANDBOX_PROVIDER).toBe("${SANDBOX_PROVIDER:-e2b}");
  });
});

/** The Compose interpolation this file is expected to carry, as Compose spells it. */
const interpolated = (name: string, fallback = "") => `\${${name}:-${fallback}}`;

describe("worker error reporting configuration", () => {
  it.each([
    "docker-compose.yml",
    "docker-compose.prod.yml",
    "docker-compose.images.yml",
    "docker-compose.prod.docker.yml",
  ])("passes optional settings through %s", (file) => {
    const { services } = parse(
      readFileSync(path.resolve(import.meta.dirname, "../../../../infra/compose", file), "utf8"),
      { merge: true },
    ) as { services: Record<string, ComposeService> };
    for (const key of ["SENTRY_DSN", "SENTRY_ENVIRONMENT", "SENTRY_RELEASE"]) {
      expect(services.worker?.environment?.[key]).toBe(interpolated(key));
    }
  });
});

describe("production images and Docker access", () => {
  it("uses the official registry namespace and digest-pins third-party runtime images", () => {
    expect(compose.services.api?.image).toContain("ghcr.io/elie222/rakazo/app");
    expect(compose.services.postgres?.image).toMatch(
      /^\$\{POSTGRES_IMAGE:-postgres:18@sha256:edb0c08dc33befd0262ab3b5cf1c4f3f8cfd8b09e88c05b45adee29d6761ddb6\}$/,
    );
    expect(compose.services.caddy?.image).toMatch(
      /^\$\{CADDY_IMAGE:-caddy:2@sha256:df7f1c2fb114453b951de51a98efc010db1655a92c2e86be6706714e2417a78d\}$/,
    );
  });

  it("keeps the Docker socket out of the api container", () => {
    expect(compose.services.api?.volumes ?? []).not.toContain("/var/run/docker.sock");
  });
});

/**
 * Point-in-time recovery is opt-in, and the database it reads must stay without egress. These
 * properties keep enabling it from exposing Postgres or restarting it for anyone else.
 */
describe("the point-in-time recovery sidecar", () => {
  const pitr = compose.services.pitr as ComposeService;

  it("only runs with its profile", () => {
    expect(pitr.profiles).toEqual(["pitr"]);
  });

  it("leaves Postgres on the internal data network alone", () => {
    expect(compose.services.postgres?.networks).toEqual(["data"]);
    expect(compose.networks.data).toEqual({ internal: true });
    expect(pitr.networks).toEqual(["data", "backup"]);
    const onBackup = Object.entries(compose.services)
      .filter(([, service]) => service.networks?.includes("backup"))
      .map(([name]) => name);
    expect(onBackup).toEqual(["pitr"]);
  });

  it("gets the replication login and storage settings, not the owner or app secrets", () => {
    expect(Object.keys(pitr.environment ?? {}).sort()).toEqual([
      "PGDATABASE",
      "PGHOST",
      "PGPASSWORD",
      "PGUSER",
      "PITR_ACCESS_KEY_ID",
      "PITR_AGE_RECIPIENTS",
      "PITR_BUCKET",
      "PITR_ENDPOINT",
      "PITR_MAX_WAL_GB",
      "PITR_PATH_STYLE",
      "PITR_PREFIX",
      "PITR_REGION",
      "PITR_RETAIN_DAYS",
      "PITR_SECRET_ACCESS_KEY",
      "TINI_KILL_PROCESS_GROUP",
    ]);
    expect(pitr.environment?.PGUSER).toBe("rakazo_pitr");
    expect(pitr.environment?.PGPASSWORD).toBe(interpolated("PITR_DATABASE_PASSWORD"));
    expect(pitr.env_file).toBeUndefined();
    expect(pitr.ports).toBeUndefined();
    expect(pitr.user).toBe("postgres");
  });

  it("is tagged with a hash of what it is built from, so a deploy rebuilds it only on change", () => {
    const hash = createHash("sha256");
    for (const file of ["Dockerfile.pitr", "pitr-agent.sh", "apt-security.sh"]) {
      hash.update(readFileSync(path.join(composeDir, file)));
    }
    expect(pitr.image).toBe(`rakazo-pitr:${hash.digest("hex").slice(0, 16)}`);
  });

  it("runs the apt security helper smoke, including the copy equality check", () => {
    execFileSync("bash", [path.join(composeDir, "apt-security.smoke.sh")], { stdio: "inherit" });
  });

  it("builds on the same pinned Postgres image as the database", () => {
    const dockerfile = readFileSync(path.join(composeDir, "Dockerfile.pitr"), "utf8");
    const pinned = compose.services.postgres?.image?.match(/postgres:18@sha256:[0-9a-f]{64}/)?.[0];
    expect(pinned).toBeDefined();
    expect(dockerfile).toContain(`ARG POSTGRES_IMAGE=${pinned}`);
    expect(pitr.build).toMatchObject({
      args: { POSTGRES_IMAGE: interpolated("POSTGRES_IMAGE", pinned) },
    });
  });
});
