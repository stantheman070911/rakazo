import type { Bot, BotSection } from "@rakazo/contracts";
import { chatSnoozed, groupBotsForSidebar } from "@rakazo/core";
import { bestEffort } from "@rakazo/logging/best-effort";
import type { Dispatch, SetStateAction } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { hasOpenDialog } from "../../lib/platform/has-open-dialog";
import type { Panel } from "./right-panel-state";
import { cycleBotId, useShellShortcuts } from "./shell-shortcuts";

/**
 * What each shell shortcut does, and the state the shortcuts open: the shortcut list, the side
 * panel for the open chat, and the composer's focus.
 */
export function useShellShortcutActions({
  groupId,
  active,
  bots,
  botSections,
  snoozeNow,
  selectBot,
  setCommandPaletteOpen,
  setCreateMenuOpen,
  panel,
  setPanel,
  computerOpen,
  isMobileSidebar,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  sidebarCollapsed,
  setSidebarCollapsed,
  modelShortcuts,
  refreshThread,
}: {
  groupId: string | undefined;
  active: Bot | undefined;
  bots: Bot[];
  botSections: BotSection[];
  snoozeNow: number;
  selectBot: (id: string) => void;
  setCommandPaletteOpen: Dispatch<SetStateAction<boolean>>;
  setCreateMenuOpen: (open: boolean) => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
  computerOpen: boolean;
  isMobileSidebar: boolean;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: Dispatch<SetStateAction<boolean>>;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  modelShortcuts: {
    open: boolean;
    run: (shortcut: "model-picker" | "thinking-level") => boolean;
  };
  refreshThread: (botId: string) => Promise<unknown>;
}) {
  const inGroup = Boolean(groupId);
  const chatPanelOpen = inGroup
    ? panel === "group-settings"
    : panel === "routines" || panel === "pages" || panel === "settings" || panel === "routine";
  const cycleBots = useMemo(
    () =>
      groupBotsForSidebar(
        bots.filter((bot) => !chatSnoozed(bot, snoozeNow)),
        botSections,
      ).flatMap((group) => group.bots),
    [bots, botSections, snoozeNow],
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const quoteShortcutRef = useRef<(() => boolean) | null>(null);
  const registerQuoteShortcut = useCallback((handler: (() => boolean) | null) => {
    quoteShortcutRef.current = handler;
  }, []);
  const focusComposer = useCallback(() => {
    const composer = document.querySelector<HTMLTextAreaElement>(
      'textarea[name="chat-message"]:not(:disabled)',
    );
    composer?.focus();
    return Boolean(composer);
  }, []);
  function toggleChatPanel() {
    if (chatPanelOpen) setPanel(null);
    else if (inGroup) setPanel("group-settings");
    else if (active) {
      setPanel("settings");
      // Refresh run/computer so Take control isn't stuck on a stale busyBotName.
      void bestEffort("refresh thread for chat panel", refreshThread(active.id));
    } else return false;
    return true;
  }
  useShellShortcuts({
    run: (shortcut) => {
      switch (shortcut.type) {
        case "command-menu":
          setCommandPaletteOpen((open) => !open);
          return true;
        case "new":
          setCreateMenuOpen(true);
          return true;
        case "shortcuts":
          setShortcutsOpen((open) => !open);
          return true;
      }
      // The full-screen computer covers the sidebar and takes the keyboard.
      if (computerOpen) return false;
      if (shortcut.type === "toggle-sidebar") {
        if (isMobileSidebar) setMobileSidebarOpen((open) => !open);
        else setSidebarCollapsed(!sidebarCollapsed);
        return true;
      }
      // The open model list is a dialog too, but its own chords still close it or step its thinking.
      if (
        (shortcut.type === "model-picker" || shortcut.type === "thinking-level") &&
        modelShortcuts.open
      ) {
        return modelShortcuts.run(shortcut.type);
      }
      if (hasOpenDialog(document, true)) return false;
      switch (shortcut.type) {
        case "chat-panel":
          // A form in the side panel (a new group, an import) keeps its unsaved input.
          if (panel && !chatPanelOpen) return false;
          return toggleChatPanel();
        case "focus-composer":
          return focusComposer();
        case "model-picker":
        case "thinking-level":
          return modelShortcuts.run(shortcut.type);
        case "quote-selection":
          if (mobileSidebarOpen || (isMobileSidebar && panel)) return false;
          return quoteShortcutRef.current?.() ?? false;
      }
      const nextBotId = cycleBotId(cycleBots, active?.id, shortcut.type === "next-bot" ? 1 : -1);
      if (!nextBotId) return false;
      selectBot(nextBotId);
      return true;
    },
    onTyping: () => {
      if (computerOpen || hasOpenDialog(document, true)) return;
      focusComposer();
    },
  });
  return {
    chatPanelOpen,
    toggleChatPanel,
    focusComposer,
    registerQuoteShortcut,
    shortcutsOpen,
    setShortcutsOpen,
  };
}
