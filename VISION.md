# Vision

Rakazo lets people own AI teammates that persist, use computers, and finish work beyond a single chat, without giving up their choice of models, infrastructure, or where their data lives. It owns one thing: the durable home where each teammate's identity, conversation, memory, routines and computer stay available over time.

## Persistent teammates, not disposable chats

A bot is a continuing identity with one visible conversation and durable working state. It works in the background, stays available to talk while it works, returns with results, and asks for help only when it needs information, judgment, authorization or protected input. Work lands where it belongs rather than as an unsupported claim in chat. Changes that reduce bots to prompt presets or one-off tasks work against the product.

## Ownership includes choice

The whole core runs on infrastructure its operator controls, under an open-source license. No hosted vendor is required for models, computers, memory, voice or integrations; external services stay optional behind provider-neutral contracts. Bot state stays inspectable, exportable, recoverable, and portable across provider failure or replacement.

## One product, shared behavior

Every client exposes the same bots and state through shared contracts. Behavior, orchestration and reusable interface logic live in shared packages; this fork keeps the web client as its surface.

## Computers are durable places

A computer is persistent working state even when its process, container or VM is suspended or replaced. Shared state respects explicit trust boundaries, private state stays available when collaboration would cross them, and taking over a screen gives exclusive control without blocking unrelated work.

## Calm on the surface, rigorous underneath

Chat shows responses, useful progress, results and genuine requests for help, not the tool lifecycle. The interface drops explanatory copy and persistent chrome unless they change a decision. The backend owns orchestration, authorization, validation, retries, recovery and provider translation. Routines stay scheduled prompts, not a visual workflow language. Complexity is acceptable only when it protects a real boundary or makes the experience simpler and more reliable.

## Trust is explicit and verified

Spaces are authorization boundaries: chats, files, memory, computers and integrations never mix across them implicitly. Sharing a bot transfers configuration, never its computer, credentials, files, private memory or history. Consequential actions follow the owner's approval mode and lists, and an automated review that errors or is unsure asks instead of acting. Important effects are verified independently, recovery preserves known-good state, and core tests stay deterministic and offline.

## Scope

Rakazo is not a model provider, a hosted-only service, a general VM manager, a visual workflow builder or a CI system, and it does not isolate data a user deliberately sends to a trusted host or third party. [PRODUCT.md](PRODUCT.md) defines behavior by capability. A change fits when it strengthens persistent useful work, ownership, safe autonomy or calm interaction without weakening a boundary; resist one that adds lock-in, exposes internal machinery as user burden, weakens isolation, or adds capability without a durable place in a bot's work.
