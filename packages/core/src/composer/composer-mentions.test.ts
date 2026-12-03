import { describe, expect, it } from "vitest";
import {
  buildComposerMentionOptions,
  filterComposerMentionTargets,
  mentionChipKey,
  partitionComposerMentions,
  resolveComposerSendPlan,
  routineScheduleSubtitle,
  stripMentionKinds,
  stripMentionToken,
  toThreadMentionPayload,
} from "./composer-mentions.js";
import { mentionedGroupBotIds } from "./group-mentions.js";

describe("buildComposerMentionOptions", () => {
  it("lists bots groups routines and everyone", () => {
    const options = buildComposerMentionOptions({
      query: "",
      includeEveryone: true,
      bots: [{ id: "b1", name: "Chief", color: "#111" }],
      groups: [{ id: "g1", name: "Planning" }],
      routines: [
        { id: "r1", name: "Daily digest", crons: ["0 9 * * 1-5"], botId: "b1", botName: "Chief" },
      ],
    });
    expect(options.map((option) => option.kind)).toEqual(["everyone", "bot", "group", "routine"]);
    expect(options.find((option) => option.kind === "bot")?.subtitle).toBe("Bot");
    expect(options.find((option) => option.kind === "routine")?.subtitle).toMatch(/Weekdays/i);
  });

  it("disambiguates same-name routines with bot name", () => {
    const options = buildComposerMentionOptions({
      query: "daily",
      bots: [],
      groups: [],
      routines: [
        { id: "r1", name: "Daily", crons: ["0 9 * * *"], botId: "b1", botName: "Chief" },
        { id: "r2", name: "Daily", crons: ["0 10 * * *"], botId: "b2", botName: "Writer" },
      ],
    });
    expect(options).toHaveLength(2);
    expect(options[0]?.subtitle).toContain("Chief");
    expect(options[1]?.subtitle).toContain("Writer");
    expect(mentionChipKey(options[0]!)).toBe("routine:r1");
    expect(mentionChipKey(options[1]!)).toBe("routine:r2");
  });

  it("skips the current group", () => {
    const options = buildComposerMentionOptions({
      query: "",
      currentGroupId: "g1",
      bots: [],
      groups: [
        { id: "g1", name: "Here" },
        { id: "g2", name: "Elsewhere" },
      ],
      routines: [],
    });
    expect(options.map((option) => option.id)).toEqual(["g2"]);
  });

  it("filters by query before applying limit so later kinds stay reachable", () => {
    const bots = Array.from({ length: 40 }, (_, index) => ({
      id: `b${index}`,
      name: `Bot${index}`,
    }));
    const options = buildComposerMentionOptions({
      query: "daily",
      bots,
      groups: [],
      routines: [
        { id: "r1", name: "Daily digest", crons: ["0 9 * * *"], botId: "b0", botName: "Bot0" },
      ],
      limit: 10,
    });
    expect(options.map((option) => option.name)).toEqual(["Daily digest"]);
  });

  it("returns the full catalog when limit is omitted", () => {
    const bots = Array.from({ length: 80 }, (_, index) => ({
      id: `b${index}`,
      name: `Bot${index}`,
    }));
    const options = buildComposerMentionOptions({
      query: "",
      bots,
      groups: [],
      routines: [
        { id: "r1", name: "Daily digest", crons: ["0 9 * * *"], botId: "b0", botName: "Bot0" },
      ],
    });
    expect(options).toHaveLength(81);
    expect(options.at(-1)?.name).toBe("Daily digest");
  });
});

describe("resolveComposerSendPlan", () => {
  it("opens a chip-only @Group from a 1:1 without sending", () => {
    const plan = resolveComposerSendPlan({
      text: "@Planning",
      mentions: [{ kind: "group", id: "g1", name: "Planning" }],
      hasAttachments: false,
    });
    expect(plan.isNoOp).toBe(false);
    expect(plan.shouldSend).toBe(false);
    expect(plan.shouldOpenGroup).toBe(true);
    expect(plan.rerouteGroupId).toBe("g1");
    expect(plan.trimmed).toBe("");
  });

  it("sends leftover text into the mentioned group", () => {
    const plan = resolveComposerSendPlan({
      text: "@Planning follow up",
      mentions: [{ kind: "group", id: "g1", name: "Planning" }],
      hasAttachments: false,
    });
    expect(plan.shouldSend).toBe(true);
    expect(plan.shouldOpenGroup).toBe(true);
    expect(plan.trimmed).toBe("follow up");
  });

  it("runs routines then opens the group when both chips have no text", () => {
    const plan = resolveComposerSendPlan({
      text: "@Planning @Digest",
      mentions: [
        { kind: "group", id: "g1", name: "Planning" },
        { kind: "routine", id: "r1", name: "Digest" },
      ],
      hasAttachments: false,
    });
    expect(plan.shouldRunRoutines).toBe(true);
    expect(plan.routineIds).toEqual(["r1"]);
    expect(plan.shouldOpenGroup).toBe(true);
    expect(plan.shouldSend).toBe(false);
    expect(plan.isNoOp).toBe(false);
  });

  it("opens another group from inside a group thread", () => {
    const plan = resolveComposerSendPlan({
      text: "@Other",
      mentions: [{ kind: "group", id: "g2", name: "Other" }],
      hasAttachments: false,
    });
    expect(plan.shouldOpenGroup).toBe(true);
    expect(plan.rerouteGroupId).toBe("g2");
    expect(plan.shouldSend).toBe(false);
    expect(plan.isNoOp).toBe(false);
  });
});

describe("partition and payload", () => {
  it("partitions typed mentions", () => {
    const parts = partitionComposerMentions([
      { kind: "bot", id: "b1", name: "Chief" },
      { kind: "group", id: "g1", name: "Planning" },
      { kind: "routine", id: "r1", name: "Digest" },
      { kind: "everyone", id: "everyone", name: "everyone" },
    ]);
    expect(parts.bots).toHaveLength(1);
    expect(parts.groups).toHaveLength(1);
    expect(parts.routines).toHaveLength(1);
    expect(parts.everyone).toBe(true);
  });

  it("maps mentions to thread payload", () => {
    expect(
      toThreadMentionPayload([
        { kind: "bot", id: "b1", name: "Chief" },
        { kind: "group", id: "g1", name: "Planning" },
        { kind: "everyone", id: "everyone", name: "everyone" },
      ]),
    ).toEqual([
      { kind: "bot", id: "b1" },
      { kind: "group", id: "g1" },
    ]);
  });
});

describe("strip mentions", () => {
  it("preserves code indentation and double spaces when stripping a typed mention", () => {
    const code = 'if ready:\n    print("a  b")';
    expect(stripMentionToken(`Run @Planning this:\n${code}`, "Planning")).toBe(
      `Run this:\n${code}`,
    );
  });

  it("preserves formatting in the send plan when removing an exact group range", () => {
    const code = 'if ready:\n    print("a  b")';
    const text = `Run @Planning this:\n${code}`;
    const plan = resolveComposerSendPlan({
      text,
      mentions: [{ kind: "group", id: "g1", name: "Planning", ranges: [{ start: 4, end: 13 }] }],
      hasAttachments: false,
    });
    expect(plan.trimmed).toBe(`Run this:\n${code}`);
  });

  it("does not rewrite whitespace when a legacy mention does not match", () => {
    expect(stripMentionToken("one  two\n\tthree", "Planning")).toBe("one  two\n\tthree");
  });

  it("strips selected mention kinds from prompt text", () => {
    expect(
      stripMentionKinds(
        "@Planning @Chief check this",
        [
          { kind: "group", name: "Planning" },
          { kind: "bot", name: "Chief" },
        ],
        ["group"],
      ),
    ).toBe("@Chief check this");
  });

  it("strips multi-word mention tokens", () => {
    expect(stripMentionToken("Ask @Draft team please", "Draft team")).toBe("Ask please");
  });

  it("preserves newlines when stripping mention tokens", () => {
    expect(stripMentionToken("@Planning\n\nline two", "Planning")).toBe("line two");
    expect(stripMentionToken("one\n@Planning\ntwo", "Planning")).toBe("one\n\ntwo");
  });

  it("formats routine subtitles", () => {
    expect(routineScheduleSubtitle(["0 9 * * 1-5"])).toMatch(/Weekdays/i);
    expect(routineScheduleSubtitle(["0 9 * * 1-5"], "Chief")).toContain("Chief");
  });
});

it("searches the readable fallback when a mention name is opaque", () => {
  expect(
    buildComposerMentionOptions({
      query: "bot",
      bots: [{ id: "bot-1", name: "__TestTok1__" }],
      groups: [],
      routines: [],
    }),
  ).toEqual([{ kind: "bot", id: "bot-1", name: "Bot", subtitle: "Bot", color: undefined }]);
});

describe("filterComposerMentionTargets", () => {
  const everyone = {
    kind: "everyone",
    name: "everyone",
    aliases: ["everyone", "all", "所有人"],
  } as const;
  const targets = [
    everyone,
    { kind: "bot", name: "Research Bot" },
    { kind: "bot", name: "Chef" },
    { kind: "bot", name: "Robot Arm" },
    { kind: "bot", name: "Zoë Rivera" },
  ] as const;
  const names = (query: string) => filterComposerMentionTargets(targets, query).map((t) => t.name);

  it("keeps the given order for an empty query", () => {
    expect(names("  ")).toEqual(targets.map((target) => target.name));
  });

  it("ranks a word that starts a name word above one inside it, ties in given order", () => {
    expect(names("bo")).toEqual(["Research Bot", "Robot Arm"]);
    expect(names("ro")).toEqual(["Robot Arm"]);
  });

  it("requires every word and ignores accents and case", () => {
    expect(names("research bo")).toEqual(["Research Bot"]);
    expect(names("zoe")).toEqual(["Zoë Rivera"]);
    expect(names("chef bot")).toEqual([]);
  });

  it("answers to all, 所有人 and everyone for the everyone row only", () => {
    expect(names("al")).toEqual(["everyone"]);
    expect(names("every")).toEqual(["everyone"]);
    expect(names("所有")).toEqual(["everyone"]);
  });

  it("leaves all to a group member named All, as routing does, but not to a bot outside it", () => {
    const everyoneIn = (memberNames: string[]) =>
      buildComposerMentionOptions({
        query: "",
        includeEveryone: true,
        groupMemberNames: memberNames,
        bots: [{ id: "bot-all", name: "All" }],
        groups: [],
        routines: [],
      });
    const pick = (memberNames: string[], query: string) =>
      filterComposerMentionTargets(everyoneIn(memberNames), query).map((t) => t.kind);
    expect(pick(["All", "Chef"], "al")).toEqual(["bot"]);
    expect(pick(["All", "Chef"], "every")).toEqual(["everyone"]);
    // The bot named All is not in this group, so "all" still names everyone here.
    expect(pick(["Chef"], "al")).toEqual(["everyone", "bot"]);
    for (const members of [["All", "Chef"], ["Chef"]]) {
      const routed = mentionedGroupBotIds({
        text: "@all",
        members: members.map((name) => ({ id: name, name })),
      });
      expect(routed).toEqual(members.includes("All") ? ["All"] : members);
    }
  });
});
