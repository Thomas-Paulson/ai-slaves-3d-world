# Direct Link: AI Slaves 3D World <-> Freebuff

Live route from the hosted 3D office to Thomas's real Freebuff chats. No assistant in the loop, no PC bridge, no userscript.

- **One link:** <https://ai-slaves-direct-link-hzaryq-preview.freebuff.site>
  - `/` = the 3D office game (static files from branch `freebuff/8af9e08c5f9481efc91e3436`, head `3f7981b`, plus its staged office-layout patch — see below).
  - `/control` = the control page: Connect Freebuff, office key, live chat list, Whip / Promote / Demote buttons.
- **Backend:** Cloudflare Worker (`site/worker.js`) + D1 (`DB`), deployed by Freebuff Sites. Static game + control page in `site/public/`.
- **Secrets:** the Freebuff token, user id and the optional Freebuff Web session cookie stay in D1 (`kv` table) and are never sent to a browser, returned by any endpoint or written to `/api/debug`. The browser gets a separate random office key.

## Use it

1. Open `/control` and press **Connect Freebuff** if it is not connected yet. Sign in on the phone and approve. The page shows the **Office key** and the live chat list.
2. Open `/` (the **Open the 3D office** button). On a `.freebuff.site` host the game uses the same origin and reads `localStorage.directOfficeKey` (shared with `/control`), so `/api/office` and `/api/action` go out with `x-office-key`. No query string is needed.
   - `?directkey=OFFICE_KEY` works once on another browser; `?direct=...&directkey=...` still works for GitHub Pages (unchanged); `?demo=1` forces the demo office.
3. In the office:
   - **Whip** (`1`, then click / USE on a worker) sends `action: "whip"` (free preset).
   - **Stamp** (`4`) that lands **PROMOTED** sends `action: "promote", preset: "powerful"` (Fast, max effort). FIRED sends nothing.
   - **Demote button** on the selected worker sends `action: "demote"` (free preset, short "continue on the free model" message). Also on `/control` as **Demote to free**.
   - **Desk panel note** sends `action: "message"` with the note text.
   - Success and failure are shown as a toast from the real Worker answer. Demo/test chat ids are never sent.

## Presets and actions

The worker picks models from the live catalog at runtime.

| Preset / action | Model row | Key | Effort |
| --- | --- | --- | --- |
| `free`, `instant`, `balanced`, `deepseek-v4.1-flash` (Whip, message default) | plain **DeepSeek V4.1 Flash** (not Fast) | `m-8db1ccbba6` (current rotation) | low / row default |
| `powerful` (Promote) | **DeepSeek V4.1 Flash Fast** | `m-096e75164d` | max |
| `demote` (Demote) | same as `free`; action forces `preset: "free"` | `m-8db1ccbba6` | low |

- The free row is picked by display name `DeepSeek V4.1 Flash`, never the row with `Fast` in the name and never `m-096e75164d`. If the catalog has no such row, the action fails at `step: catalog` and does not fall back to Fast.
- The chosen key and display name are returned in the action result and recorded in `/api/debug` (`lastModel` and each action's `model`, `modelName`, `modelRequested`, `fallback`).
- If Freebuff refuses the plain Flash row with `rate_limited` or `model_locked`, the free presets try rows priced 0 Freebucks (Beam 1.0 first) and record `fallback {from, reason, to, price: "0 Freebucks"}` with `modelSelector: "free-zero-price-fallback"`. Never Fast.

## Send path

Reads and sends use the bearer API on `https://www.codebuff.com`:

1. `GET /api/v1/cloud/history/chats/:id` + `/attachment` — `projectId`, workspace `instanceId`, attachment session state.
2. `GET /api/v1/freebuff/models` (`x-freebuff-catalog-protocol: 1`) — live catalog; presets map to rows and the row **handle** goes on the wire.
3. `POST /api/v1/freebuff/session/admission` with `x-freebuff-instance-id`, `x-freebuff-model: <handle>`, `x-freebuff-wallet-spend-limit: session`, catalog headers, and `x-freebuff-acting-user-id: <connected user id>`. The acting-user header is what Freebuff Web uses for its own sends; with it the plain DeepSeek V4.1 Flash admission returns **200 `active`** at 0 Freebucks (without it the same admission is 429 from the Freebucks pool).
### When a Freebuff Web session cookie is stored (preferred)

If D1 has `session_cookie` (set with `POST /api/session/cookie`), the Worker skips admission and `cloud/runs` and sends through Freebuff Web's own gateway, which binds the session claim to the chat:

- `POST https://freebuff.com/api/workspace/cloud/sends`
- Headers: `Cookie: <stored cookie>`, `Origin: https://freebuff.com`, `Referer: https://freebuff.com/`, `x-freebuff-cloud-questions: 1`, `content-type: application/json`.
- Body: `{ gate: true, run: { workspaceId: chatId, projectId?, runId, instanceId: <chat attachment instance>, prompt, model: <catalog handle>, agentMode, injectedAgentsMd: true, effort? } }`.
- The response is stored in the action log and returned, with cookie/auth-like fields stripped. A 401/403 from the gateway returns `needsSignIn: true` with a message to sign in again; `GET /api/session/status` shows whether a cookie is stored and the last gateway status code.

### Without a cookie (old bearer token route)

4. `POST /api/v1/cloud/runs` with `{ workspaceId, projectId, runId, instanceId: <admission session instance>, prompt, model: <handle>, agentMode, effort?, injectAgentsMd: true }` and the catalog/cloud headers.

If step 4 is refused, the Worker releases the session slot it took (`DELETE /api/v1/freebuff/session` with the session instance) so the user's own Freebuff app is not blocked.

## Current live result (2026-12-30)

The Worker passes catalog + session admission for the free plain row, but Freebuff's cloud run API still refuses every finished chat:

- Real Whip on `7afdd129-95ab-43a6-ac39-c25442b754b0` (token route): `ok: false`, `step: "cloud_run"`, `freebuffStatus: 409`, `sessionStatus: "active"`, model `m-8db1ccbba6` "DeepSeek V4.1 Flash", runId `c62cd560-098f-4163-89fd-9261ff0cdf3f`, error `Start a session before running in the cloud.`
- Why: a finished chat has `session: null` and `claimEnded: true` on its attachment. `POST /api/v1/cloud/runs` only accepts an `instanceId` that holds a live session claim bound to **that** chat. Freebuff Web binds a new claim inside its own `/api/workspace/cloud/sends` gateway (Auth.js cookie). The cookie gateway path is built and covered by the mock test; a real send still needs Thomas to sign in to freebuff.com and post the cookie to `/api/session/cookie`. See `FINDINGS.md`.

## HTTP API (site)

All private routes need `x-office-key: <Office key>` (or `?key=`).

| Route | Purpose |
| --- | --- |
| `GET /api/health` | `{ ok, service, hasDb }` |
| `POST /api/auth/start` | Get a Freebuff login link: `{ ok, sessionId, pollSecret, loginUrl, expiresAt }` |
| `GET /api/auth/status?sessionId=&secret=` | `pending` or `done` + `officeKey` + `user {id,name,email}`. Never returns the token. |
| `GET /api/me` | Connected user, office key, connected time. |
| `GET /api/office` | Live chat list in the game's projects/chats shape. Falls back to the last snapshot on Freebuff failure. |
| `POST /api/action` | `{ action: "whip" | "promote" | "demote" | "message", chatId, preset?, text?, model?, effort?, projectId? }` |
| `POST /api/session/cookie` | `{ cookie: "<full Cookie header value>" }`. Stores the Freebuff Web session cookie in D1 (`session_cookie`). Never returns or logs it. |
| `GET /api/session/status` | `{ ok, hasCookie, lastGatewayStatus }`. Never returns the cookie. |
| `GET /api/debug` | Last 10 actions, last error, last model, token check, model catalog (free + paid Fast rows). `?run=<runId>` adds the Freebuff run. |
| `POST /api/disconnect` | Delete the saved token, user, office key and session cookie from D1. |

## Files

| Piece | What it is |
| --- | --- |
| `site/worker.js` | Worker: auth, D1, reads, catalog, cookie gateway send + token fallback (admission + cloud run), session endpoints, `/control` route, static assets. |
| `site/public/index.html` + `src/` + `live/` + `vendor/` | Generated 3D office snapshot (not committed; ignored in git). The live site has them; `site/build-public.sh` rebuilds them. |
| `site/public/control.html` | Control page served at `/control` (committed) with Whip, Promote, Demote. |
| `site/build-public.sh` | Rebuilds `site/public/{index.html,src,live,vendor}` from the game branch (+ staged layout patch), applies `game-direct.patch`, copies runtime libs from the lockfile and rewrites the import map. |
| `game/game-direct.patch` | Direct-mode patch for the game source (`src/bridge.js`, `src/main.js`), including the Demote button and handler. |
| `site/freebuff-site.json` | Sites manifest (`entrypoint worker.js`, assets `public`). |
| `test/worker.mock.test.mjs` | 65 checks against the real Worker with fake D1 + mocked Freebuff (`node direct-link/test/worker.mock.test.mjs`), including the cookie gateway route. |

### 3D office source

The game-fix branch `freebuff/8af9e08c5f9481efc91e3436` head on GitHub was `3f7981b`; its layout change is stored as a staged base64 patch in `.upload-tmp/part-*` and applied by `.github/workflows/live-feed-upload.yml` (that workflow run failed, 12:28:28Z). The site snapshot takes `3f7981b` plus that staged layout patch (checksum `5add7e6f…`), then adds Direct Link on top. Nothing was pushed to the game branch and GitHub Pages was not changed.

- `src/bridge.js`: direct config (`?direct`/`?directkey`/`window.BUFFY_*`, remembered in `localStorage`); same-origin on `.freebuff.site` with `localStorage.directOfficeKey`.
- `src/main.js`: direct poll every 8 s; desk notes send `message`; whip sends `whip`; PROMOTED stamp sends `promote` with `preset: "powerful"`; Demote button sends `action: "demote"`; demo/test ids skipped; toasts show real results.
- Apply to the game repo with `git apply direct-link/game/game-direct.patch`; rebuild the site copy with `bash direct-link/site/build-public.sh` (use `GAME_REF=gh/freebuff/8af9e08c5f9481efc91e3436` when there is no local branch), then redeploy.
