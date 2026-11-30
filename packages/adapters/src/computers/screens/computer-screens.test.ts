import { describe, expect, it } from "vitest";
import { fakeBoatProvider } from "../../providers/computer/boat/boat-sandbox.test-support.js";
import { FakeSandboxProvider } from "../../providers/computer/fake/fake-sandbox.js";
import {
  ComputerScreenUnavailableError,
  withComputerScreenAvailability,
} from "./computer-screens.js";

const writer = {
  operationId: "1",
  traceId: "1",
  spaceId: "w",
  userId: "u",
  botId: "writer",
  signal: new AbortController().signal,
};
const researcher = { ...writer, botId: "researcher" };

describe("Team Computer parallel screens", () => {
  it("gives fake Team bots distinct observations without ComputerBusyError", async () => {
    const fake = new FakeSandboxProvider();
    expect(fake.describe().capabilities.multiScreen).toBe(true);
    const computer = await fake.provision({ botId: "team-home", homePath: "/tmp/team" }, writer);

    await fake.act(
      computer,
      { actions: [{ kind: "clipboard", text: "writer-desk" }], observe: false },
      writer,
    );
    await fake.act(
      computer,
      { actions: [{ kind: "clipboard", text: "researcher-desk" }], observe: false },
      researcher,
    );

    const [writerScreen, researcherScreen] = await Promise.all([
      fake.observe(computer, writer),
      fake.observe(computer, researcher),
    ]);
    expect(writerScreen.activeWindow?.title).toBe("writer-desk");
    expect(researcherScreen.activeWindow?.title).toBe("researcher-desk");

    const writerView = await fake.connectScreen(computer, { view: "stream" }, writer);
    const researcherView = await fake.connectScreen(computer, { view: "stream" }, researcher);
    expect(new URL(writerView.url ?? "").searchParams.get("screen")).toBe("writer");
    expect(new URL(researcherView.url ?? "").searchParams.get("screen")).toBe("researcher");
    expect(writerView.url).not.toBe(researcherView.url);
    fake.close();

    await fake.writeFile(
      computer,
      { path: "shared/note.txt", content: new TextEncoder().encode("office") },
      writer,
    );
    expect(
      new TextDecoder().decode(await fake.readFile(computer, "shared/note.txt", researcher)),
    ).toBe("office");
  });

  it("turns a graphical refusal into a tool error object", async () => {
    await expect(
      withComputerScreenAvailability(async () => {
        throw new ComputerScreenUnavailableError();
      }),
    ).resolves.toEqual({ error: expect.stringMatching(/temporarily busy/) });
  });

  it.each([
    [4, "All 4 Team Computer screens are in use (SANDBOX_TEAM_SCREEN_LIMIT)"],
    [null, "All Team Computer screens are in use (SANDBOX_TEAM_SCREEN_LIMIT)"],
  ])("tells the bot a team screen limit of %s was reached", async (limit, message) => {
    await expect(
      withComputerScreenAvailability(async () => {
        throw new ComputerScreenUnavailableError(limit);
      }),
    ).resolves.toEqual({ error: message });
  });

  it("lets a failure that only mentions the screen limit through", async () => {
    const failure = new Error("cannot allocate another screen (limit 4): private detail");
    await expect(
      withComputerScreenAvailability(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
  });

  it("lets Team bots use independent Boat screens concurrently", async () => {
    const boat = fakeBoatProvider();
    expect(boat.describe().capabilities.multiScreen).toBe(true);
    const computer = await boat.provision({ botId: "team-home", homePath: "/tmp" }, writer);
    await boat.observe(computer, writer);
    await boat.connectScreen(computer, { view: "stream" }, researcher);
    await expect(boat.observe(computer, writer)).resolves.toMatchObject({
      mimeType: "image/png",
    });
    await expect(boat.observe(computer, researcher)).resolves.toMatchObject({
      mimeType: "image/png",
    });
    await boat.releaseScreen(computer, writer);
    await expect(boat.observe(computer, researcher)).resolves.toMatchObject({
      mimeType: "image/png",
    });
  });
});
