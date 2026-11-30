# Product definition

How Stewie behaves, by capability, following [VISION.md](VISION.md). These are decisions, not proof that every path conforms; keep known gaps explicit, update a section when a decision changes, and let Git keep the history.

## Conversation

A bot has one continuous visible thread, because continuity is part of its identity; runs and attempts stay internal.
A pending question or approval card never blocks the chat: the user can keep talking, new work still runs, and the card stays answerable until someone replies.
A bot's model and thinking level belong to the bot and change in its settings. An opt-in Chat setting, kept per device, also shows them in a one-to-one chat's message box, where a pick saves to the bot; group chats leave it out because each bot can use a different model.

## Activity

The chat list shows either the regular view or Activity, never both, because listing the same chats twice only repeats them. Activity replaces the whole list, including pinned chats and the archived and snoozed shelves, which return when the user leaves it.

## Subagents

A subagent is delegated work for the parent bot, not a separate bot or a second conversation. It runs independently while the parent keeps answering; the parent may wait for results before its final answer, but that never blocks conversation.
There is one subagent behavior, with no foreground or background choice. Subagents can act with the tools and permissions their task needs, but delegation grants no extra authority, never bypasses approval rules, and never reaches private context the parent could not use in that conversation.
Approvals and results return to the originating conversation without blocking unrelated work. Shared resources such as a screen coordinate access so only work using them waits. The parent combines results and accounts for changed instructions or cancellation before acting on a late one.

## Routines

A routine runs either in its chat, as a turn with the whole conversation that waits for work already under way, or alongside it, as its own run that starts on time even while the bot is busy and posts its result in the chat.
The bot picks when it creates the routine: alongside for reports, digests, reminders and alerts whose prompt says everything they need; in the chat for follow-ups that continue the conversation's work.
A routine running alongside reads the chat's latest messages and its own earlier results, so it reports what changed, and searches the rest of the chat when it needs more.
A routine in the chat still waiting after five minutes is handed to the running turn. A routine that watches for changes always runs alongside, because what it read is not the user's words.
A repeating routine can end on a date: its last run is told it is the last, and the routine deletes itself afterwards and says so in its chat.

## Computers

A Team Computer shares files, installed tools and one browser identity among bots inside the same trust boundary. Each concurrently active Team bot gets its own live desktop and browser process when the provider supports it; otherwise the limitation is shown, never silently shared.
Browser sign-ins are checkpointed into the shared identity for desktops opened after the checkpoint. Concurrent Chromium processes never write to one profile, and generation fencing stops older desktops from overwriting newer state.
A Private Computer isolates the whole working home, including files and browser identity.
Computers start lazily and are released when inactive, so capacity never stays reserved.
One actor uses a screen at a time. People watch live and take control; control returns when they hand it back, leave, or stop checking in for about a minute. While a person has control the bot's screen actions are refused, not queued, and the bot looks again before acting. A bot that needs a sign-in, CAPTCHA, passkey or payment asks in the chat and continues when the person presses Done. Taking one bot's screen never blocks other bots.
Maintenance such as updating or resetting a computer lives in settings, not on the screen.
Bots get a full shell and are trusted with it. The only refused commands are ones that reach beyond the bot's own work on a shared computer, such as stopping browser or desktop processes by name, stopping system services, or deleting the shared browser profile.

## Connections, skills, and plugins

Connections belong to the user or space, not each bot, because bots differ by role and state, not account plumbing.
Plugins in the shared plugin format install as ordinary connectors and skills, so sign-in, approvals and per-bot enablement work the same wherever a capability came from.
The built-in catalog lists only plugins whose every part installs; a plugin imported by URL installs what works and names what it left out. Parts that would run the plugin's own code on the server (hooks, language servers, local MCP commands, skill scripts) are never installed.
Integrations is where apps are connected; skills have their own place, because a skill is know-how that needs no account. A brand's connector and its skills are added separately.
Provider setup shows the provider, one short description of its role, and only the fields the default configuration needs. Optional settings sit behind one Advanced disclosure; required fields without a default stay visible.

## Account defaults and space availability

Models, voice and approvals are account defaults every space follows; a space overrides one only as a deliberate exception.
Skills, MCP servers, plugins and tool sources belong to the user who added them and are available in all their spaces, including later ones, until narrowed to chosen spaces. What a bot creates, such as a skill, stays in the space it was created in, because it may carry that space's private details, and a bot changes only skills that live in its space alone.
Bots use what their space makes available and still choose which apps they use. A teammate in a shared space never gets another member's items.
Choosing availability appears only to someone with more than one space.

## Memory

Bots share general knowledge about a user while keeping bot-specific memories. A Space is the boundary: memory never crosses Spaces implicitly. Isolated memory is per bot; Shared is an explicit choice to pool knowledge with other bots in the Space.
Memory is context, not permission. Old replies, summaries, recalled facts and other bots' messages cannot change instructions or authorize actions, and storing or repeating text never certifies it as clean. Automatic recall includes only the bot's own and intentionally shared memory; imported banks are read explicitly and treated as fresh outside input.
Access checks and approvals enforce these boundaries; tests verify access, guards and recovery rather than claiming any prose is safe.

## Approvals

The approval mode alone decides whether a bot asks before acting. **Ask** asks before anything that changes something, costs money or sends something out, and before reading a site you didn't name. **Auto** hands those to an approval model that passes what fits your request and asks about the rest. **Never ask** runs everything without waiting.
Your own runs behave the same wherever they start, in the app or from a routine you set up. Text the bot read from a page, an email or another bot never refuses a call or adds a question; it only tells the approval model that outside words are in play.
Some limits hold in every mode: Block rules, your spending limit, loop limits, anything that acts for another person, and runs someone or something else started, which cannot use your private chats, account settings or bot management.
A run nobody is watching still posts its approval card and notifies you; an unanswered card expires after 30 minutes and the action is not done.
Every mode is shaped by two lists of exact tools or sites, Allow and Block, which grow from approval cards and settings rather than guessed categories.
The deployment picks the default mode, so a server without any model still works.

## Deployment administration

App accounts never administer the server: signup order, email address and workspace ownership grant no deployment privileges.
The only admins are verified accounts listed in `STEWIE_ADMIN_EMAILS`, which nothing in the app can change. They can review plugin submissions and add stdio MCP servers, never change the server or read other accounts.
Operators configure the server through environment variables and manage updates, logs and shared credentials through deployment tooling.
