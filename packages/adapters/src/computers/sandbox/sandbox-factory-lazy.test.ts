import { describe, expect, it, vi } from "vitest";

// Fail on module evaluation, rather than merely checking which provider was returned.
vi.mock("@chat-adapter/teams", () => {
  throw new Error("Teams adapter loaded before use");
});
vi.mock("@chat-adapter/slack", () => {
  throw new Error("Slack adapter loaded before use");
});
vi.mock("chat-adapter-sendblue", () => {
  throw new Error("Sendblue adapter loaded before use");
});

import { messagingPlatformsFromEnv } from "../../index.js";

describe("optional provider loading", () => {
  it("mounts Teams, Slack and Sendblue without loading their adapters until first use", () => {
    const [sendblue, slack, teams] = messagingPlatformsFromEnv({
      sendblueApiKeyId: "fake-key",
      sendblueApiSecret: "fake-secret",
      sendblueSigningSecret: "fake-signing-secret",
      sendbluePhoneNumber: "+15550000000",
      teamsAppId: "fake-app",
      teamsAppPassword: "fake-secret",
      teamsAppTenantId: "fake-tenant",
      slackBotToken: "xoxb-fake",
      slackSigningSecret: "fake-signing-secret",
    });
    expect([sendblue?.provider, slack?.provider]).toEqual(["sendblue", "slack"]);
    expect(sendblue!.adapter.isDM?.(sendblue!.directThreadId!("+15551234567"))).toBe(true);
    expect(slack!.adapter.name).toBe("slack");
    expect(teams!.adapter.name).toBe("teams");
  });
});
