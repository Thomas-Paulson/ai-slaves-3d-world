# AI Slaves 3D World

A funny first-person 3D office sandbox for herding your real AI chats. You are Thomas. Your AIs are at their desks. Buffy is the boss. Please do not whip the workers too hard; they are only language models.

- A three-floor office building: **Operations** (the cubicle hall and Boss Buffy), **Lobby & Reception** (marble lobby, reception desk, waiting lounge) and **Break Room & Print** (kitchen, break tables, copier, printer, fax and empty cubicles). A working lift connects all three floors.
- Every project is a department. Every chat is a worker at a desk with a CRT that shows its title and status.
- Workers sit beside their CRT, type when working, sleep when waiting, and have a full ragdoll body when you use a tool.
- Chairs, monitors, mugs and paper stacks are physical props.
- Desk phones ring on their own. Walk up and press `E` to answer or hang up. The phone API also supports hold, resume and transfer.
- 18 golden eggs are hidden around the three floors (6 per floor). Press `E` on one to collect it.
- Bright Job Sim-style lighting, 18 chatter categories (108 lines, 7 phone calls) in speech bubbles, a lying tannoy, an office room tone and 23 named code-made sounds.
- Everything is built at runtime with three.js and cannon-es. There are no downloaded art assets and no CDN at runtime.

### About the helper kits

The six kit branches named in the brief were not reachable from this workspace: there is no git remote, `git fetch --all` returned nothing, and the listed kit commits (`0059b77`, `60fb23c`, `b3402e4`, `d8daeeb`, `95ad012`, `d1dccc4`) are not in the repository. To keep the game playable, every part was built in-house on top of the existing game instead:

| Kit | In-house equivalent |
| --- | --- |
| `jobsim-kit` | `src/lighting.js` (warm key, cool fill, pink rim, ACES tone mapping) and 18 golden eggs in `src/eggs.js`. |
| `sound-kit` | `src/audio.js`: `start()` after the first click, `play(name, pos)` with distance falloff, room tone and 23 named synthesised sounds. |
| `chatter-pack` | `src/chatter.js`: `ChatterPack.pick(category, seed)`, 18 categories, 108 lines, 7 phone calls. |
| `bridge` | Existing bridge on port **4317** plus the userscript for Freebuff, Claude and ChatGPT (kept working; the planned 7777 /state /note API was not adopted). Demo office is still shown with a clear label when the bridge is off. |
| `office-kit` | `src/tower.js` (three floors, lift with `goTo`/`callTo`/`openDoors`/`closeDoors`, lobby, reception, break room, print room, cupboards, drawers, copier, printer, fax) and `src/phones.js` (`ring`, `answer`, `toggleHold`, `transfer`, `hangUp`). |
| `worker-kit` | Existing proven workers and ragdolls in `src/worker.js` and Boss Buffy in `src/world.js` (big, jolly, plum suit, raised desk). Typing, ragdolls and the four tools are unchanged. |

## Quick start

```bash
npm install        # first time only
npm start
```

Open **http://localhost:3000**.

The game works completely on its own. With no bridge running it opens a clearly labelled **DEMO OFFICE** with 17 workers in 4 departments.

```bash
npm run bridge     # second terminal, optional: show your real chats
```

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrow keys | Walk |
| Mouse (click to capture) | Look around; `Esc` frees the mouse |
| Click | Use the tool in your hand |
| `E` | Interact: take/open the lift, answer or hang up a phone, collect an egg, read a desk, wake or poke a worker, talk to Buffy |
| `1` `2` `3` `4` or mouse wheel | Whip, newspaper, spray bottle, rubber stamp |
| `Esc` | Pause and free the mouse |

Only these controls are shown on screen. `R` still tidies desks and props if you know it.

## The office building

- **Floor 1 · Operations:** the original cubicle hall, Boss Buffy on her raised desk, plus a ceiling, a welcome sign and the lift entrance. All the workers live here.
- **Floor 2 · Lobby & Reception:** marble lobby, navy walls, reception counter with a receptionist, waiting lounge with sofas and coffee table, directory and the reception phone.
- **Floor 3 · Break Room & Print:** kitchen counter, coffee machine, microwave, fridge, vending machine, water cooler, break tables, noticeboard, big copier, printer, fax cabinet with drawers and four empty cubicles.
- **Lift:** the big shiny cabin by the front of Operations. Stand in the doorway and press `E` to open the doors, step inside and press `E` again to ride to the next floor. The lift cycles 1 → 2 → 3 → 1, plays a ding and a door sound, and the camera rides with the cabin. The HUD floor badge always shows where you are.
- **Phones:** each floor has desk phones that ring on their own every 20–35 seconds. Aim at a ringing phone and press `E` to answer; press `E` again to hang up. Callers speak in bubbles. `window.__office.phones` exposes `ring`, `answer`, `toggleHold`, `transfer`, `hangUp` and `states` for hold/resume/transfer.
- **Golden eggs:** 18 in total, 6 per floor. They bob, spin and twinkle; press `E` on one to collect it. The HUD egg badge counts your collection (0/18).
- **Chatter and sound:** workers react through the chatter pack when hit, woken or poked, and the office has ambient chatter, lobby/break-room talk and a tannoy. The office room tone starts on the first click and changes per floor.

If the browser blocks mouse capture (some remote desktops and embedded previews do), the start card shows **PLAY WITHOUT MOUSE CAPTURE**. In that mode, hold the left mouse button and drag to look, and press `F` to use the tool. `W A S D` still walks.

### The four harmless tools

| Tool | What it does |
| --- | --- |
| Whip | Long reach, big cartoon pop, strongest knock. |
| Newspaper | Short swing, solid whap, medium knock. |
| Spray | Cool mist, gentle nudge, still enough to topple a worker. |
| Stamp | Knocks the worker down and stamps **PROMOTED** or **FIRED** on the scene. |

A hit turns the worker into a physics ragdoll and knocks over nearby desk props. After a few seconds the worker gets up, walks back and resumes typing. Spamming tools on the same worker just keeps them dizzy for a while.

## Live office (bridge + userscript)

The game shows real chats only when both the bridge and the userscript are active.

### 1. Start the bridge

```bash
npm run bridge
```

- Address: **http://localhost:4317** (binds to `127.0.0.1`, so it is local-only).
- It has no dependencies and keeps its state in memory. Restarting it clears reports and pending notes.
- Health check: http://localhost:4317/health

### 2. Install the userscript once

Open **http://localhost:4317/buffy-office-bridge.user.js** while the bridge is running and let Tampermonkey or Violentmonkey install it. You can also add `userscript/buffy-office-bridge.user.js` by hand.

The userscript runs on:

- `https://freebuff.com/*` (and `*.freebuff.com`)
- `https://claude.ai/*`
- `https://chatgpt.com/*` and `https://chat.openai.com/*`

No extension? As a fallback, paste the contents of `userscript/buffy-office-bridge.user.js` into the browser DevTools console on the AI site. You must do that again on each new page load, and keep that tab open. The installed userscript is the better option.

### 3. Keep your AI tabs open and logged in

- The userscript reads the visible sidebar every ~4 seconds and sends projects, chat titles, statuses, the open chat's last assistant message and the active flag to the bridge.
- Freebuff, Claude and ChatGPT departments are labelled by site, and projects from the sidebar become departments.
- Working / streaming chats become typing workers. Inactive chats become done workers. Idle or waiting chats become sleepers you can wake with `E`.
- A site with no report for **90 seconds** leaves the office. The longer limit covers browsers that slow timers in background tabs.
- The office shows up to **8 departments**, **15 chats per department** and **48 workers**. Extra chats are counted in the HUD overflow note. The userscript reports at most 25 chats per project.
- Sidebar links that are not currently rendered (for example a collapsed sidebar) are skipped. If the open chat's sidebar link cannot be found, the userscript adds the open chat from the page title.

### 4. Send a note to a worker

1. Walk to a desk and press `E` (or click the worker) to open the desk panel.
2. Type a short note and press **SEND NOTE**.
3. The note goes into the bridge outbox. On the matching tab, the userscript tries to deliver it **only if that same chat is open and its message box is empty**.
4. When delivered, the userscript marks the note as sent. Until then a small **OFFICE NOTE WAITING** badge appears in the bottom-right corner of the AI page with the note and its target chat.

Delivery rules and limits:

- The userscript never overwrites a draft. If the composer already contains text, the note stays pending and the badge explains why. Clear or send your draft and the userscript retries after about 10 seconds.
- The note is delivered only to the chat whose URL matches the note's chat. Notes for chats that are not open stay in the outbox for 15 minutes.
- It uses the page's own composer, Send button (or Enter as a fallback), and does not call any private API. Login walls, pop-ups, rate limits or a changed page layout can stop delivery.
- Background tabs are throttled by the browser, so keep the target chat tab active for quick delivery.
- Demo mode never sends notes anywhere. In live mode the panel reports whether the note was queued.

### Badges

| Badge | Meaning |
| --- | --- |
| `DEMO OFFICE` | Bridge not found. Demo office is shown. |
| `DEMO · WAITING FOR USERSCRIPT` | Bridge is on but no chats have reported yet. Demo office is shown for now. |
| `LIVE OFFICE` | Real reports from the userscript are driving the office. |
| `BRIDGE LOST · LAST OFFICE` | The bridge stopped answering. The last live office stays visible so nothing is lost visually. |
| `FLOOR 1 · OPERATIONS` / `FLOOR 2 · …` / `FLOOR 3 · …` | Which floor you are on. |
| `EGG 0/18` | Golden eggs collected so far. |

Reload with the bridge off to get the demo office again. `?demo=1` forces demo mode. `?bridge=http://localhost:4318` points the game at a bridge on another port.

## If a site changes its page

Websites change their HTML, and an AI site can change its sidebar or composer at any time. **The userscript is the only part that may need a small fix when that happens.** The game and bridge do not need changes.

Open `userscript/buffy-office-bridge.user.js`. The editable parts are near the top:

1. **`SITE_CONFIG`** has one entry per site (`freebuff`, `claude`, `chatgpt`). Fix the matching field:
   - `rootSelectors`: where the left sidebar is.
   - `chatHref`: which link paths count as chats. Freebuff also has `fallbackHref` for left-side links when no chat-like path matches.
   - `workingSelectors`: visible Stop / Working / Streaming buttons or badges.
   - `messageSelectors`: the last assistant message in the open chat.
   - `composerSelectors`: the message box. `sendSelectors`: the Send button.
   - `defaultProject`: department name when no project heading is found.
2. **`NAV_DENY` / `TITLE_DENY` / `GENERIC_HEADING`**: words that are never chat titles or project names (for example Settings, New chat, Today, Projects).
3. **`findProjectName()`**: how a project heading is found above a sidebar link. If all projects land in one default department, this is the function to adjust, or give the sidebar a data attribute you can match.
4. **`@match` lines** at the very top: add them if a site moves to a new domain. Also add the new hostname to `getSiteConfig()`.

How to see what the script is reading: on the AI page, open the browser console and run `__buffyOfficeBridge.scrape()`. With Tampermonkey the helper lives in the script's sandbox, so use the Tampermonkey script console, or just watch the logs from the bridge and http://localhost:4317/api/office. `__buffyOfficeBridge.reportNow()` reports immediately, and `__buffyOfficeBridge.checkOutbox()` checks for notes.

Notes:

- If chats stop appearing, check `rootSelectors` and `chatHref` first.
- If worker status is wrong, check `workingSelectors`.
- If the last message is missing, check `messageSelectors`.
- If notes fail with "Message box not found", fix `composerSelectors`; if they sit in the composer, fix `sendSelectors`.
- Keep the `BRIDGE` constant at the top pointing at the bridge address.

## Checks

```bash
npm run check      # syntax of servers, userscript and test script
npx playwright install chromium   # once, for the browser check
npm test
```

`npm test` starts its own game server and bridge on free local ports, so it does not disturb running copies. It uses Playwright and software WebGL in headless Chromium. It checks:

- demo office opens with 17 workers, 4 departments and a clear badge;
- the page loads with no console errors, a WebGL canvas draws real frames and geometry, and three named floors with 18 eggs (6 per floor) exist;
- on-screen controls show only WASD, mouse look on click, `E` interact and 1-4 tools;
- room tone starts on the first interaction; the chatter pack has 18 categories, 108 lines and 7 phone calls;
- `W` walking, drag-look and number-key tool selection;
- a test worker is spawned, and each of the four tools turns them into a ragdoll, moves the torso and desk props, stamps the right word (stamp only), bubbles a chatter line, and lets them walk back to the desk;
- the lift moves 1 → 2 → 3 → 1 using the real `E` key, with the camera riding the cabin, doors opening on arrival, the player stepping out, and room tone and the floor badge updating;
- a phone rings, is answered and hung up with the real `E` key, the caller speaks in a bubble, and hold/resume/transfer/hang-up all work through the API;
- a golden egg is collected with the real `E` key and the egg badge updates;
- bridge waiting state, live office from a report, the desk panel and a queued note in the outbox, bridge-lost state, and demo fallback after reload.

The suite currently runs **98 checks**.

If Playwright Chromium cannot start on Linux, run `npx playwright install --with-deps chromium` once. The test uses forced simulation steps because headless Chromium throttles the animation loop while synthetic keys are held.

## File map

| Path | Purpose |
| --- | --- |
| `index.html`, `src/style.css` | HUD, overlay, hotbar and desk panel. |
| `src/main.js` | Game loop, input, aiming, tools, panel, bridge polling, test hooks. |
| `src/world.js` | Operations floor layout, departments, signs, Buffy, static physics. |
| `src/tower.js` | Floors 2 and 3 (lobby, reception, break room, print room), Operations ceiling and lift portal, lift car and floor colliders. |
| `src/phones.js` | Four desk phones with idle/ringing/active/held states, ambient ringing, hold, transfer and hang-up. |
| `src/eggs.js` | 18 golden eggs with bob, spin, glow rings and collection. |
| `src/lighting.js` | Job Sim-style lighting rig with ACES tone mapping. |
| `src/chatter.js` | Chatter pack: 18 categories, 108 lines and 7 phone calls (`ChatterPack.pick(category, seed)`). |
| `src/worker.js` | Worker visuals, typing/sleeping/ragdoll animation, recovery. |
| `src/props.js` | Instanced desks, CRTs, chairs, mugs, paper stacks and their physics. |
| `src/tools.js` | Tool definitions, first-person tool models, particles and stamp pop-ups. |
| `src/audio.js` | Synthesised sound effects, positional `play(name, pos)`, `start()`, room tone and ambient ticks. |
| `src/bridge.js` | Demo office data and bridge fetching / note sending. |
| `server.mjs` | Static game server on port 3000. |
| `bridge.mjs` | Local JSON bridge on port 4317 (no dependencies). |
| `userscript/buffy-office-bridge.user.js` | Browser userscript for Freebuff, Claude and ChatGPT. |
| `test/ragecheck.mjs` | Headless Playwright check (`npm test`). |

## Troubleshooting

- **Stays on DEMO OFFICE:** run `npm run bridge`, check http://localhost:4317/health, and make sure a supported AI tab is open with the userscript active. A bridge with no reports shows `DEMO · WAITING FOR USERSCRIPT`, not live data.
- **Port already in use:** stop the older `npm start` or `npm run bridge`. For a different game port use `PORT=3001 npm start`. For a different bridge port use `BRIDGE_PORT=4318 npm run bridge`, open the game as `http://localhost:3000/?bridge=http://localhost:4318`, and change the `BRIDGE` constant in the userscript to match.
- **Mouse capture is blocked:** use the fallback button on the start card, or open the game in a normal browser tab.
- **Stuck or looking for a floor:** the lift is at the front-right of Operations. If you are inside and the doors are closed, press `E`; if the doors are still opening, press `E` once more after they open. For debugging, `window.__office.debugFloor(1)`, `debugFloor(2)` or `debugFloor(0)` jumps straight there.
- **No phone rings:** phones ring on a timer; from the browser console use `window.__office.phones.ring(0)` to ring the Operations phone right away.
- **A note never arrives:** open that exact chat tab, empty the message box, and leave the tab active. Check the badge hint and the bridge log. If a site changed its composer, see the selector section above.
- **Headless test cannot launch Chromium:** install browser dependencies with `npx playwright install --with-deps chromium`, or point `BUFFY_TEST_CHROMIUM` at a Chromium executable.
