import { randomUUID } from "node:crypto";
import { createRouterClient } from "@orpc/server";
import type { Actor } from "@stewie/contracts";
import type { PrismaClient } from "@stewie/db";
import { createDb, runAsSystem, runAsTenant } from "@stewie/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RouterDeps } from "../router.js";
import { createRouter } from "../router.js";

const enabled = process.env.VERIFY_DATABASE === "1" && Boolean(process.env.DATABASE_URL);

describe.skipIf(!enabled)("checking an organization MCP server (PostgreSQL)", () => {
  let db: ReturnType<typeof createDb>;
  let prisma: PrismaClient;
  let serverId: string;
  const suffix = randomUUID();
  const organizationId = `mcp-health-org-${suffix}`;
  const spaceId = `mcp-health-space-${suffix}`;
  const ownerId = `mcp-health-owner-${suffix}`;
  const memberId = `mcp-health-member-${suffix}`;
  const actor = (userId: string): Actor => ({
    spaceId,
    userId,
    email: `${userId}@example.test`,
    isDeploymentOwner: false,
  });
  // No probe is configured, so a check records that the server cannot be checked from here.
  const check = (userId: string) =>
    runAsTenant(actor(userId), () =>
      createRouterClient(
        createRouter({
          prisma,
          events: { notify: vi.fn() },
          env: {
            webOrigin: "http://localhost:5173",
            defaultProvider: "fake",
            defaultModel: "fake",
          },
          dataDir: "/tmp/mcp-health-db-test",
        } as unknown as RouterDeps),
        { context: { actor: actor(userId) } },
      ).mcp.servers.test({ id: serverId }),
    );
  const health = () =>
    runAsSystem("mcp health fixture", async () =>
      prisma.mcpServer.findUniqueOrThrow({
        where: { id: serverId },
        select: { healthStatus: true },
      }),
    );

  beforeAll(() =>
    runAsSystem("mcp health fixture", async () => {
      db = createDb(process.env.DATABASE_URL!);
      prisma = db.prisma;
      await prisma.organization.create({
        data: { id: organizationId, name: "Team", slug: organizationId, createdAt: new Date() },
      });
      for (const [id, role] of [
        [ownerId, "owner"],
        [memberId, "member"],
      ] as const) {
        await prisma.user.create({
          data: { id, name: role, email: `${id}@example.test`, emailVerified: true },
        });
        await prisma.member.create({
          data: { id, organizationId, userId: id, role, createdAt: new Date() },
        });
      }
      await prisma.space.create({
        data: {
          id: spaceId,
          organizationId,
          name: "General",
          isDefault: true,
          createdByUserId: ownerId,
        },
      });
      serverId = (
        await prisma.mcpServer.create({
          data: {
            organizationId,
            slug: "tracker",
            name: "Tracker",
            transport: "streamable_http",
            endpoint: "https://mcp.tracker.example.test/mcp",
          },
        })
      ).id;
    }),
  );
  afterAll(() =>
    runAsSystem("mcp health fixture", async () => {
      if (!prisma) return;
      await prisma.organization.deleteMany({ where: { id: organizationId } });
      await prisma.user.deleteMany({ where: { id: { in: [ownerId, memberId] } } });
      await prisma.$disconnect();
      await db.pool.end();
    }),
  );

  it("refuses a member and lets a manager check the server", async () => {
    await expect(check(memberId)).rejects.toThrow();
    expect(await health()).toEqual({ healthStatus: "unknown" });

    const checked = await check(ownerId);
    expect(checked).toMatchObject({ id: serverId, manageable: true, health: { status: "error" } });
    expect(await health()).toEqual({ healthStatus: "error" });
  });
});
