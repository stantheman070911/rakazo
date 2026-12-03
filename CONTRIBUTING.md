# Contributing

Set up a checkout as the [README](README.md#run-locally) describes, and follow [AGENTS.md](AGENTS.md) while you work.

For a new Git worktree, run `pnpm setup:worktree`. It copies the main checkout's ignored `.env` once, keeps any `.env` the worktree already has, and changes no settings.

## Checks

| Command                 | What it covers                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `pnpm checks`           | Repository conventions in `scripts/checks/`                                                                             |
| `pnpm lint`             | Biome lint and format                                                                                                   |
| `pnpm check`            | TypeScript across all workspaces                                                                                        |
| `pnpm test`             | Unit, property and in-process contract tests, offline with the scripted runtime and fake computer                       |
| `pnpm test:integration` | Postgres suites: product journeys, authorization, run lifecycle, Graphile. Needs Docker                                 |
| `pnpm test:e2e`         | Playwright against the emulated API. Needs Docker                                                                       |
| `pnpm build`            | Production builds. It does not check the startup budget: run `node scripts/checks/bundle-size.mjs` after it, as CI does |

Run `pnpm checks`, `pnpm lint` and `pnpm check` before every push, plus the tests that cover your change.

Test processes (`NODE_ENV=test`) do not load `.env`. `AGENT_RUNTIME=scripted`, `SANDBOX_PROVIDER=fake` and `WAKEUP_DRIVER=memory` are for tests only; the product path is Pi, Docker and Graphile.

## Strings

The UI is English only. Write UI strings with Lingui's `t` or `<Trans>`, then run `pnpm intl:extract` and commit `packages/i18n/locales/en/messages.po`.

## Secrets

Never commit `.env` files or paste keys, tokens or passwords anywhere. Use placeholders such as `your-api-key` in examples, and keep connector credentials out of fixtures, logs and snapshots.

## Pull requests

Target `main` with one focused change. Title and describe it as AGENTS.md says; the PR template has the headings.
