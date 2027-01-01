# AI Slaves 3D World

A funny first-person 3D office for your real AI chats. You are Thomas. Every AI chat is a worker at a desk. The worker's CRT screen and desk panel show the real chat title and status: `WORKING`, `WAITING`, `DONE`, `FAILED` or `IDLE`. Every project (game) gets its own room with glass walls and a big wall screen that shows that project. Every desk has a sign with the worker's name and job.

The live Freebuff chat state comes from a file in the repo (`live/freebuff.json`). The game reads it straight from the site, so your real Freebuff chats show on the public site **with your PC off**. If that file is older than 60 minutes, the game falls back to `live/activity.json`: real GitHub activity (commits, open issues and open pull requests) collected every 15 minutes by a GitHub Actions workflow with no extra secrets. Fake "demo" workers are shown only when the feed, the GitHub activity file and the local bridge all have nothing, and the screen says **DEMO OFFICE** when that happens.

The building has three floors: **Operations** (cubicle hall and Boss Buffy), **Lobby & Reception**, and **Break Room & Print**. A lift connects them. The ground floor has **corridor signs**, a big central **game launcher screen** that opens the finished game, and a small **Game Shop** with boxed games you can pick up and look at. The Lobby has a **Meeting Room** with five buttons that post a preset message to a worker's chat, and the Break Room floor has an **Armory** with a baseball bat and a cartoon gun you can take off the wall. Every desk has a **glowing PC tower** (its light pulses gently), a **small plant**, a **keyboard** and a **coffee cup**, and every worker **types at the desk and sips coffee now and then**. The break area on the Break Room floor has a **couch**, a **vending machine** and a **water cooler**. Desk phones ring, 18 golden eggs are hidden around the floors, and there are four harmless starter tools: whip, newspaper, spray and stamp.

## Start here (Windows PC)

Do these steps in order.

1. **Install Node.js.** Download the LTS version from <https://nodejs.org> and install it with the default options. Node 18 or newer is needed.
2. **Open a terminal in this folder.** In File Explorer, open the game folder, click the address bar, type `cmd` and press Enter.
3. **Install the game's packages.** Type this and press Enter:
   ```bat
   npm install
   ```
4. **Start everything with one command:**
   ```bat
   npm start
   ```
   This starts the game server on port **3000** and the bridge on port **7777**. Keep this window open while you play. Press `Ctrl+C` to stop both.
5. **Open the game:** <http://localhost:3000>.
6. **Add the userscript to Tampermonkey.** First install the Tampermonkey extension in your browser if you do not have it. Then open <http://localhost:7777/buffy-office-bridge.user.js> while the bridge is running, and click **Install** in Tampermonkey. (You can also add the file `userscript/buffy-office-bridge.user.js` by hand.)
7. **Reload the three site tabs:** Freebuff (<https://freebuff.com>), Claude (<https://claude.ai>) and ChatGPT (<https://chatgpt.com>). Keep them open and logged in. The userscript reads each visible sidebar every few seconds.
8. **Check the connections.** Open the bridge status page: <http://localhost:7777/>. Each site should say **Connected** with its chat count. If a site says **Not connected**, reload that tab and check that the userscript is switched on in Tampermonkey.
9. **Reload the game tab.** The badge should say **LIVE OFFICE** and real chats should sit at the desks.

The game polls the bridge every second for state and rebuilds the workers from it. One worker per real chat. Chats are grouped by project into departments, and the three sites come in as departments too. If the bridge stops, the last live office stays with a **BRIDGE LOST** badge. If you open the game with the bridge off, you get the clearly marked **DEMO OFFICE** instead.

### Send a note to a worker

Walk up to a worker and press `E`. The desk panel opens with the note box; a sleepy worker wakes at the same time. You can also walk up to a desk monitor and press `E`. Type a short note and press **SEND NOTE**. The game posts it to the bridge (`/note`). The bridge queues it. The userscript on the matching site picks it up from `/notes` and types it into the real chat.

A note is delivered only when that exact chat is open and its message box is empty. The userscript never overwrites a draft. While a note waits, a small **OFFICE NOTE WAITING** badge shows in the bottom-right corner of the AI page. Demo notes go nowhere.

### Talk to a worker (free text, free model)

At the bottom of the desk panel is **Talk to this worker (free model)**: a text box and a **SEND** button. Type any words and press **SEND** (or `Ctrl+Enter`). The game posts `{ action: "message", chatId, text, preset: "free" }` to the Direct Link action route (`POST /api/action`), the same route the whip uses (`action: "whip"`) and the PROMOTED stamp uses (`action: "promote"`, preset `powerful`). Direct Link is on when the game is served by the Direct Link site (`.freebuff.site`), or once with `?direct=https://your-site.freebuff.site&directkey=OFFICE_KEY` (the game remembers both values).

- The send only works with the Direct Link site, the office key and a connected Freebuff sign-in. If anything is missing (no link, no sign-in, the link is down), the panel shows a plain **Not sent.** line with the reason, keeps the words in the box, and shows no sent tick. A **Sent ✓** tick appears only when the route really returned success.
- The panel keeps your sent words under **You:**. The worker's reply is shown under **Worker:** when the live office feed brings it; the game never makes up a reply.
- Your typed message, the sent words and the reply stay on screen when the 30 second feed refresh rebuilds the office, as long as that chat is still there.

### Basement: local (on-computer) chats

The basement is one floor below the office (floor `B`), reached by the lift. When a project in the live feed is marked local (`project.local: true` or `project.project: { local: true }`), all its chats go to the basement instead of a department room. Nothing is invented: the basement worker count always matches the local chats in the feed.

- **Damp, dirty and dim**: a lower ceiling than the office floors, cold blue-green lights, concrete floor with stains and puddles, exposed ceiling pipes with a dripping pipe, hanging cables, and a boiler and fuse box with a hum and cold glow. The room tone switches to a low basement hum and an occasional pipe drip.
- **Desk signs and hours since last move**: every basement worker keeps the same desk sign and name plate (worker name and job), and a small dark tag on the desk shows how many hours since that chat last moved (from the chat's `updated` time in the feed).
- **Monitors face the wall**: each basement monitor faces the wall behind the desk, away from the worker, and its cold glow lands on the wall behind the desk.
- **Same workers, same ragdoll**: basement workers use the same worker models and the same ragdoll, so tools and the whip work down there too.
- **Lift panel**: while you stand in the lift, a lift panel lists every floor (Basement, Operations, Lobby & Reception, Break Room & Print). In the basement the panel stays beside the lift so you can ride straight back up; the `E` prompt in the lift also offers **Take the lift to Operations**.

### Ground floor: corridor signs, game launcher and Game Shop

- **Corridor signs**: five chunky arrow boards stand along the Operations corridor. They point to the three ground-floor game rooms (**Operations West**, **Operations East** and the **Entrance Wing**) and, by the lift, to the **Lobby · Reception · Meeting Room** (floor 2) and the **Break Area · Break Room · Armory** (floor 3).
- **Game launcher screen**: a big screen hangs over the central aisle at the back of the entrance area, with a red **LAUNCH!** button on a pedestal beside it. The screen says what it launches: **AI SLAVES 3D WORLD — the finished game**, the game's own page address, and `LAUNCHES: THE GAME'S OWN PAGE — OPENS IN A NEW TAB`. Aim at the screen or the button and press `E` (or `ACT`). The game opens its own page (`index.html`, next to the page you are on) in a new tab, and the screen and toast show `LAUNCHED`. If the browser blocks the new tab, the page opens in the same tab instead. The launcher works in demo mode and live mode alike.
- **Game Shop**: a small stall on the front wall, right of the entrance poster, with three shelves and six boxed games: **AI Slaves 3D World**, **Meeting Room Mayhem**, **Lift Simulator 3000**, **Golden Egg Hunt**, **Cubicle Racer** and **Bonk! The Home Version**. Every box shows a game name, a drawn cover and a price tag (`$19.99`, `$14.99`, `$9.99`, `$12.99`, `$16.99`, `$7.99`). Aim at a box and press `E`: the box comes off the shelf, and a card shows the game in your hands with a big drawn cover, the name, the price and a tagline. Press **PUT IT BACK**, `E` again or `Esc` to return the box to its shelf.

### Desk details, break area and worker idle life

- **Every desk**: a dark PC tower with a glowing side window, front panel and top strip (the glow pulses gently, each desk on its own soft phase and colour: cyan, pink, amber, green, purple or orange), a small potted plant, a keyboard and a coffee cup. The keyboard and coffee cup are the same desk props you can knock over with the tools.
- **Break area (Break Room & Print, floor 3)**: a teal couch with cushions and a low coffee table on a navy-and-gold rug, next to a hanging **BREAK AREA · SIT. SIP. STARE.** sign. The room also holds the blue-and-pink vending machine and the water cooler. Take the lift to floor 3 to see it.
- **Worker idle life**: working workers type at their desk with both hands tapping the keyboard. Every worker at a desk breathes, shifts and, every 8.5 to 10.5 seconds, lifts a little coffee cup to their mouth and takes a sip. The sips are staggered, so neighbours do not all sip at once. Workers stop sipping while knocked over and walk back to the desk.

### Build mode (sandbox)

Press `B` (or tap **BUILD** on a phone) to open the build tray. It is a simple sandbox for the office:

- The tray holds seven things: **Chair**, **Desk**, **Plant**, **Box**, **PC Tower**, **Couch** and **Agent Worker**. Each has a big drawn icon and a big label.
- Tap a thing in the tray, then tap the floor to place it. The new thing is selected at once (a yellow ring shows it), and the tray stays open for the next thing. Placing or binning a thing plays a small sound made in code by the game's sound kit.
- Tap a placed thing to select it. Use **Move** and then tap the floor to move it, **Turn left** / **Turn right** (or the `Q` and `E` keys) to turn it in 45-degree steps, or **Bin it** to remove it.
- **Agent Worker** places a real worker who stands in the office. Select the agent and type in the **Worker name** box to rename it (or press **Save name**). **Talk (note box)** opens the same desk panel with the note box, or walk up and press `E`. The agent answers with a speech bubble. A live feed refresh does not close the note box of a placed agent, and the last note and reply stay with the agent, also after a page reload. A selected agent also becomes the target of the Meeting Room buttons. Sandbox agents never count as desk workers, so the HUD and desk counts stay the same. Tools and the whip work on them too: they fall over and walk back to their spot.
- Build mode works on all three floors. The tray opens where you stand, and things go down on the floor you are on. Things stay on the floor where you placed them when you take the lift; the ground floor, the Lobby and the Break Room floor each keep their own things, and the tray only shows what is on your floor.
- Everything you place is saved in the browser and loaded back when the page opens: each thing and agent keeps its floor, spot, turn, name and (for agents) the desk, last note and last reply. The save is stored in the browser under the key `aiSlaves3d.build.v1`.
- A small **RESET** button in the tray puts the office back to how it started. It asks once before it clears the placed things and agents, and it also forgets the save.
- While the tray is open, walking and looking pause, the camera tilts down to show the floor, and the tray folds the item grid away while you move something.
- On a phone, the tray is a clean bottom sheet: two big items per row with big labels, one small **RESET** in the header, and one big **DONE** button closes it with one tap. The **BUILD** button sits next to USE and ACT. In landscape the tray switches to four items per row so it still fits.

### Meeting room (Lobby, floor 2)

The Meeting Room is the glass-walled room on the left side of the Lobby floor. A long table holds five chunky buttons on its front console: **Progress**, **Blockers**, **Code review**, **Challenge** and **Praise**. Aim at one and press `E` (or `ACT` on touch). The button presses down and posts its label as a note to a worker's chat through the same bridge route as the desk note box (`/note`). The big screen on the back wall shows who will get the message and the last message sent.

The message goes to the worker whose desk you opened or poked last. If you have not picked a worker yet, the room picks the worker nearest to it. In the demo office and in the read-only Freebuff live feed, a button press explains that messages need the bridge and the userscript, just like the note box.

### Armory (Break Room floor, floor 3)

The Armory is the glass-walled room on the right side of the Break Room & Print floor, between the cubicles and the lift. A wooden rack on the back wall holds a **baseball bat** on the left and a **gun** (with an orange tip) on the right. Aim at one and press `E` (or `ACT`) to take it. The item leaves the rack, its hotbar slot (`5` Bat, `6` Gun) appears and it becomes the tool in your hand. The rack shows a `TAKEN` card for each item you remove.

- **Baseball bat**: a short, heavy swing. If you hit a worker with it, the worker says **"Ow! I'm calling human resources!"** and a moment later adds **"Buddy, I am HR."**
- **Gun**: a long-range cartoon shot with a muzzle flash and a loud bang. A hit knocks the worker over and gets a shout, like the other tools.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrow keys | Walk |
| Mouse (click to capture) | Look around; `Esc` frees the mouse |
| Click | Use the tool in your hand |
| `E` | Interact: lift, phones, eggs, desks, workers, Buffy, meeting buttons, armory rack, launcher screen/button, game shop boxes (press again to put a box back) |
| `E` at a monitor | Open that worker's latest report: picture, file name, date and status |
| `A` `D` at a monitor | Switch between the reports (or use the Previous / Next buttons) |
| `1` `2` `3` `4` or mouse wheel | Whip, newspaper, spray bottle, rubber stamp |
| `5` `6` or mouse wheel | Baseball bat and gun, after you take them from the Armory |
| `B` | Open or close the build tray (tap `BUILD` on touch) |
| `Q` `E` in build mode | Turn the selected thing left or right in 45-degree steps |
| `Esc` | Close the build tray or desk panel; pause and free the mouse |

On a phone or touch screen: use the left stick to walk, drag on the picture to look, and tap `BUILD`, `USE` or `ACT`. Touch buttons show only on touch devices. If the browser blocks mouse capture, the start card offers **PLAY WITHOUT MOUSE CAPTURE**.

## Live Freebuff feed (works with your PC off)

The file `live/freebuff.json` holds the live Freebuff chat state. **Buffy refreshes this file on every wake**, reading it from Thomas's real Freebuff chats and writing it to the repo. You do not need to run anything for the Freebuff feed.

### GitHub activity fallback (no PC, never stale)

`live/freebuff.json` is always the first choice. When its `updatedAt` is older than **60 minutes** (or the file is missing or empty), the game reads `live/activity.json` instead. A GitHub Actions workflow (`.github/workflows/github-activity.yml`) runs every **15 minutes** (and on `workflow_dispatch`), runs `scripts/collect-activity.mjs` with the default workflow token (`GITHUB_TOKEN`, no extra secrets), and commits the result to `live/activity.json` on `main`.

- The script reads the public GitHub API for Thomas's repos: recent commits, open issues and open pull requests. Private or missing repos return nothing and are skipped without failing the run.
- Each entry has `repo`, `kind` (`commit`, `issue` or `pr`), `title` (the commit message first line or the real issue/PR title), `author` and a real ISO `timestamp`.
- In the office, one repository is one department. A commit is a worker with status `done`, with the real commit message on the desk. An open issue or pull request is a worker with status `working`, with the real title.
- The header line says **Real GitHub activity, collected HH:MM UTC (… ago)**, the badge says **GITHUB ACTIVITY**, and the start overlay names real GitHub activity and the collection time. No made-up activity is shown.
- Fallback order: fresh `live/freebuff.json` → `live/activity.json` → local bridge → demo office.

The game fetches `live/freebuff.json` with a relative path, next to the page itself. That works on GitHub Pages and on `http://localhost:3000` alike. It fetches once on load and then every **30 seconds**.

- When the file loads, the office is rebuilt from it: one department per project, one worker per chat. The real chat title shows on the screen and desk panel, and the real status shows as `WORKING`, `WAITING`, `DONE`, `FAILED` or `IDLE`.
- Departments live inside the old three-floor office: the ground-floor Operations hall, the Lobby & Reception floor and the Break Room & Print floor. Each project gets its own room with glass walls, a big wall screen that shows that project (its name, site and live worker statuses), a desk for every chat and a sign that fits the room. You still get Buffy, the red carpet, the lift, reception, phones, the break room, the printers and the egg hunt.
- Every desk has a sign with the worker's name and job. The name is picked from the chat's ID, so it never changes. The job comes from the chat title (for example `Game Dev`, `Sound & Music Dev` or `Bridge Engineer`).
- Walk up to a monitor and press `E` to read that worker's latest report. The report card shows a picture, the file name, the date and a status such as `Verified`, `Stopped early`, `In progress`, `Waiting` or `Idle`. Press `A` or `D` (or the Previous / Next buttons) to switch between reports. The worker's own reports come first, then the reports of the other workers in the same room.
- A small line in the corner names the source and the age, for example **Freebuff live, updated 4 min ago**. The badge says **FREEBUFF LIVE**.
- If the file is missing, empty or broken, the game falls back to the **local bridge** when it is running. If the bridge is off too, it shows the **demo office** with its **DEMO OFFICE** label.
- The same corner line always names the source: `Freebuff live`, `This PC bridge` or `Demo data`.
- Desk notes are read-only for feed workers, because the feed is a file. Notes need the local bridge and the userscript.

**Claude and ChatGPT still come only from your PC.** The feed file holds Freebuff chats only. To see Claude and ChatGPT live, keep the bridge and the Tampermonkey userscript running on your PC as described below. The browser userscript is the only way to read those two sites live.

The file looks like this:

```json
{
  "updatedAt": "2026-12-30T10:41:00Z",
  "source": "freebuff",
  "projects": [
    { "name": "AI slaves 3d world", "chats": [ { "id": "c5dfec8c", "title": "AI slave office game", "status": "done", "updated": "2026-12-30T10:41:07Z" } ] }
  ]
}
```

`status` is one of `working`, `waiting`, `done`, `failed` or `idle`. Chats are grouped into departments by their project name. A chat can also have `updated` (the date of its last run) and a `reports` list, newest first:

```json
"reports": [
  { "file": "reports/2026-12-29-feed-done-chat.html", "date": "2026-12-29T09:15:00Z", "status": "Verified", "summary": "All good. Shipped." },
  { "file": "reports/2026-12-28-feed-done-chat-early.html", "date": "2026-12-28T18:02:00Z", "status": "Stopped early", "summary": "Stopped after the first pass." }
]
```

When a chat has no `reports` list, the game makes one report from the chat itself: the file name is `reports/<date>-<title>.html`, the date is the chat's `updated` time, the status is `Verified` for `done`, `Stopped early` for `failed`, `In progress` for `working`, `Waiting` for `waiting` and `Idle` for `idle`, and the picture is drawn in code. A report can also point at a real image with an `image` field (a path next to the game page). The building has 9 rooms in total (3 on each floor). When there are more projects than rooms, the largest rooms are split in two so rooms are reused, and the biggest projects get the roomiest rooms first. The office holds up to 18 departments, 15 chats per department and 48 workers. If a project has more chats than its room has desks, the sign shows `+N more` and the HUD counts them as `in the cloud`.

## Bridge routes

The bridge is the small local server in `bridge.mjs`. It binds to `127.0.0.1` only and keeps its state in memory, so restarting it clears reports and notes.

| Route | Who calls it | What it does |
| --- | --- | --- |
| `GET /` | You | Status page: one row per site, **Connected** or **Not connected**. |
| `GET /health` | You, tests | JSON health with per-site status and counts. |
| `POST /ingest` | Userscript | One site sends its visible sidebar chats (project, title, status, last message). |
| `GET /state` | Game | Projects and chats for the workers. |
| `POST /note` | Game | Queue a note for one chat. |
| `GET /notes?site=...&chatId=...` | Userscript | Pending notes for that site (and chat). |
| `POST /note-result` | Userscript | Mark a note `sent`, `failed` or still `pending`, with an error text. |

A site leaves the office after 90 seconds with no report. This covers browsers that slow timers in background tabs. The bridge sends CORS headers, so the game page on `http://localhost:3000` can call `http://localhost:7777` with no error. Userscript calls go through `GM_xmlhttpRequest`, so HTTPS pages can reach `http://localhost:7777` with no mixed-content error.

If the port is busy, stop the older window. For other ports: `set PORT=3001` and `set BRIDGE_PORT=7778` before `npm start`, then open the game as `http://localhost:3001/?bridge=http://localhost:7778` and change `const BRIDGE` on line 180 of the userscript to match. `?demo=1` forces demo mode. `npm run bridge` or `npm run game` starts only one part.

## When a site changes its page

Websites change their HTML, and an AI site can change its sidebar or message box at any time. **Page changes can break the selectors.** When that happens only the userscript needs a small fix. The game and the bridge stay the same.

Open `userscript/buffy-office-bridge.user.js`. **`ADAPTERS` on lines 35–172 is the only place to change.** It has one entry per site: `freebuff` (line 36), `claude` (line 83), `chatgpt` (line 127). Fix the matching field inside the site's entry:

| Field | Lines (Freebuff / Claude / ChatGPT) | Fix it when… |
| --- | --- | --- |
| `rootSelectors` | 40 / 87 / 131 | Chats stop appearing. This is where the left sidebar is. |
| `chatHref` | 51 / 95 / 141 | Wrong links count as chats, or chats are missing. This regex matches chat link paths. |
| `workingSelectors` | 53 / 97 / 143 | A working chat shows the wrong status. This finds the visible Stop / Working / Streaming button or badge. |
| `messageSelectors` | 61 / 104 / 150 | The last message on the desk panel is missing. |
| `composerSelectors` | 68 / 111 / 155 | Notes fail with "Message box not found". This is the message box. |
| `sendSelectors` | 75 / 119 / 164 | A note is typed but not sent. This is the Send button. |

- If chats appear under the wrong department name, look at `findProjectName()` on line 509. It finds the project heading above a sidebar link.
- If idle / working / done status words are not recognised, look at `normalizeStatus()` on line 418.
- `const BRIDGE` on line 180 must point at the bridge address.

Every lookup is inside `try/catch`, and the script never throws into the page. With the bridge off it does nothing quietly. To see what the script reads, open the browser console on the AI page (or the Tampermonkey script console): `__buffyOfficeBridge.scrape()` shows what it found, `__buffyOfficeBridge.reportNow()` reports at once, and `__buffyOfficeBridge.checkOutbox()` checks for notes.

Notes: Delivery uses the page's own message box and Send button; it does not call a private API. Logged-out pages, pop-ups, rate limits or a changed page layout can stop delivery. Keep the target chat tab active for the fastest pickup.

## Checks

```bat
npm run check
npm test
```

`npm run check` checks the syntax of the launchers, servers, collection script, userscript and test script. `npm test` starts its own game server and bridge on free local ports with a headless browser and checks **500 items**, including:

- all 18 real chat titles from `live/freebuff.json` as workers, grouped under their 9 projects, with the real statuses and the **Freebuff live, updated …** age line;
- the 9 live departments placed in rooms on all three floors (12 live workers on Operations, 3 in the Lobby & Reception, 3 in the Break Room & Print), upper-floor workers at their own floor height, and no flat list of chat titles in the page;
- all 9 project rooms with glass walls and a big wall screen, and every desk with a sign that shows a worker name and job;
- pressing E at a monitor opening the worker's latest report with a drawn picture, file name, date and status (`Verified` for done, `Stopped early` for a stopped run), and `A` / `D` switching reports (and typing A or D in the note box does not switch reports);
- a 12-project feed reusing rooms (two departments per room) with no project or chat pushed out;
- a 390x844 phone page with the real feed: CLOCK IN, a drawn 3D office, 18 workers at desks, the lift working with the touch button, the **FREEBUFF LIVE** badge and age line, and no console errors;
- all five feed statuses (working, waiting, done, failed, idle) mapping to the right workers, and an updatedAt 4 minutes old showing **4 min ago**;
- an empty file and a missing file both falling back to the demo office with the **DEMO OFFICE** label and the **Demo data** source line;
- the demo office with the bridge off, and the fallback after the bridge stops;
- sample `/ingest` posts for Freebuff, Claude and ChatGPT, then real worker titles and statuses (working, waiting, done, failed, idle) in the 3D office instead of demo names;
- the status page and `/health` showing all three sites connected;
- ground-floor corridor signs pointing to each game room and the break area, the big launcher screen opening the game's own page in a new tab and saying on screen what it launches, and the Game Shop's six boxed games each showing a name, a drawn cover and a price, with pickup, look card and put-back;
- build mode: `B` and the phone **BUILD** button open a tray of seven things; each one places on the floor, selects, moves, turns with `Q` / `E` and bins; a placed agent can be renamed by typing, talked to with the existing note box and targeted by the meeting buttons without changing desk worker counts; build mode works on floors 2 and 3, placing on the floor you stand on and keeping each thing on its own floor when the lift moves; placed things and agents (floor, spot, turn, name and desk) are saved to the browser, loaded back on a page reload, and cleared by **RESET** after one question; a placed agent's note box stays open with its typed text through a live feed refresh, and its last note and reply survive a reload; placing and binning a thing each play a small procedural sound; and the 390x844 phone tray keeps big items, big labels, a small **RESET** and a one-tap **DONE**, in portrait and landscape;
- the sound kit wired into play: a whip hit plays the whip crack, placing or picking up an object plays a whoosh, a desk phone rings and answers, a typing worker plays short typing bursts, and the lift plays its door, motor and ding sounds, each on the real action with a small random pitch so repeats differ; all other cues (clicks, meetings, the bat and gun, the shop, the build tray and RESET) go through the same sound mixer and are recorded when they play;
- every desk's glowing PC tower (pulsing light in several colours), small plant, keyboard and coffee cup; the break area's couch, vending machine and water cooler; and worker idle life: typing arms, no frozen worker, every worker sipping coffee at a staggered time with the cup in hand;
- the Meeting Room's five buttons (Progress, Blockers, Code review, Challenge, Praise) each posting their label to the selected worker's chat through `/notes`, and the same buttons explaining they are read-only in the live feed;
- the Armory's bat and gun coming off the wall with `E`, the bat hit making the worker say "Ow! I'm calling human resources!" and then "Buddy, I am HR." in order, and a gun hit getting a reaction line;
- a note typed at a desk reaching `/notes` for the right chat, and `/note-result` marking it failed then sent;
- Talk: the worker panel has a Talk box and **SEND** on desktop and phone (big touch sizes on the phone); pressing Send posts the exact typed words to `POST /api/action` with `action: "message"`, the chat id and `preset: "free"`, and carries the office key; a failed send shows the **Not sent.** line, keeps the words and shows no tick; a successful send shows **Sent ✓**; the worker's reply from the feed is shown under **Worker:**; the panel, typed draft, sent words and reply survive a feed refresh (with a changed layout and with the same layout); a whip and a PROMOTED stamp still post `whip` and `promote` through the same route; with no link, Talk calls no route and says it did not send;
- basement: a feed with a local project puts every local chat in the basement and none in a department room, while the upstairs project keeps its room; the basement worker count matches the local chats in the feed; every basement worker keeps a desk sign, and the tag shows the hours since that chat last moved; every basement monitor faces away from its worker with its glow on the wall behind the desk; the basement room is damp, dirty and dim (low ceiling, puddles, stains, pipes, drip, cable, boiler and fuse box); the lift panel lists all four floors and rides down to the basement (`FLOOR B · BASEMENT`), then the panel on the basement shows every floor and rides back up to Operations; and a whip in the basement knocks the same worker ragdoll over and the worker gets back up to its desk;
- GitHub activity fallback: the workflow file exists with a 15-minute schedule, `workflow_dispatch`, the workflow token and the collection script, and the script reads commits, issues and pull requests from the GitHub API; with a stale `live/freebuff.json` and fresh `live/activity.json` the page shows GitHub workers in repo departments (commit = done, issue/PR = working, real titles on desks), the **GITHUB ACTIVITY** badge and the real header line with the collection time, with no stale Freebuff chats and no console errors; with a fresh `live/freebuff.json` the page shows all 18 Freebuff chats in 9 projects exactly as before and ignores the activity file;
- the userscript parsing and starting without errors, with one `ADAPTERS` object at the top;
- the game checks: tools, ragdolls, lift, phones, golden eggs, touch controls at phone sizes.

The first time, run `npx playwright install chromium` if the browser is missing.

## Files

| Path | Purpose |
| --- | --- |
| `start.mjs` | `npm start`: runs the game server and the bridge together. |
| `server.mjs` | Static game server on port 3000. |
| `bridge.mjs` | Local bridge on port 7777 with the routes above and the status page. |
| `live/freebuff.json` | Live Freebuff chat state, refreshed by Buffy on every wake. The game reads it from the site first. |
| `live/activity.json` | Real GitHub activity written every 15 minutes by the `github-activity` workflow; the fallback when `live/freebuff.json` is older than 60 minutes. |
| `scripts/collect-activity.mjs` | Collects real commits, open issues and open pull requests for Thomas's repos from the public GitHub API into `live/activity.json`. |
| `.github/workflows/github-activity.yml` | Runs the collection script every 15 minutes (and on `workflow_dispatch`) with the workflow token and writes `live/activity.json` to `main`. |
| `src/bridge.js` | Game side: reads the live feed every 30 seconds (or `/api/office` from the Direct Link site), polls the bridge `/state` every second, posts `/note`, sends Direct Link actions (`sendAction`: whip, promote, message) to `/api/action`, holds the demo office. |
| `src/reports.js` | Worker names and jobs for the desk signs, report data from each chat, the report picture and report date/status helpers. |
| `src/main.js` | Game loop, input, tools, desk panel, meeting buttons, armory pickups, launcher screen, Game Shop look card, build mode hooks, badge. |
| `src/build.js` | Build mode (`BuildMode`, `BUILD_ITEMS`, `BUILD_STORAGE_KEY`): the sandbox tray, item meshes, placing, selecting, moving, turning, binning, sandbox agent workers, saving/loading/reset in browser storage, tray UI and the `window.__office.build` inspection API. |
| `src/worker.js`, `src/props.js`, `src/world.js` | Workers, desks, CRTs, desk signs, departments. `world.js` places each department in a glass-walled room with a big wall screen (`ROOM_DEFS`, `computeLayout`); local (on-computer) projects go to the basement instead (`BASEMENT_STYLE`). `props.js` adds each desk's glowing PC tower and small plant (`getDeskSummary`), and for basement desks the wall glow, hours-since-last-move tag and monitor facing data; `worker.js` adds typing arms and the staggered coffee sip. |
| `src/audio.js`, `src/soundkit.js` | `audio.js` is the game's sound mixer: it plays the wired actions (whip, place, pickup, phone ring and answer, desk typing, lift) from the procedural sound kit in `soundkit.js`, with a small random pitch, and keeps the older built-in sounds as fallback. `soundkit.js` is the finished sound kit copy (no audio files). |
| `src/tower.js`, `src/phones.js`, `src/eggs.js`, `src/lighting.js`, `src/chatter.js`, `src/tools.js` | The other floors, lift, phones, eggs, lighting, sound, chatter and tools. `tower.js` also builds the Meeting Room (`MEETING_BUTTONS`, five labelled buttons and a live screen), the Armory (bat and gun wall mounts), the ground-floor corridor signs (`CORRIDOR_SIGNS`), launcher screen (`LAUNCHER`), Game Shop (`GAME_SHOP`, `SHOP_GAMES`, six boxed games with drawn covers), and the floor-3 break area lounge (`BREAK_AREA`: couch, coffee table, sign, next to the vending machine and water cooler). |
| `userscript/buffy-office-bridge.user.js` | Tampermonkey script for Freebuff, Claude and ChatGPT. `ADAPTERS` at the top holds the selectors. |
| `test/ragecheck.mjs` | Headless check (`npm test`). |
