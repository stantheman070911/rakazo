import { randomBytes } from "node:crypto";
import type { KeyProvider } from "@stewie/adapter-kit";
import { LocalKeyProvider } from "@stewie/db";
import { describe, expect, it } from "vitest";

const local = () => new LocalKeyProvider([{ id: "k1", key: randomBytes(32) }]);

function conformance(name: string, create: () => KeyProvider) {
  describe(`${name} KeyProvider conformance`, () => {
    const context = { spaceId: "space-a", version: 1 };

    it("unwraps what it wraps, under the active key, without revealing the data key", async () => {
      const provider = create();
      const dataKey = randomBytes(32);
      const wrapped = await provider.wrap(dataKey, context);
      expect(wrapped.masterKeyId).toBe(provider.activeKeyId());
      expect(wrapped.wrappedKey).not.toContain(dataKey.toString("base64url"));
      expect(Buffer.from(await provider.unwrap(wrapped, context))).toEqual(dataKey);
      expect((await provider.wrap(dataKey, context)).wrappedKey).not.toBe(wrapped.wrappedKey);
    });

    it("binds the wrap to its space and version", async () => {
      const provider = create();
      const wrapped = await provider.wrap(randomBytes(32), context);
      await expect(provider.unwrap(wrapped, { ...context, spaceId: "space-b" })).rejects.toThrow();
      await expect(provider.unwrap(wrapped, { ...context, version: 2 })).rejects.toThrow();
      // A member's account vault key is scoped to the member, beside the space keys.
      const member = { spaceId: "user:user-a", version: 1 };
      const dataKey = randomBytes(32);
      const vault = await provider.wrap(dataKey, member);
      expect(Buffer.from(await provider.unwrap(vault, member))).toEqual(dataKey);
      await expect(provider.unwrap(vault, { ...member, spaceId: "user:user-b" })).rejects.toThrow();
      await expect(provider.unwrap(vault, context)).rejects.toThrow();
    });

    it("rejects tampered wraps and unknown master keys", async () => {
      const provider = create();
      const wrapped = await provider.wrap(randomBytes(32), context);
      const bytes = Buffer.from(wrapped.wrappedKey, "base64url");
      bytes[bytes.length - 1]! ^= 1;
      await expect(
        provider.unwrap({ ...wrapped, wrappedKey: bytes.toString("base64url") }, context),
      ).rejects.toThrow();
      await expect(
        provider.unwrap({ ...wrapped, masterKeyId: "missing" }, context),
      ).rejects.toThrow();
    });
  });
}

conformance("local", local);
