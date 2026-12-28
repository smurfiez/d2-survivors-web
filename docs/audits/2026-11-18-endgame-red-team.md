# The endgame's red team, 2026-11-18

HOR-8155, HOR-8179, HOR-8111 (High, endgame). The three modes on `endgame/next` (the Pit, The Siege and its boons, Tools of the Trade) add run kinds (`siege`, `craft`), save fields (`Save.siege`, `Save.crafts`, a saved Siege run's boons) and refusal shapes. This record covers three things: the chaos harness playing each mode on a player's page, triage learning each mode's refusal shapes, and the build before reading what the endgame saves.

Base: origin/endgame/next at 156409e9, with batch/next's chaos harness (HOR-8181) and triage (HOR-8182) cherry-picked onto it, since endgame/next didn't have them. The machine was a 4-core cloud VM with Playwright's Chromium 1243 on SwiftShader, and the beta's extraction (`/next/d2/`).

## The chaos harness on the three modes

`tools/harness/chaos.ts` plays the modes as tiers of `--tiers`:
- a number is a Terror tier, which plays as the Pit;
- `siege` and `infernal` are The Siege and The Infernal Siege;
- `craft` is Tools of the Trade.

Each page was one class with every stress named played on it. Each run's report line says how far its mode went. Six pages, 13 runs:

| Page | Start | Stresses | Truth | Ticks the same | Where the run stood as it was left |
| --- | --- | --- | --- | --- | --- |
| Siege, Sorceress | The Siege | art-order, screens, continue, hide | proven | 7352 | (before the report line) |
| | CONTINUE | | proven | 4539 | |
| Pit 1, Barbarian | Terror 1 | art-never, replay, skip, screens | proven | 12863 | Terror 1, 1746 kills; the boss never fell |
| | REPLAY Terror 1 | | proven | 8006 | 1105 kills |
| Siege, Amazon | The Siege | art-late, input, slow, pages, lighter | proven | 18470 | 1 act behind her, Terror 100, run level 12, 12 boons |
| | The Siege again | | proven | 11177 | 1 act behind her, Terror 62, run level 10, 10 boons |
| Infernal, Necromancer | The Infernal Siege | art-order, hide, continue | proven | 9336 | Terror 270, run level 3, 3 boons |
| | CONTINUE | | proven | 5849 | Terror 193, run level 2, 2 boons |
| Pit 50, Sorceress | Terror 50 | art-order, hide, replay, continue | proven | 9260 | Terror 50, 1530 kills; the boss never fell |
| | CONTINUE | | proven | 5585 | 832 kills |
| | REPLAY Terror 50 | | proven | 5762 | 926 kills |
| Craft, Sorceress | Tools of the Trade | art-late, slow, continue, hide | never started | | the ticket taken, the camp stood |
| | CONTINUE | | never started | | "This run couldn't start" |

- **Every run that played was proven, the same as its replay at every tick:** 11 of 11. That includes The Siege's portals, its boon cards and CONTINUE of a saved Siege run with boons, all under a CPU throttled 3-5 times. The Siege ends a run whose game clock falls behind real time ("slow motion"), and the stops the throttle caused never set that off.
- **The Pit's boss never fell in the sweep's 5-7 world minutes**, so its pay at his fall was proven in Node instead: `check.ts --only tierwin` cleared and won Terror 1 for the Sorceress and the Barbarian, both proven at every tick (7,844 and 12,363 ticks).
- **No craft run ever started online: HOR-8247.** `Game.ts` `startCraft`'s retry after `craftOpen`'s seed skips `act`, so the page's copy never holds the craft, and the page goes back to the camp with the ticket left open. `check.ts --only craft` reproduces it in Node. With the one-line fix applied in the harness alone, the same run started, took two picks, met The Smith and was proven at every tick (13,559 ticks). The sweep's second craft page (a Paladin) was skipped for that reason.

## Triage: each mode's refusal shapes

These are `rule` signatures in `tools/replay/signatures.ts`. Their finding is `rule`: the refusal stands as the mode's rule says. It is never `known`, and a cause of ours at the same confidence outranks it. Two of them were read from real jobs, kept by `check.ts` and run through `triage.ts` with the art-withheld probe:

| Shape | Made by | The refusal | triage.ts |
| --- | --- | --- | --- |
| A Siege portal the log never took | `check.ts siegedoor`: the page through portal 1, its log saying portal 4 | "the world's checksum differs from batch 49's (build, floor; fields b.xp, ... pickups 0 sent, 57 replayed)" | rule HOR-8155 siege-door-unlogged, high; the press is in the act's tail |
| Boons no hand dealt | `check.ts siegeboon`: damage boons of every element taken on the page alone through `pickBoon` | at act 2 tick 981, every part apart (kills 381 sent, 411 replayed...) | rule HOR-8155 siege-boon-claimed, medium; HOR-8116 a low lead |

The shapes the account object refuses before any replay are read from the words `online/src/runs.ts` writes, which `online/test/pit.test.ts`, `siege.test.ts` and `craft.test.ts` hold:
- the Pit's loot before its boss fell, and past his pay;
- a crafted item a batch brought, and one outside its recipe;
- a forged Siege record;
- a Siege's slow motion.

What the real jobs taught:
- **The door's press ends its act, so it sits in the act's tail.** It is never among the commands just before the parting. The first signature, written from the refusal's words alone, missed it.
- **A boon written into the run's state by hand changes nothing.** The boons' charm is made again only by a pick (`boons.ts` `closeHand`), so that cheat's run was proven twice before it was made through `pickBoon`.

## The rollback: what the build before keeps

`online/test/rollbackEndgame.test.ts` reads the endgame's own save through the build before's load, camp actions, a run's batches and its end. The save is `tests/fixtures/rollback/endgame-save.json`, made by its code. The test uses only what every build since HOR-7765 has, so the same file ran on batch/next (d98458be):

| Field | Load (offline / online) | Camp actions | A run's batches and end |
| --- | --- | --- | --- |
| `Save.siege` | kept / kept | kept | kept |
| `Save.crafts` | kept / kept | kept | kept |
| A saved Siege run's `RunCounters.siege` (clock, acts, depth, boons) | **dropped** / kept | kept | **dropped** at CONTINUE's first checkpoint |

There is a fourth gap: a Siege run still open when the Worker goes back is refused at the batch that writes its record ("a run can't change siege"). All of it is filed as HOR-8244, with the fix proposed: set the run aside on the build before, or bump `SAVE_VERSION` with the endgame.
