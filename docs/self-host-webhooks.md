# Webhooks on a private network

Many installs run on a private network (a tailnet, a LAN or a VPN), so `API_URL` is not reachable
from the internet. Outside services then cannot deliver to Stewie: bot webhooks, Git events,
messaging apps, phone calls, meeting and calendar events, inbound email relays and billing.

Stewie can publish only those inbound routes at a separate public address, while sign-in, the web
app and the API stay private. It is off unless you turn it on.

## Keep the main hostname private

Every certificate a public authority issues is written to public Certificate Transparency logs,
and scanners watch those logs for new names to probe. Keep the app's own hostname off the internet
and out of those logs, and give the public ingress a meaningless name that tells a scanner nothing.

## How it works

With `INGRESS_PROVIDER` set, the API opens a second port, `3101` (`INGRESS_PORT`), that answers
only inbound deliveries and returns `404` for every other path. The inbound routes are a marked
section of the API's list of routes that answer without a session, and a test fails if a webhook
is added to that list outside the section. An ingress provider then forwards a public address to that port, never
to the app port.

Once a public address is published, the routine editor, a webhook routine's chat row and
`admin.js bot webhook-key` show it, and services Stewie registers callbacks with use it. Without
one, they keep using the app's own address.

Each inbound route still checks its own caller (a bearer key, a signature or a shared secret), as it
does on the app's own address.

## Your own tunnel or port forward

A Cloudflare Tunnel, another tunnel or a port forward on your router forwards
a public HTTPS address to the API's inbound port (`http://api:3101` from a container on the Compose
network), never to the web or app port. Then tell Stewie the address:

```bash
INGRESS_PROVIDER=manual
INGRESS_PUBLIC_URL=https://hooks.example.com
```

A router port forward needs the inbound port on the host. Publish only that port, for example in
`docker-compose.override.yml`:

```yaml
services:
  api:
    ports:
      - "3101:3101"
```

Forward the router to that port alone, never to `3100` or the web port, which serve the whole
app. Use a hostname of its own for the public address, not the app's.

## Check it

`admin.js webhooks check` prints the public address and three lines:

- **Provider**: whether the provider reports the address as published.
- **Webhook route**: whether a webhook for an unknown bot reaches this instance (it answers `401`).
- **Other paths**: whether the public address refuses everything else (it answers `404`).

It exits with status 1 when any of them fails.
