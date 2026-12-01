import { DEFAULT_COMPUTER_SCREEN } from "@stewie/core";
import type { ComputerProviderDefinition } from "../../../computers/computer-provider-descriptor.js";

export const fakeComputer: ComputerProviderDefinition = {
  capabilities: {
    terminal: true,
    inPlaceUpdate: true,
    screen: DEFAULT_COMPUTER_SCREEN,
    serverHomeMount: "never",
    storedHomeIsBackup: false,
  },
  async create() {
    const { FakeSandboxProvider } = await import("./fake-sandbox.js");
    return new FakeSandboxProvider();
  },
};
