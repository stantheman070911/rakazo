import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type {
  AdapterContext,
  RealtimeFanout,
  SecretContext,
  SecretPutOptions,
  SecretStore,
} from "@stewie/adapter-kit";
import { getLogger } from "@stewie/logging";
import { SecretChanges } from "./secret-changes.js";
import { EncryptedSecretStore } from "./secrets.js";

const heldNotifications = new AsyncLocalStorage<Array<() => Promise<void>>>();

/** Sends change notifications from writes inside `work` once it settles. A write
 * inside a database transaction would otherwise wait on a second pooled
 * connection to notify while its own transaction holds the first. */
export async function holdSecretNotifications<T>(work: () => Promise<T>): Promise<T> {
  const held: Array<() => Promise<void>> = [];
  try {
    return await heldNotifications.run(held, work);
  } finally {
    for (const notify of held) await notify();
  }
}

/** Publishes and receives secret change notifications across processes. */
export class ComposedSecretStore extends SecretChanges implements SecretStore {
  private readonly origin = randomUUID();
  private closed = false;
  private starting?: Promise<void>;
  private unsubscribe?: () => Promise<void>;
  private readonly unsubscribeLocal: () => void;
  constructor(
    private readonly encrypted: SecretStore,
    private readonly realtime?: RealtimeFanout,
  ) {
    super();
    this.unsubscribeLocal = encrypted.onChange((ref) => this.changed(ref));
  }
  describe() {
    return this.encrypted.describe();
  }
  start(): Promise<void> {
    this.starting ??= this.startOnce();
    return this.starting;
  }
  private async startOnce(): Promise<void> {
    await this.encrypted.start();
    if (this.closed) return;
    if (this.realtime)
      this.unsubscribe = await this.realtime.subscribe("secret-store-change", (payload) => {
        try {
          const event = JSON.parse(payload);
          if (event.origin !== this.origin && typeof event.ref === "string")
            this.changed(event.ref);
        } catch {
          /* Ignore malformed notifications. */
        }
      });
  }
  private async publish(ref: string): Promise<void> {
    try {
      await this.realtime?.publish(
        "secret-store-change",
        JSON.stringify({ origin: this.origin, ref }),
      );
    } catch {
      getLogger().warn("Secret change notification failed");
    }
  }
  async put(value: string, context: AdapterContext, options: SecretPutOptions = {}) {
    const record = await this.encrypted.put(value, context, options);
    const held = heldNotifications.getStore();
    if (held) held.push(() => this.publish(record.ref));
    else await this.publish(record.ref);
    return record;
  }
  load(ref: string, context: SecretContext): Promise<string> {
    return this.encrypted.load(ref, context);
  }
  async delete(ref: string, context: SecretContext): Promise<void> {
    try {
      await this.encrypted.delete(ref, context);
    } finally {
      await this.publish(ref);
    }
  }
  isRemote(_ref: string): boolean {
    return false;
  }
  redact(value: string): string {
    return this.encrypted.redact(value);
  }
  async close(): Promise<void> {
    this.closed = true;
    this.unsubscribeLocal();
    await this.starting?.catch(() => undefined);
    try {
      await this.unsubscribe?.();
    } catch {
      getLogger().warn("Secret notification shutdown failed");
    }
    this.unsubscribe = undefined;
    await this.encrypted.close();
    this.clearListeners();
  }
}

export function createSecretStore(encryptionKey: string, realtime?: RealtimeFanout): SecretStore {
  const encrypted = new EncryptedSecretStore(encryptionKey);
  return realtime ? new ComposedSecretStore(encrypted, realtime) : encrypted;
}
