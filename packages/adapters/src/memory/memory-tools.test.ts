import { describe, expect, it } from "vitest";
import { appendMemoryFact, editMemory } from "./memory-tools.js";

describe("appendMemoryFact", () => {
  it("keeps existing memory and adds the fact on its own line", () => {
    expect(appendMemoryFact("Save trip files to Drive.\n", "The client is Combient.")).toBe(
      "Save trip files to Drive.\nThe client is Combient.\n",
    );
  });

  it.each(["Berlin\r\nother\n", "  Berlin  \nother\n", "before\n\tBerlin\t\nafter\n"])(
    "preserves whitespace-tolerant single-line duplicates in %j",
    (existing) => {
      expect(appendMemoryFact(existing, "Berlin")).toBe(existing);
    },
  );

  it.each(["Intro.\n\n", "line  \n", "line  ", "line\r\n", "   "])(
    "preserves existing Markdown whitespace in %j when appending",
    (existing) => {
      const separator = existing.endsWith("\n") ? "" : "\n";
      expect(appendMemoryFact(existing, "new fact")).toBe(`${existing}${separator}new fact\n`);
    },
  );

  it("starts an empty document with the fact", () => {
    expect(appendMemoryFact("", "  durable fact  ")).toBe("durable fact\n");
  });

  it("treats the same fact saved on another day as one it already holds", () => {
    const existing = "Prefers mornings. (saved 2026-03-01)\n";
    expect(appendMemoryFact(existing, "Prefers mornings. (saved 2026-03-09)")).toBe(existing);
  });

  it("adds a fact again when it comes with a new end", () => {
    const existing = "Hold sends. (saved 2026-03-01, ends 2026-03-12)\n";
    const renewed = "Hold sends. (saved 2026-03-09, ends 2026-03-30)";
    expect(appendMemoryFact(existing, renewed)).toBe(`${existing}${renewed}\n`);
  });

  it("leaves memory unchanged for a fact it already holds or an empty fact", () => {
    expect(appendMemoryFact("a\ndurable fact\n", "durable fact")).toBe("a\ndurable fact\n");
    expect(appendMemoryFact("a\n", "   ")).toBe("a\n");
  });
});

describe("multiline memory facts", () => {
  it("recognizes a complete block at the beginning, middle, or end", () => {
    for (const existing of [
      "Office:\nBerlin\n",
      "before\nOffice:\nBerlin\nafter\n",
      "before\nOffice:\nBerlin",
    ]) {
      expect(appendMemoryFact(existing, "Office:\nBerlin")).toBe(existing);
    }
  });

  it.each([
    ["Office:\r\nBerlin\r\n", "Office:\nBerlin"],
    ["Office:\nBerlin\n", "Office:\r\nBerlin"],
    ["before\r\nOffice:\r\nBerlin\r\nafter\r\n", "Office:\nBerlin"],
  ])("matches multiline blocks across newline formats", (existing, fact) => {
    expect(appendMemoryFact(existing, fact)).toBe(existing);
  });

  it("does not match partial lines or nonconsecutive lines", () => {
    for (const existing of [
      "Main Office:\nBerlin\n",
      "Office:\nBerlin Mitte\n",
      "Office:\nother\nBerlin\n",
    ]) {
      expect(appendMemoryFact(existing, "Office:\nBerlin")).toBe(`${existing}Office:\nBerlin\n`);
    }
  });
});

describe("editMemory", () => {
  const memory = "# Memory\n- Lives in London.\n- Prefers short replies.\n";
  const add = (content: string) => ({ action: "add" as const, content });
  const replace = (old_text: string, content: string) => ({
    action: "replace" as const,
    old_text,
    content,
  });
  const remove = (old_text: string) => ({ action: "remove" as const, old_text });

  it("appends an added fact", () => {
    expect(editMemory(memory, [add("Works at Combient.")])).toEqual({
      content: `${memory}Works at Combient.\n`,
    });
  });

  it("replaces the whole entry that holds old_text", () => {
    expect(editMemory(memory, [replace("London", "- Lives in Berlin.")])).toEqual({
      content: "# Memory\n- Lives in Berlin.\n- Prefers short replies.\n",
    });
  });

  it("removes the entry that holds old_text", () => {
    expect(editMemory(memory, [remove("short replies")])).toEqual({
      content: "# Memory\n- Lives in London.\n",
    });
  });

  it("prefers a whole entry over one that only contains old_text", () => {
    const doc = "Lives in London. Moved to Berlin.\nLives in London.\n";
    expect(editMemory(doc, [remove("Lives in London.")])).toEqual({
      content: "Lives in London. Moved to Berlin.\n",
    });
  });

  it("matches old_text that differs only in quotes, dashes or spacing", () => {
    const doc = "- Manager\u2019s name \u2014 Priya   Raman\n- Likes tea\n";
    expect(editMemory(doc, [replace("Manager's name - Priya Raman", "- Manager: Tom")])).toEqual({
      content: "- Manager: Tom\n- Likes tea\n",
    });
  });

  it("matches old_text and saves content copied from the escaped memory in the prompt", () => {
    const doc = "- Alert when load > 3 for <api> & <db>\n- Likes tea\n";
    expect(
      editMemory(doc, [
        replace(
          "load &gt; 3 for &lt;api&gt; &amp; &lt;db&gt;",
          "- Alert when load &gt; 4 for &lt;api&gt;",
        ),
      ]),
    ).toEqual({ content: "- Alert when load > 4 for <api>\n- Likes tea\n" });
  });

  it("refuses old_text found in more than one different entry", () => {
    expect(editMemory(memory, [replace("- ", "x")])).toEqual({
      error: expect.stringContaining("more than one"),
      entries: ["- Lives in London.", "- Prefers short replies."],
    });
  });

  it("changes every copy of a repeated entry", () => {
    expect(editMemory("a\nb\na\n", [replace("a", "c")])).toEqual({ content: "c\nb\n" });
  });

  it("matches a multi-line old_text that differs only in spacing", () => {
    const doc = "- Trip:\n  Lisbon \u2014 May\n- Likes tea\n";
    expect(editMemory(doc, [remove("- Trip:\nLisbon - May")])).toEqual({
      content: "- Likes tea\n",
    });
  });

  it("refuses a replace with no new content", () => {
    expect(editMemory(memory, [replace("London", " ")])).toMatchObject({
      error: expect.stringContaining("Use remove"),
    });
  });

  it("answers a missed old_text with the closest entries by shared words", () => {
    const doc = "- Lives in London.\n- Likes green tea.\n- Dog: Biscuit.\n- Tea at 4pm.\n- Runs.\n";
    expect(editMemory(doc, [remove("Enjoys green tea")])).toEqual({
      error: expect.stringContaining("No entry matches"),
      entries: ["- Likes green tea.", "- Tea at 4pm."],
    });
  });

  it("names an added fact memory already had and leaves memory as it was", () => {
    const saved = "# Memory\n- Lives in London. (saved 2026-03-01)\n";
    expect(editMemory(saved, [add("- Lives in London. (saved 2026-03-09)")])).toEqual({
      content: saved,
      alreadySaved: ["- Lives in London."],
    });
    expect(editMemory(saved, [add("- Lives in London."), add("Works at Combient.")])).toEqual({
      content: `${saved}Works at Combient.\n`,
      alreadySaved: ["- Lives in London."],
    });
    expect(editMemory(saved, [add("- Lives in London."), add("- Lives in London.")])).toEqual({
      content: saved,
      alreadySaved: ["- Lives in London."],
    });
    const multiline = "Office:\nBerlin (saved 2026-03-01)\n";
    expect(editMemory(multiline, [add("Office:\nBerlin (saved 2026-03-01)")])).toEqual({
      content: multiline,
      alreadySaved: ["Office:\nBerlin"],
    });
    expect(editMemory(saved, [add("- Lives in London."), remove("London")])).toEqual({
      content: "# Memory\n",
    });
  });

  it("applies every operation or none", () => {
    const result = editMemory(memory, [add("Works at Combient."), remove("Paris")]);
    expect(result).toMatchObject({
      error: expect.stringMatching(/^Operation 2: .*Nothing was saved/),
    });
  });

  it("checks the cap on the result, so one call can make room and add", () => {
    const full = `${"a".repeat(30)}\n`;
    expect(editMemory(full, [add("b".repeat(10))], 32)).toEqual({
      error: expect.stringContaining("10 bytes over the 32-byte limit"),
      entries: ["a".repeat(30)],
    });
    expect(editMemory(full, [remove("aaa"), add("b".repeat(10))], 32)).toEqual({
      content: `${"b".repeat(10)}\n`,
    });
  });

  it("lets a save that shrinks oversized memory through", () => {
    const oversized = `${"a".repeat(40)}\n${"b".repeat(40)}\n`;
    expect(editMemory(oversized, [remove("bbb")], 32)).toEqual({ content: `${"a".repeat(40)}\n` });
  });
});
