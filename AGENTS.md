# AGENTS.md

Stewie is the Lean Core fork of Rakazo: `apps/api`, `apps/worker`, `apps/web` (plus `apps/cli`) on Postgres, with shared packages and Docker computers. The mobile and desktop apps are gone; their leftovers and the vendor adapters slated for removal are listed in `STATUS.md`—do not extend them. `ARCHITECTURE.md` maps the code.

## Core Philosophy
Every line of code, dependency, and abstraction must earn its place. Apply first-principles thinking to every change: *Does this actually need to exist?*

- **Optimize for less unnecessary code**, not just fewer lines of code.
- **Delete rather than accumulate.** Removing code beats adding wrappers or new layers.
- **Reject speculative engineering.** Never design for hypothetical future requirements.
- **No aesthetic refactoring.** Every change must yield a measurable improvement in simplicity, correctness, maintainability, or reliability.

## Working Method
> "There is nothing so useless as doing efficiently that which should not be done at all."

Follow these steps in order. Do not skip ahead.

1. **Question the existing setup**
   - Trace the relevant behavior to the exact components, files, and lines of code before changing anything.
   - Verify why each part exists using call sites, tests, commit history, and comments. Never assume existing code is necessary just because it is there.
   - Mark anything without a clear purpose as a candidate for step 2.
   - State the actual goal in one sentence before writing any code.
2. **Delete before adding**
   - Check whether the goal is already met; the best change is often no change.
   - Do not add code, files, dependencies, config, or abstractions the task does not require.
   - Within scope, prefer removing dead code, unused paths, and redundant checks over adding new ones.
   - Never delete existing behavior, public APIs, or tests without explicit approval; flag them instead.
3. **Simplify what remains**
   - Simplify only what survived step 2. Make the smallest diff that solves the problem.
   - Match the repo's existing patterns, naming, and structure. Prefer plain code over clever code, and the standard library over new dependencies.
   - Do not refactor unrelated code.
4. **Shorten the feedback loop**
   - Only optimize a process once you know it is correct and needed.
   - Run the narrowest check first (one test, one file, one type check), and widen only after it passes.
   - Reproduce a bug before fixing it, then confirm the fix with the same reproduction.
   - If a step fails repeatedly, stop and reassess the approach instead of retrying blindly.
5. **Automate last**
   - Write scripts, helpers, generators, or CI steps only after the manual process has worked reliably more than once.
   - Do not build tooling or frameworks for one-time tasks. When in doubt, leave it manual.

## Safety
- Treat the repository as public. Never commit secrets, `.env` files, private URLs, personal data, or anything that identifies a person, machine, or account. Review `git status` and the staged diff before every commit, and never force-add ignored files.
- Auth, secrets, sandbox boundaries, host commands, and integrations are security-sensitive. Any new column holding a sealed value (name contains `cipher`) goes in `packages/adapters/src/secrets/secret-holder-columns.json`.
- In `createDb`, wrap Prisma with content encryption, then row-level security, then text sanitization.

## Architecture
- Shared behavior, contracts, API logic, and reusable UI live in packages. The frontend expresses intent and renders state; the backend owns orchestration, authorization, validation, retries, and provider translation.
- The core product needs no hosted vendor. Optional services sit behind a provider-neutral interface in `@stewie/adapter-kit`, stay off until configured, and load through dynamic `import()`. Each provider lives in `packages/adapters/src/providers/<family>/<id>/` and imports no other provider. Outside adapters, never hardcode a vendor name or branch on a provider id; declare capabilities in the provider's descriptor (for computers, `sandboxKindCapabilities(kind)`).
- Configure providers and models through shared connection settings, never provider-specific environment variables.
- Work starts immediately in the process that has it. Graphile Worker is only the durable backup: enqueue a keyed backup job in the same transaction, do the work after commit, then delete or reschedule the job. Use the queue's retries and ordering, never hand-rolled attempt/claim columns or polling loops. Limit only the specific resource that needs it, and make side effects idempotent.
- Clients never poll. They read once and re-read when the server publishes a content-free signal on `notifications.subscribe` after a commit.
- Keep runtimes apart: web-server-only code in `apps/web/server`, Node-only core modules behind `@stewie/core/node/*`. Browser code never imports server code.
- A refusal the caller can act on is a domain error extending `ClientError` from `@stewie/core`; let it propagate to `handleRpcError` in `apps/api/src/rpc-errors.ts`. Never build an `ORPCError` in a `catch`.
- Every migration must work with the previous release's code. Drop a table or column by removing it from the schema and code and adding a migration whose first line is `-- deferred`. Mark code kept only for the previous release with `compat-shim(after vX.Y.Z)`.

## Code & Guardrails
- **Simplicity & scope:** One source of truth, no unused flexibility, and no helpers/wrappers for single-use logic (wait for concrete repetition). Comment only *why*, never *what*. Fix only what was asked; note unrelated tech debt in your final report instead of touching it.
- **No silent workarounds:** Never suppress linter warnings, weaken types (`any`, `@ts-ignore`), or bypass failing tests to make a check pass.
- **Use shared primitives** (enforced by `pnpm checks`):
  - Waits and retries: `retry`, `pollUntil`, `deadlineSignal`, `abortableDelay`, and `parseRetryAfter` from `@stewie/core`.
  - Ignorable failures: `bestEffort` from `@stewie/logging` (`@stewie/logging/best-effort` in web), never a silent `.catch`.
  - Starting a run: `wakeRun`. Long cross-process work: `withLease` from `@stewie/db`.
  - JSON columns: `readJsonColumn(schema, value, location, "reject" | { fallback })`, never a cast. Message blocks: `storedMessageBlocks`, `readMessageBlocks`, and `changeMessageBlocks`.
  - Web timers and listeners: `useTimeout` and `useNow` from `@stewie/chat-ui/hooks`, and `useEventListener`. Web saves: `useSave` from `apps/web/src/lib/query/query.ts`.
- **Imports & structure:** Use top-level `import type`. Keep startup code within the `bundle-size.mjs` budget using dynamic `import()` for heavy or rare code. Group files into topic folders (max 40 code files per folder, max 1,000 lines per source file).
- **Model-facing text:** Lives in `*.prompt.ts` and `*.tool-definition.ts` (see [ARCHITECTURE.md](ARCHITECTURE.md#model-facing-text)). Keep prompt changes general, concise, and cache-prefix stable (nothing per-run in system prompts or tool definitions).
- **Formatting:** Format with Biome (`pnpm format`); never run Prettier.

## UI
- Read `DESIGN.md` first. Use `@stewie/ui-tokens` colors (never hex or `[var(--…)]`), the shadcn/Base UI components in `packages/ui-web` (`SectionHeading`, `OptionSelect`, `FieldGroup` / `Field` / `FieldLabel`), and the `size` prop for control heights.
- Keep copy minimal and reveal advanced options only when relevant, ensuring every control states what it acts on. No raw ids on screen, and no em dashes joining clauses. Review UI changes with `.agents/skills/ux-declutter/SKILL.md`.

## Tests & Checks
- Add a test only for behavior no existing test would catch. Call functions directly instead of mocking modules or starting processes; tests that start processes go in `vitest.processes.json`.
- Use `deferred()` and `flush()` from `@stewie/core/test-async` and `vi.waitFor`, never hand-rolled resolvers or sleep loops. Keep tests offline and deterministic. Prune tests with `.agents/skills/prune-tests/SKILL.md`.
- When a convention can be checked mechanically, add a check under `scripts/checks/`.

## Pull Requests & Before Finishing
- Verify every modified line directly serves the stated one-sentence goal, then run `pnpm checks`, `pnpm lint`, and `pnpm check` before pushing.
- One feature or fix per PR. Titles are one plain sentence with no type prefix.
- Descriptions use `## What`, `## Why`, `## Changes` (decisions, not a file tour), `## Risk` (only when real), and `## Tested`, in plain words and under ~350 words.
- In your final report or PR, explicitly call out anything **Removed** (dead code/paths deleted within scope) and **Flagged / Skipped** (suspicious code, assumptions, or out-of-scope issues left for human review).
- When reviewing, judge against this file and recommend removing code that does not belong rather than adding code to support it.