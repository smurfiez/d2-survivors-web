# Resuming a run, 2026-10-15 (HOR-314)

The Esc menu has D2's **SAVE AND EXIT GAME**. Until now it only banked the run's gold and went to the main menu, so the run
was lost. D2's Save and Exit keeps the character: level, skills, gear, quests and waypoints. Coming back puts it in the
town of the act it was in, and the monsters respawn.

Now the run is saved as each act after the first begins, and **CONTINUE** at the campfire starts that act over.

## How it works

- **Saved as each act begins.** When an act after the first comes in out of the loading screen, `Game.travel` hands
  the run to `runSave.ts RunSaver.actBegan`. That writes the hero's saved run into the save (`meta.ts Save.runs`, by
  class). Save and Exit only banks the gold and goes to the menu: the run is already saved, so a closed tab or a
  crash can be resumed too.
- **What's saved** (`resume.ts SavedRun`):
  - the class, difficulty, act (2-5) and the world time the act began at;
  - the hero's level and experience, and the level-ups and chests it brought into the act;
  - the build (skills and their levels, banked respec levels, passives, attribute and tree picks, rerolls, skips and
    banishes left, banished cards) and its history: the order the levels and picks came in;
  - revives left, kills and the potion belt.

  Never gear and never gold.
- **CONTINUE** (`Game.continueRun` → `resume.ts restoreRun`) is the harness's act-start checkpoint restore (HOR-216).
  It's now in production code and split out of `checkpoint.ts`. A new run of the class is created, the build is put on
  it, and the hero's stats are *replayed* from the history (`replayHero`): levels and picks in the order the run took
  them. Then the run walks through the portal into the saved act (`Game.travel`), so the act's spawner and events
  start as a natural run's do.
- **The harness** keeps its own extras in `checkpoint.ts`, dev builds only (behind `import.meta.env.DEV`, no
  `window.__checkpoints` or `window.game` in a production bundle): worn gear and the inventory, gold, life share,
  position and the stat diff. `Build.history` used to be recorded only in dev builds; it's now recorded always.

## Decisions

1. **Resume at the act's start, not where the hero stood.** D2 returns you to the act's town, and checkpoint.ts already
   restores act starts exactly. A mid-act save would need the monsters, missiles, timers, minions and the act's
   scripted events. The act starts over, its boss included, as D2's monsters respawn.
   - Saved and exited after the act boss fell but before walking through his portal, the act starts over with the
     boss. D2 would also put you back in that act's town.
   - Saved and exited in **Act I**, there's nothing to continue. Act I's start is a new run, and the hero's next run
     starts there anyway, with the same gear and banked gold. The run ends as before.
2. **One saved run per hero**, in the save by class (`Save.runs`), carried by save codes. It's replaced by a new run
   with that hero (NEW RUN at the campfire, PLAY AGAIN, any new start) and cleared on death and on Baal's death. A
   resumed run is that same run: it's saved again as its act begins, so dying in it clears it.
3. **Best times still count, and a resume can't fake one.** The resumed run's clock goes on from the act's start time.
   The minutes spent in the abandoned part of the act are thrown away, never added, so a resumed run's time is what an
   unbroken run reaching the same point would show. Best times are the longest run, so a resume could only lower
   one, never raise it. Hence no "resumed" flag: it would mark a time that can't be told apart from a natural one.
   Save and Exit itself still sets no best time, as before.
4. **The Secret Cow Level resumes as Act IV.** Mephisto has fallen, and the farm's own portal leads on to Act IV. D2's
   cow portal closes when you leave the game, and walking in has already used the transmuted portal up
   (`useCowPortal`). So saving in the farm saves the run as it entered the farm, labelled Act IV, and CONTINUE comes
   back through the portal into Act IV. Simple: it's the same capture with a different act number.
5. **Full life on CONTINUE.** D2's characters come into a game at full life. The saved run keeps no life (the
   harness's checkpoints still do).
6. **Charsi's upgrades as they are now.** The hero is rebuilt from scratch on CONTINUE, so the stat upgrades bought
   since Save and Exit go on her, as at any run's start. That covers attributes, Gold and Magic Find, Damage Reduced
   and Replenish Life. The character screen's attribute points are counted the same way: the starting ones now, plus
   the run's picks. Rerolls, skips, banishes and revives are what the run had left.
7. **The UI is at the campfire, as D2's character select shows its saved characters.** A hero with a saved run says
   so under its description ("Saved in Act II, level 23", the difficulty past Normal). Picking it opens a popup like
   the difficulty popup, with the same panel, buttons and Cancel. It offers CONTINUE, which Enter takes, or NEW RUN,
   which goes on to the difficulty popup when the hero has more than Normal. The plain-CSS select (no extracted front end) shows the line on the card, with Continue and
   New run buttons; Enter continues and N starts a new run. The Esc menu keeps D2's label: the save is real now.

## Gold: never counted twice

- **What the saved run holds.** It holds no gold. Save and Exit banks the run's gold (`Game.bankGold`), and that
  includes what it brought into the act. The resumed run starts with 0 and banks only what it picks up from then on.
- **Chests and level-ups carried into the act.** These were the one way to be paid twice: the act boss's chest, and
  level-ups from the floor's experience swept up at the portal. They're part of the act's start, so they open
  `ARRIVAL_HOLD` seconds in. Without care, exit and CONTINUE would open the same chest again, gold and all, every few
  seconds. So `RunSaver` counts what the run carried in. Each carried chest opened, and each carried level-up taken,
  is written into the saved run at once, its act-start time kept. CONTINUE never hands one out twice. Chests and
  level-ups the act itself gives come again as the act is replayed, like its monsters.
- **What can still be earned again.** The gold and experience of an act replayed, monster by monster, as D2's
  respawning monsters give. A few seconds of kills before the carried rewards are all taken (the arrival hold) can
  also count twice in experience and kills, never in gold or items. That's nothing a player can loop for profit.

## A killed tab keeps the hero as she stood (HOR-765)

A player lost every run: the browser killed the tab mid-run (memory pressure, or the tab in the background),
with no beforeunload and often no pagehide. The run was saved only as each act after the first began, so a run killed
in Act I had nothing to continue, and one killed later came back at the level its act began with.

- **The saved run keeps the hero as she stands, at her act's start.** As D2 keeps a character and respawns the world:
  her level and experience, build (rests included), belt, revives and kills as they are now; the act and world time
  still the act's start, which CONTINUE starts over with its monsters. Decision 1 above stands (no mid-act world).
- **When** (`runSave.ts RunSaver.checkpoint`): every `CHECKPOINT_EVERY` (15) seconds of play, after the frame is drawn
  and written only if the saved run changed (it's compared as JSON); as the page is hidden or goes (`onPageHidden`:
  `visibilitychange` to hidden and `pagehide`, written synchronously with the gold, before it's banked); as the Esc menu
  comes up (so SAVE AND EXIT's line names the level she'll come back at); and before the act's smith banks the gold.
  Not on the way between acts (their start is saved as they come in), nor once the run has ended.
- **Act I is saved too**, once the hero has a level to keep (level 2). At level 1 there's still nothing: the campfire
  offers no CONTINUE for a run that would be a new one, and SAVE AND EXIT says so as before.
- **Nothing twice.** A checkpoint is the run's state, put back as it was; nothing is replayed onto it.
  - Gold: none in it, as before. Every bank (a hidden page, the smith, Save and Exit) comes after a checkpoint, so the
    save never holds a chest's gold beside a saved run that still has that chest to open. A tab killed with no hide
    event resumes from the last checkpoint: what came after (the chest's gold too) is lost, never doubled.
  - Chests: only those carried into the act and still unopened are kept; a chest the act gave, picked up and not yet
    opened, isn't (the act gives it again).
  - Level-ups owed are kept with the level, the one on offer as the page hid included (Game's `run()`).
  - Items: none, as before.
- **Cost.** The saved run is about 2 KB at level 60; each checkpoint that changed writes the whole save, tens of KB
  (about 80 KB with 500 items held), as every item picked up already does, every 15 seconds at most.

`tests/resume.test.ts` ("a killed tab resumes where the hero stood") covers the hooks, the periodic write, Act I,
CONTINUE from a mid-act checkpoint and from a stale one, and the size.

## A closed tab keeps the gold (HOR-322)

D2's gold is the character's, so a disconnect keeps it. Here a closed tab kept the saved run but lost the run's gold:
only Save and Exit, death and Baal's death banked it (`Game.bankGold`).

- **Banked as the page hides.** During a run, `pagehide` and `visibilitychange` to hidden bank the run's gold now
  (`runSave.ts RunGold.hidden`), written to localStorage at once. A browser that kills a backgrounded tab often fires
  no `pagehide`, so `visibilitychange` is the one that counts there. The write is synchronous: a closing page gives no time
  for anything async.
- **Taken off the run.** What's banked comes off `world.gold`, so the run's end banks only what it found since. However
  often the page hides and comes back, each coin goes in once. The fraction of a coin that Gold Find leaves stays with
  the run.
- **Only during a run.** From its start (`Game.reset`) until its end banks it. Hiding at the menu, the campfire,
  Charsi's or the death screen banks nothing.
- **What the HUD shows.** The tab comes back to the run as it was, with nothing on screen dropping to 0. The HUD's gold
  is all the run has found, banked or not (`RunGold.found`). The ending's "+N gold" is also the whole run's. The
  character screen's Gold is the bank, as before ("Gold banked for Charsi"), so it includes what a hide put in.
- **No restock, no best time.** Charsi's stock and gamble are replaced after each of a class's runs (`meta.ts restock`),
  but a hide isn't a run's end: the run goes on when the tab comes back. Restocking there would reroll her stock every
  alt-tab. So a hide only banks. The run's end (death, Baal, Save and Exit) restocks once, as before, and sets the best
  time as before.
  - A run the page never comes back to (a closed tab, a crash, a reload) restocks as the game next opens (HOR-324).
    The save marks the run under way as it starts (`Save.underway`: hero, difficulty, and the minutes it had reached as
    the page last hid), and its end's `restock` clears the mark. A mark still there as the game opens gets the restock
    Save and Exit would have given, before her window can open, and is cleared. So closing the tab at a run's end can't
    keep her stock while gold comes in, and no reload rerolls her twice for one run. The mark is read as strictly as the
    rest of the save, and a save code doesn't carry it.
- **One tab plays at a time (HOR-326).** `Game` keeps the save in memory and writes all of it back, so two tabs undid
  each other's writes: a tab that had sat at the menu put the bank back to what it last read. The page that plays holds
  a Web Lock (`oneTab.ts`) while it's open. Another tab of the game waits on a black screen with one gold line ("D2
  Survivors is open in another tab") until the first is closed, then starts and reads the save as that tab left it,
  with the gold its `pagehide` banked. A reload's new page waits half a second for its old one before showing anything.
  Without Web Locks every tab plays, as before.
- **The desktop app.** Electron fires `pagehide` as the window closes, on Quit (an update's restart is one) and as
  Re-extract loads its setup page. Minimizing hides the page. So `desktop/` needs no quit hook of its own.
- **The harness.** It reports the run's gold as `RunGold.found`, banked or not.

`tests/resume.test.ts` covers this:

- hidden, back, more gold, then death: each coin banked once;
- fifty hide-and-show cycles with fractions of a coin;
- no banking outside a run or after its end;
- Charsi's stock, gamble and best time untouched by any number of hides;
- a tab closed mid-act after the carried chest opened, then CONTINUE: none of it paid again.

## A lost display's reload continues the run

HOR-197's "The display was lost" notice reloads the page. During a run saved to resume (Act II on, not yet ended or
left: `Game.reloadResumes`), it says "Click to reload and continue the run", and its click keeps the hero's class in
`sessionStorage` (`resume.ts continueAfterReload`) before reloading. As the page loads, `takeContinueAfterReload` reads
it once and clears it; if it's a known class (`kitFor`, which no longer takes `"constructor"` or another prototype key
for one) and the save still holds that hero's run, the title is skipped and the run goes on as CONTINUE would. The run
itself is the save's, read as strictly as ever; the session key carries only a class id. The gold goes into the bank
as the page goes (`pagehide`, above). In Act I, at the menus, or without session storage, the reload goes to the
title, and CONTINUE is still at the campfire.

## Gear: no duplication

The saved run holds **no items** (`tests/resume.test.ts` checks that no key or value of one names gear or gold).
A hero's gear lives in the save (`equippedByClass`, `inventoryByClass`, the stash) and is written as it changes: picked
up, sold, moved. CONTINUE puts the build back on the hero as it stands in the save at that moment, in the gear it owns
then.

So if an item is sold, stashed, bought back, transferred or dropped after Save and Exit, CONTINUE has nothing to hand
back, and no item is ever in two places. The harness's checkpoints copy gear to restore a hero exactly; that stays in
dev-only `checkpoint.ts` and never reaches a production save. On the floor, what wasn't picked up is gone, as D2's
ground items are when you leave a game. The potion belt is restored as it was at the act's start, but potions aren't
items: they can't be sold, stashed or traded. A belt that's shallower now keeps only what fits.

## Security: reading a saved run

The saved run is read from localStorage and from pasted save codes. `resume.ts readSavedRun` trusts nothing in it:

- **Rebuilt from scratch.** The result is a new object built from the known fields alone. Extra keys (a `gear` or
  `gold` smuggled in) don't survive.
- **Plain objects only.** Every object must be a plain record (prototype checked). Records keyed by data (passives,
  attributes) are refused over any key not in the game's tables. An own `"__proto__"` key from `JSON.parse` is one of
  those, so nothing is ever assigned through it.
- **Known ids.**
  - The class must be one with a kit, and the record's class must match its key in `Save.runs`.
  - The difficulty must be one of the three, and one the hero has opened.
  - The act must be 2-5.
  - Skills must be the class's kit's (`kit.skills`, evolutions included), each at most once, at most `MAX_SKILLS`.
  - Passives must be the shared ones or the class's own, at most `MAX_PASSIVES`.
  - Attributes must be D2's four.
  - History steps must be `level`, `passive:<id>`, `attribute:<a>` or `tree:1-3`.
  - Banished cards must be keys the class could be offered.
  - Belt potions must be `potion` or `rejuvenation`, one kind per column.
- **Every number finite and in range.** Infinity from a code's `1e999` is refused. The level is 1-99. Experience is up
  to the level's need. Skill and passive levels are up to their maximum. Tree picks are up to 3. Starting attributes
  are whole ranks of Charsi's up to 10. Rerolls, skips and banishes are up to 99. Revives are no more than the save's
  Resurrect ranks. Kills, time and cooldowns are bounded.
- **Every list capped.** At most 64 chests, 128 banished cards, 2000 history steps, and four belt columns no deeper
  than the belt. The whole code is capped already: 100,000 characters, 1 MB inflated.
- **Consistent with its history.** One `level` step per level gained. One `passive:<id>` pick per passive level. One
  `tree:<n>` pick per tree point. Attribute points are the picks plus whole starting ranks. Since the replay can only
  run steps the reader accepted, a saved run can't make `replayHero` throw.
- **Failure handling.**
  - A stored save drops a bad run quietly and keeps everything else.
  - An imported code with one is refused with the usual "That code doesn't hold a save D2 Survivors can use."
  - Should a restore ever fail anyway, the game starts a new run rather than hang.

`tests/resume.test.ts` covers this:

- capture and restore for every class;
- the RunSaver's lifecycle: saved as an act begins, replaced by a new run, kept by a resumed one, cleared on death
  and Baal;
- carried chests and level-ups, and gold counted once;
- gear untouched;
- sixty-odd hostile values and a 400-case fuzz that never throws, where whatever is accepted reads back the same;
- prototype pollution;
- infinities and extra keys in save codes.

## Checked in the browser

In headless Chrome on the dev server, a sorceress was levelled to 11 with a ring worn and another carried, then went
through the portal into Act II. Then Esc → SAVE AND EXIT GAME, a page reload, and Single Player. The campfire said
"Saved in Act II, level 11", and its popup offered CONTINUE. CONTINUE came back in Act II with:

- the same level and experience (13 / 96);
- the same skills and passives;
- the same maximum life, at full;
- the same worn and carried rings;
- 0 gold.

The same save on the production build (`vite preview`, no `window.game` or `window.__checkpoints`) and on the plain select (frontend.json blocked) showed and resumed the same.
