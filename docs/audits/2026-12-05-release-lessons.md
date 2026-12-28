# 5 Dec 2026: what went wrong with 20261205.1 and its hotfix, and what changes

Written by the live lead on the day, at the owner's request ("so many gates, tests and the bug went right through"). This is a dated record: it says what was true on 5 Dec and is never rewritten to match the code.

## What players saw

| When (CET) | What |
|---|---|
| 4 Dec 10:52 to 5 Dec 11:49 | 20261204.1's server refused honest Pandemonium runs ("a run can't change pandemoniumDone", HOR-9083). Hotfixed on 5 Dec at 11:34 and 11:49. |
| 5 Dec 11:58 to 13:27 | After 20261205.1 (Christmas), every crafted helm with an All Skills line made before it read "Not legit", and its hero was off the rankings (HOR-9141). |
| 5 Dec 12:32 to 12:49 | Every new run start was refused ("Online play updates in a moment"). Server errors rose to 5.5%, and players online fell from 661 to 563. |

The release itself (11:57–11:59, a 1.5-minute hold) and the hotfix's window (13:25–13:27, about 2 minutes) went as planned. The damage came from a bug that passed every gate, and from the hour of hotfixing after it.

## 1. How the crafted-helm bug passed every gate

**The cause.** A crafted item's lines take their ranges from the best unique of its item type, read from the whole unique table (`uniqueLines` in `src/game/craft.ts`). The Christmas branch added our own unique helm, Krampus's Horns (+3 to All Skills, HOR-9089), to that table. That silently moved every helm craft's All Skills range from 1–2 to 1–3, and every tier with it. The legitimacy check rebuilds an item from its recipe and compares, so every helm crafted before the release stopped matching and read "Not legit".

**Why nothing caught it:**

- **A hidden coupling.** Adding a unique re-tunes crafts. Nothing in the code or the docs said so, and no test pinned the craft ranges or the legitimacy of items made before a data change.
- **The branch was tested for what it added.** The Christmas branch's tests and its independent review covered the Horns, the quest and the presents. They didn't cover the other systems that read the unique table.
- **No gate plays existing saves.** The suite, the balance check and the staging modes gate all play fresh heroes. None loads real players' saves, with the items they already own, and checks that those items stay legit after a change. Only players could see this, and a player found it six minutes after the open.
- **The same shape as HOR-9083 the day before.** A rule the game and the server share changed (key-dungeon levels marked done), and nothing ran real players' existing state against both sides.
- **And HOR-9133.** A 2 Dec index slowed every replay verdict as the act-proofs table grew, and no test looked at a query's plan.

**What changes:**

1. **A guard test for crafts against data changes.** For every item type, the craft ranges are pinned. Items crafted under each earlier build's tables must still read legit. A change to the unique table that moves a craft range fails the suite until someone decides it on purpose. HOR-9141's `tests/craftOwnUniques.test.ts` starts this; it should cover every type, not only helms.
2. **A saves gate before release.** A set of real, anonymised player saves (crafted items, runewords, uniques, Charsi ranks) loads on the release build. Every item must read legit, and every hero must be ranked as before. It runs in gate 1, beside the suite.
3. **Review of shared tables.** A branch that changes `data.uniques`, a server rule or a shared table names every reader of it in its ticket, and its review checks each one. The merge skill's review step asks for it.
4. **Query plans in tests.** A query on a large table gets a plan test, as HOR-9133's fix adds for the act proofs (not merged yet on 5 Dec).

## 2. Why the hotfix took 90 minutes and broke more

- **The design wasn't settled before the code.** The first fix (7ca5f3f96, 12:17) took crafts back to D2's uniques alone, so +2. That contradicted what the owner wanted: keep the new +3. He learned it as the window was running and stopped everything at 12:29. **Change:** a fix that changes numbers players see asks the owner the one design question first ("keep +3 or go back to +2?"), before any code.
- **A stopped window left its notice up.** `update-live.sh` posts the update notice ten minutes before the hold. Stopped during those ten minutes, it left the notice in place. Once the notice's time passed with online still open, the server refused every new run start (`startRefused` in `online/src/shut.ts`). The exit trap only covers a stop *while held*. The recovery command was given once and never checked. **Changes:**
  - (a) `update-live.sh` clears its own notice on any exit before the hold;
  - (b) an alert fires when an update notice is past its time and online isn't shut;
  - (c) every recovery command is checked on live within a minute, by whoever gave it.
- **Two sessions directed the owner at once.** The lead and the HOR-9141 session each sent commands. Neither knew what the other had said, and they arrived in two places. **Change:** one session drives a live window, and the lead watches it and checks live. A window's commands reach the owner from one place only.
- **The Mac was fought over.** During the incident the Mac ran a staging release's suite, the lead's HOR-9127 merge suite, the fix session's suite and the installer builds. Load reached 10–16, a stale lock passed between jobs, and one suite was killed half-way. **Change:** during an incident, the heavy lock belongs to the incident. Every other session stops its heavy jobs and starts none until the lead says so.
- **There is no fast path for an urgent release.** The fix session wrote `hotfix-9141.sh` by hand: fold, three installers, stage with the smoke skipped. Before that it gave the owner `live-release.sh` without `--worktree`, which picked up a stale release checkout and failed ("Unknown option --stage"). **Change:** one checked, rehearsed script for an emergency release, with no improvised commands during an incident.
- **The window needed a person at a keyboard.** Nobody was at it when the time came, and the hold waited on a word typed in a terminal. **Change:** that's the owner's to decide. Either the lead may run a window on the owner's word given in the session, or a window is only started when the owner is at the keyboard.
- **The post-open check said "FAIL … shut" twice today**, after each open. It read a shard that still held the old notice, which shards keep for up to 30 s (`NOTICE_MS`). Live was open both times. **Change:** the check reads again after 30 s before it calls a failure (already noted on HOR-9080).

## 3. What held up

- The short hold (HOR-9080): two releases, each with online held about 2 minutes.
- The release scripts' dry runs and staging: the hotfix's installers and simulation were staged and checked before the hold, and the swap took seconds.
- Watching the window's log line by line, and checking live after each open, independently of the script's own result.

## The changes, by owner

| Change | Who | Status |
|---|---|---|
| Guard test: craft ranges pinned, earlier crafts stay legit | a fix session | to ticket |
| Saves gate in gate 1 | a fix session | to ticket |
| Shared-table review in the merge skill | the lead | to do |
| `update-live.sh` clears its notice on any exit before the hold | a fix session | to ticket |
| Alert: update notice past its time, online not shut | a fix session | to ticket |
| Post-open check reads again after 30 s | a fix session | on HOR-9080 |
| One rehearsed emergency-release script | a fix session | to ticket |
| One session drives a window; recovery checked within a minute | every session | rule now |
| The heavy lock belongs to an incident | every session | rule now |
| Design question asked before a numbers fix | every session | rule now |
| A window when the owner is away | the owner | the owner's call |
