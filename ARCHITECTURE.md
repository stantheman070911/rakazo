# Architecture

Where things live and how a message becomes work. [VISION.md](VISION.md) and [PRODUCT.md](PRODUCT.md) say what Stewie is, [AGENTS.md](AGENTS.md) holds the rules for changing it, and [STATUS.md](STATUS.md) tracks what is still being cut. The code is the source of truth: the paths below are entry points to read, not summaries to trust.

## Processes

| Process             | Code                                                      | Job                                                                                                                                              |
| ------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `web`               | `apps/web/src` (Vite SPA), `apps/web/server`              | The only client. Its server serves the build on port 5173 and proxies `/api`, `/rpc` and computer screens to the API, which is never exposed.    |
| `api`               | `apps/api/src`                                            | Hono, oRPC (`/rpc`) and Better Auth on port 3100. Owns every write and authorization check, starts the runs it makes due, takes webhooks and inbound email. Admin CLIs live in `src/cli`. |
| `worker`            | `apps/worker/src`                                         | Runs Graphile jobs (scheduled routines, maintenance), recovers runs whose process died, and takes runs a stopping API hands over.               |
| `supervisor`        | `infra/sandboxes/supervisor`                              | The only process that talks to Docker. Creates, starts and stops computers from the image in `infra/sandboxes/computer`, and serves screen sessions. |
| `protected-browser` | `infra/sandboxes/protected-browser`                       | Isolated browser for saving organization shared logins.                                                                                          |
| Postgres            | `packages/db/prisma`                                      | All state, the Graphile queue and the realtime signals between processes.                                                                        |

`pnpm dev` (`scripts/dev.mjs`) runs these on the host; `pnpm compose:up` runs `infra/compose/docker-compose.yml`.

## Packages

| Package                            | Holds                                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `contracts`                        | Zod schemas and the oRPC contract (`src/rpc/app-contract.ts`) that the API implements and the web calls.                                                     |
| `core`                             | Domain rules and shared primitives (`retry`, `deadlineSignal`, `ClientError`, ...). Node-only modules sit under `@stewie/core/node/*`.                       |
| `db`                               | Prisma schema and migrations, `createDb` (`src/database/client.ts`: content encryption, then row-level security, then sanitization), leases and queries.     |
| `adapter-kit`                      | Provider-neutral interfaces and the background job types.                                                                                                     |
| `adapters`                         | The runtime: runs, tools, computers, approvals, memory, storage, notifications, and each optional vendor under `src/providers/<family>/<id>/`.                |
| `auth`                             | Better Auth setup, sign-in providers and trusted origins.                                                                                                     |
| `ui-tokens`, `ui-web`, `chat-ui`   | Design tokens, shadcn/Base UI components, chat components and hooks ([DESIGN.md](DESIGN.md)).                                                                 |
| `page-kit`                         | The runtime for pages bots build.                                                                                                                             |
| `i18n`, `logging`                  | The English Lingui catalog; the logger and `bestEffort`.                                                                                                      |
| `testkit`                          | The Postgres and Playwright harness, the model emulator and product journeys.                                                                                |

`scripts/checks/import-boundaries.test.mjs` enforces which code may import which; browser code never imports server code.

## How a message becomes work

1. **Send.** The web calls the threads RPC (`apps/api/src/routes/threads.ts`). `threads/thread-send.ts` checks the send, and `threads/thread-target.ts` saves the message and its run in one transaction.
2. **Start.** After the commit, `wakeRun` (`packages/adapters/src/runs/wakeups/wake-run.ts`) nudges `RunStarter` (`run-wakeup.ts` beside it), which starts the run in the same process. Routines, webhooks and bot-to-bot messages start the same way. The run row is the durable record, so a lost nudge only delays the run until recovery (step 8).
3. **Claim and assemble.** The executor (`runs/executor/executor.ts`) claims the run with a lease and fence, so it runs once however many processes exist. `runs/assembly` builds the instructions, history, memory and tool list.
4. **Turn.** `runs/turn` drives the model through `PiAgentRuntime` (`runtime/pi/pi-runtime.ts`), which runs in the API or worker, never in the computer.
5. **Tools.** Every call passes the gate (`runs/tools/run-tool-gate.ts`), which applies approvals (`packages/adapters/src/approvals`, `packages/core/src/runs/action-approval.ts`). Computer tools reach the container through `SandboxProvider`, implemented by `providers/computer/docker`, which calls the supervisor.
6. **Pause.** Asking the user, an approval card, a takeover or a secret request checkpoints the turn and frees the process; the answer resumes it ([agent verification](docs/agent-verification.md#paused-turn-continuity)).
7. **Tell clients.** After each commit the server publishes a content-free signal; `PostgresRealtimeFanout` carries it between processes and clients subscribed to `notifications.subscribe` (`apps/api/src/routes/account.ts`) re-read.
8. **Recover.** Each worker scans for runs left behind (a dead process, an expired lease, a lost start) at startup and every five seconds ([run execution](docs/run-execution.md)).

## State

- **Postgres** holds everything except files. Content is encrypted per space ([content encryption](docs/content-encryption.md)), and `packages/db/src/database/row-security.ts` keeps each query inside its space. Columns holding sealed values are listed in `packages/adapters/src/secrets/secret-holder-columns.json`.
- **`DATA_DIR`** holds bot homes (each computer's workspace, checkpointed from the container) and artifacts ([computer runtime](docs/computer-runtime.md), [storage](docs/self-host-storage.md)).
- **Memory** is Markdown notes stored in Postgres (`packages/adapters/src/memory`).
- A **space** is the authorization boundary for chats, files, memory, computers and connections.

## Model-facing text

Authored instructions live in `*.prompt.ts` and tool names, descriptions and schemas in `*.tool-definition.ts`, beside their feature; execution and authorization stay outside them, so a model-facing change is easy to spot in a diff. Find them with `git ls-files '*.prompt.ts' '*.tool-definition.ts'`. The main ones:

- `packages/adapters/src/runs/assembly/run-instructions.prompt.ts`: the main turn instructions.
- `packages/adapters/src/tools/builtin.tool-definition.ts`: the built-in tool list, assembled from the `builtin-*.tool-definition.ts` files beside it.
- `packages/adapters/src/runs/assembly/run-replies.prompt.ts` and `continuation.prompt.ts`: reply, silence and continuation guidance.
- `packages/adapters/src/approvals/auto-review.prompt.ts`: the approval judge.
- `packages/adapters/src/runtime/context/history-compaction.prompt.ts`: conversation summaries.
- `packages/adapters/src/tools/builtin-skills.prompt.ts`: the built-in Stewie skill, which links bots to the user guides in `docs/` by URL, so renaming a guide changes the prompt.

`promptSourceVersion` (`packages/core/src/node/prompt-source-version.ts`) hashes every such file into the `runs.promptVersion` fingerprint, so any edit, even to a comment, changes it. Nothing needs a manual version bump, and prose hidden in other files is not tracked. Per-run content (messages, memory, connected tools) never enters the fingerprint, and must never enter the system prompt or tool definitions either, to keep the cached prefix stable.

## Tests

The commands are in [CONTRIBUTING.md](CONTRIBUTING.md#checks). Unit tests use the scripted runtime and the fake computer; the Postgres suites, Playwright and the Pi and computer replays cover the rest ([agent verification](docs/agent-verification.md)).
