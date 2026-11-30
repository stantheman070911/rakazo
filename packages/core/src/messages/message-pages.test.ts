import { describe, expect, it } from "vitest";
import { prependThreadHistoryPage } from "./message-pages.js";

type Message = { id: string; seq?: number };

const range = (from: number, to: number): Message[] =>
  Array.from({ length: to - from + 1 }, (_, index) => ({
    id: `m${from + index}`,
    seq: from + index,
  }));
const page = (from: number, to: number) => ({
  threadId: "thread",
  messages: range(from, to),
  olderCursor: from > 0 ? from : null,
});
const ids = (messages: readonly Message[]) => messages.map((message) => message.id);
const latest = () => ({ ...page(200, 299), cursor: 7 });

describe("prependThreadHistoryPage", () => {
  it("puts an older page before the loaded messages and moves the older cursor", () => {
    const next = prependThreadHistoryPage(latest(), page(100, 199));

    expect(ids(next!.messages)).toEqual(ids(range(100, 299)));
    expect(next!.olderCursor).toBe(100);
    expect(next!.cursor).toBe(7);
  });

  it("ignores a page for another thread, or when nothing older is left", () => {
    const loaded = latest();
    expect(prependThreadHistoryPage(loaded, { ...page(100, 199), threadId: "other" })).toBe(loaded);
    const complete = { ...loaded, olderCursor: null };
    expect(prependThreadHistoryPage(complete, page(100, 199))).toBe(complete);
    expect(prependThreadHistoryPage(null, page(100, 199))).toBeNull();
  });
});
