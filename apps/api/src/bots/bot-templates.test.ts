import { AgentImportCreateInput } from "@stewie/contracts";
import { expect, it } from "vitest";

it("keeps template import keys out of agent imports", () => {
  const request = {
    files: [{ path: "SOUL.md", content: "Calm." }],
    name: "Imported",
    selection: { instructions: [], memory: [], skills: [] },
  };
  expect(AgentImportCreateInput.safeParse({ ...request, importKey: "import-1234" }).success).toBe(
    true,
  );
  expect(
    AgentImportCreateInput.safeParse({ ...request, importKey: "template:morning-briefing" })
      .success,
  ).toBe(false);
});
