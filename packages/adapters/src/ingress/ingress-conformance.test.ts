import type { IngressProvider } from "@stewie/adapter-kit";
import { describe, expect, it } from "vitest";
import { createIngressProvider } from "./ingress-factory.js";

const providers: Record<string, IngressProvider | undefined> = {
  manual: createIngressProvider({
    INGRESS_PROVIDER: "manual",
    INGRESS_PUBLIC_URL: "https://hooks.example.test",
  }),
};

describe.each(Object.entries(providers))("the %s ingress provider", (id, provider) => {
  const signal = new AbortController().signal;
  if (!provider) throw new Error(`${id} did not build`);

  it("describes itself and names an HTTPS origin with no path", () => {
    expect(provider.describe().id).toBe(id);
    const origin = new URL(provider.publicOrigin);
    expect(origin.protocol).toBe("https:");
    expect(`${origin.origin}`).toBe(provider.publicOrigin);
  });

  it("reports the address published once it publishes, and again on a repeat", async () => {
    await provider.publish("http://api:3101", signal);
    await provider.publish("http://api:3101", signal);
    await expect(provider.status(signal)).resolves.toEqual({ published: true });
  });

  it("unpublishes when it runs the tunnel, and refuses when the operator does", async () => {
    if (!provider.describe().canUnpublish) {
      await expect(provider.unpublish(signal)).rejects.toThrow();
      return;
    }
    await provider.unpublish(signal);
    await provider.unpublish(signal);
    await expect(provider.status(signal)).resolves.toMatchObject({ published: false });
  });
});
