# Stewie CLI

Chat with your [Stewie](https://github.com/stantheman070911/stewie) bots and delegate tasks from a terminal or script.

## Install

Requires Node.js 24 or later.

```sh
npm install --global @stewie/cli
```

## Connect to Stewie

In Stewie, open **Settings → API keys** and create a key. Run `stewie login`
and enter your Stewie server URL and API key when prompted.

```sh
stewie login
stewie bots
```

## Chat and delegate tasks

Use a bot's exact name or the ID shown by `stewie bots`. The examples use a bot
named `Research`.

```sh
stewie chat Research "Summarize this week's release notes"
stewie task create Research "Compare these three vendors and report back"
stewie task get TASK_ID
stewie task wait TASK_ID
stewie task send TASK_ID "Include pricing in the comparison"
```

Replace `TASK_ID` with the ID printed by `stewie task create`. Add `--wait` to
`task create` or `task send` to wait in the same command. Add `--json` to bot,
chat, or task commands for machine-readable output. For scripts, set
`STEWIE_URL` and `STEWIE_API_KEY` to override the saved login.

Run `stewie --help` for command options. See the
[Stewie API documentation](https://github.com/stantheman070911/stewie/blob/main/docs/bot-api.md)
for more on authentication, tasks, and callbacks.
