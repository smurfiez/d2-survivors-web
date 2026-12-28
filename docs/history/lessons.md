# Lessons

What to know before touching each area, learned from about ten weeks of tickets and from the owner's own notes. Entries without a ticket come from those notes. The last section lists what was tried and dropped, with the evidence. The rules in force are in [Working on the game](../working.md) and [Releasing](../release.md); [incidents](incidents.md) has the stories behind many of these.

## Before you change the game

- **A bug fix never changes the design.** Look for the owner's earlier decision first. The 10-minute Terror limit shipped against one that was already written down (HOR-3477).
- **A fix that removes the feature isn't a fix.** A broken wiki list was first "fixed" by taking it away (HOR-8848).
- **Count every source before changing a curve.** Chests had doubled the level-up cards, and the fullness of the build is what sets the pace (HOR-117, HOR-460).
- **D2's rules can trap a hero in a horde.** A Druid who took a wereform could stop casting for good (HOR-498).
- **Anything costly says its cost and gives what was clicked.** An offer once rolled again after the click and used up Wirt's Leg (HOR-2243, HOR-2393, HOR-2394).
- **Many "bugs" are missing cues.** D2's wording promised something else, or nothing on screen named the rule. A line of text closed repeat reports (HOR-2246, HOR-2348, HOR-2416, HOR-2991, HOR-3454).
- **A test on source strings doesn't cover composed text.** Names of magic items, monsters and shrines stayed English in Korean until handled one by one (HOR-882, HOR-1069, HOR-1076).
- **Play the journey, not just the unit.** Tests passed while players were stuck: use real saves, a full inventory, an owed reward, a saved run, desktop and phone (HOR-2395). One feature was "opened" in Terror while the frame never updated it there (HOR-2328).
- **A new hero is built before the new world.** Reads of the old world during a reset once gave the next run the last one's boons (HOR-8788).
- **An act's art is shared.** Freed textures still being drawn come back again and again (`addressModeU of null`). Whatever stands on the field holds its art, and any freed-texture warning is serious (HOR-924, HOR-3442, HOR-3621, HOR-5051).

## Classes

- **An evolution must never deal less than what it replaces.** Growth by a flat 15% a level left some at 0.4 times their base (HOR-387, HOR-391). Measure in a horde and on a lone boss: the character screen counts one monster and passed downgrades (HOR-1092 to HOR-1095, HOR-1098).
- **Damage outside a cast has no element and no +skills** unless both are set (HOR-1029, HOR-1033).
- **`strike()` is the weapon-blow path.** It brings Crushing Blow, leech and procs, so summons and spells mustn't use it unguarded (HOR-1035, HOR-1038, HOR-1496).
- **A skill lent by gear runs its whole class kit.** Guard what belongs to the class, undo it all when the item comes off (HOR-1036, HOR-1037), and check its art is loaded, or it draws as a white placeholder (HOR-8756).
- **A card's level stands for several D2 points,** 20 for an evolution. "+N" lines and synergies can be far from D2's (HOR-4792, HOR-5255, HOR-5884).
- **D2's rules are often not what a first reading says.** Item skills, auras, explosive arrows, staff modifiers and life percentages were each wrong once. Read how 1.14 does it, not only its tables (HOR-4538, HOR-5832, HOR-5878, HOR-5935, HOR-6127).
- **Reports closed as "that's D2" were sometimes wrong,** or wanted by the owner anyway (HOR-3966, HOR-4538, HOR-4931).

## Balance

- **A bare harness hero isn't a player.** Gear found in a run decided Act IV: 9 of 11 Sorceresses died without it, at most 1 in 10 with it (HOR-282). Later the bots wore poor gear and put points in the wrong stat, so numbers read the game as harder than players found it (HOR-962, HOR-1175).
- **Ask whether the game or the bot killed the hero** (HOR-228, HOR-384). The Paladin looked slow partly because the bot fought from the horde's edge (HOR-5084, HOR-5103, HOR-5324).
- **One run says little.** A class swung from 13 to 355 kills a minute over four runs, by its cards (HOR-264, HOR-364).
- **"One monster is too strong" is usually rate or number:** too many attacking at once, or a speed that isn't D2's (HOR-158, HOR-211).
- **Harness numbers can be wrong for harness reasons.** Tools hung after a tier, stuck on level-ups, ran out of memory, or never met a phone's art budget (HOR-2644, HOR-2648, HOR-2663, HOR-2725). In Node art never loads, so what waits for art never happens: Shadow Warrior never stood (HOR-1174).
- **Dated reports need their date.** Kills a second measured before HOR-9239 (December) read two to three times too high.
- **Read what live players do as well.** They hold skills the ladder rates weak, and the bot beats them with some classes (HOR-2954, HOR-2962 to HOR-2965, HOR-3152).
- **Depth follows survival more than damage,** and builds on fixed numbers fade because Terror's life keeps growing (HOR-4942, HOR-5103).
- **Boards lag behind a balance change,** since heroes keep the tiers they opened. Compare clear times at the same tier (HOR-5654).
- **Wall tests need the mercenary and Cain's rewards** (HOR-5266, HOR-5268).
- **The sheet isn't the hit.** Battle Cry lowers the figure and raises real damage (HOR-8288, HOR-8294). Many reports of lost damage were an old sheet number, or Crushing Blow's noise on a training dummy (HOR-8605, HOR-8649, HOR-8818).
- **Stat points have many paths** (cards, chests, resets, re-drafts, saved runs), and a fix to one left the others. A fuzz test covers them all (HOR-2972, HOR-3128).
- **Audits gave proposals, not facts.** They pinned D2's behaviour with tests that were expected to fail. A ticket marked done doesn't say the code matches what it proposed (HOR-1004, HOR-1092, HOR-1243).

## Items

- **Test item data against D2's tables.** Unique lists, sizes, affix frequencies and required columns all drifted when copied by hand (HOR-122, HOR-281, HOR-692).
- **Adding anything to a table moves something else.** The affix picker chooses a family first, so new families thin out class +skills (HOR-281, HOR-329, HOR-353). A low base changes Normal's drops too (HOR-258, HOR-330). A new unique can move craft ranges and turn owned items "not legit" (HOR-9141, HOR-9473).
- **Keep old rows accepted, and run the legit check over real items** before a release that touches a shared table. Name every reader of the table in the ticket ([the review of 5 December](../audits/2026-12-05-release-lessons.md)).
- **Check the odds of the best uniques with any loot change** (HOR-973, HOR-993).
- **Actions on touch need care.** Drag support stopped scrolling, a second finger sends no `click`, and a pinch can stay zoomed (HOR-3815, HOR-3925, HOR-4926).

## Saves

- **The reader is strict on purpose.** Every new field, step or limit must go through a write and a read in a test, or heroes are silently set aside (HOR-1003, HOR-1005, HOR-1017, HOR-1338, HOR-1646).
- **An older build drops what it doesn't know.** A new save version makes it set the save aside instead, and say that it needs an update (HOR-1252, HOR-3572). The price is that a rollback is costly: roll forward (HOR-2218, HOR-2373).
- **Online there is no migration step.** A change of shape needs the oldest accepted build raised in the same deploy (HOR-7765). A rolled-back server also meets data it doesn't know (HOR-8244, HOR-8255).
- **Browsers lose saves.** A crash can empty storage, and Safari may delete it after seven days away. The game keeps rotating copies (HOR-1254, HOR-1255, HOR-2928, HOR-2929).

## Extraction and desktop

- **`public/d2` is never committed.** Without it the game draws placeholders, so a wrong art name fails silently (HOR-44, HOR-103, HOR-225).
- **Changing an extraction part makes every player extract again.** Batch such changes (HOR-959, HOR-1128, HOR-1632), and check that old files ask for the refresh (HOR-1679, HOR-2292).
- **A part that fails can show only as circles for monsters.** Setup should stop or say so (HOR-5682, HOR-6103). About 50 failure reports came from incomplete D2R downloads, modded or old installs (HOR-6035).
- **The browser's extractor has a partial Node.** Code that passes on the desktop can break there, and Firefox and Safari leave the message out of an error's stack (HOR-2344, HOR-2437).
- **The preview and the live site shared one browser storage.** Preview builds needed their own storage, extraction folder and old bundles (HOR-7641, HOR-7642).
- **The data hash must cover every file that decides play.** Hero timings once came from outside it (HOR-8381). It must also ignore what doesn't, such as sounds (HOR-9488).
- **Windows:** use directory junctions, not symlinks; single quotes in `execSync` break under cmd.exe; kits built there held absolute paths. Make releases on a Mac unless you've checked (HOR-8578, HOR-8580, HOR-8581). A held file can stop a rename or an update; a reboot cured one (HOR-3580, HOR-4141).
- **Electron doesn't reload a crashed page.** The app does, with a guard against loops (HOR-1245).
- **A bug in the page needs an app release.** No server update can fix an installed app (HOR-8813).
- **The setup has its own build.** A constant the game gets can be missing there (HOR-9151).

## Performance and phones

- **Drawing and lighting cost more than the game step,** which took under 1 ms with 200 arrows (HOR-711).
- **Memory is the monster art cache.** Corpses, revived monsters and duplicate pages all press on it (HOR-95, HOR-308, HOR-366, HOR-367).
- **Phones give art up to stay alive,** so anything that waits for art can lock up only there (HOR-2447, HOR-3319). A page that dies leaves no log; a trail in storage now tells the next session (HOR-1244).
- **Pixi's ticker stops for good if a listener throws.** Guard each system on its own (HOR-1246, HOR-1250). With no WebGL its canvas renderer skips filters (HOR-3607).
- **A saved mute reads as a sound bug.** Look at the diagnostics' sound line first (HOR-5022).

## Replays

- **A refusal is a question about our code until a cause is found.** Almost every one was ours (HOR-7746, HOR-8157, HOR-8181, HOR-8449).
- **The simulation never reads whether art has loaded.** This broke Bone Prison, Lure, Iron Maiden and Tristram's map (HOR-7987, HOR-8071, HOR-8130).
- **Screens write nothing that play reads.** An item preview once left a Barbarian's stamina behind (HOR-8092, HOR-8116).
- **No state outside the run.** Anything kept at module or process level, across runs or jobs, is a divergence (HOR-8116, HOR-8133).
- **Every action that changes play is in the log,** also after the last tick, as a portal is taken, or from Options; and a press that does nothing isn't (HOR-7689, HOR-7988, HOR-8144, HOR-8345). Clicks from the camp, gear screens and trade windows opened by a redraw each slipped past it (HOR-8451, HOR-8710, HOR-8953, HOR-9065).
- **Actions waiting for a server roll are a repeated trap.** The replay must queue them as the page did (HOR-8018, HOR-8108, HOR-8346, HOR-8459).
- **The checksum hashes as JSON does.** A key set to `undefined` is absent, and sums of floats differ by a bit with their order (HOR-8454, HOR-8481). When it's read matters as well: unlogged ticks and points spent in the camp both refused honest runs (HOR-8850, HOR-9343, HOR-9344).
- **Use the run's own build and data,** and test with a release build's name too, not just `dev` (HOR-7721, HOR-8134, HOR-8872).
- **Read the per-part hashes first.** Each batch carries them, and they name what differs (HOR-8070, HOR-8182).
- **Long runs meet time and memory limits.** Past about an hour and a half some couldn't be proven at all (HOR-7769, HOR-8168).
- **A replay costs 1 to 1.7 seconds a played minute** on a Mac. Most of it is the simulation (HOR-7989, HOR-8012, HOR-8013, HOR-8382).
- **Preload whatever loads on first use.** Anything read in real time parts Chrome from Node (HOR-632). Check their parity before trusting Node's numbers (HOR-1167, HOR-1651).

## The online server

- **The server's rules and the game's writes are two copies of one logic.** Change both, and play every mode, replays and one-batch clears included. First Baal kills, lowered tiers, Stone sales and key dungeons all refused honest players once (HOR-7684, HOR-7707, HOR-7708, HOR-7710, HOR-8234, HOR-8837, HOR-9083).
- **A bound on gold or items is only there against floods.** The replay is the proof (HOR-9217).
- **Test any new rule on stored runs before it acts.** A harness plays honest lives against the service and fails on any refusal (HOR-2987, HOR-4831, HOR-4848). Items, buffs or modes that change what a hero can have move the rule's ceilings too (HOR-4490, HOR-4730).
- **A lost answer, a slow line and a second device are normal.** Tickets, ends, moves and rolls all needed to survive them (HOR-7487, HOR-7491, HOR-7601, HOR-7703, HOR-7745, HOR-7764, HOR-8254). Players' clocks move, and an outage can last more than a day (HOR-6010, HOR-6013).
- **What only the page's copy of the save changes is undone in silence.** Make every change a save action (HOR-7594, HOR-7599, HOR-7705, HOR-7706).
- **Work in several steps must be safe to do twice** and survive a reset between them, or a Hardcore hero stays locked (HOR-7728, HOR-7729, HOR-7731, HOR-7736). Our own outages lock real players (HOR-9228).
- **The database answers one query at a time.** A query that reads a whole board, or runs on every message, fails players' calls (HOR-7592, HOR-8455, HOR-8515).
- **It has no table statistics,** so a new index can slow an unrelated query. Run the query-plan tests after any index change (HOR-9133, HOR-9440).
- **Never write `board_runs` or `accounts` with `OR REPLACE`.** It skips the triggers that keep the totals (HOR-9440).
- **One stored value holds 2 MB.** Bigger saves are split; count the whole row, not just its ticks (HOR-7752, HOR-8606).
- **Store what changed, not the hoard.** Every key a player held was once copied into each verdict (HOR-9297).

## Running it live

- **Read the live database only by an index and with a time bound.** An analysis query once reset it (24 November).
- **Never send a slow admin call again,** and space bulk changes: an account's object handles one call at a time (HOR-8527).
- **Disk growth is a standing duty.** Alert at 30 GB free, not at 4. It grew about 6.5 GB a day in December before two cuts (HOR-9281, HOR-9297).
- **Watch the queue's length, its oldest wait and each machine's use over minutes.** One snapshot misleads. Watch the server's own refusals of batches too, not just the replays'.
- **An alert has no permanent skip list.** One hid 60 stuck clears (15 November).
- **Don't check refused runs again on a simulation known to be wrong** (16 November).
- **Turn off HTTP/2 between the proxy and the server.** One dropped connection failed dozens of requests at once (26 November).
- **A restart reloads every account.** Expect a slow minute or two.
- **Pause the watchdog before a planned reboot** ([its page](../../deploy/watchdog.md)).
- **Restoring a deleted account starts with proof of who owned it,** by the address hash in the backup. Never unpack the large backup on the live server. Putting data back doesn't remove stale board rows (HOR-9522).
- **During an incident:** one session drives, every command is checked on live within a minute, and the heavy lock belongs to it. A stopped update can leave its notice up, which refuses every run start once its time passes: clear it at once.
- **Check a fact in the code before telling players.** One unchecked answer was posted and shown wrong the same day. Never explain checks to players.

## Releases

- **Update the server and the apps together,** and raise the oldest accepted build (HOR-9064). On 30 November a new server under old apps broke crafting.
- **Everything lands before the changelog is folded,** and nothing is committed until it's live (1 November).
- **Start from the day's own worktree.** A leftover one ran an old script (HOR-9349).
- **Do before the hold what can be done before it.** Uploads, the smoke test and the simulation go first; only the swaps happen inside (HOR-9080). Have someone watch every step of a hold: seven minutes were lost on 4 December waiting for the next command.
- **A planned update goes by the runbook,** not the hotfix path, which gives players no warning (24 November).
- **Put the outgoing build's replay kit out with every release** (HOR-9290).
- **Staging needs the simulation under the release's own name,** or every mode fails with "build old" (HOR-9216, HOR-9289).
- **"Shut" just after opening is stale for up to 30 seconds** (HOR-9289, HOR-9319, HOR-9720).
- **Open the changed pages in a browser after a site deploy.** "Uploaded" isn't "works" (HOR-8848).
- **Few, larger releases, in the daytime,** with someone there afterwards.
- **A hidden question hangs a script.** A database migration's prompt did (13 November, HOR-7840). The smoke test's sign-ins are rate limited as well.
- **Fix every copy of a broken step before running again.** A file missing from three scripts' lists cost three tries (10 December).

## Tests and the machine

- **One or two heavy jobs at a time.** The development Mac froze or crashed on 18 and 22 October and 3, 9 and 11 November. `tools/heavy-lock.sh` guards this (HOR-7725). A deploy beside a heavy run failed its smoke test with "game time stood still".
- **The smoke test is the deploy gate, so false failures cost releases.** Stacked level-up cards once read as a frozen game (HOR-553, HOR-837); the browser's "Leave site?" question hung another.
- **Seed every random roll.** Unseeded rolls, stand-in worlds missing a field, and short time limits made most flaky tests (HOR-3659, HOR-6066, HOR-6101, HOR-9283, HOR-9507). The limit per test is 30 seconds now (HOR-9720).
- **Results depend on the game files.** Most tests skip without them, but some craft and online tests fail (HOR-9503). Link a worktree to a current extraction: an old one lacks new runewords. Linux and Windows failed tests the Mac passed (HOR-7879, HOR-8183, HOR-8260).
- **`vitest | grep` hides a failure's exit code.** Look at the summary itself.
- **Build hostile input as text.** Serialising deep nesting overflows the stack before the reader is tested (HOR-445).
- **Clear leftover replay servers before a rerun,** and look at a long run within its first minutes: 30 were lost on 15 December. A temporary-files cleaner once deleted a running soak's folder (19 November).

## Method

- **A player's report is a hint.** Verify it before a fix; several weren't bugs (HOR-412, HOR-693, HOR-750).
- **A commit refused by the hook runs nothing after it.** Look at `git show --stat` before removing a worktree: one fix was lost behind an empty commit (HOR-6256, HOR-6641; 15 December).
- **`git add -A` once committed the `node_modules` link** and replaced the real folder (HOR-2423). Stage named files.
- **Nothing is done until it's checked where players meet it.**

## Tried and dropped

### Balance

- **Slower levelling for longer builds.** Two to four times slower starved the gearless Amazon; the milder version filled the build only a minute later (HOR-416).
- **More life for every monster instead of a bigger field.** Kills fell to about a tenth (HOR-454).
- **Softening monsters' hits past level 10.** The field hit for the same in every act (HOR-457).
- **Blaming monster numbers for the "Act IV wall".** They matched D2. Ranged monsters had piled up, over 100 Storm Casters at once (HOR-202, HOR-208, HOR-210).
- **An 18-level lead on the experience penalty.** Removed, then given back in part to fresh Nightmare and Hell runs (HOR-126, HOR-450, HOR-483).
- **Weaker monsters for a naked hero.** A player could start naked and dress later (HOR-659, HOR-673).
- **A changed growth factor for evolutions.** From 0.15 to 0.35 moved nothing (HOR-1145).
- **More players' worth of monsters in continued runs.** No setting met both the standing-still and the moving bot's limits (HOR-928).
- **Two offensive auras at most for the Paladin.** It would have cut strong builds (HOR-2289). **Stronger monsters to offset Charsi's ranks,** and switching wares off, were dropped too (HOR-2409, HOR-2410).
- **Energy in place of Strength for summons.** It only took Strength away (HOR-5342).
- **One fixed kit on a ladder as the measure of classes.** Real heroes' wall and depth tests replaced it (HOR-4942, HOR-5407).
- **The rebuilt release gate too** was outdated within days: its standing-still rows failed on every build after the waves (HOR-3288).
- **Summon strength that grows with the Terror tier.** Studied; tying Revive to tier 1 cut its damage to a fifth at depth. Check what shipped (HOR-8672).
- **Flat holy-aura damage, as D2's.** No one scale kept builds level: what was needed ranged over a thousandfold (HOR-9040).
- **A Terror share by skill,** superseded by +skills and base damage (HOR-4165).

### Classes and game

- **Shared item stats as catalysts for evolutions.** Paladins who took the first card evolved nothing (HOR-153).
- **More piercing for Blade Fury.** 5 or 99 monsters measured within 2% of 3 (HOR-1232).
- **Fewer hops for Charge.** It did less than a dash back (HOR-1234).
- **D2's release of charges for Fists of Fire.** A finisher rarely burst, and it broke element tests (HOR-1316).
- **Strafe's Hail modifier by numbers alone.** Arrows past the twelfth add a fifth of their damage; it needs a new shape (HOR-3536).
- **Tristram as plain wilderness,** replaced by D2's own map (HOR-2032). **A leash on the Cairn Stones** was shorter than the screen (HOR-2326), and **the town's two-minute clock** locked the gibbet as well (HOR-2329).
- **Blocking Akara while a run was saved.** It trapped players who didn't know they had one; the camp now warns and ends the run (HOR-2241, HOR-2387).
- **Loot from the Pit's boss alone,** dropped after a day (HOR-8852).

### Interface and phones

- **Cinzel as a stand-in for D2's font,** after a commercial Exocet file was taken out (HOR-161).
- **Round patches for area borders.** They read as white blobs on snow (HOR-221, HOR-263).
- **A plain setup screen** gave way to the player's own D2 art (HOR-139).
- **A card asking phones to turn upright.** It held the run, and went in a day (HOR-1587, HOR-2269).
- **A plain fallback menu when D2's art failed.** Players took it for the real game (HOR-2524).
- **A one-time "fresh start?" offer** to returning players, switched off once Options had START OVER (HOR-1053, HOR-1220, HOR-1409).
- **Closing bitmaps after upload** to save phone memory. It drew black tiles (HOR-1249, HOR-1455).
- **A separate tab for overflowing loot** (HOR-1075), and **a one-line hint on The Smith's essence odds** (HOR-9431); no reason is recorded for the second.

### Items and the Forge

- **Three tempers at most on skill lines, or +1 every three tempers.** Considered and dropped (HOR-7514).

### Online, replays and infrastructure

- **Refusing a saved tier whose clock isn't at the act's start.** It would refuse honest runs and close nothing (HOR-7815).
- **Trusting a stack's starting version.** A stale copy could undo a use (HOR-8125).
- **A cheaper board query with a cache in each server.** It still read about 771,000 rows as boards grew (HOR-8458, HOR-8515).
- **Leaving jobs a busy box refused to the hourly sweep.** They waited three to four hours while it sat idle (HOR-8142).
- **Blaming size for lost bug reports.** The report service had refused the beta's build name (HOR-7661).
- **Turning players' checks off to ease the database.** About 800 open jobs were left that nobody would take (HOR-8523).
- **Account reputation straight after a release.** No account would have counted as established for days (HOR-9082).
- **Fix sessions on a guess.** Two suspected replay causes were chased and cancelled with nothing found (HOR-9266, HOR-9267).
- **A Windows beta app on a copy of the live save** (HOR-8709).
- **Loosening the website's audit to let a script through.** It only showed more file names; the code came out of the bundle instead (HOR-9496).
- **The game as a mod of D2 1.14d itself.** A horde prototype was made and the port cancelled; no verdict is recorded (HOR-4823, HOR-5011).
