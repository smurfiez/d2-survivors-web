# Audit: robustness, 2026-10-20

What happens when something goes wrong. The audit covers:

* an exception in the game loop, a skill, rendering, audio or asset loading;
* the saved data: versions and old saves, corrupt and partial writes, a full or refused localStorage, Safari's private
  mode and storage limits, the desktop app's save on disk, export and import;
* crash recovery: autosaves, resuming after a crash, a closed tab or a reload, and leaving a run by accident;
* the browser's limits: WebGL context loss, memory over long runs;
* what a crash leaves us to diagnose.

Code: `main.ts`, `Game.ts` (the loop, travel, the run's saves), `diagnostics.ts`, `display.ts`, `renderScale.ts`,
`frameStats.ts`, `meta.ts` (the save), `saveTrouble.ts`, `runSave.ts`, `resume.ts`, `saveTransfer.ts`, `report.ts`,
`oneTab.ts`, `previewStorage.ts`, `monsterBank.ts`, `sprites.ts`, `textureOrigins.ts`, `audio.ts`, `assets.ts`, and the
desktop app's `desktop/main.ts` and `desktop/persist.ts`. Pixi is 8.22.0.

Line numbers are at `f9868aba` (origin/batch/next), the commit audited. The live build, 20261020.1 (`103a6089`),
already has the save-reader fixes HOR-1017/HOR-1005 (`9479437a`), HOR-1089 (`8a188b7e`) and HOR-994's render fix
(`47db815e`).

The earlier audits under `docs/audits/` and Linear were read first. Nothing here re-files them. HOR-1113 (a mouse's side
button left the run) already has its fix on `claude/hor-1113-mouse-back-button` (`44095f2d`, In Review). It's
referenced below, not redone.

## Summary

Eleven findings. Ten are new and filed in Linear (Backlog, project D2 Survivors). Four of them are fixed, each on its
own branch from origin/batch/next with a test that fails before and passes after.

| | Severity | Issue | Status | Effort |
|---|---|---|---|---|
| 1 | **S2** | HOR-1244: a crash or a killed tab leaves nothing to diagnose. The next page's report says "No errors" at uptime 0:41, and there's no error tracking | **fixed**, `claude/hor-1244-session-trail` | S |
| 2 | **S2** | HOR-1245: in the desktop app a crashed game page stays black until the player quits and restarts the app | **fixed**, `claude/hor-1245-desktop-page-crash` | S |
| 3 | **S2** | HOR-1113: a mouse's side button left a 50-minute run (player report) | fixed, `claude/hor-1113-mouse-back-button` (In Review) | S |
| 4 | **S2** | HOR-1255: Safari can delete the save on its own (7 days without a visit, a private tab closing), and the game neither asks to keep it nor reminds the player to export | open | S |
| 5 | S3 | HOR-1251: on the website nothing asks before the page leaves a run (Back, Alt+Left, a trackpad swipe, Ctrl+W, F5), and the act's progress is lost | open, needs the user's call | S |
| 6 | S3 | HOR-1250: a frame that throws every frame freezes the run without a word, because one failing system stops every system after it | open | M |
| 7 | S3 | HOR-1246: a throw in the render-scale or frame-stats ticker listener stops the game loop for good | **fixed**, `claude/hor-1246-ticker-guards` | S |
| 8 | S3 | HOR-1247: SAVES' Import replaces the save and keeps no copy, so a wrong or older code loses the progress for good | **fixed**, `claude/hor-1247-import-keeps-save` | S |
| 9 | S3 | HOR-1252: an older build reads a newer save as its own and writes it back at its own version, dropping what it doesn't know (a rollback, an older app) | open | S |
| 10 | S4 | HOR-1253: a throw while the game boots leaves a title whose buttons do nothing, and nothing says why | open | S |
| 11 | S4 | HOR-1254: queued REPORT screenshots share the save's localStorage quota, so on Safari two can leave the save no room | open | S |

S1: 0, S2: 4, S3: 5, S4: 2.

* **S1:** players are losing progress now, again and again.
* **S2:** progress, or the means to diagnose its loss, goes in a common case.
* **S3:** a real failure path that's rare or costs a little.
* **S4:** an edge case.

**The pattern: the game survives in-page failures well and out-of-page failures badly.**

* **Inside the page, most failures are survivable.** These are caught, noted in COPY DIAGNOSTICS and played through:
  * a frame or a draw that throws, and a load that fails behind the loading screen (HOR-197);
  * a lost display (HOR-694, HOR-790, HOR-900);
  * a save that can't be read or written (HOR-591, HOR-1089);
  * a second tab (HOR-326).

  Each has a test or a harness.
* **When the page itself dies, the game is blind.** That means the desktop app's page crashing, or
  the page left by a key. The run comes back from its checkpoint (HOR-765), which works, but:
  * the next page's report knows nothing of the death (HOR-1244);
  * the desktop app shows a black window (HOR-1245).

### By player impact

1. **HOR-1244.** Every crash report in the last two days came from the page after the one that died. Each says uptime
   0:09-1:09, "No errors or warnings", and often "No run". So none can be diagnosed.
2. **HOR-1255.** A Safari player who takes a week off can come back to an empty save. It's WebKit's documented storage
   policy and isn't seen here, but it's the biggest silent save loss left.
3. **HOR-1245.** A desktop page that runs out of memory, or crashes, is a black window. Quitting and restarting is the
   only way out, and the restart loses the diagnostics' `processes gone` line.
4. **HOR-1113 / HOR-1251.** A run is left with one stray button. HOR-1113's fix covers the mouse. The keyboard,
   trackpad and tab keys still leave the page without a word (website only).

Then HOR-1250 and HOR-1246 (a frozen run), HOR-1247 and HOR-1252 (a save replaced or downgraded), HOR-1253 and HOR-1254.

### Fixed on their own branches

Each branch starts from origin/batch/next `f9868aba`, adds its changelog fragment and Korean line, and passes
`npx tsc`, `npx tsc -p desktop` and `node tools/changelog.ts check`. `npx vitest run` is in [Tests](#tests).

| Issue | Branch | Commit | The change | Test |
|---|---|---|---|---|
| HOR-1244 | `claude/hor-1244-session-trail` | `e324d423`, `94e1e6c6` | `sessionTrail.ts`: the page keeps a trail in localStorage, and pagehide closes it. The next page says when the last never closed: on screen or in the background, when, where the run was, what it held, its last errors. `main.ts` starts it after `holdPlay`. | `tests/sessionTrail.test.ts`, 7 tests |
| HOR-1245 | `claude/hor-1245-desktop-page-crash` | `5b5fad3d` | `desktop/pageGone.ts`: on `render-process-gone` the game's page is loaded again. A clean exit isn't a crash, and a page that dies 4 times in 2 minutes is left alone. | `tests/desktopPageGone.test.ts`, 4 tests |
| HOR-1246 | `claude/hor-1246-ticker-guards` | `982a5b36`, `b0545b6e` | `diagnostics.ts guarded()`: RenderScale's and the frame stats' ticker listeners note a throw once and let the frame go on. | `tests/tickerGuard.test.ts`, 2 tests |
| HOR-1247 | `claude/hor-1247-import-keeps-save` | `15ac85d0` | `meta.ts importSave`: the stored save goes under `d2-survivors/save/before-import` before an import is written. Both Replace actions use it. | `tests/importKeepsSave.test.ts`, 3 tests |

## The player reports

| Report | What it says | What was reproduced | Finding |
|---|---|---|---|
| HOR-1226 | Chrome on Windows, RTX 4090, 2560×1440: heavy lag, and YouTube crashing beside it | Not a crash of the game's page: display "up, lost 0 times", no errors. A crash of Chrome's GPU process would have lost the game's context too. The frames are GPU- or compositor-bound: CPU p95 1.8 ms against a frame p95 of 54.5 ms, and the render scale stepped down to 0.75. That fits sharing the GPU with a YouTube video, and it's performance, outside this audit. | none (performance) |
| HOR-1201 | Desktop, build 20261020.1: a crash on CONTINUE TO NIGHTMARE after buying Charsi's ranks past their maximum | Not reproduced. A Paladin past Normal Baal, Charsi's ranks bought past their maximum as in the report, then CONTINUE TO NIGHTMARE, in headless Chrome: Baal's screen → town → Baal's screen → travel → in play on Nightmare, no errors. The report came from Baal's screen (state `dead`, Act V) on a page up for 172 minutes, with `processes gone: none` and no errors. So the page neither crashed nor reloaded, and whatever the player saw left no trace. | HOR-1244 (a hang leaves nothing either) |
| HOR-1113 | Desktop: mouse button 5 went back to the main menu, the progress lost | Fixed by its own branch (`44095f2d`): `input.ts` cancels buttons 3/4, and `desktop/main.ts` clears the history after each load. The run was saved on pagehide, so CONTINUE starts the act over: the act's progress was lost, not the run. | HOR-1251 for the rest of the ways out |

The same blank shows in one more report this week: HOR-1215
(desktop, "screen goes black during load or early Act I", uptime 0:09, ANGLE "default", so maybe after
`checkBackend`'s relaunch). It's linked from HOR-1244.

## What was covered

Each failure path, what it does today, and the verdict.

### Errors

| Path | What happens | Verdict |
|---|---|---|
| A throw in the game's frame | Caught per frame (`Game.ts:661-670`), noted once per message, and the next frame runs | survives; but see HOR-1250 |
| A throw in one system of the frame (a skill, the director, pickups) | `update()` (`Game.ts:1341-1464`) is one block: every later system and `render()` (`Game.ts:1265`) are skipped each frame | **HOR-1250** |
| A throw in Pixi's draw | `display.ts:404` replaces Pixi's render listener with a guarded one. It closes filters a failed draw left open (HOR-994), and after 120 failing frames treats the display as lost | survives |
| A throw in any other ticker listener | Pixi 8.22's `Ticker._tick` (`node_modules/pixi.js/lib/ticker/Ticker.mjs:123-130`) asks for no next frame after a throw. `renderScale.ts:233` and `frameStats.ts:174-175` were bare | **HOR-1246**, fixed |
| A throw between acts | Every step behind the loading screen is guarded, the wait is capped, and the veil always lifts (`Game.ts:1611-1668`, HOR-197) | survives |
| Audio | `play()` and `speak()` catch (`audio.ts:351-380`). A failed decode stays silent, no AudioContext means silence, and `resume()` is retried on input | survives |
| Asset loading at boot | Each loader returns null on failure (`assets.ts:125`, `ground.ts`, `scenery.ts`, `itemArt.ts`, `catalog.ts`, `ui.ts`), and the game falls back to stand-ins. `main.ts:46-71` retries `d2/` requests 3 times with a 20 s answer limit | survives |
| Asset loading mid-run | MonsterBank retries a failed mode with backoff (HOR-698). An act waits for its art at most `TRAVEL_LOAD_LIMIT` | survives |
| A throw while booting (the Game constructor, a module) | Top-level awaits with no catch (`main.ts:84-144`). The title's buttons wait on a promise that never resolves (`Game.ts:493-500`) | **HOR-1253** |
| Unhandled errors and rejections | Into the diagnostics' log (`diagnostics.ts:166-176`), the last 40 lines, errors and warnings together | kept, but in memory only: **HOR-1244** |

### Saved data

| Path | What happens | Verdict |
|---|---|---|
| A save that isn't JSON | Kept aside whole under `d2-survivors/save/v1/unreadable`, and the menu says so (`meta.ts:945`, HOR-591) | survives |
| A saved run or kept hero this version refuses | Kept aside under its own key and brought back once a version can read it (`meta.ts:979-1022`, HOR-1089) | survives |
| An old save (versions 1-7) | Upgraded field by field and written straight back (`meta.ts:1044-1171`); save codes back to version 1 are read (`meta.ts:1724`) | survives |
| A save newer than this build | A newer save code is refused (`meta.ts:1726`). A stored one is read as this build's and written back at once at its version, dropping item fields it doesn't know | **HOR-1252** |
| A partial or torn write | `localStorage.setItem` is atomic, and one key holds the whole save. Nothing writes half a save | survives |
| A full or refused localStorage | Noted once in the diagnostics. Save and Exit shows a popup, and the HUD says it as an act begins (`saveTrouble.ts`, HOR-591). The run goes on in memory. Every other localStorage read and write in `src/` is in a try | survives |
| localStorage blocked outright (the getter throws) | `loadSave` plays with an empty save, `previewStorage.ts:43-46` skips its namespace, and each setting falls back to its default | survives |
| Safari's private tab and its 7-day storage cap | Writes succeed, so nothing is said, and the save goes when the tab closes or after 7 days without a visit. No `navigator.storage.persist()` for the save | **HOR-1255** |
| The quota shared with queued reports | Up to 3 queued REPORTs with screenshots, about 1.37 M characters each (`report.ts:136-178`) | **HOR-1254** |
| Two tabs | A Web Lock: one tab plays, the other waits (`oneTab.ts`, HOR-326) | survives |
| A preview build's save | Namespaced apart from the live game's (`previewStorage.ts`, HOR-512) | survives |
| The desktop app's save on disk | Chromium's localStorage, flushed to disk within 3 s of a write and at once for an act's start, Save and Exit, a run's end and quitting (`desktop/persist.ts`, `desktop/main.ts:104-111`, HOR-529) | survives |
| Export | A deflated code with zlib's checksum, and a file (`meta.ts:1674`, `saveTransfer.ts`) | survives |
| Import | Strict reader: format, size (100,000 characters, 1 MB inflated), every field, a clean copy of every item (`meta.ts:1683-1760`). The comparison table, then Replace. Nothing of the old save is kept | **HOR-1247**, fixed |
| The fresh start | The old save is kept under `before-fresh-start` (`meta.ts:1216`, HOR-1053) | survives |

### Crash recovery

| Path | What happens | Verdict |
|---|---|---|
| Autosave cadence | The run is saved at each act's start (written at once and flushed on the desktop), then the hero as she stands every 15 s of play if it changed (`runSave.ts:33`), as the page hides or closes, and as the Esc menu comes up (HOR-765). Items, gold and Charsi save as they change | sound |
| A crash, a killed tab | CONTINUE starts the act the run was in over, with the hero's level, build, belt and gear as last checkpointed (D2's respawn). The gold was banked on the last hide (HOR-322), and Charsi's restock is settled at the next open (HOR-324) | by design; but the next page knows nothing (HOR-1244) |
| A reload | Same as a crash, through pagehide. The display-lost notice's reload goes straight back into the run (`resume.ts:604-626`, HOR-314) | survives |
| The desktop page crashing | Noted in `gone` and nothing else, so the window stays black | **HOR-1245**, fixed |
| A mouse's side buttons | They navigated the history and left the run | HOR-1113, fixed on its branch |
| Browser Back by keyboard or trackpad, Ctrl+W, F5 (website) | The page goes without asking, and the act's progress is lost | **HOR-1251** |

### The browser's limits

| Path | What happens | Verdict |
|---|---|---|
| WebGL context lost and given back | `tools/harness/context-loss.ts`, every mode, in headless Chrome (below) | survives |
| Memory over a long run | HOR-286's long run: flat heap, GPU textures bounded by the bank (`docs/perf/2026-10-15-long-run.md`). HOR-876's Terror climb leak is Done | sound |

### What a crash leaves

| Path | What happens | Verdict |
|---|---|---|
| COPY DIAGNOSTICS and REPORT | The facts and the last 40 errors and warnings, read when the report is made: rich for a page that's alive | good |
| A page that died | Nothing: the log lives in memory. Every crash report this week shows uptime under 1:10 and "No errors" | **HOR-1244**, fixed |
| Error tracking | None. No PostHog or Sentry. Umami counts page views on the live site only (`play/index.html:24-31`), and the desktop app sends nothing (privacy page) | HOR-1244's trail is the local stand-in. A service would need the privacy page changed: the user's call |
| The desktop app's main process | Processes gone, GPU status and memory peaks, kept in the main process (`desktop/main.ts:332-385`), so a restart loses them | HOR-1245 keeps the app alive past a page crash, so the line survives |

## Findings

### 1. HOR-1244 (S2): a crash or a killed tab leaves nothing to diagnose (fixed)

* **What:** `DiagLog` (`diagnostics.ts:20-45`) and the facts live in memory. The REPORT a player sends after a crash
  comes from the next page, which knows nothing of the one that died. HOR-1214, HOR-1120, HOR-1206, HOR-1215 and
  HOR-1113 all read uptime 0:09-1:09 and "No errors or warnings". No error tracking is wired.
* **Fix** (`claude/hor-1244-session-trail`, `e324d423` and `94e1e6c6`): `src/game/sessionTrail.ts`. The page that plays keeps
  `d2s:session-trail` in localStorage:
  * what it holds: the build, when it began and last beat, its uptime, whether it was on screen, the diagnostics'
    `run`, `monster art` and `memory` lines, and the last 3 errors;
  * when it's written: every 5 s, on a new error, and on `visibilitychange`.

  `pagehide` closes it, and a page back from the back/forward cache opens it again. The next page (after `holdPlay`, so
  a waiting tab never writes over the playing one's) does two things when the last session never closed:
  * it notes the end in its log, as an error when on screen and a note when hidden;
  * it adds a `last session` line to the diagnostics. For example: "ended on screen without closing (a crash, or the
    page killed as it played), 30 s ago, 41:13 after it opened (build …); run: paladin, hell, Act IV Outer Steppes, …;
    monster art: 155 MB held, peak 155 MB; last errors: …".

  A blocked or full storage just stops the trail.
* **Not done:** a remote error service (PostHog or Sentry). It would need the privacy page changed (`privacy/index.html`
  promises the app sends nothing) and is the user's call.

### 2. HOR-1245 (S2): in the desktop app a crashed game page stays black (fixed)

* **What:** `app.on('render-process-gone')` (`desktop/main.ts:363`) only recorded the death. Electron leaves the dead
  page in the window, so the player saw black until they quit and restarted, and the restart lost the record.
* **Fix** (`claude/hor-1245-desktop-page-crash`, `5b5fad3d`): `desktop/pageGone.ts` `PageCrashes`. For the game's
  window (`app://game/`), any reason but `clean-exit` loads the game page again (`playGame`) half a second later. The run
  is back through CONTINUE, and `processes gone` names the crash. A fourth death within 2 minutes is left alone.
* **Not verified:** a real Electron crash. The cloud VM has no Electron binary (`ELECTRON_SKIP_BINARY_DOWNLOAD`). The
  decision is unit-tested and the handler is read by a test. Check on a PC: `chrome://crash` can't be typed into the
  app, but `process.crash()` from the page's devtools crashes it.

### 3. HOR-1113 (S2): a mouse's side button left the run (fixed on its own branch)

`claude/hor-1113-mouse-back-button` (`44095f2d`, In Review):
* `input.ts` cancels buttons 3 and 4 in the capture phase.
* `desktop/main.ts` clears `navigationHistory` after each load.

Not redone here. What's left is HOR-1251.

### 4. HOR-1255 (S2): Safari can delete the save on its own

* **What:**
  * WebKit's 7-day cap on script-writable storage (Safari 13.1+) deletes a site's localStorage after 7
    days of Safari use without a visit.
  * Safari's private tabs write localStorage without complaint and drop it at close.

  The game's save is localStorage only. It never asks for `navigator.storage.persist()`: only the own-files setup does,
  for the files (`ownFiles/setup.ts:124`). Nothing suggests SAVES' file export to a Safari player.
* **Repro:** WebKit's published policy ("Full Third-Party Cookie Blocking and More", webkit.org, March 2020). Not
  reproducible without Safari. A device check is in the issue.
* **Proposed fix:** `navigator.storage.persist()` as the game opens. On Safari, a SAVES
  reminder once the save holds progress and hasn't been exported for 7 days.

### 5. HOR-1251 (S3): on the website nothing asks before the page leaves a run

* **What:** no `beforeunload` anywhere in `src/`. Back by keyboard or trackpad, Ctrl+W and F5 leave a run in one
  stroke. The run is saved on pagehide (`Game.ts:647-650`, `runSave.ts:138`), but CONTINUE starts the act over.
* **Proposed fix:** on the website only, while a run is up, `beforeunload` → `preventDefault()`. The desktop app must
  not have one: a cancelled `beforeunload` there blocks the window from closing. The game's own reloads skip it:
  `display.ts:259`, `lang/index.ts:71`, `Game.ts:3632`, and the own-files gate and setup.
  Whether a "Leave site?" prompt fits the game is the user's call.

### 6. HOR-1250 (S3): a frame that throws every frame freezes the run without a word

* **What:** the loop survives (`Game.ts:661-670`), but `update()` runs every system in sequence inside that one catch.
  A skill that throws every frame (`updateSkills`, `Game.ts:1413`) skips everything after it: projectiles, pickups,
  `world.events` and the act's end (`Game.ts:1454-1464`), and `render()` (`Game.ts:1265`). The field freezes under a
  live HUD, and the player isn't told that Esc → SAVE AND EXIT still works.
* **Repro:** from the code's order. No current report shows a frame error, but HOR-99, HOR-522, HOR-924 and HOR-994 were
  per-frame errors of this kind in rendering.
* **Proposed fix:** a guard per system, as `travel` has. After a few seconds of failing frames, a notice pointing to
  SAVE AND EXIT and REPORT.

### 7. HOR-1246 (S3): an unguarded ticker listener stops the loop for good (fixed)

* **What:** Pixi 8.22's ticker requests its next frame after the listeners run (`Ticker.mjs:123-130`), so a throw in
  any listener ends the loop. The game's frame and Pixi's draw were guarded; `RenderScale` (`renderScale.ts:233`) and
  the frame stats (`frameStats.ts:174-175`, which call the game's `describeStalls`) weren't.
* **Fix** (`claude/hor-1246-ticker-guards`, `982a5b36` and `b0545b6e`): `diagnostics.ts guarded(where, listener)` notes a throw once
  per message and returns. Both listeners, and RenderScale's first tick, go through it.

### 8. HOR-1247 (S3): SAVES' Import keeps no copy of the save it replaces (fixed)

* **What:** both Replace actions (`Game.ts:838-846`, `main.ts:132-136`) wrote the import over the save. The fresh start
  keeps the save it wipes (`meta.ts:1209-1224`); Import kept nothing.
* **Fix** (`claude/hor-1247-import-keeps-save`, `15ac85d0`): `meta.ts importSave(save)` copies the stored save to
  `d2-survivors/save/before-import` and writes the import at once (urgent, so the desktop app flushes it). Both actions
  call it. Like `before-fresh-start`, the copy has no button to restore it yet: support can restore it by hand.

### 9. HOR-1252 (S3): an older build downgrades a newer save

* **What:** `loadSave` builds on `emptySave()` (`meta.ts:1074`), so the version becomes this build's, and items go
  through `readItem`. It writes back at once (`meta.ts:1169-1171`). A rollback past a `SAVE_VERSION` bump
  (`deploy/rollback.sh`), or an older desktop app, rewrites every returning player's save at the older version.
* **Repro (Node, the game's functions):** a version-9 save with an item field `futureMod` and a top-level
  `futureTopLevel`. `loadSave('sorceress')` stores it back as version 8 at once: `futureMod` is gone and
  `futureTopLevel` is kept.
* **Proposed fix:** keep a newer stored save aside whole before reading it, tell the menu, and bring it back from aside
  as `recoverAside` does. Until then, `docs/release.md`'s rollback should say a `SAVE_VERSION` bump can't be rolled
  back safely.

### 10. HOR-1253 (S4): a throw while booting leaves a dead title

* **What:** `main.ts`'s top-level awaits have no catch (`main.ts:84-144`). The title's actions wait on a `ready` that
  never resolves (`Game.ts:493-500`). The error is noted, but no screen offers COPY DIAGNOSTICS before the game is up.
* **Proposed fix:** a catch around the boot that shows a plain notice with RELOAD and COPY DIAGNOSTICS, like
  `display.ts showNotice`.

### 11. HOR-1254 (S4): queued REPORT screenshots share the save's quota

* **What:** up to 3 queued reports with screenshots (`report.ts:136-178`). WebKit counts localStorage as UTF-16
  against 5 MB, so a 1 MB JPEG screenshot is about 2.7 MB there. `queueReport` drops a screenshot only for its own room,
  never for the save's.
* **Size check:** a rolled item is about 200 characters of JSON. 400 rolls each at levels 20, 60 and 85 averaged 190,
  196 and 206 characters, and the largest was 685. So the save alone (about 100-150 thousand characters full) is far
  from the quota. Rare.
* **Proposed fix:** a refused `writeSave` drops the queue's screenshots, then the queue, and tries again.

## Seen, not filed

* **The diagnostics' 40 lines mix warnings and errors.** A run of distinct warnings, such as "Couldn't play X" for each
  sound that fails, can push out the error that matters. HOR-1244's trail keeps the last 3 errors apart. Not worth its
  own ticket.
* **HOR-1215** (desktop, black screen early in Act I) reads ANGLE "default" on an RTX 3070. `checkBackend`
  (`desktop/main.ts:388-400`) falls back from D3D11on12 and relaunches the app, which shows as a black window and a new
  page. It's worth checking when that report is triaged; the relaunch is by design.
* **`tools/harness/context-loss.ts` has a race.** It waits for `playing`, then calls `game.pause()`. A god-mode hero who
  levels in between is in `levelUp`, which `pause()` leaves alone (`Game.ts:3543`), so the check reads "levelUp, not
  paused". That's what failed `gpu-crash` and `gone` in the first full run. Both passed on a rerun, and the frame was
  drawn again either way. It's a harness fix (pause from `untilPlaying`'s own loop) and not worth a ticket.

## What couldn't be verified

* **Safari's 7-day cap** on a real device.
* **Electron:** the VM has no Electron binary. HOR-1245's handler is read by its test, not run.
* **Windows:** HOR-1226's GPU contention with YouTube can't be seen on a VM.
* **Act IV's end into Act V:** the sampler's hurry (the boss at 1 life) didn't land within its 4 minutes, so the
  Diablo numbers are with him up, not through his death and the travel.

## Method

* **HOR-1201:** the same Chrome. A Paladin at `?class=paladin&god&first=zeal&t=1900`, `game.victory()`, T (Charsi),
  ranks set to the report's (every ware at its maximum, Strength +3 past it and the rest +1-2), Esc, Enter, then the run
  in play. `tools/harness/after-baal.ts --paths charsi-continue` passes as well.
* **Context loss:** `node tools/harness/context-loss.ts`, every mode (results below).
* **Saves:** the game's own `loadSave`, `writeSave`, `saveCode`, `readSaveCode`, `rollItem` in Node (vitest's
  localStorage stand-in, `tests/setup.ts`).
* **Code reading** for the rest, with each claim cited to its line.
* One headless Chrome at a time, under a lock shared with another agent.

### Context loss (`tools/harness/context-loss.ts`)

SwiftShader. Each mode pauses a run, hides the page, takes the display away, shows the page again,
checks the paused frame is drawn again pixel for pixel, then resumes.

| mode | back | the frame | resumed |
|---|---|---|---|
| lose | paused | same (differs by 0.00), 92% lit | playing |
| wipe (8 bitmaps and 2 canvases emptied) | paused | same | playing |
| gpu-crash (Chrome's GPU process crashed) | paused (rerun; the first run hit the harness race above) | same | playing |
| blank (51 textures deleted behind Pixi) | paused | same | playing |
| no-event | paused | same | playing |
| gone (never given back) | paused, the reload notice up (rerun; the same race first) | – | – |

## Tests

| Branch | New test | Fails before | Passes after |
|---|---|---|---|
| `claude/hor-1244-session-trail` | `tests/sessionTrail.test.ts` (7) | `Cannot find module '../src/game/sessionTrail.ts'` | 7 passed |
| `claude/hor-1245-desktop-page-crash` | `tests/desktopPageGone.test.ts` (4) | without the module: cannot find `desktop/pageGone.ts`; with it but main.ts unwired: "the main process answers the game page's death by loading it again" fails | 4 passed |
| `claude/hor-1246-ticker-guards` | `tests/tickerGuard.test.ts` (2) | "expected [Function] to not throw an error but 'Error: resize failed' was thrown", the same for "measuring failed" | 2 passed |
| `claude/hor-1247-import-keeps-save` | `tests/importKeepsSave.test.ts` (3) | `importSave is not a function`, and both Replace actions still call `writeSave` | 3 passed |

On every branch, `npx tsc` and `npx tsc -p desktop` are clean, and `node tools/changelog.ts check` passes.

`npx vitest run` on the cloud VM, without `public/d2`, after the other agent's load had dropped:

* **Clean origin/batch/next `f9868aba`:** 5 failed, all in `tests/releaseLayout.test.ts` (no rsync on the VM).
* **Each fix branch:** 6 failed. They're the same 5 in `releaseLayout`, plus one `tests/items.test.ts` case that timed
  out at 5.1 s. That's "Magic Find makes uniques likelier" on HOR-1245, HOR-1246 and HOR-1247, and "a Nagelring about 4
  times for each Stone of Jordan" on HOR-1244. `items.test.ts` run alone passes 36 of 36 on each branch.
* **Under heavy load:** an earlier run on the same branches, with the load average at 13, also timed out in
  `druidSpellsFirst`, `lootLadder`, `magicLevelWeights`, `ownFiles`, `skillsAudit`, `armourAffixes` and `saveCodeGear`.
  Each passes alone.
* **The new strings:** HOR-1244 and HOR-1246 list their diagnostics lines in `english-only.json`, as the rest of COPY
  DIAGNOSTICS is. That keeps `tests/koreanCoverage.test.ts` green.
