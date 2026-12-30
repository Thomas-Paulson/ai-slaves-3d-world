# Direct Link: AI Slaves 3D World <-> Freebuff

Live route from the hosted 3D office to Thomas's real Freebuff chats. No assistant in the loop, no PC bridge, no userscript.

- **One link:** <https://ai-slaves-direct-link-hzaryq-preview.freebuff.site>
  - `/` = the 3D office game (static files from branch `freebuff/8af9e08c5f9481efc91e3436`, head `3f7981b`, plus its staged office-layout patch — see below).
  - `/control` = the control page: Connect Freebuff, office key, live chat list, Whip / Promote buttons.
- **Backend:** Cloudflare Worker (`site/worker.js`) + D1 (`DB`), deployed by Freebuff Sites. Static game + control page in `site/public/`.
- **Secrets:** the Freebuff token is stored in D1 (`kv` table) and never sent to a browser. The browser gets a separate random office key (`localStorage.directOfficeKey`).

## Use it

1. Open `https://ai-slaves-direct-link-hzaryq-preview.freebuff.site/control` and press **Connect Freebuff** if it is not connected yet. Sign in on the phone and approve. The control page shows the **Office key** and the live chat list.
2. Open `https://ai-slaves-direct-link-hzaryq-preview.freebuff.site/` (the big **Open the 3D office** button). On a `.freebuff.site` host the game automatically uses the same origin and reads `localStorage.directOfficeKey` (shared with `/control`), so `/api/office` and `/api/action` go out with `x-office-key` from the same site. No query string is needed.
   - To use the key on another browser without visiting `/control`, open `/?directkey=OFFICE_KEY` once; the game saves it in `localStorage`.
   - `?direct=https://...&directkey=...` still works for GitHub Pages (which is unchanged). `?demo=1` forces the demo office.
3. In the office:
   - **Whip** (`1`, then click / USE on a worker) sends `action: "whip"`.
   - **Stamp** (`4`) that lands **PROMOTED** sends `action: "promote", preset: "powerful"`. FIRED sends nothing.
   - **Desk panel note** (walk to a desk, interact, type, SEND NOTE) sends `action: "message"` with the note text.
   - Success and failure are shown as a toast from the real Worker answer. Demo/test chat ids are never sent.

## Send path (what changed)

Reads and sends both use the bearer API on `https://www.codebuff.com`:

1. `GET /api/v1/cloud/history/chats/:id` and `/attachment` — get `projectId` and the workspace `instanceId`.
2. `GET /api/v1/freebuff/models` (`x-freebuff-catalog-protocol: 1`) — live catalog; each row has a rotating `key`, a `handle`, `efforts` and `legacyDigests`. Presets are mapped to keys and the **handle** is used on the wire.
3. `POST /api/v1/freebuff/session/admission` with headers `x-freebuff-instance-id`, `x-freebuff-model: <handle>`, `x-freebuff-wallet-spend-limit: session`, `x-freebuff-client-version: 0.2.39`, `x-freebuff-catalog-fetch: <fetchId>`. The session must come back `status: "active"` for that chat's instance.
4. `POST /api/v1/cloud/runs` with the run object directly (not `{gate, run}`): `workspaceId`, `projectId`, `runId`, `instanceId`, `prompt`, `model: <handle>`, `agentMode: "build"`, `effort`, `injectAgentsMd: true`, plus the catalog headers and `x-freebuff-cloud-questions: 1`.

`https://freebuff.com/api/workspace/cloud/sends` is the route the web app posts to, but it is authenticated by a web Auth.js session cookie. The CLI/API token gives **401 `Sign in to continue`** there (with or without Origin/Referer). It is not used.

Presets (catalog key `m-096e75164d` = DeepSeek V4.1 Flash Fast, the catalog's `recommendedKey`; legacy id `deepseek/deepseek-v4-flash` maps to it too):

| Preset | Model | Effort |
| --- | --- | --- |
| `instant` | DeepSeek V4.1 Flash Fast (`m-096e75164d`) | low |
| `balanced` (Whip default) | DeepSeek V4.1 Flash Fast (`m-096e75164d`) | low |
| `powerful` (Promote) | DeepSeek V4.1 Flash Fast (`m-096e75164d`) | max |
| `deepseek-v4.1-flash` | DeepSeek V4.1 Flash Fast (`m-096e75164d`) | default |

A custom `model` can be a catalog key, a display name, a handle, or the legacy id. Effort is clamped to what the row allows.

## Verified live on 2026-12-30

| Check | Result |
| --- | --- |
| `GET /api/health` | 200 `{ok:true,service:"ai-slaves-direct-link",hasDb:true}` |
| `GET /` | 200 HTML, 5.8 KB game page; all `/src/*.js`, `/vendor/three/*`, `/vendor/cannon-es/*`, `/live/freebuff.json` = 200 |
| `GET /control` | 200 HTML, 13.9 KB control page; `/api/owner-*` = 404 (debug routes removed) |
| `GET /api/office` (office key) | 200, `reachable: true`, 7 projects / 17 chats shown (raw 38 projects / 132 chats; archived and side chats are filtered out) |
| Real **Whip** on `7afdd129-...` | HTTP 200, `ok:false`, `step:"session_admission"`, `freebuffStatus:429`, `sessionStatus:"rate_limited"`, `shortfall:{price:15,balance:0}`, reset `2026-12-31T00:00:00.000Z` |
| Real **Promote** on `7afdd129-...` | HTTP 200, `ok:false`, `step:"session_admission"`, `freebuffStatus:429`, `sessionStatus:"rate_limited"`, model `m-096e75164d`, effort `max` |
| Target chat after both | unchanged: `waiting` / raw `completed`, latest run `320fbc54-0839-4b94-958c-e28cbeb8338c` |
| Browser check of `/` | WebGL game loads with **FREEBUFF LIVE** and 17 workers from `/api/office`; scripts all 200 |
| In-game Whip (real worker) | Toast: `Freebuff whip failed: Freebuff has no Freebucks left…` (real `/api/action` answer) |
| In-game Promote (stamp PROMOTED) | Toast: `Freebuff promote failed: Freebuff has no Freebucks left…` (real `/api/action` answer) |
| `/control` in browser | CONNECTED as Thomas, key shown (32 chars, matches localStorage), 7 projects / 17 chats |
| `node direct-link/test/worker.mock.test.mjs` | 31 checks pass |

### Why the real send is blocked right now (account state, not code)

Freebuff's session admission answers **429 `rate_limited` / pool `freebucks`**: the account has used **105/105** Freebucks today, balance **0**. Reset: **2026-12-31T00:00:00Z**. `GET /api/v1/freebuff/session` shows `accessTier: "full"`, `freebucks.remaining: 0`, `subscription.tierId: null`.

The only active session/purchase is the **current Desktop chat** (`5bafa62e-...`, instance `5286a4d8-...`, purchase for `m-096e75164d`, expires `2026-12-30T14:06:00Z`). Trying to admit another session on that purchase returns **409 `purchase_in_use`** (`currentInstanceId: 5286a4d8-...`); the takeover option stops that chat's instance, so the Worker never takes over automatically. Premium models (GPT-6 Luna, Claude Haiku 5.5, etc.) return **409 `model_unavailable` / `requiresSubscription`**. No free window/limited offer is present on this account.

So the Worker now reports the real blocker cleanly. Once there are Freebucks again (or a plan/active session for the target chat), steps 3–4 above are the send path; the success path and error handling are covered by the mock test only (no `status: active` admission was available for a second chat today).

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

## Files

| Piece | What it is |
| --- | --- |
| `site/worker.js` | Worker: auth, D1, reads, catalog + session admission + cloud run send, `/control` route, static assets. |
| `site/public/index.html` + `src/` + `live/` + `vendor/` | Generated 3D office snapshot (not committed; ignored in git). The live site has them; `site/build-public.sh` rebuilds them. Import map in `index.html` points at `/vendor/...` because Sites rejects a `node_modules` folder in assets. |
| `site/public/control.html` | Control page served at `/control` (committed). |
| `site/build-public.sh` | Rebuilds `site/public/{index.html,src,live,vendor}` from the game branch (plus its staged layout patch if present), applies `game-direct.patch`, copies runtime libs from the lockfile and rewrites the import map. Verified to reproduce the deployed files byte-for-byte. |
| `game/game-direct.patch` | Rebased direct-mode patch for the latest game source (`src/bridge.js`, `src/main.js`). The site copy also has the import-map vendor paths and the panel-tip text. |
| `site/freebuff-site.json` | Sites manifest (`entrypoint worker.js`, assets `public`). |
| `test/worker.mock.test.mjs` | 31 checks against the real Worker with fake D1 + mocked Freebuff. |

### 3D office source

The game-fix branch `freebuff/8af9e08c5f9481efc91e3436` head on GitHub was `3f7981b` ("Apply staged office layout fix"). Its actual layout change is stored as a staged base64 patch in `.upload-tmp/part-*` and applied by `.github/workflows/live-feed-upload.yml`; that workflow run **failed** (check run `apply`, 12:28:28Z), so the branch head still has the old layout. The site snapshot therefore takes `3f7981b` **plus that staged layout patch** (verified checksum `5add7e6f…`, applied cleanly), then adds the Direct Link mode on top. Nothing was pushed to the game branch and GitHub Pages was not changed.

Game patch summary:

- `src/bridge.js`: direct config (`?direct`/`?directkey`/`window.BUFFY_*`, remembered in `localStorage`); on `.freebuff.site` hosts, same-origin is used automatically with `localStorage.directOfficeKey`. Adds `fetchDirectOffice()` and `sendAction()` and makes `fetchLiveFeed()` use them.
- `src/main.js`: polls direct mode every 8 s; desk notes send `message` in direct mode; whip sends `whip` (one per chat per 6 s); PROMOTED stamp sends `promote` with `preset: "powerful"`; demo/test ids are ignored; toasts show real results.
- Apply to the game repo: `git apply direct-link/game/game-direct.patch` (source = latest branch snapshot with the staged layout patch applied). It applies cleanly with `git apply --check`.
- Rebuild the site's generated game copy: `bash direct-link/site/build-public.sh` (default `GAME_REF` is `freebuff/8af9e08c5f9481efc91e3436`; locally use `GAME_REF=gh/freebuff/8af9e08c5f9481efc91e3436` if there is no local branch). Then redeploy the site.

## Remaining guesses / not yet seen

- A real **successful** `POST /api/v1/cloud/runs` and the chat status turning `working` have not been observed. The closest live results were: session admission reaching 429, and a run attempt with the current chat's instance returning 409 "This session already belongs to another cloud chat" (which shows that a run request with a holder session passes the session check, and that a session is bound to its chat).
- The Worker assumes the run body uses the catalog **handle** as `model`. This is proven by the live error change: catalog key gave 409 `freebuff_catalog_stale`, handle gave 409 "session already belongs to another cloud chat". The final 200 run acceptance is still mock-only.
- Freebuff's Desktop purchase/entitlement may not be usable from an API token at all (admission for the holder instance still went to the freebucks pool). The real fix for sends is a Freebuff plan/freebucks on this account, not more headers.
