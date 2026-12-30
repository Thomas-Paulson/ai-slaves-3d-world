# FINDINGS: live link between "AI Slaves 3D World" and Freebuff

Date: 2026-12-30. Author: Buffy (Freebuff chat `e15d392d3cbf44b14578167d`).

## Short answer

A real route exists and is built: **Freebuff's own CLI device sign-in gives a user token that works on the same bearer API the Freebuff web app uses.** A **Freebuff Site** (Worker + D1) holds that token and exposes a small office API. The game can read the live chat list and send real `whip`, `promote` and `message` actions from the hosted page, with Thomas's PC off and no assistant in the loop.

One thing is still needed: **Thomas must open the site and approve the Freebuff sign-in once on his phone.** No Freebuff credential exists in this chat's VM, so every call after the sign-in button is mock-tested only (clearly marked below).

- Site: <https://ai-slaves-direct-link-hzaryq-preview.freebuff.site>
- Built files and sign-in steps: `direct-link/README.md`

## 1. Freebuff Sites: can host the backend (yes)

Checked with the Freebuff Sites tools and guide, and by building and deploying a real site (`993d33ec-b68c-4c1a-bf83-a5cf715eea27`, preview environment, published).

What a Freebuff Site supports:

- Prebuilt Cloudflare Worker **fetch handlers** (ES modules), static assets served with `env.ASSETS.fetch(request)`.
- **D1** (SQL, `env.DB`) and R2 storage, realtime rooms, Sign in with Freebuff, secrets.
- A public preview link and production link.

What it does not support:

- Building on the server, npm/Node/Bun servers, containers, Python, native addons, a persistent filesystem, daemons.
- **No scheduled jobs / cron** in the site guide or tools (fetch handlers only). The page polls, so this is not needed.

Evidence from the deployed site:

| Check | Result |
| --- | --- |
| `GET /api/health` | 200 `{"ok":true,"service":"ai-slaves-direct-link","hasDb":true}` |
| `GET /api/hello` | 200 `{"ok":true,"hello":"from a Freebuff Site Worker","hasDb":true,...}` |
| `GET /` | 200 HTML, 13.6 KB control page |
| `POST /api/auth/start` | 200 with a real `https://freebuff.com/login?auth_code=...` link, `expiresInMs: 3600000` |
| `GET /api/auth/status` before approval | 200 `{"ok":true,"status":"pending"}` (Freebuff status endpoint answers 401 until approved) |
| `GET /api/auth/status` with wrong secret | 404 `{"ok":false,"error":"session_not_found"}` |
| `GET /api/office` with bad key | 401 `{"ok":false,"error":"unauthorized"}` (before sign-in: 409 `not_connected`) |
| Browser check of the control page | Renders "AI Slaves Direct Link", shows PENDING, the "Open Freebuff sign-in on your phone" link, and polls `/api/auth/status` every 2 s (200). No script errors. |

## 2. Freebuff's own API and sign-in

### 2.1 CLI device sign-in (works, official flow)

Read from the published Freebuff CLI package and binary, then confirmed live through the deployed Site Worker:

1. `POST https://freebuff.com/api/auth/cli/code` with `{"fingerprintId":"<uuid>"}` ->
   200 with `fingerprintId`, `fingerprintHash`, `loginUrl: "https://freebuff.com/login?auth_code=..."`, `expiresAt`, `expiresInMs: 3600000`.
2. The user opens `loginUrl` on a phone, signs in to Freebuff and approves.
3. `GET https://freebuff.com/api/auth/cli/status?fingerprintId=...&fingerprintHash=...&expiresAt=...` ->
   - before approval: 401 `{"error":"Authentication failed"}` (confirmed live: our worker reports `pending`);
   - after approval: user object **including `authToken`** (from the CLI code; not yet seen live in this chat).
4. The CLI saves that token in `~/.config/manicode` and sends `Authorization: Bearer <authToken>` on API calls.

### 2.2 Bearer API on `https://www.codebuff.com` (probed with a fake token)

| Endpoint | Status with fake bearer | Body |
| --- | --- | --- |
| `GET /api/v1/me` | 401 | `Invalid API key or user not found` |
| `GET /api/v1/cloud/history/projects`, `/chats`, ... | 401 | `Sign in to Freebuff to read Cloud history` |
| `POST /api/v1/cloud/sends`, `/api/v1/cloud/runs` | 401 | `Sign in to Freebuff to use Cloud` |
| `POST /api/v1/chat/completions`, `GET /api/v1/freebuff/session` | 401 | (same JSON auth error shape) |
| `https://freebuff.com/api/v1/*` | 404 | not the API host |
| `https://freebuff.com/api/workspace/cloud/history/projects` | 401 | JSON, cookie auth (not usable from a Worker) |
| `https://www.codebuff.com/api/workspace/...` | 404 | web-only alias |

The 401 bodies are auth errors, not "not found": the endpoints exist and expect a real Freebuff user token. That token is what the CLI flow provides.

### 2.3 Request shapes (read from Freebuff's shipped web client)

- History client (`/api/v1/cloud/history` on the API host; `/api/workspace/cloud/history` in the web app):
  - sends `Authorization: Bearer <token>` and `x-freebuff-device-chats: 1`;
  - `GET /projects`, `GET /chats` (list, `{items, nextCursor}`), `GET /chats/:id`, `GET /chats/:id/attachment` (returns `{chat, instanceId, session}`), plus run/event routes.
- Sending (web bundle `3461n0yxeqdx3.js`, `POST cloud/sends`):

  ```json
  {
    "gate": true,
    "run": {
      "workspaceId": "<chatId>",
      "projectId": "<chatId's project, optional>",
      "runId": "<new uuid>",
      "instanceId": "<from chat attachment, else chat, else new uuid>",
      "prompt": "<message text>",
      "model": "deepseek/deepseek-v4-flash",
      "agentMode": "code",
      "effort": "low | max"
    }
  }
  ```

  The web app calls this with cookie + CSRF header; the Worker calls `https://www.codebuff.com/api/v1/cloud/sends` with the bearer token instead. **This bearer variant is the main thing not yet verified with a real token.**

- Status fields seen in the history types: `latestRun.status` (`queued`, `running`, `completed`, `failed`, `cancelled`), `waitingForDeviceSince`, `waitingForChat`, `attention`, `archivedAt`, `sideOf`, project fields for device execution (`deviceExecution`, `deviceId`).
- Presets (web bundle `3mq1tr_lqrxub.js`, model ids in `1w__5uoe_-l3t.js`):
  - `instant` -> `deepseek/deepseek-v4-flash`, effort `low`
  - `balanced` -> `deepseek/deepseek-v4-flash`, effort `low`
  - `powerful` -> `deepseek/deepseek-v4-flash`, effort `max`
  - explicit "DeepSeek V4.1 Flash" -> `deepseek/deepseek-v4-flash`
  - "Promote" is therefore a **new run on the same chat with the powerful preset** (DeepSeek V4.1 Flash, effort max), which is how the web app's preset buttons work. Freebuff does not expose a "change the chat's model" call.

### 2.4 The block in this chat

No Freebuff token, CLI config or usable secret exists in this VM (env empty, `~/.config/manicode` absent, `/workspace/state` root-only, `/opt/freebuff` is only toolchains). Every authenticated call (real chat list, real send) needs Thomas's one-time approval of the device sign-in. So that part is **a labelled stub backed by the exact request shapes from Freebuff's own code, with a mock test suite**.

## 3. Hosted headless browser (not recommended)

A browser kept signed in to freebuff.com on a free host would work in principle, but no free host keeps it awake all day:

- Freebuff's own cloud browser pauses after about 10 minutes idle (`/docs/browser`), and its sign-in belongs to one chat.
- Cloudflare Browser Rendering / Browser Run: free tier exists, but only runs while a Worker requests a session; a 24/7 session is not free and long sessions expire.
- Render free web services spin down after 15 minutes without traffic.
- GitHub Codespaces stops after 30 minutes idle by default.
- Browserbase free plan: 1 browser hour per month, 15-minute sessions.
- Freebuff Sites has no cron, so it cannot drive a browser on a schedule.

It is also brittle (UI changes, cookie expiry, CAPTCHAs) and slower than the token route. Keep it only as a fallback if Freebuff rejects the bearer send.

## 4. Relays, cloud jobs, webhooks

- **No Freebuff webhook API** was found in the docs or app: Integrations only, no public API docs, no webhooks into chats.
- A **hosted relay for the userscript** still needs a userscript in Thomas's browser on his PC; that breaks "PC off" (and still needs an always-on host).
- An always-on cloud job that logs into Freebuff is the headless-browser route above with the same sleep and cost limits.

## 5. Recommendation and what was built

Use the CLI device-login token + a Freebuff Site Worker + a small game patch. Done in `direct-link/`:

- `site/worker.js`, `site/public/index.html`: Worker + D1 + control page (deployed to the preview link above).
- `game/game-direct.patch`: the smallest game change, based on the live game source (`freebuff/8af9e08c5f9481efc91e3436`, `8cf367b`, which matches the files served at the live URL today):
  - read `/api/office` every 8 seconds when direct mode is on, same shape as `live/freebuff.json`;
  - whip hit -> real angry message in that chat;
  - PROMOTED stamp -> real follow-up with the powerful preset;
  - desk-panel notes -> real messages;
  - demo/test chats skipped; 6-second cooldown per chat and action;
  - enabled once with `?direct=<site>&directkey=<office key>`, then remembered in `localStorage`.
- `test/worker.mock.test.mjs`: 24 checks against the real Worker code with an in-memory D1 and a mocked Freebuff.

Why this is the right route:

- No PC, no userscript, no assistant in the loop.
- Server-side token, never exposed to the browser; the game only holds a separate random office key.
- Runs on Freebuff's own free Site hosting, which stays up when Thomas's PC is off.
- All Freebuff-specific code is in one file (`worker.js`), easy to adjust if field names differ.

## 6. Verification status

Verified live (real network):

- Site deployed and served; health + hello with D1; control page in a browser (pending state, real login link, 2-second polling).
- `POST /api/auth/start` returns a real Freebuff login link; Freebuff status endpoint answers 401 -> worker reports `pending`; wrong secret 404; bad key 401; no sign-in 409.
- Mock tests: 24/24 worker checks pass; the patched game bridge was run in direct mode against a mocked site and passed; both patched game files pass `node --check`; the patch applies cleanly to the live source.

Inferred, **not verified against Thomas's account**:

- Exact fields in `/api/v1/cloud/history/projects` and `/chats` for status and PC/Cloud (`deviceExecution`, `deviceId`, `latestRun.*` were read from Freebuff's client code). `/api/office?debug=1` prints the real key names of the first project, first chat and first run to confirm or correct them.
- `POST /api/v1/cloud/sends` with bearer token and the `{gate, run}` body. The first Whip/Promote from the control page will show the real HTTP status and body in `/api/debug`; the send code is isolated in `handleAction`.

To check right after Thomas approves (he does not need to do these; they are for the next chat):

1. `GET /api/debug?key=OFFICE_KEY` -> `hasToken: true`, `tokenCheck.ok: true`, `tokenCheck.status: 200`.
2. `GET /api/office?key=OFFICE_KEY&debug=1` -> real projects/chats, plus `sample` key lists. If PC/Cloud or status look wrong, map the real fields in `normalizeChat`/`buildOffice`/`mapStatus` and `local` in the Worker.
3. Press Whip and Promote on the control page; `/api/debug` shows the last action responses. If `/api/cloud/sends` returns 400/404/415, adjust the URL/headers/body in `handleAction` using the error body it logs.

## 7. Limits and risks

- The API is Freebuff's internal app API, not a documented public API; Freebuff can change it. All breakage shows up in `/api/debug` and is fixable in `worker.js`.
- The CLI token may expire or be revoked. When Freebuff answers 401/403, `/api/office` returns `needsLogin: true` and the game shows the demo office; Thomas opens the site and presses Connect Freebuff again.
- Promotions depend on the model available to Thomas's plan; if `powerful` is not available, the send error is logged.
- Editing game files is left to the main chat: this branch adds only `direct-link/`.
