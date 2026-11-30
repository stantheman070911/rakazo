import { useLingui } from "@lingui/react/macro";
import { Dialog, DialogContent, DialogHeader, DialogTitle, Kbd, KbdGroup } from "@rakazo/ui-web";
import type { ShortcutHost } from "./shell-shortcuts";
import { quoteShortcutKeys } from "./shell-shortcuts";

type Row = { label: string; keys: string[][] };

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
  host,
  dictation,
  modelPicker,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  host: ShortcutHost;
  /** Whether the composer offers the microphone, which Cmd/Ctrl+D starts. */
  dictation: boolean;
  /** Whether the composer shows the model, which Cmd/Ctrl+Shift+M opens and Cmd/Ctrl+Shift+E steps the thinking of. */
  modelPicker: boolean;
}) {
  const { t } = useLingui();
  const mod = host.apple ? "⌘" : "Ctrl";
  const shift = host.apple ? "⇧" : "Shift";
  const rows: (Row | false)[] = [
    { label: t`Command menu`, keys: [[mod, "K"]] },
    { label: t`New`, keys: [[mod, "N"]] },
    { label: t`Toggle sidebar`, keys: [[mod, "B"]] },
    { label: t`Focus message`, keys: [[mod, "I"]] },
    { label: t`Quote selection`, keys: [quoteShortcutKeys(host)] },
    dictation && { label: t`Dictate`, keys: [[mod, "D"]] },
    modelPicker && { label: t`Switch model`, keys: [[mod, shift, "M"]] },
    modelPicker && { label: t`Next thinking level`, keys: [[mod, shift, "E"]] },
    { label: t`Chat details`, keys: [[mod, shift, ","]] },
    {
      label: t`Next or previous bot`,
      keys: [
        [mod, shift, "↓"],
        [mod, shift, "↑"],
      ],
    },
    { label: t`Keyboard shortcuts`, keys: [[mod, "/"]] },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        data-testid="keyboard-shortcuts-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t`Keyboard shortcuts`}</DialogTitle>
        </DialogHeader>
        <dl className="divide-y divide-border">
          {rows
            .filter((row): row is Row => row !== false)
            .map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 py-2 text-body"
              >
                <dt className="text-foreground">{row.label}</dt>
                <dd className="flex shrink-0 items-center gap-2">
                  {row.keys.map((chord) => (
                    <KbdGroup key={chord.join("+")} dir="ltr">
                      {chord.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </KbdGroup>
                  ))}
                </dd>
              </div>
            ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
