# Direct Link: AI Slaves 3D World <-> Freebuff

Live route from the hosted game to Thomas's real Freebuff chats. No assistant in the loop, no PC bridge, no userscript.

- **Site:** <https://ai-slaves-direct-link-hzaryq-preview.freebuff.site> (Freebuff Site `993d33ec-b68c-4c1a-bf83-a5cf715eea27`, preview environment, published)
- **Backend:** Cloudflare Worker (`site/worker.js`) + D1 (`DB`), deployed by Freebuff Sites. Static control page in `site/public/index.html`.
- **Secrets:** the Freebuff token goes into D1 (`kv` table) and is never sent back to any browser. The browser gets a separate random office key.

## What Thomas does (one step)

1. Open the site link on the PC or phone: <https://ai-slaves-direct-link-hzaryq-preview.freebuff.site>.
2. Press **Connect Freebuff**, then open **Open Freebuff sign-in on your phone**, sign in to Freebuff and approve.
3. The page picks up the sign-in within 2 seconds, shows the **Office key**, the live chat list, and Whip / Promote test buttons.

Then turn the game on (one URL, saved in the browser after the first open):

```
https://thomas-paulson.github.io/ai-slaves-3d-world/?direct=https://ai-slaves-direct-link-hzaryq-preview.freebuff.site&directkey=OFFICE_KEY
```

The key is also stored on the game origin in `localStorage` as `directOfficeKey` (URL as `directOfficeUrl`), so later visits need no query string. `?demo=1` still forces the demo office.

On the control page, the same string is shown as `Office endpoint: .../api/office?key=OFFICE_KEY`.

## How it works

| Piece | What it does |
| --- | --- |
| `site/worker.js` | Freebuff Site Worker. Starts the official Freebuff CLI device sign-in, polls it, stores the token in D1, reads `/api/v1/cloud/history/projects` + `/chats`, sends `whip`, `promote`, `message` through `/api/v1/cloud/sends`. |
| `site/public/index.html` | Control page: Connect, show office key, live chat list (PC/Cloud, status), Whip / Promote buttons. |
| `game/game-direct.patch` | Small diff for the live game source (`src/bridge.js`, `src/main.js` on the main chat's branch `freebuff/8af9e08c5f9481efc91e3436`, commit `8cf367b`). |
| `test/worker.mock.test.mjs` | 24 checks of the real Worker against an in-memory D1 and a mocked Freebuff. |

### Game patch (smallest change that gives live reads and real actions)

- `src/bridge.js`
  - Adds `DIRECT_URL`, `DIRECT_KEY`, `DIRECT_MODE` from `?direct=` / `?directkey=` (or `window.BUFFY_DIRECT_URL` / `window.BUFFY_DIRECT_KEY`), remembered in `localStorage`.
  - `fetchLiveFeed()` calls `${DIRECT_URL}/api/office` with `x-office-key` when direct mode is on, and returns the same shape as the static feed.
  - New `sendAction({ action, chatId, preset, text, model, effort })` posts to `/api/action`. `sendNote()` uses it for `message` in direct mode.
- `src/main.js`
  - Polls every **8 seconds** in direct mode (30 seconds for the static feed).
  - Hitting a worker with the **whip** sends a real angry message (`action: "whip"`), max one per chat every 6 seconds.
  - A **PROMOTED** stamp sends a real follow-up on the **powerful** preset (DeepSeek V4.1 Flash, effort `max`) with `action: "promote"`.
  - Desk-panel notes go straight to Freebuff in direct mode; feedback text says "Sent to Freebuff."
  - Demo/test chat ids are never sent.

Apply it in the game repo:

```
git apply direct-link/game/game-direct.patch
```

The patch was generated against `8cf367b` (the source the live page is built from). It applies cleanly with `patch -p1 --dry-run` and both files pass `node --check`.

## HTTP API (site)

All private routes need `x-office-key: <Office key>` (or `?key=`).

| Route | Purpose |
| --- | --- |
| `GET /api/health` | `{ ok, service, hasDb }` |
| `POST /api/auth/start` | Get a Freebuff login link: `{ ok, sessionId, pollSecret, loginUrl, expiresAt }` |
| `GET /api/auth/status?sessionId=&secret=` | `pending` or `done` + `officeKey` + `user {id,name,email}`. Never returns the token. |
| `GET /api/me` | Connected user, office key, connected time. |
| `GET /api/office` | Live chat list in the game's projects/chats shape. Add `debug=1` for key samples. Falls back to the last snapshot on Freebuff failure. |
| `POST /api/action` | `{ action: "whip" | "promote" | "message", chatId, preset?, text?, model?, effort?, projectId? }` |
| `GET /api/debug` | Last 10 actions, last error, token check (`/api/v1/me` status), recent login sessions. No token. |
| `POST /api/disconnect` | Delete the saved token, user and office key from D1. |

Presets: `whip` defaults to `balanced`; `promote` defaults to `powerful` -> `model: deepseek/deepseek-v4-flash`, `effort: max`.

Office status map: `queued`/`running` -> `working`; waiting flags or `attention` -> `waiting`; `completed` -> `done`; `failed` -> `failed`; `cancelled` -> `idle`. `local: true` (PC) comes from `deviceExecution` / `deviceId` on the project or chat.

## Verified against the live site

- `GET /api/health` -> 200, `hasDb: true`.
- `GET /` -> 200 HTML.
- `POST /api/auth/start` -> 200 with a real `https://freebuff.com/login?auth_code=...` link (`expiresInMs` 3600000).
- `GET /api/auth/status` (not yet approved) -> `{ ok: true, status: "pending" }` (Freebuff status endpoint answers 401 until approval).
- Wrong poll secret -> 404. Bad office key -> 401. No sign-in yet -> 409 `not_connected`.
- `node direct-link/test/worker.mock.test.mjs` -> 24 checks pass.
- The patched game bridge was also run in direct mode against a mocked site (fetch live feed, whip, promote, message, failures) and passed; that harness is not part of this folder.

## Not yet verified (needs Thomas's sign-in approval)

See `FINDINGS.md`. In short: the real chat-list fields and the real `/api/cloud/sends` acceptance were built from Freebuff's own web/CLI code and are mock-tested only, because this chat has no Freebuff token. After Thomas approves:

1. `GET https://ai-slaves-direct-link-hzaryq-preview.freebuff.site/api/debug?key=OFFICE_KEY` should show `tokenCheck.ok: true`, `hasToken: true`.
2. `GET .../api/office?key=OFFICE_KEY&debug=1` shows the real chats and `sample` keys; adjust `worker.js` field names if Freebuff returns different ones.
3. Use the control page's Whip / Promote buttons once and check `/api/debug` last action result.
