import * as adapters from "@stewie/adapters";
import type { Actor } from "@stewie/contracts";
import { ClientError } from "@stewie/core";
import {
  createLogger,
  createTestSink,
  getLogContext,
  installLogger,
  runWithLogContext,
} from "@stewie/logging";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceDeps } from "./voice.js";
import { mountVoiceHttpRoutes, voiceCredentialPlaintext, withVoiceConnection } from "./voice.js";

const actor = { userId: "user-1", spaceId: "space-1" } as Actor;
const voiceOriginEnv = {
  webOrigin: "https://app.example.test",
  apiUrl: "https://api.example.test",
  authUrl: "https://app.example.test",
};

afterEach(() => vi.restoreAllMocks());

describe("voice HTTP routes answering a typed client error", () => {
  it.each([
    ["BAD_REQUEST", 400, undefined],
    ["UNAUTHORIZED", 401, undefined],
    ["FORBIDDEN", 403, undefined],
    ["NOT_FOUND", 404, undefined],
    ["CONFLICT", 409, undefined],
    ["TOO_MANY_REQUESTS", 429, undefined],
    ["SERVICE_UNAVAILABLE", 503, undefined],
    ["FORBIDDEN", 403, "AI_CONSENT_REQUIRED"],
  ] as const)("answers %s with its own status and message", async (kind, status, code) => {
    const refusal = new ClientError(kind, "Written for the person", code);
    const deps = {
      prisma: { spaceSettingOverride: { findUnique: vi.fn().mockRejectedValue(refusal) } },
    } as unknown as VoiceDeps;
    const app = new Hono();
    mountVoiceHttpRoutes(app, deps, async () => actor, voiceOriginEnv);

    const response = await app.request("/api/voice/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Hello" }),
    });

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({
      error: "Written for the person",
      ...(code ? { code } : {}),
    });
  });
});

describe("voice HTTP routes reporting what they answer", () => {
  afterEach(() => installLogger(createLogger({ service: "stewie-api", level: "off", sinks: [] })));

  async function speak(refusal: ClientError) {
    const sink = createTestSink();
    installLogger(createLogger({ service: "stewie-api", sinks: [sink] }));
    const deps = {
      prisma: { spaceSettingOverride: { findUnique: vi.fn().mockRejectedValue(refusal) } },
    } as unknown as VoiceDeps;
    const app = new Hono();
    mountVoiceHttpRoutes(app, deps, async () => actor, voiceOriginEnv);
    await app.request("/api/voice/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Hello" }),
    });
    return sink.events;
  }

  it("reports an outage with what caused it, and says nothing about a refusal", async () => {
    class KeyServiceDown extends Error {
      override name = "KeyServiceDown";
    }
    const outage = new ClientError("SERVICE_UNAVAILABLE", "Try again shortly.", undefined, {
      cause: new KeyServiceDown("unreachable"),
    });
    expect(await speak(outage)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "voice request unavailable",
        reason: "KeyServiceDown",
      }),
    ]);
    expect(await speak(new ClientError("BAD_REQUEST", "Written for the person"))).toEqual([]);
  });
});

describe("a self-hosted voice server's form", () => {
  const form = { provider: "openai-compatible", allowPrivateEndpoint: true, plaintext: "" };

  it("refuses an address that is not a URL as a bad request, in the same words", () => {
    expect(() => voiceCredentialPlaintext({ ...form, baseUrl: "not a url" })).toThrow(
      expect.objectContaining({
        code: "BAD_REQUEST",
        message: "Base URL must be an absolute HTTP(S) URL",
      }),
    );
  });

  it("names the transcription server when its address is the one refused", () => {
    expect(() =>
      voiceCredentialPlaintext({
        ...form,
        baseUrl: "http://100.64.0.10:8810",
        sttBaseUrl: "ftp://100.64.0.11",
      }),
    ).toThrow(
      expect.objectContaining({
        code: "BAD_REQUEST",
        message: "Transcription server URL: Base URL must use http or https",
      }),
    );
  });

  it("lets a failure that is not about the form through as a fault", () => {
    const fault = new Error("stored settings could not be merged");
    vi.spyOn(adapters, "serializeOpenAiCompatibleVoiceSecret").mockImplementation(() => {
      throw fault;
    });

    let thrown: unknown;
    try {
      voiceCredentialPlaintext({ ...form, baseUrl: "http://100.64.0.10:8810" });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe(fault);
  });
});

describe("withVoiceConnection on a provider outage", () => {
  afterEach(() => installLogger(createLogger({ service: "stewie-api", level: "off", sinks: [] })));

  it("answers a provider that timed out as an outage to wait out, logged once as expected", async () => {
    const sink = createTestSink();
    installLogger(createLogger({ service: "stewie-api", sinks: [sink] }));
    const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    await runWithLogContext({}, async () => {
      const failure = await withVoiceConnection("voice-provider", () =>
        Promise.reject(timeout),
      ).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(adapters.VoiceProviderUnavailableError);
      expect(failure).toMatchObject({ kind: "SERVICE_UNAVAILABLE", cause: timeout });
      expect(getLogContext()["error.expected"]).toBe(true);
    });
    expect(sink.events.map(({ level, message }) => ({ level, message }))).toEqual([
      { level: "warn", message: "voice provider unavailable" },
    ]);
  });

  it("leaves other provider failures as they were", async () => {
    const refusal = new Error("speaking failed: voice not found");
    await expect(withVoiceConnection("voice-provider", () => Promise.reject(refusal))).rejects.toBe(
      refusal,
    );
  });
});
