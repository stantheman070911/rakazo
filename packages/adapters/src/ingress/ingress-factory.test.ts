import { describe, expect, it } from "vitest";
import { createIngressProvider, inboundOrigin, ingressPort } from "./ingress-factory.js";

describe("createIngressProvider", () => {
  it("publishes nothing unless a provider is chosen", () => {
    expect(createIngressProvider({})).toBeUndefined();
    expect(createIngressProvider({ INGRESS_PROVIDER: "none" })).toBeUndefined();
    expect(inboundOrigin({ API_URL: "https://app.internal.test" })).toBeUndefined();
  });

  it("takes the operator's own public origin", () => {
    expect(
      inboundOrigin({
        INGRESS_PROVIDER: "manual",
        INGRESS_PUBLIC_URL: "https://hooks.example.test/",
      }),
    ).toBe("https://hooks.example.test");
  });

  it.each([
    [{ INGRESS_PROVIDER: "manual" }],
    [{ INGRESS_PROVIDER: "manual", INGRESS_PUBLIC_URL: "http://hooks.example.test" }],
    [{ INGRESS_PROVIDER: "manual", INGRESS_PUBLIC_URL: "https://hooks.example.test/path" }],
    [{ INGRESS_PROVIDER: "unknown" }],
  ])("refuses %j", (env) => {
    expect(() => createIngressProvider(env)).toThrow();
  });

  it("refuses to unpublish a tunnel it does not run", async () => {
    const provider = createIngressProvider({
      INGRESS_PROVIDER: "manual",
      INGRESS_PUBLIC_URL: "https://hooks.example.test",
    });
    await expect(provider?.unpublish(new AbortController().signal)).rejects.toThrow(
      "does not run this tunnel",
    );
  });

  it("reads the listener port", () => {
    expect(ingressPort({})).toBe(3101);
    expect(ingressPort({ INGRESS_PORT: "4000" })).toBe(4000);
    expect(() => ingressPort({ INGRESS_PORT: "0" })).toThrow();
  });
});
