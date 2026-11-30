# Agent verification

Rakazo separates deterministic execution regressions from real-model task quality.
A scripted response can prove that a tool call executes correctly; only a real
model can demonstrate that it chooses a useful action for a natural request.

| Layer                   | Real components                                            | Stand-ins                             | Command                     |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------- | --------------------------- |
| Existing fast tests     | Product functions and contracts                            | Scripted agent, services, sandbox     | `pnpm test`                 |
| Pi protocol regressions | Pi agent loop, HTTP/SSE parsing, tool dispatch             | Loopback model endpoint, tool effects | `pnpm test:pi`              |
| Pi product journey      | API, saved model connection, Postgres, executor, Pi        | Model endpoint, sandbox, connectors   | `pnpm test:integration`     |
| Computer replay         | Pi, browser tool handlers, page state                      | Model endpoint, browser and sandbox   | `pnpm test`                 |
| Docker computer replay  | Pi, supervisor, Chromium, page helper, downloads and files | Model endpoint, local fixture website | `pnpm test:computer-replay` |
| Vision acceptance       | Product API, Pi, real vision model, Boat or E2B desktop    | Fixture website                       | `pnpm test:computer`        |

Default and PR tests never require paid inference. Docker topology, browser
replay and hosted sandboxes require an explicit local command.
Missing live credentials mean **not run**, not a passing model evaluation.

## Paused turn continuity

Human waits release the agent loop and worker compute. Before an approval,
`ask_user`, `request_takeover`, or `request_secret` pause, the executor stores
one versioned transcript in an internal external-effect row. It uses the same
space content keys and encryption setting as messages, never client events or
the run's choice/takeover marker column. Run and space deletion cascade the row;
terminal completion, failure, cancellation and expiration clear it.

The next attempt restores the original system prompt and the last provider
prefix, appending the paused call and its result under its original call ID.
Approved calls pass through the executor's canonical argument, resource and
idempotency checks before another model request. Answers and takeover outcomes
complete the pending interaction; protected input still stays in the secret
entry path. Restored outside content taints the attempt. Changing models removes
prior thinking, and aborted assistant tails are discarded.

Restored messages pass through the normal newest-first whole-result allowance,
monotonic shortening, stale page/screenshot pruning and context budget. Even the
`current` diagnostic strategy uses bounded retrieval when restoring a turn.
Prefix reuse is conditional on fitting the current model limits and retaining
the same tool definitions. Main tool batches execute sequentially so a pause
captures completed preceding calls. Checkpoints cover human waits; recovering
an interrupted attempt is a separate concern.

The offline pause tests use the real executor and Pi with a loopback model
emulator and in-memory storage/provider fixtures. They assert original call IDs,
earlier marker results, exact approved arguments, one execution, and no second
card. Separate tests verify encryption, lease fencing, terminal cleanup,
serialization, model changes and context bounds without a database server.

## Deterministic Pi tests

`packages/testkit/src/model-emulator.ts` serves a loopback OpenAI-compatible
stream through Rakazo's existing generic connection. It does not replace Pi.
Each step validates the actual request before streaming a response, and tests
must assert that all expected steps were consumed without unexpected requests.
The next request must contain the tool result from real execution.

Coverage includes fragmented tool arguments, tool failures, rejected model
requests, interrupted streams, cancellation of a quiet stream, and concurrent
connections. The Postgres journey also verifies the persisted run, message and
file through the product boundary.

## Computer replay

The synthetic contacts-export scenario navigates a fixture page, observes the
computer, uses fresh element references to open an export dialog and download a
CSV, then reads the artifact. Independent checks require the exact CSV and one
export. Invalid or stale clicks and cancellation cannot create the artifact.

The emulator models page state; it does not advance just because another tool
was called. The Docker lane executes the same scenario against real Chromium
and the production supervisor/page-browser helper. It checks a real screenshot
and browser-created file. The generic compatible model fixture is text-only;
Pi's image-omission behavior is checked explicitly. Vision interpretation is
covered by the separate real-model acceptance test.

```bash
pnpm sandbox:build
pnpm test:computer-replay
# Or use an already built image:
pnpm test:computer-replay --image=rakazo/computer:local
# If Docker has exhausted its automatic address pools, choose an unused subnet:
pnpm test:computer-replay --subnet=<unused-private-cidr>
```

Docker replay does not open Electron windows, use model credentials, or attach
to an existing browser. It owns and cleans up its test resources. It exercises
the runtime and computer boundary; it does not claim UI, approval, or database
executor coverage.

The suite includes authored failure scenarios and a contacts-export recording
captured with Luna through OpenRouter against real Docker Chromium. Replay uses
the HTTP model emulator with real Pi and resolves fresh page references. Tests
cover cancellation, a transient download failure, workspace restoration, and
an interrupted model stream after export without duplicating the export.
Separate Postgres integration tests verify that computer actions wait for
approval, execute the approved payload once, and have no effects after denial.

To capture another successful run manually:

```bash
# Requires OPENROUTER_API_KEY; incurs inference usage, with a local Docker sandbox.
pnpm test:computer-replay --image=rakazo/computer:local \
  --live --record=new-fixture.json
```

The recorder accepts only this synthetic contacts scenario. Its closed
vocabulary retains action names, known button labels and success/error outcomes;
it excludes model prose, raw responses, URLs, credentials, IDs, element refs and
screenshots. A new fixture is written only after both live execution and an
immediate offline replay produce the exact CSV and exactly one export. Failed
attempts print only the sanitized decisions and do not publish a fixture.

This records semantic browser actions, not coordinate or vision decisions.
Boat currently lacks the page-browser capability used here, so this capture uses
local Docker. Boat remains the default for the separate screenshot/coordinate
acceptance journey. One successful captured run demonstrates replay coverage;
it does not measure the live model's reliability.

## Live computer acceptance

Run a vision-capable model through OpenRouter against a real Boat desktop:

```bash
COMPUTER_E2E_MODEL=openai/gpt-5.6-luna pnpm test:computer
# Run the same checks against E2B when provider-specific verification is needed:
COMPUTER_E2E_MODEL=openai/gpt-5.6-luna pnpm test:computer --sandbox e2b
```

Boat is the default regardless of the application's sandbox setting. This opt-in
test requires `OPENROUTER_API_KEY` and the selected sandbox's credential
(`BOAT_API_KEY` or `E2B_API_KEY`) and incurs inference and sandbox usage.
It checks visual observation, a real browser click,
terminal access and exact file contents. It then destroys the sandbox outside
the app and calls `computer/recover`, requiring a new sandbox with the saved
file restored. `computer/boot` returns the stored running state and does not
request recovery from an externally deleted sandbox.

Both providers run the same assertions. This journey does not cover multiple screens, or PTY sessions, which Boat does
not support. Provider conformance tests remain separate. Live runs retain error logs to diagnose provider failures.
