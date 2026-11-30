import type { RpcClient } from "../query/rpc";

export async function connectMeetingCalendar(rpc: RpcClient, botId: string, signal: AbortSignal) {
  const { authorizationUrl } = await rpc.meetingCalendar.begin({ botId, client: "web" });
  if (!signal.aborted) window.location.assign(authorizationUrl);
}
