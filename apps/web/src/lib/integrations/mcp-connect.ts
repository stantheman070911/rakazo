import { MCP_OAUTH_CALLBACK_PATH } from "../auth/sign-in-next";
import { createSpaceRpc, rpc, selectedSpaceId } from "../query/rpc";
import { MCP_OAUTH_CHANNEL } from "./mcp-oauth-channel";

export { MCP_OAUTH_CHANNEL } from "./mcp-oauth-channel";

const MCP_OAUTH_TIMEOUT_MS = 2 * 60 * 1000;

export type McpOauthResult =
  | "connected"
  | "cancelled"
  | "already_connected"
  | "authorization_not_requested";

/** Where providers send the user back; a pre-registered client must allow it. */
export function mcpOAuthRedirectUri(): string {
  return `${window.location.origin}${MCP_OAUTH_CALLBACK_PATH}`;
}

/** Run the browser OAuth popup flow for an MCP server: request an
 * authorization URL, open the popup, and wait until the callback page
 * broadcasts completion or the popup is closed without finishing.
 *
 * The BroadcastChannel (not window.opener) is the completion signal because
 * provider login pages with COOP sever the opener link. */
export async function connectMcpOauth(
  serverId: string,
  /** The Space the sign-in is for; unset follows the selected one. */
  spaceId?: string | null,
  card?: { botId: string; threadId: string; messageId: string },
): Promise<McpOauthResult> {
  const client = spaceId === undefined ? rpc : createSpaceRpc(spaceId);
  const started = await client.mcp.oauth.begin({
    serverId,
    card,
    redirectUri: mcpOAuthRedirectUri(),
  });
  if (started.status !== "authorization_required") return started.status;
  return await signInInPopup(started, spaceId);
}

/** Adds a remote MCP server by URL, or reuses the one already added, and signs in to it. The
 * bot gets the server once the sign-in finishes, even when it finishes in this tab instead. */
export async function connectMcpEndpoint(input: {
  name: string;
  endpoint: string;
  botId?: string;
}): Promise<McpOauthResult> {
  const { signIn } = await rpc.mcp.servers.connect({
    ...input,
    redirectUri: mcpOAuthRedirectUri(),
  });
  if (signIn.status !== "authorization_required") return signIn.status;
  return await signInInPopup(signIn);
}

async function signInInPopup(
  started: { sessionId: string; authorizationUrl: string },
  spaceId: string | null = selectedSpaceId(),
): Promise<McpOauthResult> {
  // The callback page finishes the sign-in in this Space, in a popup or after this tab leaves.
  const spaceKey = `${MCP_OAUTH_CHANNEL}:${started.sessionId}`;
  try {
    localStorage.setItem(spaceKey, spaceId ?? "");
  } catch {
    // Without storage the callback page finishes in the selected Space, as before.
  }
  const popup = window.open(
    started.authorizationUrl,
    `${MCP_OAUTH_CHANNEL}:${started.sessionId}`,
    "popup,width=560,height=720",
  );
  if (!popup) {
    // Popup blocked: navigate this tab instead; the callback page returns to /app.
    window.location.assign(started.authorizationUrl);
    return "cancelled";
  }
  return await new Promise<McpOauthResult>((resolve, reject) => {
    const channel = new BroadcastChannel(MCP_OAUTH_CHANNEL);
    let settled = false;
    let pollTimer = 0;
    let timeoutTimer = 0;
    const finish = (result: McpOauthResult | Error) => {
      if (settled) return;
      settled = true;
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
      channel.close();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    // COOP makes an open popup read as closed, but it keeps focus until the
    // user really closes it.
    pollTimer = window.setInterval(() => {
      if (popup.closed && document.hasFocus()) finish("cancelled");
    }, 500);
    timeoutTimer = window.setTimeout(() => {
      popup.close();
      finish("cancelled");
    }, MCP_OAUTH_TIMEOUT_MS);
    channel.onmessage = (event: MessageEvent) => {
      const message = event.data as { type?: string; sessionId?: string; message?: string } | null;
      if (message?.sessionId !== started.sessionId) return;
      const type = message?.type;
      if (type === "mcp-oauth-failed") {
        finish(new Error(message?.message));
        return;
      }
      if (type !== "mcp-oauth-complete") return;
      finish("connected");
    };
  });
}
