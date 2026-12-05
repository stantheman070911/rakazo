import { DEFAULT_COMPUTER_SCREEN } from "@stewie/core";
import type { ComputerProviderDefinition } from "../../../computers/computer-provider-descriptor.js";
import { NoneSandboxProvider } from "./none-sandbox.js";

export const noneComputer: ComputerProviderDefinition = {
  capabilities: {
    terminal: false,
    inPlaceUpdate: false,
    screen: DEFAULT_COMPUTER_SCREEN,
    serverHomeMount: "never",
    unavailable: true,
  },
  async create() {
    return new NoneSandboxProvider();
  },
};
