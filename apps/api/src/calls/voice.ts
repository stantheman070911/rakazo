import { ORPCError } from "@orpc/server";
import type { AdapterContext, SecretStore } from "@stewie/adapter-kit";
import {
  createVoiceProvider,
  isVoiceProviderId,
  MAX_SPEAK_CHARS,
  MAX_TRANSCRIBE_BYTES,
  NoVoiceConfigured,
  OPENAI_COMPATIBLE_VOICE_PROVIDER_ID,
  openAiCompatibleVoiceServer,
  serializeOpenAiCompatibleVoiceSecret,
  VoiceProviderUnavailableError,
  voiceCatalogEntry,
} from "@stewie/adapters";
import type { Actor, SettingsScope, VoiceCredential, VoiceStatus } from "@stewie/contracts";
import { ConnectionSetupError, SettingsScopeSchema } from "@stewie/contracts";
import { ClientError, speakable, toUtterances } from "@stewie/core";
import type { PrismaClient } from "@stewie/db";
import {
  deleteUnreferencedCredentialSecret,
  findDefaultVoiceCredential,
  findVoiceCredential,
  findVoicePreference,
  IsolationError,
  lockSpaceSettings,
  newestVoiceCredentialOrder,
  Prisma,
  remainingSpeechAllowance,
  runAsSystemInTransaction,
  runAsTenant,
  selectVoicePreference,
  voicePreferenceTarget,
  withTransactionRetry,
} from "@stewie/db";
import { getLogger } from "@stewie/logging";
import { markExpectedFailure } from "@stewie/logging/hono";
import type { Context, Hono } from "hono";
import type { isTrustedOrigin } from "../auth/trusted-origins.js";
import { readBoundedBody } from "../http/http-body.js";
import { crossSiteCookieRequest } from "../http/rpc-route.js";
import type { DeploymentVoice } from "../voice/deployment-config.js";
import { hasDeploymentVoiceConsent } from "../voice/deployment-consent.js";
import { voiceHttpError } from "../voice/http-errors.js";
import { TRANSCRIBE, withSpeechCost } from "../voice/operator-cost.js";
import type { SpeechSummarizer } from "./speech-summary.js";

export interface VoiceDeps {
  prisma: PrismaClient;
  secrets: SecretStore;
  /** The instance flag (`MCP_ALLOW_PRIVATE_ENDPOINT`). */
  env?: { mcpAllowPrivateEndpoint?: boolean; deploymentVoice?: DeploymentVoice };
  /** Set only when `VOICE_SUMMARY_MIN_CHARS` turns spoken summaries on. */
  speechSummary?: { summarize: SpeechSummarizer; minChars: number };
}

/** A self-hosted speech server on a private address is limited like model endpoints. */
async function voiceMayUsePrivateEndpoint(deps: VoiceDeps, provider: string) {
  return (
    provider === OPENAI_COMPATIBLE_VOICE_PROVIDER_ID && deps.env?.mcpAllowPrivateEndpoint === true
  );
}

/** The voice adapter for a credential, with the caller's private-endpoint decision. */
export async function voiceProviderFor(deps: VoiceDeps, provider: string) {
  return createVoiceProvider(provider, {
    allowPrivateEndpoint: await voiceMayUsePrivateEndpoint(deps, provider),
  });
}

const SPEAK_TIMEOUT_MS = 60_000;
export const MAX_SPEAK_REQUEST_BYTES = 16 * 1024;
export const MAX_TRANSCRIBE_REQUEST_BYTES = 4 * Math.ceil(MAX_TRANSCRIBE_BYTES / 3) + 1024;

export function voiceContext(
  actor: Pick<Actor, "userId" | "spaceId">,
  signal?: AbortSignal,
): AdapterContext {
  return {
    operationId: "voice",
    traceId: "voice",
    spaceId: actor.spaceId,
    userId: actor.userId,
    signal: signal ?? new AbortController().signal,
  };
}

export function catalogEntry(provider: string) {
  return voiceCatalogEntry(provider);
}

export function toVoiceStatus(cred: { provider: string; voiceId: string } | null): VoiceStatus {
  const entry = cred ? catalogEntry(cred.provider) : undefined;
  return {
    configured: Boolean(cred),
    ready: Boolean(cred?.voiceId),
    transcribe: Boolean(entry?.transcribe && cred),
    provider: cred?.provider ?? null,
    voiceId: cred?.voiceId ?? "",
  };
}

export function toVoiceCredential(row: {
  id: string;
  provider: string;
  isDefault: boolean;
  voiceId: string;
  server?: ReturnType<typeof openAiCompatibleVoiceServer>;
}): VoiceCredential {
  return {
    id: row.id,
    provider: row.provider,
    isDefault: row.isDefault,
    voiceId: row.voiceId,
    transcribe: Boolean(catalogEntry(row.provider)?.transcribe),
    endpoint: row.server?.endpoint ?? "",
    sttEndpoint: row.server?.sttEndpoint ?? "",
    ttsModel: row.server?.ttsModel ?? "",
    sttModel: row.server?.sttModel ?? "",
    ...(row.server?.transcriptionVocabulary
      ? { transcriptionVocabulary: row.server.transcriptionVocabulary }
      : {}),
  };
}

/**
 * A self-hosted connection's editable settings, read from its secret. Undefined for
 * hosted providers and for a secret that cannot be read, which still lists the connection.
 */
export async function voiceCredentialServer(
  deps: VoiceDeps,
  actor: Actor,
  row: { provider: string; secretId: string },
) {
  if (row.provider !== OPENAI_COMPATIBLE_VOICE_PROVIDER_ID) return undefined;
  try {
    const secret = await deps.prisma.secret.findFirst({
      where: { id: row.secretId, userId: actor.userId, spaceId: null },
    });
    if (!secret) return undefined;
    return openAiCompatibleVoiceServer(await deps.secrets.load(secret.ciphertext, secret.id));
  } catch {
    // Reconnecting replaces an unreadable secret.
    return undefined;
  }
}

/**
 * Another server or speech model has its own voices, so saved voice choices cannot carry
 * over. Only self-hosted connections can change either while keeping the credential.
 */
export function voiceChoicesChanged(previousPlaintext: string | undefined, plaintext: string) {
  const previous = previousPlaintext ? openAiCompatibleVoiceServer(previousPlaintext) : undefined;
  if (!previous) return false;
  const next = openAiCompatibleVoiceServer(plaintext);
  return previous.endpoint !== next?.endpoint || previous.ttsModel !== next?.ttsModel;
}

/**
 * The secret to store. Hosted providers keep the bare key; a self-hosted server stores its base
 * URL, optional key, and model ids, validated like model connections.
 */
export function voiceCredentialPlaintext(input: {
  provider: string;
  plaintext: string;
  baseUrl?: string;
  sttBaseUrl?: string;
  sttApiKey?: string;
  ttsModel?: string;
  sttModel?: string;
  transcriptionVocabulary?: string;
  /** The stored secret for this provider; blank fields keep its key and models. */
  previousPlaintext?: string;
  allowPrivateEndpoint?: boolean;
}): string {
  if (input.provider !== OPENAI_COMPATIBLE_VOICE_PROVIDER_ID) {
    if (input.plaintext.trim().length < 8) {
      throw new ORPCError("BAD_REQUEST", { message: "Enter an API key." });
    }
    return input.plaintext;
  }
  try {
    return serializeOpenAiCompatibleVoiceSecret(
      {
        baseUrl: input.baseUrl ?? "",
        sttBaseUrl: input.sttBaseUrl,
        apiKey: input.plaintext,
        sttApiKey: input.sttApiKey,
        ttsModel: input.ttsModel,
        sttModel: input.sttModel,
        transcriptionVocabulary: input.transcriptionVocabulary,
      },
      input.previousPlaintext,
      { allowPrivate: input.allowPrivateEndpoint },
    );
  } catch (error) {
    if (error instanceof ConnectionSetupError) throw new ClientError("BAD_REQUEST", error.message);
    throw error;
  }
}

/** A configured service is available while the organization's plan has speech allowance left. */
export async function includedVoice(
  deps: VoiceDeps,
  actor: Pick<Actor, "userId" | "spaceId">,
  scope?: SettingsScope,
) {
  const deployment = deps.env?.deploymentVoice;
  if (!deployment) return undefined;
  const target = await voicePreferenceTarget(deps.prisma, actor, scope);
  if (target.scope !== "account") return undefined;
  const remaining = await remainingSpeechAllowance(deps.prisma, actor.spaceId);
  const affords = (micros: number) => remaining === null || remaining >= BigInt(micros);
  return {
    deployment,
    synthesize: affords(deployment.pricing.synthesize.maxRequestMicros),
    transcribe:
      Boolean(catalogEntry(deployment.provider)?.transcribe) &&
      affords(deployment.pricing.transcribe.maxRequestMicros),
  };
}

/** Status must not decrypt a user's saved connection just to advertise capabilities. */
export async function effectiveVoiceStatus(deps: VoiceDeps, actor: Actor, scope?: SettingsScope) {
  const cred = await findDefaultVoiceCredential(deps.prisma, actor, scope);
  if (cred) return toVoiceStatus(cred);
  const included = await includedVoice(deps, actor, scope);
  if (!included || (!included.synthesize && !included.transcribe)) return toVoiceStatus(null);
  const status = toVoiceStatus({
    provider: included.deployment.provider,
    voiceId: included.deployment.voiceId,
  });
  return {
    ...status,
    ready: status.ready && included.synthesize,
    transcribe: status.transcribe && included.transcribe,
  };
}

export async function loadDefaultVoiceCredential(
  deps: VoiceDeps,
  actor: Pick<Actor, "userId" | "spaceId">,
  scope?: SettingsScope,
  operation: "synthesize" | "transcribe" = "synthesize",
) {
  return loadVoiceCredential(deps, actor, undefined, scope, operation);
}

/** Keep provider outages and requests left unanswered past their deadline safe for display. */
export async function withVoiceConnection<T>(provider: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const outage = voiceOutage(error);
    if (!outage) throw error;
    getLogger().warn("voice provider unavailable", {
      provider,
      reason: outage.cause instanceof Error ? outage.cause.name : "server error",
    });
    markExpectedFailure();
    throw outage;
  }
}

/** A provider outage or a request it left unanswered past its deadline, as one error to wait out. */
function voiceOutage(error: unknown): VoiceProviderUnavailableError | undefined {
  if (error instanceof VoiceProviderUnavailableError) return error;
  if (error instanceof Error && error.name === "TimeoutError")
    return new VoiceProviderUnavailableError(undefined, { cause: error });
  return undefined;
}

/** The connection and the key its provider takes. */
export async function loadVoiceCredential(
  deps: VoiceDeps,
  actor: Pick<Actor, "userId" | "spaceId">,
  provider?: string,
  scope?: SettingsScope,
  operation: "synthesize" | "transcribe" = "synthesize",
) {
  const cred = provider
    ? await findVoiceCredential(deps.prisma, actor, provider, scope)
    : await findDefaultVoiceCredential(deps.prisma, actor, scope);
  if (!cred) {
    // Named connections never fall back to operator funding.
    if (provider) return null;
    const included = await includedVoice(deps, actor, scope);
    const deployment = included?.[operation] ? included.deployment : undefined;
    if (!deployment) return null;
    const apiKey = voiceCredentialPlaintext({
      provider: deployment.provider,
      ...deployment.connection,
      allowPrivateEndpoint: deps.env?.mcpAllowPrivateEndpoint,
    });
    return {
      cred: { provider: deployment.provider, voiceId: deployment.voiceId },
      synthesisModel: deployment.pricing.synthesize.model,
      apiKey,
      deployment: true,
    };
  }
  const secret = await deps.prisma.secret.findFirst({
    where: { id: cred.secretId, userId: actor.userId, spaceId: null },
  });
  if (!secret) return null;
  const apiKey = await deps.secrets.load(secret.ciphertext, secret.id);
  return { cred, synthesisModel: undefined, apiKey, deployment: false };
}

export async function resolveVoiceTarget(
  deps: VoiceDeps,
  actor: Actor,
  input: { botId?: string; voiceId?: string; scope?: SettingsScope; signal?: AbortSignal },
) {
  let botVoiceId: string | null = null;
  if (input.botId) {
    const bot = await deps.prisma.bot.findFirst({
      where: { id: input.botId, spaceId: actor.spaceId },
      select: { voiceId: true },
    });
    if (!bot) throw new IsolationError();
    botVoiceId = bot.voiceId;
  }
  const loaded = await loadDefaultVoiceCredential(deps, actor, input.scope);
  if (!loaded) throw new NoVoiceConfigured("key");
  const voiceId = input.voiceId || botVoiceId || loaded.cred.voiceId;
  if (!voiceId) throw new NoVoiceConfigured("voice");
  return { ...loaded, voiceId };
}

export async function persistVoiceCredential(
  deps: VoiceDeps,
  actor: Actor,
  input: {
    provider: string;
    plaintext: string;
    voiceId?: string;
    baseUrl?: string;
    sttBaseUrl?: string;
    sttApiKey?: string;
    ttsModel?: string;
    sttModel?: string;
    transcriptionVocabulary?: string;
    /** Which copy the connection becomes the default voice in; omitted is what applies. */
    scope?: SettingsScope;
    signal?: AbortSignal;
  },
): Promise<VoiceCredential> {
  if (!isVoiceProviderId(input.provider)) {
    throw new ORPCError("BAD_REQUEST", { message: "Unknown voice provider." });
  }
  const previous =
    input.provider === OPENAI_COMPATIBLE_VOICE_PROVIDER_ID
      ? // An unreadable old secret only means nothing is inherited; the form must be complete.
        await loadVoiceCredential(deps, actor, input.provider).catch(() => null)
      : null;
  const allowPrivateEndpoint = await voiceMayUsePrivateEndpoint(deps, input.provider);
  const plaintext = voiceCredentialPlaintext({
    ...input,
    previousPlaintext: previous?.apiKey,
    allowPrivateEndpoint,
  });
  const server =
    input.provider === OPENAI_COMPATIBLE_VOICE_PROVIDER_ID
      ? openAiCompatibleVoiceServer(plaintext)
      : undefined;
  const choicesChanged = voiceChoicesChanged(previous?.apiKey, plaintext);
  const provider = createVoiceProvider(input.provider, { allowPrivateEndpoint });
  const verified = await provider.verify(plaintext, voiceContext(actor, input.signal));
  if (!verified.ok) {
    throw new ORPCError("BAD_REQUEST", { message: verified.message ?? "That key was rejected." });
  }
  let voiceId = choicesChanged ? "" : (input.voiceId?.trim() ?? "");
  let validVoiceIds: string[] = [];
  if (!voiceId) {
    const voices = await withVoiceConnection(input.provider, () =>
      provider.listVoices(plaintext, voiceContext(actor, input.signal)),
    );
    voiceId = voices[0]?.id ?? "";
    validVoiceIds = voices.map((voice) => voice.id);
  }
  const stored = await deps.secrets.put(plaintext, voiceContext(actor, input.signal));
  const cred = await withTransactionRetry(() =>
    deps.prisma.$transaction(
      async (tx) => {
        const existing = await tx.userVoiceCredential.findFirst({
          where: { userId: actor.userId, provider: input.provider },
          orderBy: newestVoiceCredentialOrder,
        });
        const secret = await tx.secret.create({
          data: {
            id: stored.id,
            userId: actor.userId,
            spaceId: null,
            kind: "voice",
            ciphertext: stored.ciphertext,
          },
        });
        const credential = !existing
          ? await tx.userVoiceCredential.create({
              data: {
                userId: actor.userId,
                provider: input.provider,
                secretId: secret.id,
              },
            })
          : await tx.userVoiceCredential.update({
              where: { id: existing.id },
              data: { secretId: secret.id },
            });
        await lockSpaceSettings(tx, actor);
        const target = await voicePreferenceTarget(tx, actor, input.scope);
        const previousPreference = existing
          ? await findVoicePreference(tx, target, existing.id)
          : null;
        const selectedVoiceId =
          voiceId || (choicesChanged ? "" : previousPreference?.voiceId) || "";
        await selectVoicePreference(tx, target, credential.id, selectedVoiceId);
        if (existing && choicesChanged) {
          // The credential is account-wide but the account and each Space that overrides
          // voice keep their own voice. Move every other copy whose voice the new server
          // or model lacks onto the new default.
          const stale = {
            userId: actor.userId,
            credentialId: existing.id,
            voiceId: { notIn: validVoiceIds },
          };
          if (target.scope === "space") {
            await tx.userVoicePreference.updateMany({
              where: stale,
              data: { voiceId: selectedVoiceId },
            });
          }
          await runAsSystemInTransaction(
            tx,
            "move a voice connection's other Spaces onto its new server",
            () =>
              tx.spaceVoicePreference.updateMany({
                where: {
                  ...stale,
                  spaceMember: { settingOverrides: { some: { setting: "voice" } } },
                  ...(target.scope === "space" ? { spaceId: { not: actor.spaceId } } : {}),
                },
                data: { voiceId: selectedVoiceId },
              }),
          );
        }
        if (existing) {
          await deleteUnreferencedCredentialSecret(tx, {
            credentialKind: "voice",
            credentialId: existing.id,
            secretId: existing.secretId,
          });
        }
        return {
          ...credential,
          isDefault: true,
          voiceId: selectedVoiceId,
          server,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
  return toVoiceCredential(cred);
}

export async function disconnectVoiceCredential(
  deps: VoiceDeps,
  actor: Actor,
  input: { provider: string },
): Promise<{ ok: true }> {
  const provider = input.provider.trim();
  if (!provider) {
    throw new ORPCError("BAD_REQUEST", { message: "Unknown voice provider." });
  }
  await withTransactionRetry(() =>
    deps.prisma.$transaction(
      async (tx) => {
        const existing = await tx.userVoiceCredential.findMany({
          where: { userId: actor.userId, provider },
        });
        if (existing.length === 0) return;
        const ids = existing.map((row) => row.id);
        const removed = { userId: actor.userId, credentialId: { in: ids } };
        await tx.userVoicePreference.deleteMany({ where: removed });
        await tx.spaceVoicePreference.deleteMany({ where: removed });
        await tx.userVoiceCredential.deleteMany({
          where: { userId: actor.userId, id: { in: ids } },
        });
        for (const row of existing) {
          await deleteUnreferencedCredentialSecret(tx, {
            credentialKind: "voice",
            credentialId: row.id,
            secretId: row.secretId,
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  );
  return { ok: true as const };
}

export async function prepareVoice(
  deps: VoiceDeps,
  actor: Actor,
  input: {
    text: string;
    voiceId?: string;
    botId?: string;
    scope?: SettingsScope;
    signal?: AbortSignal;
  },
) {
  try {
    await resolveVoiceTarget(deps, actor, input);
  } catch (error) {
    if (error instanceof NoVoiceConfigured) {
      return { ready: false, utterances: [] as string[] };
    }
    throw error;
  }
  return { ready: true, utterances: await spokenUtterances(deps, actor, input) };
}

async function spokenUtterances(
  deps: VoiceDeps,
  actor: Actor,
  input: { text: string; botId?: string; signal?: AbortSignal },
): Promise<string[]> {
  const full = toUtterances(input.text);
  const summary = deps.speechSummary;
  if (!input.botId || !summary) return full;
  if (speakable(input.text).length <= summary.minChars) return full;
  const spoken = await summary.summarize(actor, input.botId, input.text, input.signal);
  const utterances = spoken ? toUtterances(spoken) : [];
  return utterances.length > 0 ? utterances : full;
}

export async function synthesizeVoice(
  deps: VoiceDeps,
  actor: Actor,
  input: {
    text: string;
    voiceId?: string;
    botId?: string;
    scope?: SettingsScope;
    callId?: string;
    signal?: AbortSignal;
  },
) {
  input.signal?.throwIfAborted();
  const target = await resolveVoiceTarget(deps, actor, input);
  const text = input.text.trim();
  if (!text) throw new ORPCError("BAD_REQUEST", { message: "Nothing to speak." });
  if (text.length > MAX_SPEAK_CHARS) {
    throw new ORPCError("BAD_REQUEST", { message: "That utterance is too long to speak." });
  }
  const provider = await voiceProviderFor(deps, target.cred.provider);
  const speech = { operation: "synthesize" as const, text };
  return withSpeechCost(deps, { ...actor, callId: input.callId }, target, speech, () =>
    withVoiceConnection(target.cred.provider, () =>
      provider.synthesize(
        {
          text,
          voiceId: target.voiceId,
          apiKey: target.apiKey,
          model: target.synthesisModel,
          signal: input.signal,
        },
        voiceContext(actor, input.signal),
      ),
    ),
  );
}

export async function transcribeVoice(
  deps: VoiceDeps,
  actor: Actor,
  input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    callId?: string;
    signal?: AbortSignal;
  },
) {
  input.signal?.throwIfAborted();
  const loaded = await loadDefaultVoiceCredential(deps, actor, undefined, "transcribe");
  if (!loaded) throw new NoVoiceConfigured("key");
  const provider = await voiceProviderFor(deps, loaded.cred.provider);
  if (!provider.transcribe) {
    throw new ORPCError("BAD_REQUEST", {
      message: "This voice provider does not transcribe audio. Use on-device dictation instead.",
    });
  }
  if (input.audio.byteLength === 0 || input.audio.byteLength > MAX_TRANSCRIBE_BYTES) {
    throw new ORPCError("BAD_REQUEST", { message: "That recording is empty or too large." });
  }
  return withSpeechCost(deps, { ...actor, callId: input.callId }, loaded, TRANSCRIBE, () =>
    withVoiceConnection(loaded.cred.provider, () =>
      provider.transcribe!(
        {
          audio: input.audio,
          model: loaded.deployment
            ? deps.env?.deploymentVoice?.pricing.transcribe.model
            : undefined,
          mimeType: input.mimeType || "audio/webm",
          language: input.language,
          apiKey: loaded.apiKey,
          signal: input.signal,
        },
        voiceContext(actor, input.signal),
      ),
    ),
  );
}

/**
 * Transcribes inbound messaging audio (for example a Telegram voice note) with
 * the bot owner's default voice connection, as the app's dictation does. Null
 * when no provider can transcribe or the audio is too large; the caller treats
 * a throw the same way, so the file is delivered without a transcript.
 */
export async function transcribeInboundVoice(
  deps: VoiceDeps,
  owner: Pick<Actor, "userId" | "spaceId">,
  input: { audio: Uint8Array; mimeType: string; signal?: AbortSignal },
): Promise<string | null> {
  if (input.audio.byteLength > MAX_TRANSCRIBE_BYTES) return null;
  const loaded = await loadDefaultVoiceCredential(deps, owner, undefined, "transcribe");
  if (!loaded) return null;
  if (loaded.deployment) {
    const deployment = deps.env?.deploymentVoice;
    if (
      !deployment ||
      !(await hasDeploymentVoiceConsent(deps.prisma, owner, deployment, {
        synthesize: false,
        transcribe: true,
      }))
    )
      return null;
  }
  const provider = await voiceProviderFor(deps, loaded.cred.provider);
  if (!provider.transcribe) return null;
  const { text } = await withSpeechCost(deps, owner, loaded, TRANSCRIBE, () =>
    withVoiceConnection(loaded.cred.provider, () =>
      provider.transcribe!(
        {
          audio: input.audio,
          model: loaded.deployment
            ? deps.env?.deploymentVoice?.pricing.transcribe.model
            : undefined,
          mimeType: input.mimeType,
          apiKey: loaded.apiKey,
          signal: input.signal,
        },
        voiceContext(owner, input.signal),
      ),
    ),
  );
  return text;
}

export function mountVoiceHttpRoutes(
  app: Hono,
  deps: VoiceDeps,
  authenticate: (c: Context) => Promise<Actor | null>,
  env: Parameters<typeof isTrustedOrigin>[1],
) {
  app.use("/api/voice/*", async (c, next) => {
    if (crossSiteCookieRequest(c.req.raw, env)) {
      return c.json({ error: "Request origin is not allowed." }, 403);
    }
    return next();
  });

  app.post("/api/voice/speak", async (c) => {
    const actor = await authenticate(c);
    if (!actor) return c.json({ error: "Unauthorized" }, 401);
    const raw = await readBoundedBody(c.req.raw, MAX_SPEAK_REQUEST_BYTES);
    if (raw === null) return c.json({ error: "Request body is too large." }, 413);
    const body = parseVoiceRequestBody(raw);
    try {
      const clip = await runAsTenant(actor, () =>
        synthesizeVoice(deps, actor, {
          text: String((body as { text?: unknown }).text ?? ""),
          callId: optionalString(body.callId)?.slice(0, 200),
          voiceId: optionalString((body as { voiceId?: unknown }).voiceId),
          botId: optionalString((body as { botId?: unknown }).botId),
          scope: SettingsScopeSchema.safeParse((body as { scope?: unknown }).scope).data,
          signal: AbortSignal.any(
            [c.req.raw.signal, AbortSignal.timeout(SPEAK_TIMEOUT_MS)].filter(
              Boolean,
            ) as AbortSignal[],
          ),
        }),
      );
      // Copy into a fresh ArrayBuffer-backed view: DOM-lib BodyInit rejects
      // Uint8Array<ArrayBufferLike> since TS 5.7.
      return new Response(new Uint8Array(clip.bytes), {
        headers: {
          "content-type": clip.mimeType,
          "cache-control": "no-store",
          // Set only when the provider spoke with a voice other than the one asked for.
          ...(clip.voiceId ? { "x-voice-id": clip.voiceId } : {}),
        },
      });
    } catch (error) {
      return voiceHttpError(c, error);
    }
  });

  app.post("/api/voice/transcribe", async (c) => {
    const actor = await authenticate(c);
    if (!actor) return c.json({ error: "Unauthorized" }, 401);
    const raw = await readBoundedBody(c.req.raw, MAX_TRANSCRIBE_REQUEST_BYTES);
    if (raw === null) return c.json({ error: "Request body is too large." }, 413);
    const body = parseVoiceRequestBody(raw);
    const audioBase64 = String((body as { audioBase64?: unknown }).audioBase64 ?? "");
    const language = optionalString((body as { language?: unknown }).language);
    try {
      const audio = decodeAudioBase64(audioBase64);
      const result = await runAsTenant(actor, () =>
        transcribeVoice(deps, actor, {
          audio,
          mimeType: String((body as { mimeType?: unknown }).mimeType ?? "audio/webm"),
          language,
          callId: optionalString(body.callId)?.slice(0, 200),
          signal: c.req.raw.signal,
        }),
      );
      // A silent or unusable clip reaches the client as no words, with no error to report.
      if (!result.text.trim())
        getLogger().info("voice transcript empty", { bytes: audio.byteLength });
      return c.json({ text: result.text });
    } catch (error) {
      return voiceHttpError(c, error);
    }
  });
}

function parseVoiceRequestBody(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function decodeAudioBase64(value: string): Uint8Array {
  if (!value.trim()) throw new ORPCError("BAD_REQUEST", { message: "Recording is empty." });
  // Decoding skips what is not base64 rather than failing; an empty result is refused later.
  return new Uint8Array(Buffer.from(value, "base64"));
}
