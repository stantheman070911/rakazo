import { useEventListener } from "../../lib/use-event-listener";

export type ShellShortcut = {
  type:
    | "new"
    | "command-menu"
    | "toggle-sidebar"
    | "next-bot"
    | "previous-bot"
    | "chat-panel"
    | "shortcuts"
    | "focus-composer"
    | "quote-selection"
    | "model-picker"
    | "thinking-level";
};

/** Apple keyboards use Cmd alone for the newer chords, since Ctrl+B and Ctrl+F move the caret there. */
export type ShortcutHost = { apple: boolean };

export function isApplePlatform() {
  if (typeof navigator === "undefined") return false;
  // platform is deprecated but still the most reliable Apple check in browsers.
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/** Cmd on Apple keyboards and Ctrl elsewhere, held without the other. */
export function primaryModifier(event: Pick<KeyboardEvent, "metaKey" | "ctrlKey">, apple: boolean) {
  return apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/**
 * Browsers keep the plain chord for their address bar, so the page answers Shift instead. It does
 * not consume the key on its own: the shell only takes it while a transcript selection is armed.
 */
const QUOTE_CHORD = { key: "L", shift: true };

/** A Cmd/Ctrl chord's keys as the platform writes them. */
export function chordKeys(host: Pick<ShortcutHost, "apple">, key: string, shift = false) {
  return [host.apple ? "⌘" : "Ctrl", ...(shift ? [host.apple ? "⇧" : "Shift"] : []), key];
}

/** A chord's keys as one label, the way Apple writes them run together and others join with +. */
export function chordLabel(host: Pick<ShortcutHost, "apple">, keys: readonly string[]) {
  return keys.join(host.apple ? "" : "+");
}

export function quoteShortcutKeys(host: ShortcutHost) {
  return chordKeys(host, QUOTE_CHORD.key, QUOTE_CHORD.shift);
}

export function isQuoteShortcut(event: KeyboardEvent, host: ShortcutHost) {
  if (!primaryModifier(event, host.apple) || event.altKey || event.repeat) return false;
  return event.key.toUpperCase() === QUOTE_CHORD.key && event.shiftKey === QUOTE_CHORD.shift;
}

/** The chord `isQuoteShortcut` answers, written the way the pill shows it. */
export function quoteShortcutLabel(host: ShortcutHost) {
  return chordLabel(host, quoteShortcutKeys(host));
}

export function isComposingKey(event: KeyboardEvent) {
  // The legacy IME key code also covers composition-boundary keydowns.
  return event.isComposing || event.keyCode === 229;
}

/**
 * The shell shortcut a key press asks for. Next and previous bot are Cmd/Ctrl-Shift-ArrowDown/Up,
 * since the browser owns Ctrl-Tab; arrows rather than brackets because Safari claims Cmd-Shift-]
 * and Cmd-Shift-[ for its own tabs, and not while typing, where they select.
 */
export function shellShortcut(event: KeyboardEvent, host: ShortcutHost): ShellShortcut | null {
  if (event.repeat || !event.key || isComposingKey(event)) return null;
  const key = event.key.toLowerCase();
  if (key === "l" && isQuoteShortcut(event, host)) {
    return { type: "quote-selection" };
  }
  if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
    if (key === "k") return { type: "command-menu" };
    if (key === "n") return { type: "new" };
  }
  const primary = primaryModifier(event, host.apple);
  // Some layouts need Shift for the slash, so Shift does not matter here.
  if (primary && !event.altKey && event.key === "/") return { type: "shortcuts" };
  if (primary && !event.altKey && !event.shiftKey) {
    if (key === "b") return { type: "toggle-sidebar" };
    if (key === "i") return { type: "focus-composer" };
  }
  if (primary && event.shiftKey && !event.altKey) {
    if (key === "m") return { type: "model-picker" };
    if (key === "e") return { type: "thinking-level" };
    // The code, because Shift turns the comma into another character on most layouts.
    if (event.code === "Comma") return { type: "chat-panel" };
  }
  if (event.key === "Tab" && event.ctrlKey && !event.metaKey && !event.altKey) {
    return { type: event.shiftKey ? "previous-bot" : "next-bot" };
  }
  if (
    (event.metaKey || event.ctrlKey) &&
    event.shiftKey &&
    !event.altKey &&
    (event.key === "ArrowDown" || event.key === "ArrowUp") &&
    !isEditableTarget(event.target)
  ) {
    return { type: event.key === "ArrowDown" ? "next-bot" : "previous-bot" };
  }
  return null;
}

/** A printable key pressed outside any text field, which belongs in the composer. */
export function startsTyping(event: KeyboardEvent) {
  return (
    event.key?.length === 1 &&
    event.key !== " " &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !isComposingKey(event) &&
    !isEditableTarget(event.target)
  );
}

/** The next id in roster order, wrapping at both ends. */
export function cycleBotId(
  bots: readonly { id: string }[],
  activeId: string | undefined,
  step: 1 | -1,
) {
  if (bots.length === 0) return undefined;
  const index = activeId === undefined ? -1 : bots.findIndex((bot) => bot.id === activeId);
  const next =
    index === -1 ? (step === 1 ? 0 : bots.length - 1) : (index + step + bots.length) % bots.length;
  return bots[next]?.id;
}

/**
 * Every shell-wide shortcut from the keyboard. `run` answers whether the shortcut applied, so one
 * that does not keeps the key's default.
 */
export function useShellShortcuts({
  run,
  onTyping,
}: {
  run: (shortcut: ShellShortcut) => boolean;
  onTyping: () => void;
}) {
  useEventListener(window, "keydown", (event) => {
    if (event.defaultPrevented) return;
    const host: ShortcutHost = { apple: isApplePlatform() };
    const shortcut = shellShortcut(event, host);
    if (shortcut) {
      if (run(shortcut)) event.preventDefault();
    } else if (startsTyping(event)) {
      onTyping();
    }
  });
}
