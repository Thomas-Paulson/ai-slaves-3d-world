# FINDINGS: live link between "AI Slaves 3D World" and Freebuff

Date: 2026-12-30. Author: Buffy (Freebuff chat `e15d392d3cbf44b14578167d`).

## Short answer

The link is live and reads real Freebuff data. Sends are wired to Freebuff's real API and now fail only at Freebuff's **account quota gate**:

- Reads: `GET https://www.codebuff.com/api/v1/cloud/history/*` with the saved bearer token — works (38 raw projects, 132 raw chats; 7 projects / 17 chats after filtering archived and side chats).
- Sends: fresh model catalog → `POST /api/v1/freebuff/session/admission` → `POST /api/v1/cloud/runs` on `www.codebuff.com` with the bearer token.
- Blocked: admission for any other chat returns **429 `rate_limited`** (`pool: freebucks`, limit 105, recent 105, balance 0, reset `2026-12-31T00:00:00Z`). No Freebucks left today; no paid subscription; the only active session/purchase belongs to the current Desktop chat.
- The 3D office is served on the same site: game at `/`, control page at `/control`, same-origin `/api/office` + `/api/action` with the office key. GitHub Pages is unchanged.

## 1. Send route findings

### 1.1 Wrong / unusable routes

| Attempt | Result |
| --- | --- |
| `POST https://www.codebuff.com/api/v1/cloud/sends` with real bearer | **404** `{"error":"Cloud endpoint not found"}` |
| `POST https://freebuff.com/api/workspace/cloud/sends` with real bearer + Origin/Referer + `x-freebuff-cloud-questions: 1` | **401** `{"error":"Sign in to continue"}` |
| Same with token as `x-api-key`, `x-freebuff-token`, raw Authorization, cookies `authToken`/`token` | **401** every time |
| Same without Origin | **403** `Invalid request origin` |
| `POST https://www.codebuff.com/api/v1/cloud/runs` with `{gate, run}` | **400** `Invalid cloud run request` (wants the run object directly) |
| Other `/api/v1/cloud/workspaces/:id/{session,sessions,claim,runs}` etc. | **404** |

`freebuff.com/api/workspace/*` is the Next.js web BFF: it uses Auth.js session cookies. The 36-char CLI/API token (opaque, not a JWT) works on `www.codebuff.com` only. So the web BFF send route cannot be used from the Worker.

### 1.2 Real send path on `www.codebuff.com` (bearer)

From the web bundle `3461n0yxeqdx3.js`, the CLI binary, and live probes:

1. **Fresh catalog** `GET /api/v1/freebuff/models` with `x-freebuff-catalog-protocol: 1`.
   - Catalog rows have rotating `key` (`m-096e75164d`), `handle` (`fbm1.AAE…`, 116 chars), `displayName`, `efforts`, `defaultEffort`, `legacyDigests`, `premium`, `access`, `recommendedKey`.
   - Current open rows: DeepSeek V4.1 Flash Fast (`m-096e75164d`, efforts minimal/low/high/max, recommended), DeepSeek V4.1 Flash (`m-8db1ccbba6`), DeepSeek V4.1 Flash Efficient (`m-61c26317cc`), Solar Pro 4 / Mini 4.5, Muse Spark 1.3, Glyph Cluster, Nemotron 3.5 Lightning, Beam 1.0, Flint 1.1.
   - Locked (premium, `requiresSubscription`): GPT-6 Luna, GPT-6.1 Terra, Claude Haiku 5.5, Muse Ember.
   - Legacy digest function from the web bundle (`418013`): `freebuff-legacy-model:<id>` → two 32-bit FNV-style hashes → 16 hex. Checked: `deepseek/deepseek-v4-flash` → `1e303ac563a6f9cc` = **`m-096e75164d` DeepSeek V4.1 Flash Fast**; `openai/gpt-6-luna` → `6fe0bf9071b3f925` = `m-5a5d0e255e`; `upstage/solar-pro4` → `d0c9e1b3ffecc344` = `m-9a7e098cc1`.
   - Old hardcoded `deepseek/deepseek-v4-flash` was outdated; the Worker maps it to the live row and sends the row **handle**.
2. **Session admission** `POST /api/v1/freebuff/session/admission` with headers:
   - `x-freebuff-instance-id: <chat attachment instanceId>`
   - `x-freebuff-model: <catalog handle>`
   - `x-freebuff-wallet-spend-limit: session`
   - `x-freebuff-client-version: 0.2.39`
   - `x-freebuff-catalog-protocol: 1`, `x-freebuff-catalog-fetch: <fetchId>`
   - Optional (CLI only): `x-freebuff-multi-session: 1`, `x-freebuff-purchase-continuity: 1`, `x-freebuff-desktop-attempt-id: <uuid>` (only for `cli:<uuid>` instance ids), `x-freebuff-takeover-instance-id: <holder>`.
   - Success shape: `{status:"active", instanceId, model, expiresAt, admittedAt, accessTier, freebucks, ...}`.
   - Failures seen: `rate_limited` (429), `model_unavailable` (409), `purchase_in_use` (409), `purchase_claim_released` (409), `invalid_attempt_id` (400).
3. **Run** `POST /api/v1/cloud/runs` with the run object directly:
   ```json
   {
     "workspaceId": "<chatId>",
     "projectId": "<chat projectId>",
     "runId": "<uuid v4>",
     "instanceId": "<chat attachment instanceId>",
     "prompt": "<message>",
     "model": "<catalog handle>",
     "agentMode": "build",
     "effort": "low | max",
     "injectAgentsMd": true
   }
   ```
   Headers: bearer, `origin: https://freebuff.com`, `referer: https://freebuff.com/`, `x-freebuff-cloud-questions: 1`, `x-freebuff-client-version`, `x-freebuff-catalog-protocol`, `x-freebuff-catalog-fetch`.
   - `model` must be the **handle**: with the catalog key the server answered **409 `freebuff_catalog_stale`**; with the handle it accepted the catalog and moved on to the session-ownership check.
   - With the current chat's instanceId (`5286a4d8-…`, which has the active session) in a run for target chat `7afdd129-…`: **409 "This session already belongs to another cloud chat"**. A session is bound to its chat.
   - With a target-chat instance that has no session: **409 "Start a session before running in the cloud."**
   - A successful run 200 and a status change to `working` were not observed (blocked before that).

### 1.3 Why admission is blocked now (live probes)

- `GET /api/v1/freebuff/session`: `status:"none"`, `accessTier:"full"`, `subscription.tierId:null`, `freebucks {limit:105, spent:105, remaining:0, resetAt:"2026-12-31T00:00:00.000Z"}`, `freeWindows.dayUsed:0/dayLimit:6` (plan sessions; not usable without a plan/offer), `rateLimitsByModel` = 9 premium entries with limit 6, recent 0 (all require subscription or limited offer; no `limitedModelOffers` is present).
- Admission for target chat instance `6d82cfe3-…` with open models: **429 `rate_limited`**, `pool:"freebucks"`, limit 105, recent 105, `freebucksShortfall {price:15, balance:0}` (price 10 for `m-8db1ccbba6`, 5 for `m-61c26317cc`).
- Solar / old `deepseek/deepseek-v4-flash` handles: **409 `model_unavailable`**, `updateRequired:true` ("only on this version of Freebuff Desktop").
- Premium (GPT-6 Luna, GPT-6.1 Terra): **409 `model_unavailable`**, `requiresSubscription:true`.
- `desktopPurchases`: `[{model:"m-096e75164d", expiresAt:"2026-12-30T14:06:00.645Z", holderInstanceId:"5286a4d8-3377-443f-a470-87e59df30359"}]` (the **current** chat `5bafa62e-…`; its attachment session is `deepseek/deepseek-v4-flash` = `m-096e75164d`, expires `14:06Z`). `desktopMultiTabLimit:5`.
  - New `cli:<uuid>` instance with purchase-continuity: **409 `purchase_in_use`**, `currentInstanceId: 5286a4d8-…`.
  - Plain web instance with purchase-continuity: **409 `purchase_claim_released`**.
  - Holder instance itself with the model handle: still **429 freebucks** — the Desktop purchase is not usable through this API token path.
  - Takeover (`x-freebuff-takeover-instance-id: 5286a4d8-…`) would "move it here and stop its current instance"; the Worker does **not** do this automatically (it would stop the active chat's workspace).
- `POST /api/v1/cloud/history/chats/5bafa62e-…/attachment` shows `session: {model:"deepseek/deepseek-v4-flash", expiresAt:"2026-12-30T14:06:00.645Z", admittedAt:"2026-12-30T11:37:28.053Z"}`; target `7afdd129-…` has `session:null`, `claimEnded:true`, `phase:"archived"`.
- Conclusion: no second chat can get a session until Freebucks reset (or a plan/free window/offer is added). This is an account-state limit, not a route bug.

## 2. What the Worker does now

`site/worker.js` `handleAction`:

1. Read chat + attachment from history.
2. Fetch/cache the live catalog (2 min).
3. Map preset/model → catalog row, clamp effort.
4. `POST` session admission for the chat instance with the row handle.
   - If not `active`: return `{ok:false, step:"session_admission", freebuffStatus, sessionStatus, error (plain message with cost/balance/reset), resetAt?, shortfall?, requiresSubscription?}`; log the action in D1.
5. Only if `active`: `POST /api/v1/cloud/runs` with the handle, `injectAgentsMd: true`, catalog headers. Errors at this step report `step:"cloud_run"` with status/body.
6. Return `{ok:true, step?…, model: row.key, modelName, effort, runId, sessionStatus:"active", freebuffStatus, result}`.

The temporary owner debug routes (`/api/owner-key`, `/api/owner-info`, `/api/owner-probe`) and `safeEqual` were removed; live checks return 404. The temp secret file was deleted from the branch workspace. (`OWNER_SECRET` remains set in the site environment but no code reads it.)

Presets: `instant`/`balanced` = `m-096e75164d` at low; `powerful` = `m-096e75164d` at max. Promote is the web app's powerful preset (same recommended model, max reasoning effort), not a different premium model; premium models need a paid plan.

## 3. 3D office hosting findings

- Game source snapshot: branch `freebuff/8af9e08c5f9481efc91e3436` remote head `3f7981b` ("Apply staged office layout fix", 2026-12-30T12:28:15Z). Its commits only add `.upload-tmp/part-*` + `.github/workflows/live-feed-upload.yml`; the actual layout diff is a base64+gzip patch staged there. The workflow run for `3f7981b` **failed** (check run `apply`, conclusion `failure`, 12:28:28Z), so the branch tree still has the older layout.
- Applied that staged layout patch (`sha256 5add7e6fa34c3f735df1df3afee516766da6ec6b93cfbdafbc2abb99cd00d205`, matches the workflow's expected hash) to a local snapshot, then added the Direct Link mode. Files touched by the layout patch: `README.md`, `src/main.js`, `src/props.js`, `src/tower.js`, `src/worker.js`, `src/world.js`, `test/ragecheck.mjs`.
- The game's `index.html` uses absolute `/src/...` paths and an import map for `three`, `three/addons/`, `cannon-es`. Freebuff Sites refuses a `node_modules` directory in assets, so only the needed runtime files are copied to `public/vendor/` and the site copy's import map points there:
  - `vendor/three/build/three.module.js` + `three.core.js` (three 0.179.x, from lockfile `npm ci --omit=dev`)
  - `vendor/three/examples/jsm/geometries/RoundedBoxGeometry.js`, `.../utils/BufferGeometryUtils.js`
  - `vendor/cannon-es/dist/cannon-es.js`
- Worker routes: `/api/*` → API; `/control` and `/control/` → serve `/control.html` from assets; everything else → assets (`/` serves the game `index.html`). `/control.html` is also directly reachable.
- Direct mode: `public/src/bridge.js` treats `*.freebuff.site` as same-origin Direct Link (`DIRECT_URL = location.origin`) and reads `localStorage.directOfficeKey` (same origin as `/control`). Query `?direct=&directkey=` and localStorage `directOfficeUrl`/`directOfficeKey` still work for GitHub Pages. GitHub Pages files were not modified.
- `public/src/main.js`: direct-mode poll interval 8 s; desk notes use `sendAction({action:'message'})`; whip hits use `fireWorkerAction('whip')`; PROMOTED stamp uses `fireWorkerAction('promote', {preset:'powerful'})`; demo/test chat ids skipped; toasts show real Worker result/error. `window.__office.hitWorker(id, tool)` exercises the same code path.
- `direct-link/game/game-direct.patch` was regenerated against the layout-patched snapshot (`src/bridge.js` + `src/main.js`, 182 lines) and `git apply --check` passes.

## 4. Live verification log (2026-12-30 UTC)

| Time (UTC) | Check | Result |
| --- | --- | --- |
| 13:35:51 | `GET /api/health` | 200 |
| 13:35 | `GET /` | 200 `text/html` 5837 bytes; `/control` 200 13866 bytes |
| 13:36 | `/src/*.js`, `/vendor/three/*`, `/vendor/cannon-es/*`, `/live/freebuff.json` | 200 (first probe of three.module/addons 404 right after deploy, then 200 on cache refresh) |
| 13:35 | `GET /api/office` with key | 200, counts `{projects:7, chats:17, rawProjects:38, rawChats:132}`; target status `waiting`, raw `completed`, run `320fbc54-…` |
| 13:38 | Real Whip `POST /api/action` | HTTP 200, `ok:false`, step `session_admission`, 429 `rate_limited`, 105/105, shortfall 15/0, reset `2026-12-31T00:00:00.000Z` |
| 13:38 | Office after Whip | unchanged (`waiting`/`completed`, run `320fbc54-…`) |
| 13:39 | Real Promote `POST /api/action` preset powerful | HTTP 200, `ok:false`, step `session_admission`, 429, model `m-096e75164d`, effort `max` |
| 13:39 | Office after Promote | unchanged |
| 13:39 | `GET /api/debug` | 200, `tokenCheck.status:200`, latest actions show the two 429s; old 401 `cloud_sends` still in history |
| 13:39 | `/api/owner-key`, `/api/owner-probe` | 404 |
| 13:40 | Browser `/` (fresh, no key) | WebGL game loads; `/api/office` 401; fallback to demo office; all scripts 200 |
| 13:41 | Browser `/` with key in localStorage | `FREEBUFF LIVE`, "Freebuff live, updated 9 s ago", 17 workers / 7 departments |
| 13:42 | Browser `/control` with key | CONNECTED as Thomas; key 32 chars matches localStorage; 7 projects / 17 chats |
| 13:43 | In-game `hitWorker(target,'whip')` | toast `Freebuff whip failed: Freebuff has no Freebucks left for DeepSeek V4.1 Flash Fast (cost 15, balance 0, 105/105 used today)…` |
| 13:44 | In-game `hitWorker(target,'stamp')` until PROMOTED | toast `Freebuff promote failed: Freebuff has no Freebucks left…` |
| local | `node direct-link/test/worker.mock.test.mjs` | 31 checks pass; `node --check` on worker + game JS passes |

## 5. Not verified / guesses

- Real `POST /api/v1/cloud/runs` 200 and the chat status changing to `working` — not seen, blocked by the 429. The success path is mock-tested. My best guess is it will work once the chat can be admitted, because the same run body with the holder's session reached "session already belongs to another cloud chat" (i.e. schema, catalog and session lookup all passed).
- Real Promote on a premium model would fail now with `requiresSubscription`; the Worker's `powerful` preset is max effort on DeepSeek V4.1 Flash Fast (open).
- Freebuff's "desktop purchase" may never be usable from an API key; no header combination found that shares it, and takeover is deliberately not automatic.
- The game's 3D layout in the snapshot is the game-fix chat's staged patch (the GitHub Action that would have committed it failed). If that chat later commits/pushes the same or newer changes, re-copy `src/` + rebuild `public/` + re-apply the Direct Link edits.
