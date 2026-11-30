// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { createSpaceRpc } from "../../lib/query/rpc";
import { useReportedUiLocale } from "./use-reported-ui-locale";

let container: HTMLDivElement;
let root: Root;
const update = vi.fn(async () => ({}));
const rpc = { preferences: { update } } as unknown as ReturnType<typeof createSpaceRpc>;

function Reporter({ saved }: { saved: string | null | undefined }) {
  useReportedUiLocale(rpc, saved);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(navigator, "language", "get").mockReturnValue("es-MX");
  update.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("saves the browser's language when the account has another", () => {
  act(() => root.render(<Reporter saved="en" />));
  expect(update).toHaveBeenCalledWith({ locale: "es" });
});

it("leaves a matching account and an older server alone", () => {
  act(() => root.render(<Reporter saved="es" />));
  act(() => root.render(<Reporter saved={undefined} />));
  expect(update).not.toHaveBeenCalled();
});
