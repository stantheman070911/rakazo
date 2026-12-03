# Storage and encryption

Decide where files and bot homes live, how content is encrypted at rest, and how large uploads
may be.

## Data directory

`DATA_DIR` (`/data` in the Compose files, `./data` in a source checkout) holds uploaded and
generated files, bot homes and caches. The API and worker must share it and it must persist:

| Path                        | What it holds                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `homes/`, `home-revisions/` | Bot computer homes and their revision markers. Docker computers mount `DATA_DIR/homes` from the host. |
| `staging/`                  | Scratch for saves, removed at startup. It needs free space for the largest home you want saved.       |
| `mcp-packages/`             | Packages each process installs on first use; set `MCP_PACKAGES_DIR` to put them elsewhere.            |
| `artifacts/`                | Uploaded and generated files, and pictures shown on pages.                                            |
| `pi-sessions/`              | Only with `PI_SESSION_RECORDING=true`. Each process keeps its own files, so leave it off or share it. |

## Content encryption

Stewie encrypts chat messages, thread events, compacted history summaries, memory documents and
their revisions, and uploaded or generated files before they reach PostgreSQL or `DATA_DIR`.
Names, ids, timestamps and other metadata stay readable. Credentials are always encrypted,
whatever this setting says. Details and the threat model are in
[content encryption](./content-encryption.md).

**The key.** Content is encrypted under keys derived from `ENCRYPTION_KEY` (and
`ENCRYPTION_MASTER_KEYS`, if set). Without them, a backup of the database and `DATA_DIR` cannot
be read, by you or by anyone else. `install-images.sh` says so once, when it generates the key:

```text
Back up ENCRYPTION_KEY from /path/to/stewie/.env. Encrypted content cannot be recovered without it.
```

It never prints the key. Store a copy somewhere other than the server and its backups.

**The switch.** `CONTENT_ENCRYPTION=on|off` in `.env`:

| Install                                                                     | Unset means |
| --------------------------------------------------------------------------- | ----------- |
| Compose files and published images                                          | `on`        |
| Source checkout with `NODE_ENV=development` or `STEWIE_ALLOW_DEV_SECRETS=1` | `off`       |

With `off`, new content and files are stored readable, so you can query your own database
directly and a lost key cannot lose them. Content encrypted earlier still reads with the key, so
switching off never makes data unreadable. To convert it too, run `content-encryption decrypt`.
Any other value stops the API and worker at startup.

To switch on later, set `CONTENT_ENCRYPTION=on`, restart, then encrypt what was stored while
it was off. From the published-images folder (other stacks use their own Compose file):

```bash
docker compose -f docker-compose.images.yml exec api pnpm --filter @stewie/api content-encryption migrate
docker compose -f docker-compose.images.yml exec api pnpm --filter @stewie/api content-encryption status
```

Search works in both modes and while rows are mixed.

**Reading your data.** `content-encryption export` writes decrypted threads, messages, memory
documents and revisions as JSON lines. It reads the whole database by default; narrow it with
`--space <id>`, `--thread <id>` or `--bot <id>`. It only reads.

```bash
docker compose -f docker-compose.images.yml exec -T api \
  pnpm -s --filter @stewie/api content-encryption export --bot <bot id> > stewie-export.jsonl
```

The export is plaintext: store it like the database itself. Files are not included; use
`content-encryption decrypt` to make them readable on disk.

New credentials use versioned AES-GCM with per-record salt and row-bound AAD. Legacy ciphertext stays readable.

## Saving computer homes

A save streams files through `DATA_DIR/staging` on the data volume,
so memory use does not grow with file or home size. A computer with more than 5 GiB (the
default; see below) or a million files, or more than the volume has free, is not saved and keeps
running unsaved. A system note in each bot’s thread asks you to remove large or unneeded files.
The worker also logs `computer.sleep_deferred` with reason `too_large` or `too_many_files`. Saves
leave out rebuildable caches, dependencies (`node_modules` and `.venv`), build output (`.next`
and `.turbo`), logs and core dump files. These files stay on the running computer but are absent
on a fresh restore.
Docker computers put tool caches under `/tmp/stewie-cache`, outside the saved home.
Staging left by a killed process is removed at startup and by the worker within minutes.

`WORKSPACE_SAVE_MAX_GB` sets the size limit in GiB. It defaults to `5` and accepts a positive
number up to `100`, such as `20` or `0.5`; `0`, negative, non-numeric and larger values stop the
API and worker at start. 100 GiB is the most a saved home can be restored from. The file limit
stays one million. Set it in `.env` for both the API and the worker, then restart them. The
volume's free space still applies, so keep the data volume larger than the limit.

## Upload size

`MAX_UPLOAD_SIZE_MB` sets the per-file chat attachment and computer file transfer limit
in MiB (1 MiB = 1,048,576 bytes). It defaults to `10` and must be a positive integer.
Set it in `.env` and restart the API, worker, and Docker supervisor (when used). The web app uses
the limit advertised by the server. If a reverse proxy limits request bodies, allow
room for base64 encoding (about 4/3 of the file size) and the JSON envelope.

Files sent in direct messages from chat apps download in the background, up to
`MAX_UPLOAD_SIZE_MB`, with retries. The sender is told when a file can't be received.

`MAX_ATTACHMENTS_PER_MESSAGE` sets the chat attachment count per message. It defaults
to `10` and accepts integers from `1` to `100`. Set the same value for the API and
worker, then restart both. The web app uses the server's advertised count. Chat bridges
retain their platform limits, and model image budgets still apply.
