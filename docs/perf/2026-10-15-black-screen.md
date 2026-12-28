# Act II "just a black screen" (HOR-197), 15 Oct 2026

Two players reported a black screen at Act II, the second on the Windows desktop beta, which already had the 14 Oct
fetch timeout and the 30 s travel cap. So a stalled request isn't the whole story. This round tested the other three
suspects in headless Chrome (SwiftShader, 1280×720, `?class=sorceress&god`), on a stepped run: start at 5:40 of Act I,
wait for Andariel, let the fight load its art, then call `game.travel()` as her portal does.

## What reproduced

| Suspect | How it was forced | Before | After |
|---|---|---|---|
| WebGL context lost during the travel, never restored | `WEBGL_lose_context.loseContext()` 1 s into the fade | **Black world, HUD drawn over it, run playing on unseen.** No error anywhere. The player's description exactly. | Run holds behind the Esc menu; after 4 s, "The display was lost / Click to reload" (screenshot below). |
| Context lost, then restored (lost during travel, or in Act II) | `loseContext()`, then `restoreContext()` 2-3 s later | Pixi 8 restores by itself: every atlas, monster sheet and canvas came back (one 1.2 s hitch while it uploaded again). Only art.ts's baked stand-ins (`renderer.generateTexture`) can't come back, as they live on the GPU alone. | Same, plus the stand-ins are drawn again; the run waits behind the Esc menu for the player. |
| A step in `travel()` throws (here `scenery.setAct`, as a failed decode would) | patched to throw synchronously | **Stuck in `travel` behind the black veil for good** (unhandled rejection; the 30 s cap never applies because the throw comes before it). | Noted, the act comes in without that art, Act II plays. |
| A frame throws once (game tick or render) | `game.render` patched to throw once during the travel | **Pixi's ticker stops for good**: it requests the next frame only after a frame returns. The screen freezes on the last frame drawn; behind the veil that frame is black. | Noted, the next frame runs. |
| Memory at the Act I → II transition | the stepped run above | Not a problem: see below. | No change needed. |

Also found by reading: the loading screen's `frontend.loading()` never resolves if its art fails to load
(`surface.ready(...).then(...)` with no rejection path), which would also hold the travel forever. It's now capped
like the rest.

## Memory at the transition

Measured with the stepped run (bank = the MonsterBank's decoded monster art; GPU = Pixi's managed textures, width ×
height × 4; RSS = all of headless Chrome's processes, where SwiftShader keeps textures in the GPU process's memory).

| Moment | Bank | GPU textures | Chrome RSS |
|---|---|---|---|
| Act I, Andariel up (her art + Act I's + Act II's opening as lookahead) | 225 MB (its budget) | 83-101 MB | 530-630 MB |
| Behind the loading screen, 1 s in | 97 MB | 11-18 MB | 480-610 MB |
| Act II in | 97 MB | 54 MB | 480-660 MB |
| Act II, 20 s on | 131 MB | 62-74 MB | 500-550 MB |

`Director.nextAct` clears the field and the bank's `collect` (run from `ready()` while the act loads) frees Act I's
monsters at once; `Scenery.setAct` unloads the act's scenery pages and `Ground` frees the old floor. After 20 s of Act
II no Act I texture is left (scenery `act2-0`/`desert-0`, tiles `rocky-waste` and Act II monsters only). The peak is
the Andariel fight itself, at the bank's 225 MB budget, not the transition, so nothing was changed for memory; the
numbers before and after the fixes are the same.

## The fixes

- **`src/game/display.ts`** (new): listens for `webglcontextlost` / `webglcontextrestored` on Pixi's canvas. Lost: the
  run holds (`Game.holdForDisplay`, also if the run comes out of the loading screen meanwhile; since HOR-900 with no
  menu over it, and back within the 4 s it plays on, the Esc menu coming up only after the notice: the menu up unasked
  took a player's next click as SAVE AND EXIT),
  and if the context isn't back within 4 s a D2-styled notice says "The display was lost" with "Click to reload" (Tap
  on touch). With HOR-314's run save, a run saved to resume (Act II on) says "Click to reload and continue the run",
  and the reload goes past the title straight back into it at its act's start, as CONTINUE would (the hero is kept in
  sessionStorage for the reload; the run is the save's, read as strictly as ever). Its gold is banked as the page
  goes (HOR-322). In Act I or at the menus it reloads to the title. Restored: the notice goes, art.ts's baked textures
  are drawn again (it wraps `renderer.generateTexture` to keep what made them), and the menu waits for the player.
  It also draws the frames itself in place of Pixi's `app.render` listener, catching a throw so the ticker can't
  stop; 120 failed frames in a row count as a lost display. It adds the GPU (`WEBGL_debug_renderer_info`) to the
  diagnostics.
- **`Game.travel`**: every step behind the fade is attempted on its own (next act, terrain, floor art, scenery, the
  loading screen, the harness checkpoint); a failure is noted and the rest goes on with what loaded. The loading
  screen is capped at 35 s, and the veil always lifts.
- **Game tick**: wrapped, so a frame that throws is noted (once per distinct error) and the next frame runs.
- **`src/game/diagnostics.ts`** (new): a 40-entry ring buffer of errors and warnings (uncaught errors, unhandled
  rejections, `console.error`/`warn`, the guards above; a repeated line is folded with a count), plus facts read when
  copied: build, web or desktop, browser, screen, JS heap and device memory, GPU, display state and losses, the run
  (class, difficulty, act and area, time, level, state, monsters) and the monster bank's bytes and peak. It also has the
  `attempt` / `settled` / `within` helpers travel uses.
- **Options**: a small grey COPY DIAGNOSTICS line under the hint (gold under the pointer; COPIED for a moment after),
  in both the main menu's Options and the in-run one. It copies the report as text.
- **Desktop**: `app.disableDomainBlockingFor3DAPIs()`. After a GPU reset Chromium otherwise blocks WebGL for the
  origin, so the context is never given back and the canvas stays black until a restart.

Screenshots (in the session's scratchpad, not committed): the notice, and Options before and after copying.

## What's left

- **Not seen on real hardware.** The forced losses show the handling works; whether the players' black screens were
  context losses, a throw in travel or something else is still unknown. The next report should come with COPY
  DIAGNOSTICS: ask for it.
- **The Andariel fight holds 225 MB of monster art** (the bank's desktop budget) on top of everything else, the run's
  real peak. If diagnostics show context losses on low-memory GPUs there, lowering `LOOK_BUDGET` (or the Act II
  lookahead during the boss fight) is the next lever.
- **No WebGL at all** (Pixi's `init` failing, or WebGL blocked from the start) still shows a black page with no notice.
- ~~A reload loses the run~~: done with HOR-314/322's merge. In Act I there's no saved run, so a reload there still
  starts over.
- 2D canvases (the front end, the HUD's) can also lose their contents on a GPU reset; the front end redraws every
  frame, the HUD's static canvases were not checked.
