import { ConnectionSetupError } from "../integrations/connection-setup-error.js";
import { OPENAI_COMPATIBLE_PROVIDER_ID } from "./model-connections.js";
import { normalizeOpenAiCompatibleBaseUrl } from "./openai-compatible-ui.js";
import type { VoiceCredential } from "./voice.js";

const CONNECTION_FIELDS = [
  "baseUrl",
  "ttsModel",
  "sttModel",
  "sttBaseUrl",
  "transcriptionVocabulary",
] as const;

export type VoiceDraftField = "voiceId" | (typeof CONNECTION_FIELDS)[number];
type VoiceConnectionDraft = Record<
  (typeof CONNECTION_FIELDS)[number] | "apiKey" | "sttApiKey",
  string | undefined
>;

export function remainingVoiceDraftEdits(
  edited: ReadonlySet<VoiceDraftField>,
  sent: VoiceConnectionDraft,
  current: VoiceConnectionDraft,
): Set<VoiceDraftField> {
  const remaining = new Set(edited);
  for (const field of CONNECTION_FIELDS) {
    if (current[field] === sent[field]) remaining.delete(field);
  }
  // Keep new keys and vocabulary with the endpoints they were entered for.
  const vocabularyChanged = current.transcriptionVocabulary !== sent.transcriptionVocabulary;
  if (vocabularyChanged || current.apiKey !== sent.apiKey) remaining.add("baseUrl");
  if (vocabularyChanged || current.sttApiKey !== sent.sttApiKey) remaining.add("sttBaseUrl");
  return remaining;
}

/** Whether the connection form can be sent: a self-hosted server needs its address, a hosted key 8 characters. */
export function voiceCanConnect(providerId: string | undefined, apiKey: string, baseUrl: string) {
  return providerId === OPENAI_COMPATIBLE_PROVIDER_ID
    ? Boolean(baseUrl.trim())
    : apiKey.trim().length >= 8;
}

/** The saved vocabulary belongs to the server that receives the recording. */
export function savedVoiceTranscriptionVocabulary(
  credential:
    | Pick<VoiceCredential, "endpoint" | "sttEndpoint" | "transcriptionVocabulary">
    | undefined,
  baseUrl: string,
  sttBaseUrl: string,
): string {
  if (!credential?.transcriptionVocabulary) return "";
  const savedEndpoint = credential.sttEndpoint || credential.endpoint;
  try {
    return normalizeOpenAiCompatibleBaseUrl(sttBaseUrl.trim() || baseUrl) === savedEndpoint
      ? credential.transcriptionVocabulary
      : "";
  } catch (error) {
    // The user may still be typing the address.
    if (error instanceof ConnectionSetupError) return "";
    throw error;
  }
}
