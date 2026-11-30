// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { connectMcpEndpoint, connectMcpOauth, MCP_OAUTH_CHANNEL } from "./mcp-connect";

const rpcMock = vi.hoisted(() => ({
  mcp: { servers: { connect: vi.fn() }, oauth: { begin: vi.fn() } },
}));
vi.mock("../query/rpc", () => ({
  rpc: rpcMock,
  rpcForSpace: () => rpcMock,
  selectedSpaceId: () => null,
}));

const authorizationUrl = "https://provider.example.com/authorize?state=session-1";

function openPopup() {
  const value = { closed: false, close: vi.fn(() => (value.closed = true)) };
  vi.spyOn(window, "open").mockReturnValue(value as unknown as Window);
  return value;
}

beforeEach(() => {
  vi.restoreAllMocks();
  rpcMock.mcp.oauth.begin.mockReset().mockResolvedValue({
    status: "authorization_required",
    sessionId: "session-1",
    authorizationUrl,
  });
  rpcMock.mcp.servers.connect.mockReset().mockResolvedValue({
    server: { id: "clx456" },
    signIn: { status: "authorization_required", sessionId: "session-1", authorizationUrl },
  });
});

it("keeps the browser flow's session-named window and callback page", async () => {
  openPopup();

  const connecting = connectMcpOauth("clx123");
  await vi.waitFor(() =>
    expect(window.open).toHaveBeenCalledWith(
      authorizationUrl,
      `${MCP_OAUTH_CHANNEL}:session-1`,
      "popup,width=560,height=720",
    ),
  );
  const callbackPage = new BroadcastChannel(MCP_OAUTH_CHANNEL);
  callbackPage.postMessage({ type: "mcp-oauth-complete", sessionId: "session-1" });
  callbackPage.close();

  await expect(connecting).resolves.toBe("connected");
});

it("opens a catalog server's sign-in window once the server exists", async () => {
  openPopup();

  const connecting = connectMcpEndpoint({
    name: "Tracker",
    endpoint: "https://mcp.tracker.example/mcp",
    botId: "bot-1",
  });
  await vi.waitFor(() =>
    expect(window.open).toHaveBeenCalledWith(
      authorizationUrl,
      `${MCP_OAUTH_CHANNEL}:session-1`,
      "popup,width=560,height=720",
    ),
  );
  expect(rpcMock.mcp.servers.connect).toHaveBeenCalledWith({
    name: "Tracker",
    endpoint: "https://mcp.tracker.example/mcp",
    botId: "bot-1",
    redirectUri: `${window.location.origin}/mcp/oauth/callback`,
  });
  const callbackPage = new BroadcastChannel(MCP_OAUTH_CHANNEL);
  callbackPage.postMessage({ type: "mcp-oauth-complete", sessionId: "session-1" });
  callbackPage.close();
  await expect(connecting).resolves.toBe("connected");
});

it("returns a catalog server that needs no sign-in without opening a window", async () => {
  rpcMock.mcp.servers.connect.mockResolvedValue({
    server: { id: "clx456" },
    signIn: { status: "authorization_not_requested" },
  });
  const open = vi.spyOn(window, "open");

  await expect(
    connectMcpEndpoint({ name: "Docs", endpoint: "https://docs.example/mcp" }),
  ).resolves.toBe("authorization_not_requested");
  expect(open).not.toHaveBeenCalled();
});
