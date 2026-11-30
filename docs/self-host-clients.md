# Apps and clients

Reach your server from other devices, and control client updates and what the web app may load.

## Reaching the server on your network

In the Compose stack's `.env`, set `RAKAZO_WEB_BIND=0.0.0.0` (or the host's LAN IP),
and set `WEB_ORIGIN`, `BETTER_AUTH_URL` and `API_URL` to `http://<LAN-IP>:5173`.
Replace `<LAN-IP>` with the server's LAN IP. This publishes only the web port; the API
and other ports stay on loopback. For published images, if you changed `RAKAZO_WEB_PORT`,
use that port instead of `5173` in the origins, firewall rule and address below.
The source-build stack uses port `5173`.

Recreate the services with `docker compose up -d`, using the same Compose file and env-file
options as your install. Allow TCP port 5173 only from your LAN subnet in the host firewall,
then open `http://<LAN-IP>:5173` in a browser on that network.

This exposes plain-HTTP sign-in to everyone on the local network. Tailscale or an HTTPS
reverse proxy is the safer option.

## Reaching the server over Tailscale

Tailscale can put the published-images or Compose stack behind HTTPS with a certificate browsers
trust, without opening any port. Only devices on your tailnet can reach it. Turn on MagicDNS and
HTTPS certificates for your tailnet in the Tailscale admin console, create an auth key, and add
to `.env` (or the Docker panel's environment variables):

```bash
COMPOSE_PROFILES=tailscale
TAILSCALE_AUTH_KEY=tskey-auth-...
TAILSCALE_HOSTNAME=rakazo
WEB_ORIGIN=https://rakazo.<tailnet>.ts.net
BETTER_AUTH_URL=https://rakazo.<tailnet>.ts.net
API_URL=https://rakazo.<tailnet>.ts.net
RAKAZO_HOST=rakazo.<tailnet>.ts.net
```

`<tailnet>` is your tailnet's DNS name (for example `tail1234`), and the first label is
`TAILSCALE_HOSTNAME`. If you already use a profile, list both:
`COMPOSE_PROFILES=updater,tailscale`. If `RAKAZO_HOST` is already another name, add the tailnet name
to `RAKAZO_ALLOWED_HOSTS` instead. Recreate the services with `docker compose up -d`, using the same
Compose file and env-file options as your install. The `tailscale` service joins your tailnet as
its own device and serves the web app there; leave `RAKAZO_WEB_BIND` at `127.0.0.1`. The first
HTTPS request can take a few seconds while the certificate is issued.

On another device, turn on Tailscale and open your `WEB_ORIGIN`.

If Tailscale already runs on the host, `tailscale serve --bg 5173` does the same without the
profile; use the host's name (`<machine>.<tailnet>.ts.net`) in the settings above, and your
`RAKAZO_WEB_PORT` instead of `5173` if you changed it.

To terminate TLS in your own reverse proxy instead, `tailscale cert <machine>.<tailnet>.ts.net`
writes a certificate and key for that name. If browsers also use another
address for the same install, list it in
[`RAKAZO_EXTRA_AUTH_ORIGINS`](./self-host-configuration.md#reaching-rakazo-from-a-second-address).

## Client updates

Every web build is named by the UTC time it was built (`YYYYMMDDHHMMSS`). The web app sends its
build on each `/rpc` request in `x-rakazo-client-build` (`web/20261022093015`), and the API answers
with the web build in its own image in `x-rakazo-build`. An open tab that sees a newer build reloads
at a safe moment: while hidden, on its next navigation, or after a few idle minutes with nothing
typed.

To retire old clients immediately, set `RAKAZO_MIN_CLIENT_BUILD` on the API, for example
`web=20261022093015`, and restart it. Older clients get HTTP 426 `CLIENT_UPDATE_REQUIRED`, and the
web app reloads. Read the current build from the `x-rakazo-build` header of any `/rpc` response. Requests that name
no build, such as webhooks and API tools, are never refused. A malformed value stops the API from
starting rather than being ignored.

## Content-Security-Policy

The web server sends a strict Content-Security-Policy: scripts and connections are limited to the
app's own origin. When a CDN in front of the app injects a script, such as an analytics beacon, the
browser blocks it until you add its origins. `RAKAZO_CSP_SCRIPT_SRC` extends `script-src` and
`RAKAZO_CSP_CONNECT_SRC` extends `connect-src`. Each takes space-separated `https://` origins, with
an optional port and leading `*.` wildcard (`https://*.example.com`). Keywords such as
`'unsafe-inline'`, bare schemes, `*`, `http://` origins and paths are rejected, and the web server
refuses to start until the value is fixed. Restart the web service after changing either one.

For example, Cloudflare Web Analytics loads its script from one host and reports to another:

```bash
RAKAZO_CSP_SCRIPT_SRC=https://static.cloudflareinsights.com
RAKAZO_CSP_CONNECT_SRC=https://cloudflareinsights.com
```

Add only origins you trust: a script these settings allow runs with the signed-in user's access.

Browsers report what the policy blocks to `/api/csp-report`. The API writes one `csp.violation`
warning per violation, with the directive, the blocked origin and the page path, so search your logs
for it to find the origins to add.

## Colors and fonts

`RAKAZO_THEME` points the web service at a JSON file that overrides the web app's colors and fonts.
Leave it unset to keep the default look.

```json
{
  "dark": { "background": "#1A1714", "sidebar": "#14110F", "primary": "#E8B26A" },
  "light": { "background": "#FBF7F0", "primary": "#8A4B12" },
  "radius": "6px",
  "fonts": {
    "sans": "Onest, system-ui, sans-serif",
    "mono": "ui-monospace, monospace",
    "files": [{ "family": "Onest", "file": "fonts/Onest.woff2", "weight": "100 900" }]
  }
}
```

`dark` and `light` take any of the color names in
[`packages/ui-tokens/src/index.ts`](../packages/ui-tokens/src/index.ts) (`ColorTokens` and
`WebColorTokens`) with a hex value; anything you leave out keeps its default. `sans` and `mono` are
font-family lists. `radius` is the base corner size in `px` or `rem` (default `0.75rem`); smaller
and larger corners scale from it. A font that isn't installed on every device needs its file listed under `files`
(`.woff2`, `.woff`, `.ttf` or `.otf`, relative to the theme file); the web service serves it from
your own domain. The web service re-reads the file on each page load, so a reload shows your edits.
Font files must sit inside the theme's folder. A file it can't use is skipped with a
`web.instance_theme_ignored` warning naming the problem.

With Docker Compose, mount the folder into the web service:

```yaml
# docker-compose.override.yml
services:
  web:
    volumes:
      - ./theme:/theme:ro
```

```bash
RAKAZO_THEME=/theme/theme.json
```

`install-images.sh` layers that override file automatically. Where you run Compose yourself, as in
[Production deployment](./self-host-production.md), add `-f docker-compose.override.yml` after the
base file, or the web service won't find the theme and serves the default look.

## Menu links

`RAKAZO_NAV_LINKS` adds items to the account menu that open a page from the same domain inside the
web app, such as an internal tool your reverse proxy serves next to Rakazo. Set it on the API:

```bash
RAKAZO_NAV_LINKS='[{"id":"clients","label":"Clients","path":"/ext/clients/"}]'
```

Each `id` is lowercase letters, digits and dashes, and becomes `/app/x/<id>`. `path` must start with a
single `/` and must not be under `/app`, `/api`, `/rpc`, `/novnc` or `/health`. Route it before the
catch-all in your proxy, for example `handle /ext/* { reverse_proxy office:8080 }` in
`Caddyfile.prod`. A malformed value stops the API from starting.

Pages open sandboxed with an opaque origin, so they cannot read Rakazo's pages or act with the
signed-in user's session; that also blocks their own cookies and storage. Add `"trusted": true` to a
link only for a service you control: a trusted page runs with the signed-in user's access, like a
script allowed by `RAKAZO_CSP_SCRIPT_SRC`. The page must allow framing by the app
(`frame-ancestors 'self'`).
