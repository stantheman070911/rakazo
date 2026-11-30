# Security

## Reporting a vulnerability

Report privately through this repository's **Security → Report a vulnerability** form, never in a public issue. Include steps to reproduce, the impact, and whether it is already public. If the bug is also in upstream Rakazo, report it there too (security@rakazo.com).

Fixes land on `main`. There is no bug bounty.

Out of scope: third-party models and services, and operator misconfiguration such as exposed secrets, open databases or weak passwords.

## Prompt injection and outbound data

Pages, search results, files, connector data and inbound messages can carry text meant to steer a bot into sending data somewhere. The backend limits where data can go without a person seeing it:

- **Fetching pages.** Without asking, a run may fetch sites named in your message or in the routine that started it, sites approved earlier in the run, sites you chose "Always allow" for, and the exact URLs a `web_search` returned. Sites compare by registrable domain; each tenant of a shared host such as `github.io` is its own site. Any other site goes to Auto Review, which sees only the URL, the bot's description and your own words, or to an approval card when Auto Review is off or does not pass it. Webhook runs have nobody to ask and refuse a site the reviewer did not pass. A routine written after a run read outside content needs your approval to name a site that run was not given.
- **Web search.** Queries go only to the configured search provider, so they are not gated.
- **Connector reads.** After a run takes in outside content, a read on a connector it had not used yet is treated like a write: your approval rules and Auto Review apply. Runs you did not start count as outside content from the start.
- **Link icons.** The server fetches an icon only from a link's registrable domain, so a rendered link cannot leak data through its subdomain or path.

Known gaps:

- **Shell and browser.** A bot computer can reach any public host. `SANDBOX_COMPUTER_EGRESS=restricted` blocks private networks and cloud metadata only ([details](docs/self-host-docker-computers.md#restricted-computer-egress)).
- **Trusted sites.** Once a site is trusted for a run, every URL on it is allowed, including a redirect to another host.
- **Saved state.** Memory, skills and earlier conversation count as yours, even text an earlier run saved there from outside content.
- **Auto Review.** It never reads what the run took in, but injected text can still choose the URL it judges. Turn it off to approve every new site yourself.
