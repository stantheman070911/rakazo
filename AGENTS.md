# AGENTS.md

Rakazo here is the Lean Core fork: `apps/api`, `apps/worker`, `apps/web` (plus `apps/cli`) on Postgres, with shared packages and Docker computers. `apps/mobile`, `apps/desktop`, `apps/exact` and `apps/www` are slated for removal (`AUDIT_REPORT.md`), so do not extend them. The first question for any change is whether it should exist at all. Removing code beats adding it.

## Safety

- Treat the repository as public. Never commit secrets, `.env` files, private URLs, personal data, or anything that identifies a person, machine or account. Review `git status` and the staged diff before every commit, and never force-add ignored files.
- Auth, secrets, sandbox boundaries, host commands and integrations are security-sensitive. A new column holding a sealed value (name contains `cipher`) goes in `packages/adapters/src/secrets/secret-holder-columns.json`.
- In `createDb`, wrap Prisma with content encryption, then row-level security, then text sanitization.

## Architecture

- Shared behavior, contracts, API logic and reusable UI live in packages. The frontend expresses intent and renders state; the backend owns orchestration, authorization, validation, retries and provider translation.
- The core product needs no hosted vendor. Optional services sit behind a provider-neutral interface in `@rakazo/adapter-kit`, stay off until configured, and load through dynamic `import()`. Each provider lives in its own `packages/adapters/src/providers/<family>/<id>/` folder and imports no other provider. Outside adapters, never hardcode a vendor name or branch on a provider id; declare capabilities in the provider's descriptor (for computers, `sandboxKindCapabilities(kind)`).
- Configure providers and models through the shared connection settings, never provider-specific environment variables.
- Work starts immediately in the process that has it. Graphile Worker is only the durable backup: enqueue a keyed backup job in the same transaction, do the work after commit, then delete or reschedule the job. Use the queue's retries and ordering, never hand-rolled attempt or claim columns or polling loops. Limit only the specific resource that needs it, and make side effects idempotent.
- Clients never poll. They read once and re-read when the server publishes a content-free signal on `notifications.subscribe` after a commit.
- Keep runtimes apart: web-server-only code in `apps/web/server`, Node-only core modules behind `@rakazo/core/node/*`. Browser code never imports server code.
- A refusal the caller can act on is a domain error extending `ClientError` from `@rakazo/core`; let it propagate to `handleRpcError` in `apps/api/src/rpc-errors.ts`. Never build an `ORPCError` in a `catch`.
- Every migration must work with the previous release's code. Drop a table or column by removing it from the schema and code and adding a migration whose first line is `-- deferred`. Code kept only for the previous release is marked `compat-shim(after vX.Y.Z)`.

## Code

- Keep it simple: one source of truth, no speculative abstractions, no unused flexibility. Comment only why, never what.
- Use the shared primitives, which `pnpm checks` enforces:
  - Waits and retries: `retry`, `pollUntil`, `deadlineSignal`, `abortableDelay` and `parseRetryAfter` from `@rakazo/core`.
  - Ignorable failures: `bestEffort` from `@rakazo/logging` (`@rakazo/logging/best-effort` in web), never a silent `.catch`.
  - Starting a run: `wakeRun`. Long cross-process work: `withLease` from `@rakazo/db`.
  - JSON columns: `readJsonColumn(schema, value, location, "reject" | { fallback })`, never a cast. Message blocks: `storedMessageBlocks`, `readMessageBlocks` and `changeMessageBlocks`.
  - Web timers and listeners: `useTimeout` and `useNow` from `@rakazo/chat-ui/hooks`, and `useEventListener`. Web saves: `useSave` from `apps/web/src/lib/query/query.ts`.
- Use top-level `import type`. Keep startup code within the `bundle-size.mjs` budget by loading heavy or rare code with dynamic `import()`.
- Folders hold at most 40 code files and source files at most 1,000 lines. Group files into topic folders.
- Model-facing text lives in `*.prompt.ts` and `*.tool-definition.ts` (see `docs/prompts.md`). Prompt changes must be general, concise, and keep the cached prefix stable: nothing per-run in system prompts or tool definitions.
- Format with Biome (`pnpm format`); never run Prettier.

## UI

- Read `DESIGN.md` first. Use `@rakazo/ui-tokens` colors (never hex or `[var(--…)]`), the shadcn/Base UI components in `packages/ui-web` (`SectionHeading`, `OptionSelect`, `FieldGroup` / `Field` / `FieldLabel`), and the `size` prop for control heights.
- Keep copy minimal and reveal advanced options only when relevant, but every control must say what it acts on. No raw ids on screen, and no em dashes joining clauses. Review UI changes with `.agents/skills/ux-declutter/SKILL.md`.
- Update `scripts/feature-map/feature-map.mjs` when a web route, settings section or panel is added or removed.

## Tests and checks

- Add a test only for behavior no existing test would catch. Call functions directly instead of mocking modules or starting processes; tests that start processes go in `vitest.processes.json`. Use `deferred()` and `flush()` from `@rakazo/core/test-async` and `vi.waitFor`, never hand-rolled resolvers or sleep loops. Keep tests offline and deterministic. Prune tests with `.agents/skills/prune-tests/SKILL.md`.
- When a convention can be checked mechanically, add a check under `scripts/checks/`. Run `pnpm checks`, `pnpm lint` and `pnpm check` before pushing.

## Pull requests

- One feature or fix per PR. Titles are one plain sentence with no type prefix.
- Descriptions use `## What`, `## Why`, `## Changes` (decisions, not a file tour), `## Risk` only when real, and `## Tested`, in plain words and under about 350 words.
- When reviewing, judge against this file and recommend removing code that does not belong rather than adding code to support it.
