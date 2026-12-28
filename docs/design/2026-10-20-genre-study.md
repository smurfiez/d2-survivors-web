# What makes the bullet heavens great, and what D2 Survivors can take

2026-10-20, on main `3ba5155` (build 20261020.2). The user asked what makes Vampire Survivors, BALL x PIT and the other
great games of the genre so good, and what D2 Survivors could use. This is that study. Its ticket is in Linear under
HOR-1360.

The pacing review of 17 October (docs/design/2026-10-17-pacing-review.md, HOR-446) already covered how the genre paces
power against threat. That isn't repeated here. This study asks what else makes these games great: what turns a
30-minute run into 30 hours.

The research behind it, in [2026-10-20-genre-research/](2026-10-20-genre-research/):

- [ballxpit.md](2026-10-20-genre-research/ballxpit.md): BALL x PIT, its loop, fusion, town, heroes, sound and reception.
- [vampire-survivors.md](2026-10-20-genre-research/vampire-survivors.md): Vampire Survivors past its pacing: secrets,
  unlocks, characters, stages, feel, co-op and DLC, and its developer's rules. Steam's achievement percentages were
  read on 20 October.
- [genre.md](2026-10-20-genre-research/genre.md): Halls of Torment, Megabonk, Brotato, HoloCure, Deep Rock Galactic:
  Survivor, Death Must Die and nine more, 2026's new hits, and the ARPGs that borrowed back from the genre (Diablo IV,
  D2R's Reign of the Warlock, Path of Exile, Last Epoch).
- [d2s-today.md](2026-10-20-genre-research/d2s-today.md): this game as its code has it today, with `file:line`, and
  where the README has fallen behind it.

Every claim about another game is sourced and tagged in those files. Review counts are Steam's, all languages, read on
20 October 2026.

## The verdict

- **D2 Survivors already has the run.** One input, three cards, few slots, evolutions you can plan, five short acts
  each ending with its boss, a hard end at Baal, and a heat dial the player chooses (Terror's offers).
- **It also has the genre's rarest asset: a theme you feel in every system.** The most praised thing about Halls of
  Torment (95% of 32,000 reviews, a million sold) is that it looks and feels like Diablo. This game *is* Diablo II: its
  monsters, sounds, items, acts and town.
- **What it lacks is everything around the run.** The great games turn a short run into a long hobby with three things
  this game doesn't have yet:
  1. **Goals you can see.** Vampire Survivors has 489 unlocks, Halls of Torment 500 quests, Megabonk 240, and BALL x PIT
     a clear for every hero on every level and tier. This game has none: no achievement, quest or challenge exists in
     `src/`.
  2. **A record of what you've found.** Vampire Survivors keeps a Collection of 512 entries and a Bestiary, and BALL x
     PIT an encyclopedia. Since February 2026 D2R itself keeps a Chronicle of every item found. Here the save remembers
     no unique found, no evolution made and no monster slain (`meta.ts` Save).
  3. **Moments that celebrate.** Vampire Survivors' chest stops the game, spins and plays a jingle by its size. Here a
     chest is four seconds of small notice lines while the run goes on (`Game.ts:2762`, `hud.ts:525`).
- **Players say the same.** The newest report, on today's build: the Rogue Encampment is welcome as a hub between
  runs, and what's kept between them is still too plain (HOR-1346). Others asked for achievements (HOR-936), quests (HOR-762), a
  Holy Grail (HOR-846) and faster modes (HOR-1126).
- **The fix is D2's own.** Diablo II already has a goal list, a collector's record and a keeper of lore:
  - the quest log: 27 quests a difficulty, whose button sits greyed out in our mini panel today (`d2hud.ts:1054`);
  - the Holy Grail, which D2 players have kept for years and D2R made official;
  - Deckard Cain, who comes to the Rogue Encampment once you rescue him from Tristram.

  The top recommendations below are those three, so none of them breaks the stay-close-to-D2 rule.

## What makes them great, beyond pacing

Twelve ingredients turn up in every great game of the genre. The right-hand column is this game, checked in the code.

| # | Ingredient | Who does it best, and the evidence | D2 Survivors today |
|---|---|---|---|
| 1 | **A twist on one input** | Vampire Survivors took out the shoot button. BALL x PIT made the shots bounce: you catch a ball and fire it again, and bank it behind the enemy line. Megabonk made movement the skill. Brotato puts a shop between 20-90 s waves. | D2's click-to-walk ARPG with D2's own content. **In** |
| 2 | **A theme felt in every system** | Halls of Torment's Diablo look is its most praised trait. HoloCure's fan references (99% positive). DRG's voice lines | D2 itself, in every system. **In, and the strongest in the genre** |
| 3 | **Goals you can see, which teach as they go** | Vampire Survivors' unlocks: "Survive 1 minute" (97.8% of Steam players), "Find a Rosary" unlocks the Cross (88.8%), the final boss (14.4%); the median achievement is held by 25%. Halls of Torment's 500 quests hang on a board in town. Megabonk's quests add weapon slots. BALL x PIT opens a level only after several heroes clear the one before | **Missing** |
| 4 | **A collection that fills** | Vampire Survivors' Collection shows a question mark for what you haven't found; 50 entries unlock a relic (68.2% get there). Its Grimoire hides an undiscovered evolution but tells you whether a pair makes one. D2R's Chronicle | **Missing.** The skill tree shows every evolution and its recipe during a run (`d2hud.ts:1799`), and nothing is kept |
| 5 | **Secrets: "what does this do?"** | Vampire Survivors' map, Bestiary, evolution viewer and modes are relics lying on its stages, so the menus themselves are loot. BALL x PIT's heroes come from houses built from blueprints found in its levels | **One, D2's most famous:** Wirt's Leg and the cow level, and the Cow tier |
| 6 | **Characters that change the rules** | BALL x PIT's 23 heroes each break one rule (one fires from the back, one is turn-based, one plays itself). Brotato's One-Armed. Vampire Survivors' Peppino, who can't move | Seven D2 classes, each its own kit. No rule-breakers, which is right for D2 |
| 7 | **Moments that celebrate** | Vampire Survivors' chest: a pause, a spin, a jingle for 1, 3 or 5 items. BALL x PIT's mix keeps hundreds of bounces readable. Megabonk's absurd builds are "just rare enough" to feel earned | D2's sounds, the unique's chime and the act's end, when the field falls in a wave (`stage.ts:193`). **But** a chest is a toast and a level-up a sound |
| 8 | **Short sessions and a speed dial** | BALL x PIT halved its 30-minute runs after one playtester, then added three live speeds. Vampire Survivors' Hurry runs the clock at 2×. Halls of Torment's most common complaint is its 30 minutes | About 33 minutes, split by Save and Exit. GAME SPEED is decided (HOR-880) but **not built** |
| 9 | **A heat dial the player chooses** | Halls of Torment's Agony and artifacts. Brotato's Curse. Diablo IV's Infernal Hordes: a boon with a bane after each wave was the part players loved. Path of Exile's Ultimatum | Terror's three offers, whose affixes pay. On Normal, Nightmare and Hell the `/players` slider is planned (HOR-463) but **not built** |
| 10 | **A meta that opens options, not +1%** | Praise follows a meta that opens things (Halls of Torment's quests, Megabonk's slots, BALL x PIT's heroes). Complaints follow +1% grinds (Spirit Hunters, Soulstone, Halls of Torment's "slow") | Charsi's 12 wares are mostly stat ranks (+5 Strength, +10% Magic Find), the +1% kind. Imbue, the gamble, the stash and the kept heroes are options. **Partial** |
| 11 | **Chaos you can read** | Rock Paper Shotgun: most clones lose the player in the clutter. Megabonk added opacity sliders; Vampire Survivors has none, and players complain | The SKILL EFFECTS slider (HOR-842), floor labels and the elite bar. **In, ahead of Vampire Survivors** |
| 12 | **Steady free updates** | Vampire Survivors adds a headline feature about every two months and never sells a mechanic. Megabonk's silence since February 2026 is costing it goodwill | Daily builds and the NEWS page. **In** |

## BALL x PIT, the newcomer

Kenny Sun and Friends, published by Devolver, 15 October 2025. 95% of 27,704 Steam reviews are positive. It sold 2
million copies by September 2026, against Devolver's year-one hope of 300,000. It was nominated for Best Independent Game
at The Game Awards and for three GDC awards.

**What it is.** A brick-breaker where the bricks are monsters walking down the screen in rows. You aim, or switch on
autofire; balls bounce and come back to you. Each level-up offers 3 cards, the build has 4 ball and 4 passive slots, and
a level of about 15 minutes ends with its boss. Between runs you build a town.

**Why it works:**

- **The core verb is reused everywhere.** You harvest the town by launching your heroes like balls into your own
  buildings. Kenny Sun wanted the meta "thematically relevant to the core gameplay", unlike other survivors-likes'
  plain menus. He also wanted it "broader than deep": a breather, not a second game.
- **Fusion is open-ended without bespoke code.** Every ball is a set of parts (a status, an area, a spawn), so fusing
  two maxed balls joins their parts. The wiki counts 7,836 fused balls that play differently, beside fixed recipes
  that evolve into named balls, and recipes made of evolutions. The evolutions came from *Doodle God*'s
  combination guides.
- **Each hero breaks one rule.** Of 23, one fires from the back of the screen, one makes the game turn-based, one picks
  your upgrades for you, and one plays the whole run itself. A hero comes from building its house from a blueprint found
  in a level.
- **The clear grid is literal.** A level opens only once 2 to 5 *different* heroes have cleared the one before. A
  trophy building for each level grows with every hero × speed tier × New Game+ clear: about 19,000 cells.
- **Tempo is the difficulty.** Fast to Fast+9 tiers spawn rows faster and hit harder, taking the par time from 15
  minutes to 5. There's also a live 3-speed toggle.
- **Sound is mixed for readability.** Each gameplay sound plays at most 2-4 at once with a 40-100 ms cooldown, bosses
  and special balls duck the plain ones, and the monsters chant louder as their numbers grow.

**What critics hold against it:**

- forced re-clears with weak heroes ("you've got to grind their stats one at a time");
- a town that some find "a mundane task";
- level-up and evolution screens you can't skip;
- an encyclopedia so hard to use that players go to the wiki;
- late repetition, an endgame that is "just more pit", and a low skill ceiling that Kenny Sun admits ("pretending that
  you're getting better by getting better stats").

**What transfers here:** the grid of clears as a visible goal; a record that's easy to read; the meta made of the game's
own verbs; a speed dial; skippable reward screens. Not the town economy, the idle features or generic fusion (see
[What not to take](#what-not-to-take)).

## Vampire Survivors, past its pacing

98% of 266,598 reviews, 15 hours to finish and 53 to complete (HowLongToBeat).

- **The menus are loot.** Its map, Bestiary, evolution viewer, music player, Hurry mode, Arcanas and Endless are relics
  lying at fixed spots on its stages, each marked by an arrow. So the player sees that something is there and decides to
  go and get it. 55-72% of players fetched the first ones.
- **The unlock list is the tutorial and the to-do list.** Its 489 unlocks each name a thing to try ("Find a Rosary",
  "Survive 5 minutes with Pasqualina") and pay out new content, never a stat. On Steam:

  | Unlock | Players who have it |
  |---|---|
  | Survive 1 minute | 97.8% |
  | Inlaid Library, the second stage | 88.4% |
  | Grim Grimoire, the evolution viewer | 68.7% |
  | Cappella Magna, the fifth stage | 45.4% |
  | Yellow Sign, the secrets relic | 34.4% |
  | Beat the final boss | 14.4% |
  | An Adventure | 1.8-4.2% |

- **Discovery hints without spoiling.** The Grimoire hides an evolution you haven't made, but says whether a weapon and
  passive pair makes one. Recipes a banish has made impossible fade out.
- **Every stage has one gimmick and a beat sheet:**
  - the Inlaid Library is a corridor;
  - Il Molise's monsters don't move;
  - Dairy Plant's carts plough through the crowd;
  - Mad Forest's flower walls close a ring around you at 5:00, 10:00 and 15:00.

  Each breaks the habit of kiting in a circle, and players retell them.
- **Limit Break** keeps level-ups meaningful once the build is full: each offers a small step to a weapon's Might, Area
  or Amount.
- **Humour and a personal voice.** A rescued character says "Thank you, but the vampire is in another coffin!" Toastie
  starts with 1 HP. Typed spells unlock secrets and double as skip codes for grindy unlocks.
- **The developer's rules:**
  - "balance is completely out of the window; I just want to make stuff that is fun";
  - player feedback decides "mostly what to prioritize";
  - no public roadmap;
  - new mechanics are always free, and DLC adds only characters, weapons and stages.
- **What players hold against it:** late-game clutter (no opacity slider), runs that play themselves once the build is
  done, and systems few reach (Adventures at 2-4%).

## The rest of the genre, one idea each

| Game | Steam reviews | The idea | For this game |
|---|---|---|---|
| **Halls of Torment** | 95% of 32k | A late-90s Diablo look. **500 quests on a board in town** unlock everything. The Well sends one found item home a run, bought back with gold. On 22 October (Lost Archives): a weekly seeded challenge with rankings, and a Compendium of stats and records | The quest board and the records, in D2's form (recommendations 1-3) |
| **Megabonk** | 94% of 107k | Movement is the skill. 240 quests unlock items and **add slots** (25 quests give a weapon slot). A Toggler takes unlocked items out of the pool | Goals that open options |
| **Brotato** | 96% of 120k | A shop between 20-90 s waves. Characters that bend the rules (One-Armed, Glutton). Its DLCs add risk dials (Curse) | Nothing new: the act's smith already stands at each portal (HOR-489) |
| **HoloCure** | 99% of 41k | Fan references in everything. Two maxed weapons fuse at a rare anvil | The theme, which this game has |
| **DRG: Survivor** | 86% of 49k | Mining, and a run back to the drop pod. Overclocks change how a weapon works, at weapon levels 6, 12 and 18. The team cut extra objectives: "more complicated, but not more fun" | A warning for quests: keep them things a run already does |
| **Death Must Die** | 90% of 22k | Diablo gear with Hades' gods. Its August 2026 post: more gods "diluted pools and synergies… Rerolls and alterations became a cheap solution for deeper, more fundamental issues" | Evidence for fewer slots (HOR-809) |
| **20 Minutes Till Dawn** | 90% of 29k | Small upgrade trees of three tiers, read at a glance | |
| **Rogue: Genesia** | 90% of 8.7k | A branching map between stages | |
| **Nova Drift** | 96% of 15k | Pick a body, a weapon and a shield first; the run stacks on that | |

New in 2026: Valve made Bullet Heaven an official Steam tag in May. The hits of the year (Pathogenic, Yet Another Zombie
Survivors, The Spell Brigade, Wanderburg) each pair one bold theme with one build verb, and co-op sold The Spell Brigade
a million copies in Early Access.

## The ARPGs that borrowed back

- **Diablo IV's Infernal Hordes** (2024): 60-second waves, and after each a choice of three boons, each paired with a
  bane. Players loved the choice. By 2026 scarce keys and stale rewards had made the mode feel "pointless".
- **D2R's Reign of the Warlock** (12 February 2026, $25):
  - a **Chronicle**, "an in-game journal cataloging all of the items you've collected", whose finished parts give rewards;
  - a consumable that **chooses which zones become Terror Zones**;
  - the **Colossal Ancients**, a gauntlet where "every mob you defeat makes the rest stronger".

  Blizzard has now made the Holy Grail and chosen Terror official in D2 itself.
- **Path of Exile's Ultimatum**: after each round, cash out or add one more modifier for a bigger reward.
- **Last Epoch's Endless Arena**: waves ranked on a seasonal ladder, with a key that starts you at half your best.

## This game today, against the list

From [d2s-today.md](2026-10-20-genre-research/d2s-today.md), checked in the code.

**Strong**
- **The level-up draft** (`upgrades.ts`):
  - 3 cards, weighted toward a pending catalyst or evolution;
  - 2 rerolls, skips and banishes a run, up to 5 with Charsi's ranks;
  - cards that explain themselves: slots, synergies, evolution progress, and why only attributes are on offer.
- **Evolutions:** 72 pairs of a base and its catalyst passive, D2's late skills on their own trees. Some chain (Teeth,
  Bone Spear, Bone Spirit).
- **D2's content:**
  - 7 classes, all open;
  - five scripted acts with 53 super uniques;
  - D2's elite mods and auras;
  - nine shrines;
  - D2's sound.
- **The endgame:** kept heroes, Terror tiers with D2 affixes that pay, Charsi's endless ranks and Imbue, the gamble.
- **One real secret:** Wirt's Leg and the Moo Moo Farm.
- **Low friction:** Save and Exit and CONTINUE; a page that's hidden pauses and saves; PLAY AGAIN at once.
- **Readability:** the SKILL EFFECTS slider.

**Partial**
- **Chests.** They are lit and named, but opening one is a toast that doesn't pause (`Game.ts:2762`). Any chest in any
  act evolves a ready skill.
- **Per-class records:** a D2 title by the hardest Baal slain (`titles.ts`), the difficulty opened and the best tier.
  Best times are per difficulty and account-wide; kills are counted for the run only.
- **The camp.** Charsi, Gheed, Akara's re-draft, the stash and the waypoint work. Kashya says "Soon™" (HOR-179,
  deferred). Nothing in the camp grows, and the skill tree can't be opened there (HOR-1276).
- **Run variety.** The acts are fixed and timed, and each area's scenery is the same every run (seeded by its name,
  `scenery.ts:329`), as Vampire Survivors' stages are. Only Terror's offers let the player choose where to go.

**Missing**
- achievements, quests or challenges;
- a collection, a bestiary or lifetime records;
- any reveal for a chest, an evolution or a level-up;
- a run summary: damage by skill, items found, a next goal. The death screen gives the cause, act, time, level, kills
  and gold (`deathScreen.ts`);
- a speed setting (`?speed=` is a hidden URL knob);
- daily or seeded runs, ladders, sharing, co-op.

**Where the README is behind the code.** The user warned the docs might be stale, and they are in places:
- README:21 says the camp is on an unreleased branch. It's the default, released in 20261020.2.
- README:22 and :50 describe the campfire's flow.
- README:45 says the Cow tier's herd turns Extra Fast and doubles. HOR-872 removed both (`cowTier.ts:13`).
- README:77 says a boss falls at 2:20. Normal's doom is 90 s of grace and a fall by 170 s (`difficulty.ts:253`).
- README:43 leaves out the 10% experience a Terror death costs (`terror.ts:235`).
- The README doesn't mention the class titles, the death cause, the auto-pause or the fixed scenery.

## What to take

Ranked by what each does for the gap above, how close it stays to D2, and what it costs. Effort is S (a day or so), M
(a few days) or L (more).

### 1. D2's quest log as the goal list (M)

**What.** Light up the Quest Log button, which our mini panel already draws greyed out (`d2hud.ts:1054`). D2's panel
opens, with an act's quests as icons, greyed until done. A quest completes the first time its monster falls in a run,
with D2's quest-complete sound (`cursor_questdone`) and a notice. It's kept for each class and difficulty: 27 quests × 3
difficulties × 7 classes, 567 lights to fill.

**Why.**
- It's the genre's goal list in D2's own UI: Vampire Survivors' unlocks, Halls of Torment's board, BALL x PIT's grid of
  clears.
- It teaches the run's landmarks: the Countess, the Summoner, the Council.
- It costs no new content. Almost every quest's monster is already in the act scripts:

| Act | Quests, and what completes each |
|---|---|
| I | Den of Evil: **Corpsefire** (0:55). Sisters' Burial Grounds: **Blood Raven** (2:25). Search for Cain: *Griswold* falls in Tristram (4:45). The Forgotten Tower: **the Countess** (5:15). Tools of the Trade: **the Smith** (5:45). Sisters to the Slaughter: **Andariel** |
| II | Radament's Lair: **Radament**. The Horadric Staff: *Coldworm the Burrower* and *Bloodwitch the Wild*, who guard the staff and the cube. The Tainted Sun: *Fangskin*, the Claw Viper Temple's. The Arcane Sanctuary: *Fire Eye*, in the palace on the way in. The Summoner: **the Summoner**. The Seven Tombs: **Duriel** |
| III | The Golden Bird: *a unique monster of the act*, as the figurine drops from one. Blade of the Old Religion: *to choose*, as the Gidbinn lies on an altar in the Flayer Jungle with no super unique by it. Khalim's Will: *Sszark the Burning* and *Witch Doctor Endugu*, who guard the eye and the brain. Lam Esen's Tome: **Battlemaid Sarina**. The Blackened Temple: **the High Council**. The Guardian: **Mephisto** |
| IV | The Fallen Angel: **Izual**. Hell's Forge: **Hephasto the Armorer**. Terror's End: **Diablo** |
| V | Siege on Harrogath: **Shenk the Overseer**. Rescue on Mount Arreat: *Eldritch the Rectifier*, in the Frigid Highlands where the prisoners are. Prison of Ice: **Frozenstein**. Betrayal of Harrogath: **Nihlathak**. Rite of Passage: **the Ancients**. Eve of Destruction: **Baal** |

Bold: the monster D2's quest is about, already in our script. Italics: a stand-in to confirm, where D2's quest is an
item, a place or a rescue rather than a kill.

**Rewards.** The log can be a record alone, like the class titles (HOR-687). It can also give what D2 gives:
- the quest's reward in the run, which HOR-460 already plans for the act bosses;
- or a town service, the first time a class does it. Akara's reset comes after the Den of Evil, as in D2 since 1.13.
  Charsi's Imbue comes after Tools of the Trade. Cain comes after Search for Cain (recommendation 3).

Gating Akara and Imbue takes from new players something they have today. It costs them little, though: the Den of Evil
falls at 0:55 and the Smith at 5:45 of every Act I, and Akara's reset is only for a hero kept past Baal. It's still
[your call](#decisions-for-you).

**Work.**
- A `quest` id on each event in `acts/act1-5.ts`, set where `combat.ts` sees it fall.
- A quest set in the Save, with a version bump and save-code reading, as HOR-846 lays out.
- D2's quest panel and its icons, extracted with the interface art.
- The quest names in Korean in D2R's words (`ko.json`).
- The REPORT form's context gains the count (see [How we'll know](#how-well-know)).

### 2. The Holy Grail page (HOR-846, S-M)

**What.** HOR-846 as decided: a stash page that lists D2's uniques, lit once found, with the count shown in the camp.
The save needs a set of found uniques, filled where a unique drops or is picked up (`pickups.ts`).

**Why.** It's the genre's Collection, and D2's own: D2 players have kept grails for years, and D2R made it official in
February 2026. All 368 of the game's uniques are in since HOR-866, and today nothing records them. HOR-846 is kept at
Low. It's the cheapest "collection" there is, and this study would raise it.

**Note.** D2R's Chronicle gives rewards for finished parts. HOR-846 decided on no currency. That can stand: the record
alone is the hook, as it was for D2 players before D2R.

### 3. Deckard Cain in the camp, keeper of the records (M)

**What.**
- Cain comes to the Rogue Encampment once a class has finished Search for Cain (Griswold falls in Tristram), as D2's
  camp gains him.
- He stands there from then on (monstats.txt `cain2`, his town look).
- He speaks in his own voice, D2's `cain_stayandlisten` among the lines.
- Talking to him opens the records:
  - the quest log;
  - the Grail;
  - the class's evolutions made, each lit in the skill tree once made (for example "Evolutions: 9 of 15");
  - the monsters slain, with lifetime kills and each super unique's first fall.
- He also gives a line toward the next thing unlit, as Vampire Survivors' Secrets menu does: "Stay a while and
  listen…". Wirt's Leg's hint ("Bring it back to Tristram, in a harder world") moves to him.

**Why.**
- It's Vampire Survivors' best trick in D2's form: the menus are things you find in the world.
- It's BALL x PIT's hero who moves in once you've built the house.
- It's D2 to the letter: Cain is in the camp only after you rescue him.
- It gives the camp something that grows, which today's player asked for (HOR-1346).

**Work.**
- His look and voice from the Town extraction (`tools/extract-town.ts`).
- A `records` role in `camp.ts` CAMP_ROLES.
- A window that shows the records, in D2's panels.
- The evolutions and kills in the Save. A rested or banished evolution changes nothing here.

### 4. Chests, evolutions and quests as moments (S)

**What.**
- **The act boss's chest.** It opens in the act-end breather, when the field has already fallen (`stage.ts` clear), so
  a reveal costs no danger:
  - the chest's lines come one by one;
  - each line plays D2's drop sound by its rarity;
  - 3 or 5 level-ups each get their own beat;
  - any key, click or button skips it.
- **An evolution, from any chest.** A banner over the hero with the new skill's icon and D2's quest-complete sound, in
  place of a gold line in the toast.
- **A quest completed** (recommendation 1). The same sound and a line.
- **Field chests stay a toast.** A chest has "nothing to choose, so it doesn't pause the game" (`Game.ts:2762`), and
  that holds for them.

**Why.** Vampire Survivors' chest is the genre's best-known moment of joy. BALL x PIT shows the other side: reward
screens you can't skip become a complaint. A run opens dozens of chests, so the reveal is for the few that matter.

### 5. A run summary at its end (S)

**What.** On the death and victory screens, under what's there now:
- damage by skill as a share of the run's, with the skills and evolutions she ended with;
- the uniques found;
- the quests completed in this run;
- one next goal, such as "Next: the Countess, in the Forgotten Tower", or "Nightmare opens when Baal falls".

The balance probe already puts each hit down to its skill (`balanceProbe.ts`, `World.source`), in dev builds only. The
tally moves into every build.

**Why.** Every game of the genre ends a run with a damage table, and players read it to judge their builds. "Why no dps
in character pane?" (HOR-906) was the same wish. The next goal turns a death into a reason to start again.

### 6. Open tickets the genre backs

These are already decided or planned. The research adds weight to each.

| Ticket | What | What the genre says |
|---|---|---|
| **HOR-880** GAME SPEED 1×, 1.5×, 2× (decided 19 Oct, not built) | A run in fewer real minutes, with records in game time | BALL x PIT halved its runs, then added three live speeds. Vampire Survivors has Hurry. Halls of Torment's most common complaint is its 30 minutes. Players asked (HOR-1126) |
| **HOR-463** `/players` as an opt-in slider (decided 17 Oct, not built) | D2's own heat dial on Normal, Nightmare and Hell | Every great game lets the player pick the heat for a bigger payout. This is D2's version of Diablo IV's boons and banes, already decided |
| **HOR-809** fewer slots (Backlog) | Builds that differ | BALL x PIT holds 4 + 4 slots, Vampire Survivors 6 + 6 from 50-odd weapons. Here a Hell hero holds 10 + 10 of about 30 a class. Death Must Die says bigger pools diluted its builds. A player's point: by level 60 every hero holds the same skills |
| **HOR-1165** evolved skills keep levelling (Backlog), and HOR-944's "only core stats" late game | Late cards that stay choices | Vampire Survivors' Limit Break. In D2's terms: a skill goes on toward D2's 20 levels after 8, in small steps. Measure it with the pacing check, since it adds power where the pacing review wants none |
| **HOR-460** act bosses' chests give D2's quest rewards (Backlog) | Den of Evil's point, Lam Esen's stats, Izual's points | Pairs with the quest log: the reward and the record come together |

### 7. Later, and bigger

- **Farming runs at the waypoint (M, open question).** D2 players farm: Mephisto runs, Pindleskin, the Cows.
  - The idea: a kept hero who beat a difficulty could start any of its acts at the waypoint, for one act and its boss.
  - It's Vampire Survivors' 15-minute stages and BALL x PIT's replays of a level, in D2's words.
  - The Terror offers already work this way past Hell. Below Hell it would need a rule for the act's monster level,
    loot and records.
- **One set piece per act that breaks the kite (L).** Vampire Survivors' corridor and flower walls, in D2's places:
  - the Arcane Sanctuary's platforms and teleport pads;
  - Tal Rasha's seven tombs;
  - the River of Flame;
  - the Ancients as D2R's gauntlet, where each falls and the others grow stronger.

  These need terrain work in each act.
- **A weekly seeded Terror tier and a ladder (M-L).** Halls of Torment's new weekly challenge and Last Epoch's arena,
  as D2's ladder. It needs the server, and save codes are read in the browser, so a ladder would rest on trust.
- **Local co-op (L).** D2's parties on one screen, as Vampire Survivors did first (shared experience, level-ups taken
  in turn, fewer slots each). The `/players` code already exists. It's the most-asked feature in DRG: Survivor's and
  Soulstone's reviews.

## What not to take

- **Damage numbers and screen shake.** D2 has neither. Vampire Survivors lets players turn them off, and Halls of Torment
  does fine without them.
- **Locking classes or skills behind unlocks.** D2 opens all seven classes and every tree. Its gates are the
  difficulties and the cow level, and the game has both.
- **Rule-breaking or joke characters** (BALL x PIT's heroes, Brotato's One-Armed, Toastie). D2's classes are the
  identity. D2's own rule twist is hardcore, already costed in docs/design/2026-10-17-pacing-research/d2.md §1.9.
- **A town that is built** (BALL x PIT's economy of wheat, wood and stone). Its own critics call it mundane, and D2's
  towns aren't built. The camp grows by who comes to it (recommendation 3).
- **Idle and auto-play features** (BALL x PIT's War Room and its hero who plays the run). They're against D2, and
  critics of both games call them the cynical part.
- **Generic fusion of any two skills.** It isn't D2. Our evolutions are D2's late skills on their own trees, and should
  stay so.
- **Halls of Torment's Well** (one item home a run). D2 keeps its stash. The user's red gear, worn from the start but
  working from its D2 level, already answers the leak the Well closes.
- **Diablo IV's pacts at each waypoint.** HOR-463's `/players` slider is D2's own form of it.
- **A manual skill button.** It changes the core input. Teleport and Leap already cast themselves.
- **The Horadric Cube** (decided against in HOR-537 and HOR-640), **sets, runewords, mercenaries and Ubers** (HOR-174,
  HOR-180, HOR-179 and HOR-406, deferred). Several of the research's takeaways reach for them. They stay untouched. When
  sets come, the Grail gains their page.

## Decisions for you

1. **What the quest log gives.** A record only; D2's rewards in the run (with HOR-460); or D2's town services the first
   time a class earns them (Akara's reset after the Den of Evil, Charsi's Imbue after Tools of the Trade). The third is
   D2's own. It takes from new players what they have today, but only until their first Act I.
2. **Cain: earned or there.** Rescued once by each class, once for the account, or in the camp from the start.
3. **The Grail's reward.** Keep HOR-846's "no currency", or follow D2R's Chronicle, whose finished parts give rewards.
4. **Farming runs below Hell.** In or out.

## How we'll know

- **A funnel from the reports.** Vampire Survivors reads its funnel from Steam's percentages. This game has no
  telemetry, and shouldn't gain any for this. But the REPORT form's context, which the player sees before sending,
  can carry the quest log's count for each difficulty and the Grail's count. Then every report says how far that
  player has come.
- **The pacing check** for anything that touches cards or slots (HOR-809, HOR-1165): main against the branch, before
  and after, as HOR-446's rules ask.
- **Player reports.** The meta was found plain on 20 October (HOR-1346). The test is whether the
  next reports ask for more of it or about something else.

## Proposed tickets

Not filed. Each would follow HOR-446's rules: a branch per ticket, the checks, Korean in `ko.json`, and a changelog
fragment in `changes/<ticket>.json`.

1. The quest log: D2's Quest Log panel lit by the act scripts' quest monsters, kept per class and difficulty (M).
2. HOR-846, raised: the Holy Grail page (S-M).
3. Deckard Cain in the camp after Search for Cain, keeper of the records: quests, Grail, evolutions made, monsters
   slain (M).
4. The act boss's chest, evolutions and quests as moments: a skippable reveal and D2's quest-complete sound (S).
5. The run summary: damage by skill, uniques found, quests done, the next goal (S).
6. The README brought up to date with the code (S).

## Sources

Every claim is sourced in the research files. The ones this page leans on most:

- BALL x PIT:
  - Steam reviews API, read on 20 October: https://store.steampowered.com/appreviews/2062430?json=1&language=all&purchase_type=all&num_per_page=0
  - Kenny Sun on the PlayStation Blog: https://blog.playstation.com/2026/01/26/ball-x-pit-the-regal-update-launches-today/
  - Game File interview: https://www.gamefile.news/p/ball-x-pit-x-interview
  - Kenny Sun on the sound: https://kennysun.com/game-dev/the-sound-design-of-ball-x-pit/
  - The wiki on fusion and on levels: https://ballxpit.wiki.gg/wiki/Fusion_Mechanics, https://ballxpit.wiki.gg/wiki/Levels
  - 2M sold: https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1844115010499209
- Vampire Survivors:
  - Steam global achievements, read on 20 October: https://steamcommunity.com/stats/1794680/achievements
  - The wiki on unlocks, relics and the Grimoire: https://vampire.survivors.wiki/w/Unlocks, https://vampire.survivors.wiki/w/Relics, https://vampire.survivors.wiki/w/Grim_Grimoire
  - Pocket Tactics interview: https://www.pockettactics.com/vampire-survivors/interview
- Halls of Torment:
  - Interview: https://fullcleared.com/features/inside-halls-of-torment-an-interview-with-chasing-carrots/
  - Store page: https://store.steampowered.com/app/2218750/Halls_of_Torment/
  - News: https://store.steampowered.com/news/app/2218750
- Death Must Die, the August 2026 post on diluted pools: https://store.steampowered.com/news/app/2334730
- D2R, Reign of the Warlock: https://blizzardwatch.com/2026/02/12/diablo-2-resurrected-reign-warlock-dlc-brings-new-class-quality-life-improvements
- Diablo IV, Infernal Hordes:
  - Blizzard's announcement: https://news.blizzard.com/en-us/article/24119591/slay-endless-demons-in-season-of-the-infernal-hordes
  - Icy Veins on Season 11: https://wp-prod.icy-veins.com/diablo-4-season-11-compass-event-player-frustration/
- Diablo II 1.14d's tables, for the quest-complete sound, Cain's lines and Cain's town row (sounds.txt, monstats.txt):
  https://github.com/blizzhackers/d2data/tree/1.14d/json
