---
# Token names and roles. Values live in code; this file never copies them.
sources:
  colors: packages/ui-tokens/src/index.ts # webDarkTokens / webLightTokens
  colors-css: packages/ui-tokens/src/tokens.css # generated, do not edit
  tailwind-theme: packages/ui-web/src/styles.css # type scale, radius, color utilities
  sizes: packages/ui-tokens/src/layout.ts # control heights, read through packages/ui-web/src/lib/control-size.ts
  icons: packages/ui-tokens/src/icons.ts
  components: packages/ui-web/src/components/ui
default-theme: dark
surfaces: [background, sidebar, dialog, card] # bottom to top in dark mode
ink: [foreground, muted-foreground, faint-foreground]
status: [destructive, success, warning]
identity: botColors # the only hues in app chrome
type-scale: [caption, label, body-sm, body, body-lg, heading3, heading2, heading1, display]
control-sizes: [xs, sm, default, lg, xl]
radius: [sm, md, lg, xl, 2xl] # all derived from --radius
---

# Stewie design

Read this before changing UI. Code is the source of truth for values; fix this file when they disagree.

## Principles

1. **Calm.** Fewest elements that do the job. Progressive disclosure over persistent explanation.
2. **Monochrome.** Primary is ink. Colour means status (destructive, success, warning) or a bot's identity, nothing else.
3. **Tokens, not values.** Every colour is a semantic token. No hex values, no `[var(--…)]` classes, no height classes on controls.

## Colour and surfaces

`packages/ui-tokens/src/index.ts` defines every palette; `pnpm --filter @stewie/ui-tokens generate` renders `tokens.css`, and `styles.css` exposes each token as a Tailwind colour (`bg-card`, `text-muted-foreground`). Opacity modifiers (`bg-input/50`) are fine. `pageKitPalette` is for bot-built pages only, never app chrome.

Dark is the default (`:root`); light applies under `[data-theme="light"]`, and `dark:` matches `[data-theme="dark"]`.

Surfaces are opaque; text, borders, hover and selection are ink at an opacity.

| Token                        | Role                                       |
| ---------------------------- | ------------------------------------------ |
| `background`                 | The page                                   |
| `sidebar`                    | App navigation                             |
| `dialog`                     | Modal panels                               |
| `card`                       | Raised blocks                              |
| `popover`                    | Menus, popovers, command palette           |
| `muted`                      | Tracks, wells, tab lists, quiet containers |
| `glass-fill`, `glass-stroke` | Floating controls over scrolling content   |

**The lightness order flips between themes**, so check both before picking a fill:

|       | Darkest → lightest                                                 |
| ----- | ------------------------------------------------------------------ |
| Dark  | `background` = `sidebar` → `dialog` → `card` = `muted` = `popover` |
| Light | `card` = `muted` → `sidebar` → `background` = `dialog` = `popover` |

A selected item in a muted track therefore needs a dark override: `aria-pressed:bg-background aria-pressed:shadow-sm dark:aria-pressed:bg-input/50`.

| State                               | Token                                                      |
| ----------------------------------- | ---------------------------------------------------------- |
| Hover, menu highlight, open trigger | `accent`                                                   |
| Focus                               | `focus-visible:ring-3 focus-visible:ring-ring/50`          |
| Disabled                            | `opacity-50`, or `primary-disabled` for the primary button |
| Invalid                             | `destructive` border and ring                              |

Ink runs `foreground` → `muted-foreground` → `faint-foreground`. Links use `link`; unread and working states use `unread` and `status-working`.

## Typography

System font. Use `font-medium` for emphasis and titles, `font-semibold` sparingly. Tailwind's default sizes are removed; use the scale:

| Utility         | Size / line | Use                                         |
| --------------- | ----------- | ------------------------------------------- |
| `text-caption`  | 11 / 16     | Timestamps, tiny meta                       |
| `text-label`    | 12 / 16     | Field labels, quiet group labels            |
| `text-body-sm`  | 13 / 18     | Dense controls, segmented items, table meta |
| `text-body`     | 14 / 20     | Default UI text                             |
| `text-body-lg`  | 15 / 22     | Section titles, `xl` buttons                |
| `text-heading3` | 17 / 24     | Settings section headings                   |
| `text-heading2` | 22 / 28     | Dialog and page titles                      |
| `text-heading1` | 26 / 32     | Rare top-level headings                     |
| `text-display`  | 32 / 40     | Onboarding and empty-state heroes           |

Name sections with `SectionHeading`, never a hand-styled `h3`.

## Layout

Tailwind's 4px scale, no custom spacing. Controls `gap-1.5 px-2.5`; settings rows `px-4 py-3`, groups `space-y-8`; dialogs `p-6`. Settings content uses `SETTINGS_CONTENT_WIDTH` (`max-w-2xl`). Forms use `FieldGroup`, `Field` and `FieldLabel`, never hand-spaced labels.

**One text edge.** Text on a page starts on one vertical line and trailing controls end on one line: rows inside a bordered group or muted card set the edge with their padding, headings above a group are inset to it (`SettingsGroup` does this), and `Input`, `Textarea` and select triggers share one text inset.

## Radius, elevation, motion

Radii derive from `--radius`: `rounded-lg` for controls and menu items, `rounded-xl` for cards, settings groups and default dialogs, `rounded-2xl` for large dialogs, `rounded-full` for avatars, floating buttons and chips, never action buttons.

Separate with surface order and `border-border` first, shadow second: `shadow-sm` lifts a selected track item, `ring-1 ring-foreground/10` outlines dialogs, `overlay` dims behind modals.

Motion is short and functional: `duration-100` for dialogs, `duration-150` for hover and colour, `duration-200` for panels and disclosures, easing out on enter. AI moments (loading, shimmer, success) reuse `apps/web/src/components/ai/`.

## Icons

Lucide, `size-4`, `strokeWidth={1.75}` in navigation, mirrored for RTL with `rtl:rotate-180`. Icon-only controls need an accessible name and usually an `IconTooltip`, and use `size="icon"` in rows so their hit area matches neighbouring controls. A button has at most one icon, at the start.

## Components

Use shadcn/ui (`base-nova`) on Base UI in `packages/ui-web/src/components/ui`, added only from the official registry with `pnpm exec shadcn add <component>`. Reuse them before building anything by hand.

`Button`, `Input`, `InputGroup`, `SelectTrigger` and `OptionSelect` take height only from `size`: `xs` 24, `sm` 28, `default` 32, `lg` 36, `xl` 48 (squares `icon-xs` to `icon-lg`).

| Button variant          | Use                                                           |
| ----------------------- | ------------------------------------------------------------- |
| `default`               | The one primary action in a view                              |
| `secondary`             | Row and header actions; the usual choice                      |
| `outline`               | Rare: a secondary action that needs an edge on a busy surface |
| `ghost`                 | Toolbars and icon-only actions                                |
| `text`, `link`          | Inline action that reads as text; navigation inside copy      |
| `destructive-secondary` | Remove, delete, leave, disconnect: neutral, red on hover      |
| `destructive`           | The confirming button of a destructive confirmation           |
| `floating`              | Glass pill over scrolling content                             |

Destructive actions stay neutral until reached for: a labelled one uses `destructive-secondary` with an icon that says what happens (`Trash2`, `LogOut`, `Unplug`), an icon-only one is `ghost` with a red hover, and red at rest is only for the confirmation step. Put them in menus or at the bottom of an edit form, not on every row.

| Need                                      | Use                               | Not                |
| ----------------------------------------- | --------------------------------- | ------------------ |
| One of a fixed list                       | `OptionSelect`                    | Native `<select>`  |
| One of 2–4 short options, all visible     | Segmented `ToggleGroup`           | Radio group        |
| Views of the same content                 | `Tabs`                            | Segmented control  |
| On or off, applies at once                | `Switch`                          | Checkbox           |
| Agree or select in a form                 | `Checkbox`                        | Switch             |
| Confirm a destructive action              | `AlertDialog` (`ConfirmDialog`)   | `Dialog`           |
| Transient result                          | `toast` (sonner)                  | Inline banner      |
| Status that stays until something changes | `Notice`, beside what it is about | Bare coloured text |
| Nothing here yet                          | `Empty`                           | Custom text block  |

- **Segmented control:** `ToggleGroup variant="segmented"`; add only layout classes. Use `size="sm"` beside small controls.
- **Dialog:** sizes `default` (`max-w-sm`), `md` 600px, `lg`, `xl`, `2xl`. Every dialog has a `DialogTitle`; add a `DialogDescription` only when the title doesn't say what happens.
- **Settings:** `SettingsGroup` and `SettingsRow` from `apps/web/src/components/settings/SettingsRows.tsx`. Prefer label-left, control-right rows; selects in rows are `w-56`; a list with an add action gets a `SectionHeading` with a `secondary` `Plus` button, inset to the text edge.
- **Bot identity:** bots carry the only hue, from `botColors`, through the avatar components in `packages/ui-web/src`. Never tint other UI with a bot colour.

## Copy

Every visible word is UI. Start by asking what can be removed; no text that repeats the interface. Use sentence case, plain words, and no em dashes (`no-em-dash-copy`). A picker carries a label or sits beside what it chooses for, and no raw id reaches the screen. Empty states say what goes there and offer the one action that adds it; errors say what happened and what to do. Strings go through Lingui.

## Checking a UI change

Look at it in both themes, run [ux-declutter](.agents/skills/ux-declutter/SKILL.md) on a real screenshot, then `pnpm lint` and `pnpm checks`.
