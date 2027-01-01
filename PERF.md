# Office performance

Measured before and after the frame-rate work, with no intended visual change.

## How it was measured

- Game served by `node server.mjs`, headless Chromium with SwiftShader (ANGLE), viewport **640×400**.
- Live feed with **21 workers loaded** (13 on the Operations floor shown at the start view; 1 on Lobby, 7 in the basement). Feed timestamp was refreshed by a route on the same 21-chat `live/freebuff.json`; the feed format was not changed.
- Camera at the lobby start view: `x=0, z=23.6, yaw=0, pitch=0`, floor 0.
- 20 warm-up animation frames, then **600 real animation frames**. After each game frame, `window.__office.getPerfInfo()` read `renderer.info.render` and `renderer.info.memory`.
- Texture memory is the visible-scene estimate: each shown texture counted once as `width × height × 4 bytes` (× 4/3 when mipmapped). `textures` and `geometries` are `renderer.info.memory` counts.
- Same script, camera, feed, viewport and frame count before and after. The machine is a shared 2-core VM, so headless SwiftShader frame times vary between runs; median and the spread of repeat runs are included.

Run command used for both sides:

```bash
node .shots/perf.mjs before 600 640 400
node .shots/perf.mjs after3 600 640 400
```

## Results

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Draw calls per frame (avg over 600) | **450.53** | **206.53** | **−54.2%** |
| Triangles per frame (avg over 600) | **222,980.67** | **185,456.49** | **−16.8%** |
| Average frame time (600 frames) | **375.74 ms** | **369.32 ms** | **−1.7%** |
| Median frame time | 350.0 ms | 333.3 ms | −4.8% |
| GPU textures in use | 38 | 36 | −2 |
| Geometries | 436 | 232 | −46.8% |
| Estimated visible texture memory | 66.39 MB | 58.83 MB | −11.4% |
| Console errors | 0 | 0 | — |

Draw calls and triangle counts were stable across every frame of the 600-frame runs (before: 448–454 calls, 222,902–223,110 triangles; after: 204–210 calls, 185,378–185,586 triangles).

Frame-time noise: on this shared VM the same after build measured 369.3 ms, 396.9 ms and 410.2 ms average on repeated 600-frame runs (median 333–367 ms), depending on other CPU load. A same-load check (120 frames, baseline copy and after build back to back) measured 392.8 ms vs 380.2 ms average, 366.6 ms vs 350.0 ms median. The rendering is fill/shadow bound in software SwiftShader, so the large draw-call and geometry cuts show more in CPU draw submission than in the software raster average.

## What changed

- **Static batching** (`src/batch.js`): static meshes with the same material, shadow flags, render order and coarse floor cell are merged into shared meshes. Applied per floor to the office shell/departments, Buffy's static chair/desk parts, tower floors, ceiling beams and ceiling light panels, and the lift cabin body. Animated parts (Buffy's head/torso/arms, meeting buttons, shop boxes, armory mounts, launcher button, basement drip, lift doors) stay separate.
- **Shared materials**: lift cabin parts now reuse one material per colour instead of creating a new material per box (same colours and lighting); other scene builders already shared materials by colour.
- **Worker instancing** (`src/worker.js`): the visible body parts of all workers (torso, head, hair, bun/tuft, face, two arms, two legs) are drawn with 9 shared `InstancedMesh` draws per visible floor instead of about 9 individual cast-shadow meshes per worker. Worker groups, animation, aiming, ragdoll meshes, coffee cups and build agents keep their existing behaviour.
- **Per-floor props** (`src/props.js`): desks, chairs, CRT monitors, keyboards, mugs, papers, PC towers, plants, screens, desk signs, basement tags and wall glows are now split into one group per floor, so props on floors that are not shown are not drawn. This removes the hidden upper-floor/basement props that were previously rendered on every floor.
- **Measurement hooks** (`src/main.js`): `getPerfInfo()` and `getSceneCounts()` report renderer counts and visible scene totals for repeatable checks. No UI or gameplay change.

## Screenshot comparison

The same four screenshots from the previous round were retaken after the changes (1440×900, same script and actions) and compared with the saved before images.

| Screen | Before file | After file | Pixel comparison | Confirmation |
| --- | --- | --- | --- | --- |
| Lobby start | `.shots/ref/00-start.png` | `.shots/00-start.png` | 0.01 mean channel difference; 0% pixels changed | Same Operation floor, HUD badges, stats text, workers, desks and launch screen. |
| Floor 2 lift | `.shots/ref/02-lift-floor2.png` | `.shots/02-lift-floor2.png` | 0.89 mean difference; 0.82% pixels changed | Same lobby scene, floor badge `FLOOR 2 · LOBBY & RECEPTION`, reception, signs, egg and worker bubble. Small differences are the animated lights and speech. |
| Bat hit | `.shots/ref/04-bat-hit.png` | `.shots/04-bat-hit.png` | 12.08 mean difference; 17.03% pixels changed | Same worker target, HUD text and toast, selected Bat slot, speech bubble and office layout. The ragdoll pose differs because physics and the screenshot frame land at slightly different times. |
| Worker note box | `.shots/ref/07-note-refresh.png` | `.shots/07-note-refresh.png` | 0.19 mean difference; 0.39% pixels changed | Same `AI slave office game` panel, report card, typed `Keep this note open`, worker name, source line `Freebuff live, updated just now`; panel stayed open through the real 30 s feed refresh. Small differences are the live ticker/animations. |

The 7-check live play driver also passed all checks after the changes (`walk`, `lift`, `phone`, `bat`, `build`, `egg`, `note`) with no console errors or warnings.

## Checks

- `npm run check` passed.
- Full `npm test` passed: **All 500 checks passed.**
