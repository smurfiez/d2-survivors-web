# Deckard Cain: his rescue, and his quests in the camp, paid in D2's quest rewards

2026-10-21, on batch/next `9b5217f`. HOR-1609. A design, no code. The user approved it the same day: their answers are
under [Decided](#decided-the-user-21-oct), and its tickets are HOR-1632 to HOR-1639.

The user asked (21 Oct), from the genre study ([2026-10-20-genre-study.md](2026-10-20-genre-study.md),
recommendations 1 and 3), for ten things. Each is kept below, and where one meets D2 or another, the section says so and
how it's resolved:

1. Rescue Deckard Cain, as from old Tristram in D2: a quest of its own.
2. Once rescued, Cain is in the camp and gives quests: achievements, not D2's quests.
3. Each pays in D2's quest rewards, scaled to how hard it is.
4. Rewards arrive as D2's quest items, in the inventory. Room is needed to complete a quest.
5. They're permanent on the character, lost only to START OVER.
6. 20-40 quests, meaningful, some hard, in tiers across Normal, Nightmare, Hell and Terror. No grind counters.
7. Anti-exploit, thought through for each quest.
8. Played in a normal run, no special instance.
9. Always completable: no character is locked out, existing heroes included.
10. A quest on difficulty X also counts on X+N.

Facts about the code are `file:line` on `9b5217f`. D2's are from 1.14d's tables (misc.txt, weapons.txt, objects.txt,
monstats.txt, levels.txt, sounds.txt, through blizzhackers/d2data, [cloud.md](../cloud.md)) and D2R's string tables.

## The calls, in brief

- **The rescue** is D2's Search for Cain, played across two runs with the camp between them:
  1. Treehead WoodFist's fall leaves the Tree of Inifuss and its Scroll.
  2. Akara translates the Scroll in the camp.
  3. In a later run, Rakanishu's fall leaves the Cairn Stones. Touching them opens a portal to Tristram, a side area
     like the Moo Moo Farm.
  4. In Tristram, the hero frees Cain from his gibbet.

  He is rescued once for the account, and then stands in the Rogue Encampment.
- **Cain's quests**: 24, six for each tier (Normal, Nightmare, Hell, Terror), in D2's Quest Log behind the mini
  panel's greyed button. They're bosses under conditions, named monsters by the clock, D2's feats, build feats and
  survival feats. None is a counter.
- **The rewards** are D2's quest items:
  - Each of Normal, Nightmare and Hell pays D2's set for a difficulty: a Book of Skill, Lam Esen's Tome, a Potion of
    Life and a Scroll of Resistance, plus D2's lesser rewards (Akara's ring, the Token of Absolution, the Horadric
    Malus).
  - Terror pays a fourth Tome, Potion and Scroll, and one reward past D2: the Horadric Scroll, +1 to all skills.
- **Permanent:** a reward belongs to the class's hero and works in every run of the class. Cain hands it over; it's
  used from the inventory and never lost but to START OVER. Akara's reset leaves it.
- **Credit** comes from the run's own events, at the moment they happen, in a run that counts. It's written to the save
  at once. An edited save can claim at most the table's set, never more.
- **No backfill:** a quest counts on its tier or any harder one, so a veteran earns the easier tiers' quests in her next
  runs.
- **Power:**
  - The full set is D2's lifetime quest power plus about one Annihilus.
  - By estimate it's P/T ×1.3 in Hell from D2's part, and ×1.5 with Terror's, close to Charsi's whole ranks (×1.5-1.6,
    HOR-1318).
  - Harness twins with every reward measure it before it ships. A threat-side change comes only if the hard gate moves.

## 1. The rescue: the Search for Cain

### D2's quest

Act I's fourth quest (string table `qstsa1q4`, "The Search for Cain"):

1. Akara sends the hero to the Tree of Inifuss in the Dark Wood. Treehead WoodFist guards it.
2. Its bark, the Scroll of Inifuss (misc.txt `bks`), goes back to Akara. She translates it into the Key to the Cairn
   Stones (`bkd`).
3. In the Stony Field, Rakanishu guards the five Cairn Stones (objects.txt StoneAlpha to StoneTheta). Touched, they open
   a portal to Tristram.
4. Cain hangs in a gibbet in Tristram (objects.txt Gibbet, "Cain's Been Captured"). Griswold is there, and Wirt's body.
5. Freed, Cain goes to the Rogue Encampment.

**D2's reward:** Cain identifies items for free, and Akara gives a ring: magic on Normal (item level 7), rare on
Nightmare (28) and Hell (49). A hero who leaves Act I without him has him "rescued by the Rogues"
(`A1Q4RescuedByRoguesCain`), and the reward is lost.

### Where it falls in our Act I

The act's three Search for Cain monsters already come, each in an area past its D2 one (`acts/act1.ts:56-59`, with Act
I's zones in `terrain.ts`):

- Rakanishu at 3:35, in the Black Marsh;
- Treehead WoodFist at 4:10, in Tamoe Highland;
- Griswold at 4:45, at the Monastery Gate.

There's no Tristram area: Griswold's fall is where Wirt's Leg lies and the cow portal opens (`cowLevel.ts:57-81`).
Rakanishu comes before Treehead. D2 has the hero walk back from the tree to the stones, through Akara. Here the camp
does that walking: the Scroll comes in one run, the stones in a later one.

### The chain

| Step | Where | What the player does | Needed | D2's words and sounds |
|---|---|---|---|---|
| 1. Akara asks | The camp | Nothing. The Quest Log's first entry is the quest; Akara says it the first time she's clicked | The class hasn't freed Cain on this difficulty or a harder one | `A1Q4InitAkara`; `akara_act1_q4_init` |
| 2. The Tree of Inifuss | A run's Act I, 4:10 | Slay Treehead WoodFist. The Tree stands where he falls (objects.txt Inifuss, `IT`), and the Scroll of Inifuss lies at its foot. She walks over it | No Scroll or Key carried; step 1's condition | `bks`, 2×2, `invscb`, `item_scroll`; the hero's `act1_find_tree` |
| 3. Akara translates | The camp | Click Akara: she takes the Scroll and gives back the Key to the Cairn Stones | The Scroll carried | `A1Q4InstructionsAkara`, `akara_act1_q4_instructions`; `bkd`, the same art |
| 4. The Cairn Stones | A later run's Act I, 3:35 | Rakanishu's fall leaves five stones round a sixth (`S1`-`S6`). She walks into each, in any order, and it lights. The fifth opens the red portal "To Tristram" | The Key carried | `cairn_stone_1`-`5`, `cairn_success`; the hero's `act1_find_cairn`; "Cairn Stone", "To Tristram" |
| 5. Tristram | A side area | She walks in. Act I's clock stands still, as at the farm. D2's Tristram monsters come at the level of the area she left | The portal | levels.txt Tristram's roster: `skeleton2`, `goatman2`, `fallenshaman2`, `sk_archer1`; soundenviron's `tristram` music; the hero's `act1_find_tristram` |
| 6. The gibbet | Tristram's middle | Walk into it, or click it: it drops open and Cain steps out, thanks her and walks into his own portal. The quest completes, the Key is used up, and the portal back opens | — | Gibbet `GI` and its sounds `object_gibbet_drop`, `_impact`; `A1Q4RescuedByHeroCain` "...I thank you, friend, for coming to my aid.", `cain_act1_q4_rescued_hero`; the hero's `act1_rescue_cain`; objects.txt's "cain portal"; `qstsa1q45`; `cursor_questdone` |
| 7. Back in camp | The camp | Cain stands there from now on, for every hero. Akara thanks her and gives the ring (§4) | Room for the ring | `A1Q4QuestSuccessfulAkara`; Cain's `cain_greeting_*` |

**How it plays:**

- **Nothing stops the run.** The Scroll is walked over, the stones are walked into, the portal and the gibbet too. All
  the talking (Akara's translation, Cain's thanks, the ring) happens in the camp. It's a normal run's Act I, with one
  detour like the farm's (requirement 8).
- **Failing and trying again.** Any of these leaves the Key with her, and the next Act I tries again:
  - Rakanishu backing off unfought (60 s untouched: `stage.ts:53-63`);
  - the stones left behind;
  - Tristram's time running out (two minutes, as the farm has three: `acts/cows.ts:37-38`);
  - a death.
- **Save and Exit in Tristram** saves the run at Act I's start, as the farm's does (`Game.ts:2383-2384`). CONTINUE
  starts Act I over, and the stones come again.
- **Not in a Terror tier**, as the cow portal isn't (`Game.ts:2175-2176`). Every class past Hell has a Hell start, a
  kept hero's or a new hero's, and Hell's rescue counts for Normal's and Nightmare's too (§3).
- **The cow portal is untouched.** Griswold stays the field's 4:45 event, so a hero carrying both the Key and Wirt's
  Leg gets both portals in one Act I.
- **The art and sound are D2's:**
  - The stones, the gibbet and the tree are objects.txt tokens the extraction's `objectArt` can already draw
    (`tools/extract-scenery.ts:731-766`).
  - D2's Cairn Stones preset room was left out of the scenery only for lack of its objects
    ([2026-10-15-terrain.md](../visuals/2026-10-15-terrain.md), "Left for later").
  - Tristram's music is extracted and has never played ([audio.md](../reference/audio.md)).

### The calls

**Across two runs, with the camp between them.**
- D2: the tree comes before the stones, and the hero goes back to Akara between them (`qstsa1q41`-`43`).
- Genre: a run never stops to talk; the camp is where people talk, and Rakanishu comes before Treehead here.
- Choice: the Scroll in one run, the Key from Akara in the camp, the stones and Tristram in a later run.

**Tristram is a side area like the Moo Moo Farm.**
- D2: Tristram is its own area behind a red portal.
- Genre: a short detour with its own monsters, as the farm already is (HOR-375): the act's clock stands still there
  (`stage.ts:254-279`).
- Choice: the farm's machinery. Act I's floor tiles and D2's Tristram preset pieces as scenery come first; D2's own
  Tristram map comes later, as a Tristram part, the way the Town part reads TownE1.ds1 (`tools/extract-town.ts:28-30`).

**Rescued once for the account.**
- D2: each character rescues Cain, on each difficulty.
- Genre: this game's camp is one place every hero shares: the heroes round the bonfire, the shared stash tabs.
- Choice: the first rescue brings Cain for every hero. Each class's Search for Cain on each difficulty stays a quest of
  its own with D2's reward, as D2 repeats it each difficulty.

**No rescue by the Rogues.**
- D2: a hero who leaves Act I without him has the Rogues rescue him, and loses the reward.
- Genre: the camp should grow by what the player does (the genre study's recommendation 3).
- Choice: Cain comes only by a hero's hand. The Rogues' line would give every veteran Cain on day one and empty the
  rescue (§9 has it as the backfill not taken).

## 2. Cain in the camp

- **His look:** monstats `cain2`, the Rogue Encampment's Cain (token `DC`), in his idle.
  - TownE1.ds1 doesn't place him: its monster presets skip `cain1` (`tests/campAnimals.test.ts:56-80`).
  - So he's extracted by his monstats id, as the act smiths are (`tools/extract-units.ts:62-96`).
- **His spot:** set by hand, as the heroes' ring is (`camp.ts:248-281`), clear of that ring and of the arrival spot.
- **Who he is:**
  - his name, "Deckard Cain" (D2's `DeckardCain`), lit under the pointer;
  - his voice: D2's `cain_greeting_1`-`3` and "Stay a while and listen" (`cain_greeting_inactive_2`), from d2speech;
    silent where an install lacks it (`tools/extract-town.ts:83-84`).
- **Before the first rescue** he isn't there: the camp's people come from `town.json` with no gating today
  (`campView.ts:492-493`), so he's added only once the save says he's free.
- **His role:** a new `quests` role in `camp.ts` `CAMP_ROLES` (`camp.ts:35-44`), with its branch in `talkInCamp`
  (`Game.ts:1267-1280`). A click walks her up, as to the others, and he:
  1. hands over every reward owed that fits her inventory, each with its item's drop sound, saying why when one
     doesn't (§5);
  2. opens the Quest Log (§12).

**Cain gives the quests and hands over their rewards.**
- D2: a quest's reward comes from a person in town when the hero comes back ("Return to Akara for a reward.",
  `qstsa1q15`).
- Genre: the hub gains someone who grows it, as BALL x PIT's heroes move into their houses.
- Choice: Cain gives every reward of his quests. Akara keeps D2's own, her ring after the rescue.

## 3. Cain's quests

**Rules common to all:**
- **A quest counts on its tier or any harder one** (requirement 10). The order is Normal, Nightmare, Hell, then Terror
  tier 1, 2 and up.
  - A Terror tier counts as Hell or harder for any quest that happens in one act.
  - A quest done on a harder tier completes every easier tier's version of it too.
- **Within one run.** A quest's parts happen in one run. An act that CONTINUE starts over starts its part over too.
- **Her kills include her allies'.** Her summons', Valkyrie's, Hydra's and traps' kills count, as D2 gives a summon's
  kill to its master (`combat.ts:762`). These never count:
  - the act's end wave (`combat.ts:744-753`);
  - an act boss's death by his doom (`stage.ts:461-480`);
  - a named monster that backs off unfought, which ends dead with life left (`stage.ts:53-63`).
- **When they start.** Every quest but the Search for Cain begins once Cain is in the camp. Before that, the log holds
  only the Search for Cain.
- **Provisional numbers.** The seconds below ("within 30 s") are set before release by the harness's completion rates
  (§11): a tier's hardest quest should be done by about one bot run in five, its easiest by at least half.

The times come from the act scripts:

| Act | Script |
|---|---|
| I | `acts/act1.ts:46-63`. The Smith at 5:45, Andariel at 6:00 |
| II | `acts/act2.ts:96-119`. Radament at 0:35, Duriel at 6:00 |
| III | `acts/act3.ts:111-134`. The Council at 4:47-4:59 and 5:44-5:56, Mephisto at 6:00 |
| IV | `acts/act4.ts:69-86`. The seals at 4:32, 4:46 and 5:00, Diablo at 6:00 |
| V | `acts/act5.ts:150-183`. Pindleskin at 2:04, Nihlathak at 2:18, the Ancients at 3:11, Baal's waves at 4:15-5:16, Baal at 6:00 |

| Id | Quest | Condition (on this tier or harder) | Kind | Why it's meaningful | Reward |
|---|---|---|---|---|---|
| **N1** | The Search for Cain | Free Cain from the gibbet in Tristram (§1) | D2's quest | Brings Cain; teaches Act I's landmarks and the camp's people | Akara's ring: magic, item level 7 |
| **N2** | Act I by Name | In one Act I, slay all ten of its named monsters: Corpsefire, Bishibosh, Bonebreaker, Blood Raven, Coldcrow, Rakanishu, Treehead WoodFist, Griswold, the Countess and the Smith. None may back off or fall in the end wave | Uniques by name | The genre's teaching list in D2's names: every landmark of the run's first act, at the build's pace | Horadric Malus |
| **N3** | The Secret Cow Level | Slay the Cow King in the Moo Moo Farm | D2 feat | D2's most famous secret, needing Wirt's Leg from an earlier Act I | Lam Esen's Tome |
| **N4** | Andariel at Full Strength | Slay Andariel before "Andariel weakens" (90 s; 120 s in a continued run) | Boss | The doom spares a weak build (HOR-75); this rewards a strong one | Potion of Life |
| **N5** | Untouched by Duriel | Slay Duriel with none of his blows landing, from his coming to his fall (his Holy Freeze only slows) | Survival | Kiting, the genre's one skill, against D2's most feared wall and his charge | Scroll of Resistance |
| **N6** | One Tree | Slay Mephisto holding at least four skills, every one from one of the class's trees (passives aside) | Build | D2's pure builds; turns the draft into a plan with Reroll, Skip and Banish | Book of Skill |
| **M1** | The Search for Cain | As N1, on Nightmare or harder | D2's quest | D2 repeats it each difficulty | Akara's ring: rare, item level 28 |
| **M2** | The High Council | In one Act III, slay all six of the Council: Toorc Icefist, Geleb Flamefinger and Ismail Vilehand, then Bremm Sparkfist, Wyand Voidbringer and Maffer Dragonhand | Act clear | D2's Travincal runs: six of D2's deadliest uniques, the last four seconds before Mephisto | Token of Absolution |
| **M3** | Duriel in Thirty | Slay Duriel within 30 s of his coming | Boss | A burst check against a continued Duriel's fourfold life (`difficulty.ts:159`) | Lam Esen's Tome |
| **M4** | Untouched by Mephisto | Slay Mephisto with none of his blows or missiles landing | Survival | Reading and dodging his lightning, cold and poison | Potion of Life |
| **M5** | The Chaos Sanctuary | Slay the three seal bosses (Infector of Souls, Lord De Seis, Grand Vizier of Chaos), then Diablo before he weakens | Boss + uniques | D2's Chaos runs, in D2's order | Scroll of Resistance |
| **M6** | Six Evolutions | Hold six evolved skills at once as an act boss falls | Build | The draft's longest plan: bases maxed with their catalysts, at their required levels | Book of Skill |
| **H1** | The Search for Cain | As N1, on Hell | D2's quest | — | Akara's ring: rare, item level 49 |
| **H2** | Pindleskin | Slay Pindleskin before Nihlathak comes (14 s) | Uniques by name | D2's Pindle runs, in Hell | Horadric Malus |
| **H3** | Rite of Passage | Slay Talic, Madawc and Korlic within 30 s of "The Ancients awaken" | Act clear | D2's Ancients, three at once with their mods | Lam Esen's Tome |
| **H4** | One Tree in Hell | Slay Baal holding at least five skills, every one from one tree | Build | A pure build against Hell's immunities, D2's oldest Hell problem | Potion of Life |
| **H5** | Untouched by Diablo | Slay Diablo with none of his blows, missiles or novas landing | Survival | His Red Lightning Hose and Fire Nova, dodged for a whole fight | Scroll of Resistance |
| **H6** | Baal in Thirty | Slay Baal within 30 s of his coming | Boss | The game's hardest kill. It stands in for "Hell's Baal at a level", which §9 can't take | Book of Skill |
| **T1** | The Cow Tier | Clear the Secret Cow Level's tier (HOR-551) | D2 feat | The cows at a tier's level, through the leg | Horadric Malus |
| **T2** | Every Act | Clear a tier in each of the five acts | Coverage | Breaks the habit of taking one act's offer; the offers are random, so it takes reading them | Token of Absolution |
| **T3** | Terror 10 | Clear tier 10 or higher | Milestone | The top of the climb's band (4-10, `tools/harness/targets.ts`) | Lam Esen's Tome |
| **T4** | Three in a Row | Clear three tiers with no tier lost between (a death, or a tier left unsaved) | Survival | Steadiness at the edge of a hero's power | Potion of Life |
| **T5** | No Potions | Clear a tier with No Potions in the Belt among its affixes (it rolls from tier 7: `terrorAffixes.ts:62`) | Survival | The survivors twist, taken by choice from the offers | Scroll of Resistance |
| **T6** | Terror 20 | Clear tier 20 or higher. The tier is set by measurement: the one the best tenth of the rewarded climbs reach | Capstone | The endgame's one reward past D2 | Horadric Scroll: +1 to all skills |

**Within each tier, the reward follows how hard the quest is.** The order is the utility item (Malus or Token), then
the Tome, the Potion, the Scroll, and the Book for the tier's hardest. Each tier's Search for Cain pays D2's own
reward.

**How the kinds spread:**

| Kind | Quests |
|---|---|
| Bosses under conditions | N4, M3, M5, H6, and the three untouched |
| Named monsters by name or by the clock | N2, M2, H2, H3 |
| D2's feats | N1, M1 and H1, the cows (N3, T1), and Hell's Baal (H6) |
| Build feats | N6, M6, H4 |
| Survival feats | N5, M4, H5, T4, T5 |
| Terror's milestones | T3, T6 |

## 4. The rewards, as D2's items

| Item | D2's (code, size, art) | D2 gives | Here | Used |
|---|---|---|---|---|
| Book of Skill | misc.txt `ass`, 2×2, `invsbk`, `item_book` | One skill point (Radament). With the Den of Evil's and Izual's, four a difficulty | +1 to the skills of one of the class's trees, chosen as it's read, each tree once. The three Books are +1 to all skills | Right-click: D2's skill tree panel (HOR-1091) opens on her three tabs; a click on a tab takes it, a second confirms |
| Lam Esen's Tome | misc.txt `bbb`, 2×2, `invbbb` | Five stat points (Alkor) | +5 to one attribute, chosen as it's read | Right-click: the character screen's four "+" light; one click puts the five there |
| Potion of Life | misc.txt `xyz`, 1×1, `invxyz`, `item_potion_drink` | +20 life (the Golden Bird) | +20 at D2's scale, +40 on the screen (`life.ts:22` LIFE_SCALE, as gear's +Life: `items.ts:4335`), added as base life as the shared Vitality passive's is (`upgrades.ts:32-41`) | Right-click: drunk |
| Scroll of Resistance | misc.txt `tr2`, 2×2, `invscb`, `item_scroll` | +10 to all resistances (Anya) | +10 to fire, cold, lightning and poison, under the 75 cap (`combat.ts:578-607`) | Right-click: read |
| Token of Absolution | misc.txt `toa`, 1×1, `invtoa` | Stat and skill points placed again (Akara, 1.13) | The class's Books and Tomes chosen again | Right-click: their choices come back to make |
| Horadric Malus | weapons.txt `hdm`, 1×2, `invhmr` | Charsi imbues an item (Tools of the Trade) | One Imbue free, her price not rising for it | Charsi takes it as her Imbue's price |
| Akara's ring | A ring | Magic on Normal (item level 7), rare on Nightmare (28) and Hell (49) | The same, rolled by D2's rules | Worn as any ring |
| Horadric Scroll | misc.txt `tr1`, 2×2, `invhscr` | The scroll Cain reads in Act II | Terror's capstone: +1 to all skills | Right-click: read |

**Item boxes:**
- **D2's own text** where D2 has one: "Right Click to permanently add 20 to Life", "Right Click to learn skill of your
  choice", "Right Click to Cast", "Right-click to reset Stat/Skill Points".
- **Ours, in D2's words,** where it hasn't: the Tome, the Malus, the Horadric Scroll.
- **Every box** names in grey the quest that paid it. Names are gold, as D2 draws a quest item's (Wirt's Leg already is:
  `items.ts:3716-3732`).

### The calls

**A Book of Skill is +1 to a tree.**
- D2: a skill point is one level of one skill, and a difficulty's quests give four.
- Genre: a build is drawn anew each run, so a level on one named skill would often lie unused. A card level here is 2.5
  of D2's hard points (`gearHooks.ts:30-41`), so four points come to about one level each on a tree's two to four held
  skills.
- Choice: the four points become +1 to one tree, as gear's "+1 to Fire Skills" (`items.ts:4302-4305`). Three
  difficulties' Books are +1 to all skills: D2's twelve quest points, and the user's "+1 to all skills" within D2's set.

**Lam Esen's Tome is +5 to one attribute.**
- D2: five points to place.
- This game: a build's points are the run's, and every load checks them against its history (`resume.ts:463-532`).
  HOR-1338 was a save refused over that history.
- Choice: the five go to one attribute, chosen as it's read, and are applied as gear's attributes are
  (`items.ts:4328-4333`), outside the build. The Token places them again.

**D2's lesser rewards are items too.**
- D2: a respec, an imbue and a ring. Its Malus is the quest item Charsi takes.
- Genre: a goal pays something the player holds.
- Choice: the Token, the Malus and the ring, each an item.

### Past D2's set, and how it's bounded

- **+1 to all skills** (the user's example):
  - D2's quests never give it; Annihilus does (Uber Diablo, deferred: HOR-406).
  - Here the three Books make the first +1, D2's twelve points by the exchange above.
  - Terror's capstone gives a second, once: Annihilus's +1, without Annihilus. It's the only skill reward past D2's
    set.
- **+Y to all attributes: not taken.**
  - D2's quests never give it (only the Uber charms do, +10-20).
  - Charsi's ranks already sell +50 to each attribute (`meta.ts` POWER_UPS, HOR-1318: no cap).
  - The attributes past D2 stay at Terror's one Tome.
- **Terror's fourth Tome, Potion and Scroll:**
  - D2 has three difficulties.
  - The Terror tiers play as a fourth, a continued Hell ([progression.md](../reference/progression.md)).
  - So they pay D2's set once more, less the Book.
- **The bound on all of it:** the save holds quest ids, never amounts (§10). No save, edited or not, can carry more than
  the table's set.

## 5. The inventory rule

- **When a quest completes:** when its item is in the hero's inventory. Cain hands it over, and it needs room by the
  inventory's own fit (`itemGrid.ts`, D2's 10×4: `items.ts:3149-3150`).
- **With no room**, she says D2's own line: "I can't carry anymore." That's D2R's subtitle (`Playersubtitles23`) for
  the voice line the game already plays (`voice.ts:11-12, 26-29`).
  - The quest stays at "Return to Deckard Cain for your reward."
  - Nothing is lost: the reward waits with Cain, whatever happens before she comes back with room.
- **Earning is apart from completing.** The feat itself is kept from its moment (§8). Room is needed to complete the
  quest, never to earn it.
- **The items are the hero's own:**
  - they live in her inventory or her personal stash tab; the shared tabs refuse them, as D2R's shared stash refuses
    quest items;
  - Charsi won't buy them, as she won't buy Wirt's Leg (`meta.ts:565-571`);
  - they never drop. A run's Drop and a window's discard refuse them with the hero's "impossible", so a misclick can't
    lose one.
  - Akara's ring is ordinary gear once given.
- **The Scroll of Inifuss and the Key** follow the same rules. The Scroll lies at the tree as Wirt's Leg lies where
  Griswold falls, and waits there while her inventory is full, as any pickup does (`dropGuard.ts`).

**Earned in the run, completed at Cain.**
- D2: a quest completes in town, where its giver hands the reward over (`qstsa1q15`, `qstsa1q23`, `qstsa5q34`).
- Genre: the run never stops, and a 2×2 book arriving mid-horde into a bag full of loot would mostly fail.
- Choice: the user's rule holds (room to complete), and a hard feat is never lost to a full bag.

## 6. Permanence, "the character", and resets

**The character is the class's hero.** She is the one who owns all of these (`meta.ts:883-1014`):
- her worn gear (`equippedByClass`) and inventory (`inventoryByClass`);
- her personal stash tab;
- her saved run and her kept heroes (`snapshots`);
- her Terror record and Akara's resets.

Her level and build belong to each run, or to a kept hero. Her rewards ("Cain's gifts") belong to her.

- **They work in every run of the class:**
  - a fresh run at level 1, CONTINUE and a continued run;
  - a kept hero's start and a Terror tier;
  - and the camp's hero.

  They're applied where the hero is made, beside Charsi's ranks (`Game.ts:1939-1945`), as gear's stats are. They're
  never in the build (`Build.attributes`, `Build.history`), so no save check, chest ceiling or history ever meets them.
- **Akara's reset leaves them.** D2's Token of Absolution keeps the life and resistances, and gives back the points to
  place again. Here the Token item places the Books and Tomes again.
- **Kept heroes don't hold them.** A kept hero replaced at a Baal (`meta.ts:722-725`) takes no gift with her.
- **START OVER removes them**: it writes an empty save (`meta.ts:1395-1411`). An import replaces them with the code's.
- **Another class never has them.**

**The class across every start.**
- D2: a character's rewards are hers in every game she enters.
- Genre: permanent progress is felt in every run (Vampire Survivors' PowerUps).
- Choice: every run of the class.

**In a fresh Normal run too.**
- D2: a character keeps her Hell rewards when she plays Normal.
- Genre: a veteran's fresh run is already easy on her gear, which works at any level (HOR-490).
- Choice: yes, and the user confirmed it: a reward works always for that hero once it's earned. The measurement (§11)
  watches the opening (afk-1 and the fresh arm). If it gets too easy, the call goes back to the user.

## 7. How a quest is followed in a run

- **The run feeds one quest engine.** No quest reads the save to decide: each listens to the run's events, which all
  exist today but one:
  - a named monster's fall: an enemy spawned with `superUnique: true` (`stage.ts:694-706`), seen in `combat.ts` `kill`
    (`combat.ts:755-827`). This is the new hook. Today only Griswold's fall is watched (`cowLevel.ts:57-81`).
  - its arrival time (the same spawn);
  - an act boss's fall (`combat.ts:798-809`), with the Director's `doomed` for "before he weakens"
    (`stage.ts:461-480`);
  - the hits he landed: each hit is put down to its dealer, whose rank is `actBoss` for him (`deathCause.ts`; noted at
    `combat.ts:554`);
  - the Cow King's fall (`stage.ts:324-333`);
  - a tier's clear (`win.ts:65-73`) and its loss (`terror.ts:235-249`);
  - the build as a boss falls;
  - the gibbet.
- **Tallies inside an act live in memory:** the named slain this act, the boss's hits, the arrivals. An act that
  CONTINUE starts over begins them anew, as its monsters come anew.
- **Lean, as D2 is:**
  - nothing shows while a quest is under way;
  - a miss says nothing (Andariel weakens, and the chance has passed);
  - at completion, D2's quest-complete sound (`cursor_questdone`), one gold line with the quest's name, and the Quest
    Log button flashing until the log is opened (§12).

## 8. Anti-exploit

### How credit is earned

- **Only from the run's own events, as they happen** (§7). Never from the save's records: `unlocked`, `baalSlain`, the
  Terror best tier and best times can all be set by a `?god` run or an edited code (`win.ts:76-85` takes `?god` runs;
  `readImported` takes any of them: `meta.ts:1956-2082`).
- **At that moment, the class's mark is written and the save written urgently**, as a win is written at the fall
  (`win.ts:60-87`). A death, a closed tab, Save and Exit or a crash after it loses nothing. Before it, nothing exists
  to lose.

### What never counts

A run counts for Cain's quests only when all four of these hold:

1. **Not a dev build.** In a dev build, `game` is on the window and checkpoints restore runs
   ([debug.md](../reference/debug.md)).
2. **No parameter that changes play is on the page**, as `DEBUG` reads them (`config.ts:59-146`): `?t`, `?god`,
   `?speed`, `?difficulty`, `?first`, `?slots`, `?terror` with its `?act`, `?affixes` and `?farm`, `?cow`, `?power`,
   `?mf`, the `?mana` family, `?carry`, `?replay`, `?class`, `?smoke` (it puts `game` on the window in any build:
   `Game.ts:788-789`), `?checkpoints` and `?probe`. Drawing and routing parameters (`?res`, `?perf`, `?camp`...)
   don't matter.
3. **Not a browser under automation** (`navigator.webdriver`).
4. **A clean origin.** A run started on such a page carries `tainted` in its saved run for good:
   - through CONTINUE on a clean page. Today that restores the clock (`resume.ts:363`), and a `?t=` run then counts
     (`Game.ts:3008`).
   - into every hero kept from it.

**The game's own `counts` (`Game.ts:3008`) stays as it is.** The harness needs Baal to keep and unlock from its dev
and god-mode runs (`tools/harness/job.ts:171-177`). The quests get their own, stricter flag. The harness evaluates the
quests without crediting them (§11's completion rates).

### Each quest, and the way round it

| Quest | The way round | The guard |
|---|---|---|
| N1, M1, H1 the Search for Cain | A Key copied by an edit; a test page's stones | The quest's credit is once a class and tier, so a second Key gives nothing. A run that doesn't count drops no Scroll and raises no stones |
| N2, M2 Act I, the Council | Splitting the named across attempts with Save and Exit and CONTINUE; letting the end wave finish them | The tally is the act's, begun anew as the act starts over. The end wave and back-offs never count |
| N3 the cows | `?cow` opens the portal without a leg; legs piled in the stash | A test page doesn't count. One leg at a time is already the rule (HOR-1271) |
| N4, M5 full strength | `?power`, `?god` | A test page doesn't count. A doom kill is past "weakens" by definition |
| M3, H2, H3, H6 by the clock | `?t`, `?speed` | A test page doesn't count. The clock is world time, which stops with the level-up cards and panels (`Game.ts:1995, 2102`) |
| N5, M4, H5 untouched | Summons drawing him off; a Resurrect after a hit | A summon is hers, as D2's are, and fair. The first hit ends the attempt before any Resurrect. Standing still is always hit |
| N6, H4 one tree; M6 evolutions | Akara's re-draft in the camp; an empty build ("one tree" with no skills) | The re-draft is a real build, so it's fair, but the check is at a boss's fall in a run. The minimum skill counts close the empty build |
| T1-T6 Terror | `?terror` test tiers; an edited best tier | Test tiers don't count (`terrorDebug`). Credit comes from the clear's event, never from `Save.terror` |
| T4 three in a row | Save and Exit to dodge a tier death | Accepted. It's D2's own escape, and leaving any other way is a death (`terror.ts:263-280`) |

### Bounded by design

- **The record holds which quests are done and which gifts are used.** Every gift's size comes from the quest table by
  its id. An edited save can claim the whole set and never more, and the reader drops unknown ids and marks.
- **Each reward item names its quest.** Using it marks that quest used, so a copy, whether an edit or a dupe, does
  nothing.

### Accepted as unpreventable in a single-player, offline game

- **An edited save,** in localStorage or a code. Codes have a zlib checksum, not a signature (`meta.ts:1887-1949`), and
  a key in the page would be no secret.
- **DevTools,** in the browser or the desktop app's View menu (`desktop/main.ts:913`).
- **A second tab where Web Locks are missing.** The last write wins (`oneTab.ts`).
- **AFK with a strong build.** The build earned it:
  - no quest pays for time spent;
  - every untouched quest fails a hero who stands still;
  - a hidden page pauses the run (`Game.ts:741-744`).
- **Device clocks:** no quest reads one. The run's clock is world time (`Game.ts:2102`), and Cain's record stores no
  timestamp.
- **Crashes and the desktop's crash-loop restart.** The desktop restarts the page up to three times in 120 s
  (`desktop/main.ts:387-397`). The credit is already saved, and CONTINUE starts the act's part over.
- **Old codes:** importing an older code brings back older marks and items together. Each save is consistent with
  itself.

## 9. Lockout and backfill

### Every quest is open to every class, with what it has today

- **No quest asks for any of these:** a lower level, a new hero, a fresh run, or a run from Normal's Act I.
  - "Hell's Baal at a level" (a level cap) would close it to a level-95 hero, and to everyone past the cap.
  - A journey from Normal to Hell's Baal would replace each of the class's kept heroes at each Baal it passed
    (`keepSnapshot` is unconditional: `meta.ts:722-725`).
  - So neither is a quest. H6 (a power feat) and H5 (a survival feat) stand in for them.
- **A one-act quest counts in any run of its tier or harder.** A level-95 Terror hero does Normal's Andariel in a Terror
  Act I offer, or with her Hell start.
- **The build quests (N6, H4, M6).** A kept hero holds the build she drew, but Akara's re-draft (free once a start,
  then 1,000 gold: `meta.ts:728-731`) lets her hold one tree or six evolutions.
- **The Search for Cain** works in any Act I but a tier's. Every class past Hell has a Hell start, a kept hero's or a
  new hero's.
- **The Terror quests** count on the next clear of any tier at or above theirs. The open tier is always best + 1
  (`terror.ts:219-228`), so a veteran at tier 25 earns Terror 10 and Terror 20 with her next clear.
- **Some quests are hard; none is closed.**

### Backfill: none

1. **No quest's condition is in the save.** None of "full strength", "untouched", "within 30 s", "all ten" or "one
   tree" was ever recorded.
2. **The records a save does hold** can come from test runs or edits (§8). Crediting them would launder both.
3. **The way back is short.** A veteran:
   - rescues Cain in two Act Is;
   - earns Normal's and Nightmare's quests in her Hell runs at once;
   - earns the Terror quests at her next clears.

**Not taken: D2's rescue by the Rogues for saves already past Act I.** It's D2's own and would give every veteran Cain
on day one. But it would make the rescue a newcomer's chore and a veteran's skip, and requirement 1 asks for the rescue.

## 10. The save model

**What's stored:**

```ts
// meta.ts Save, version 9 (SAVE_VERSION is 8: meta.ts:1028). Unset while Cain waits in Tristram.
cain?: {
  /** The class that first freed him: he stands in the camp from then on, for every hero. */
  freed: ClassName;
  /** Each class's quests by id (N1…T6): 'o' earned, its reward owed; 'g' given; 'u' used; for a Book its tree '1'-'3',
   *  for a Tome its attribute 's' 'd' 'v' 'e'. */
  quests?: Partial<Record<ClassName, Partial<Record<QuestId, string>>>>;
  /** Each class's Terror tallies: tiers cleared since its last tier lost, and the acts it has cleared one in (bits). */
  terror?: Partial<Record<ClassName, { row: number; acts: number }>>;
};
```

- **The saved run gains `tainted?: true`** (§8). `takeSnapshot` copies it into a kept hero (`resume.ts:636-648`).
- **A reward item is an `Item` of a new `quest` type.** Today `ItemType` is gear alone (`items.ts:41`), and Wirt's Leg
  is a weapon with special cases (`items.ts:3716-3732`). The quest type has:
  - `base`, its misc.txt or weapons.txt code;
  - `quest`, the quest it pays.

  The Scroll of Inifuss and the Key are the same type with no `quest`.
- **The readers are as strict as the stash's** (`readImported`, `readSnapshots`): an unknown id, mark or quest is
  dropped, the rest is kept. Save codes carry the record, START OVER clears it, an import replaces it.

**How it stays small:**

- **Bounded by the table.** At worst it's 24 quests × 7 classes × about ten bytes, under 2 KB with the tallies.
  - That's against a save code of about 20 KB today (HOR-693) and a cap of 100,000 characters.
  - Nothing grows with play. HOR-1338's history grew a step a point until a save stopped loading; this record has no
    list that grows.
- **Nothing per act.** The tallies inside an act aren't saved (§7).

## 11. Balance: the budget and how it's measured

### The budget

| | D2's quests, each difficulty | Each of Normal, Nightmare, Hell | Terror (past D2) | The full set | Charsi's ranks at max, for scale |
|---|---|---|---|---|---|
| Skills | 4 skill points | +1 to one tree (Book) | +1 to all skills (Horadric Scroll) | +2 to all skills (the first from the three Books) | none |
| Attributes | 5 stat points | +5 to one (Tome) | +5 | +20 | +50 to each, 200 in all |
| Life | +20 | +20 at D2's scale, 40 shown (Potion) | +40 shown | +160 shown | +200 to +400 (Vitality) |
| Resistances | +10 to all | +10 to all (Scroll) | +10 | +40 | none |
| Other | a respec, a ring, an imbue... | A ring, and a Token or a Malus | A Token, a Malus | 3 rings, 2 Tokens, 3 Malus | Damage Reduced 10%, regen, Gold and Magic Find, allowances, Resurrect |

**The size of each part,** estimated for a Hell hero from the code and the measurements on record:

- **+1 to all skills: about +8-10% damage.** Damage scales to the card level plus bonus (`skills.ts:23-39`); at +6,
  bases grow ×1.5-1.7 (the skills audit), and at +10, Fire Ball grows ×2.5 (HOR-1096). Two of them are about +17-21%.
- **+20 attributes: about +4%.** Energy and Strength are +1% a point, added to a mastery that's already +300-400% on a
  Hell hero (`upgrades.ts:100-141`).
- **+160 life: about +5-10%,** on 1,500-3,000 life in Hell.
- **+40 resistances: about −10% of all damage taken in Hell.** Gear there typically sits near −10% fire and −60%
  lightning and poison ([2026-10-16-resists-and-teleports.md](../balance/2026-10-16-resists-and-teleports.md)). +10 at
  resistance R cuts that element's hits by 10/(100−R), and about 37% of Hell's damage is elemental. At the cap it's
  nothing.

**Together,** P/T (power over threat, `tools/harness/curves.ts:61-68`) would be about:

| Rewards held | P/T |
|---|---|
| D2's Normal-to-Hell set, in Hell | ×1.3 |
| With Terror's, in Terror | ×1.45-1.5 |
| Normal's set alone, in Normal | ×1.1 |

For scale, Charsi's whole ranks measured ×1.5-1.6 (HOR-1318). These are estimates, to be measured.

**The D2 argument.** Normal-to-Hell's set is D2's own character. D2's Hell is played by a hero carrying these rewards:
its −100 resistance penalty, which this game applies (`difficulty.ts:263, 281, 299`), meets Anya's +30 in D2. So this
part brings the hero to D2, not past it. The game's ease comes from elsewhere: gear that works at any level, the
chests, Charsi's ranks. Terror's part, about one Annihilus, is what's past D2.

### Measuring it

- **The harness gives a hero the gifts:** `--cain full|normal|nightmare|hell`.
  - It writes the class's record into the save before the run or restore, as `--ranks` writes Charsi's
    (`tools/harness/job.ts:122-128`). It's simpler than ranks: gifts aren't in the build, so the fresh arms take it too
    (`--ranks` needs `--from-act`: `tools/harness/matrix.ts:201`).
  - The Books go to the build's damage tree first, and the Tomes to AUTO STATS's damage attribute
    (`upgrades.ts` `damageAttribute`).
- **The rewarded twins, the veteran with everything** (`RETURNING_RANKS` plus `--cain full`):
  - `continued`;
  - `afk-2`, `afk-5`, `afk-nightmare`, `afk-hell`;
  - `afk-1` and `fresh`;
  - `terror-1` and `terror-climb`.

  Each is paired with its twin on the same heroes (`provenance.ts` `pairArm`; the suffix needs the pairing HOR-1318
  used).
- **The quest engine runs in every harness run, report only.** It marks which quests each run would have completed.
  - The pacing check reports a rate a quest, by arm.
  - That sets the provisional numbers (the 30 s windows, T6's tier): a tier's hardest done by about one run in five,
    its easiest by half or more.
- **Passing means all of these hold:**
  - every hard-gate row (afk-normal, afk-hard, afk-hell, afk-returning: `tools/harness/targets.ts:621-670`) is no
    easier on the twin than on its pair, by the paired sign test;
  - veteran P/T stays at most 1.6 (`targets.ts:377-398`);
  - the climb's median tier stays within 4-10.

### The threat side

- **None for D2's set, if the hard gate holds.** It's the character D2 balanced its difficulties for.
- **If the continued and kept arms come out too easy,** restore D2's full Hell life jump for continued runs:
  `CONTINUED_TAKEN.life.hell` from 0.9 to 1 (`difficulty.ts:145`). Its comment says why it's 0.9: the hero came into
  Hell short of D2's Hell character. The quest rewards close part of that gap.
- **If the rewarded climb rises past its band,** T6's tier moves up first. A steeper Terror ramp is the user's to call
  (HOR-1140).
- **If the fresh opening gets too easy** (afk-1, the fresh arm's P/T over 2.0), the call goes back to the user. They
  chose that a gift always works (decision 4), so limiting gifts to their own difficulty and up is theirs to reverse.

## 12. The UI, and Korean

### The Quest Log

**Opening it:**
- **The mini panel's Quest Log button lights.** Today it's D2's own art, greyed by CSS:
  - `MINI_BUTTONS` and `MiniPanelActions` (`d2hud.ts:203-219`);
  - "Party, Message Log and Quest Log have no screen here" (`d2hud.ts:1061-1066`);
  - `#mini-panel .unused` (`src/style.css:1391-1393`).
- **Q opens it**, D2's key, free here. So does Cain. In a run it holds the run while it's open, as the skill tree does
  (HOR-1091).

**The panel is D2's quest panel:** its background, tabs and quest icons. They aren't extracted today; the waypoint
panel's extraction is the template (`tools/extract-town.ts:319-352`, `waypointPanel.ts`), and the file names come from
the archive's listfile when the part is built.

- **Tabs.** Its tabs I-IV are the tiers: Normal, Nightmare, Hell, Terror, each named in its hover. Tab V stays dark.
- **Icons.** Each tab holds its six quests in D2's 3×2 grid. Each wears the icon of the D2 quest nearest it:
  - N1 Cain's, the Search for Cain's;
  - N4 Andariel's;
  - M2 the Blackened Temple's;
  - M5 and H5 Terror's End;
  - M6 the Horadric Staff's, the cube that transmutes.
- **Icon frames.** D2's frames show not begun, under way and done; a done quest with its reward owed stays lit.
- **Under the grid,** for the quest picked:
  - its name, in gold;
  - its condition, in one or two lines;
  - its state, in D2's words: "Quest completed." (`qstsComplete`), or "Return to Deckard Cain for your reward.", or its
    progress, as D2 counts the Den's ("Monsters remaining:", `qstsa1q14`): "Named monsters left: 4",
    "Tiers in a row: 2", "Acts: I, III, IV";
  - its reward's name, in gold, with the item's box on hover. Once used, the gift reads in D2's blue: "+1 to Fire
    Skills".

**In a run:** nothing until a quest completes. Then D2's quest-complete sound, one gold line (`hud.banner`, a key of
its own), and the button flashing until the log is opened.

**The Search for Cain's steps** use D2's own lines where they hold here, and lines of ours in D2's words where our run
differs:
- D2's: `qstsa1q42` "Take the Scroll of Inifuss to Akara.", `qstsa1q44` "Find and rescue Deckard Cain.", `qstsa1q45`.
- Ours: "Slay Treehead WoodFist at the Tree of Inifuss, and recover the Scroll." and "Touch the Cairn Stones where
  Rakanishu falls, and enter the portal to Tristram."

### Korean

Every line ships with its Korean in `ko.json`, in D2R's words ([languages.md](../reference/languages.md)), and
`tests/koreanCoverage.test.ts` holds it.

- **D2's own lines** take D2R's koKR strings:
  - the quest texts (`qstsa1q4`, `qstsa1q41`-`46`, `qstsComplete`);
  - the item names and boxes (`ass`, `bbb`, `xyz`, `tr2`, `toa`, `hdm`, `tr1`, `bks`, `bkd`);
  - the names ("Deckard Cain", "Tristram", "Tree of Inifuss", "Cairn Stone", "To Tristram");
  - the dialogue (`A1Q4*`);
  - "I can't carry anymore." (`Playersubtitles23`) and "to All Skills".
- **These already have their Korean:** "Quest Log" (퀘스트 기록, `ko.json:4012`), Wirt's Leg, and every monster the
  quests name.
- **Where the Korean comes from.** The repo has no source of D2R's Korean strings; ko.json is a hand translation in
  D2R's words. So the Korean session brings these from D2R's string tables, and translates our own lines (24 names,
  their conditions, "Return to Deckard Cain for your reward.") in the same words.

## 13. Phases

1. **Extraction (M).**
   - Cain's look and voice.
   - The objects: the Cairn Stones, the gibbet, the Tree of Inifuss, Cain's portal.
   - The items' inventory and floor art: the Scroll and Key, the Book, Tome, Potion, Scroll of Resistance, Token,
     Malus and Horadric Scroll.
   - The Quest Log panel, its tabs and icons.
   - The sounds:
     - `cursor_questdone`;
     - the cairn and gibbet sounds;
     - the heroes' Search for Cain lines;
     - Akara's and Cain's lines.

   Each part changed moves its fingerprint, and players re-extract that part (`tests/partsPins.test.ts`).
2. **The Search for Cain (L).** Treehead's Scroll, Akara's Key, the stones, Tristram, the gibbet, Cain to the camp,
   Akara's ring.
3. **The engine and the save (M).**
   - The quest table, the counted run, the named-fall hook, credit at the moment.
   - Save version 9, its readers, `tainted`.
   - The harness's report-only rates.
4. **The rewards (M).** The quest item type, Cain's handover and the room rule, each item's use, the gifts in every
   run's hero, and the items bound to her.
5. **The Quest Log (M).** The panel, the button and Q, the moment in a run, Korean.
6. **Balance (M).** The rewarded twins, the rates, the provisional numbers set, the threat-side call.

1 and 3 can run beside 2. 4 and 5 need 3. All six go out in one release, after 6's numbers: half of it would be a
rescue with nothing behind it, or quests with no Cain.

## Decided (the user, 21 Oct)

The seven decisions put to the user, with their answers:

1. **The design: approved.**
2. **Cain is rescued once for the account.**
3. **Terror's rewards past D2 are in:** a fourth Tome, Potion and Scroll, and the capstone, +1 to all skills at
   Terror 20.
4. **A reward works always for that hero once it's earned:** in every run of the class, a fresh Normal one included.
5. **The Tomes are independent of the chest ceiling.** The user left the call to the session, leaning to independent,
   and the call is independent:
   - D2: the Tome is a quest reward, apart from a level's five points, though D2's lifetime 505 counts both.
   - Fair to players: HOR-1487's ceiling already counts the tome for each difficulty whose Act III a hero has reached
     (`upgrades.ts:743-754`). Taking that back would cost every hero without Tomes 15 chest points on the day this
     ships.
   - Choice: the ceiling stays as HOR-1487 set it. Cain's Tomes are gifts outside the build that it never counts, so a
     hero with all four ends 20 points past D2's 505 (§11's budget counts them). No chest-ceiling ticket.
6. **HOR-460's quest rewards are replaced by Cain's quests.** HOR-460 keeps what's left of it: the field chests.
7. **The four left out stay out.** The user left the call to the session:
   - **"Hell's Baal at a level"**, a kill under a level cap, can't be done by a hero already above the cap, so it breaks
     "always completable".
   - **A Normal-to-Hell journey in one run** would replace each of the class's kept heroes at each Baal it passes, so a
     veteran would lose her main hero to it.
   - **+all attributes**: no D2 quest gives it, and Charsi already sells attributes.
   - **The Rogues rescuing Cain for veterans** would hand them Cain without the rescue the user asked for. Two Act Is
     are enough for anyone to free him.

## Tickets

Filed on 21 Oct, after the approval. Each follows the cloud and merge rules: a branch, the checks, its Korean, and a
changelog fragment in `changes/<ticket>.json`. All eight ship together in one release, once part 7 passes.

| Part | Ticket | What | Size | Needs |
|---|---|---|---|---|
| 1 | HOR-1632 | Extraction: Cain's look and voice, the stones, gibbet, tree and portal, D2's quest items' art, the Quest Log's panel and icons, the quest sounds | M | — |
| 2 | HOR-1634 | The Search for Cain: Treehead's Scroll, Akara's Key, the Cairn Stones at Rakanishu's fall, Tristram as a side area, the gibbet, Cain to the camp, Akara's ring | L | 1, 4 |
| 3 | HOR-1635 | Cain in the Rogue Encampment: his spot, look, voice and talk, after the account's rescue | S | 1, 4 |
| 4 | HOR-1633 | The engine: the 24 quests' table, the counted run and its `tainted` origin, the named-fall hook, credit at the moment, save version 9 and its readers | M | — |
| 5 | HOR-1636 | The rewards: D2's quest items, Cain's handover and the room rule, each item's use, the gifts in every run's hero, the items bound to her | M | 1, 4 |
| 6 | HOR-1637 | The Quest Log: D2's panel in the camp and in a run, the mini panel's button and Q, the quest-complete moment | M | 1, 4 |
| 7 | HOR-1638 | Balance: the harness's `--cain`, the rewarded twins, quest completion rates in the report, the provisional numbers, the threat-side call | M | 4, 5 |
| 8 | HOR-1639 | Korean for every new line, in D2R's words (the Korean session) | S | 2, 5, 6 |

HOR-460 was rescoped in Linear (decision 6), and the chest-ceiling ticket proposed before was dropped (decision 5).

## What it answers

- **The genre study's decisions 1 and 2:** what the quest log gives, and whether Cain is earned. Its recommendation 1
  (D2's own 27 quests as a record) isn't part of this. Cain's Quest Log could hold it later, as a fifth tab.
- **Player reports:**
  - HOR-1491: Anya's resistances "like in the D2".
  - HOR-1369: a journal "maybe via Cain".
  - HOR-1346, HOR-936 and HOR-762: meta progression, achievements, quests.
- **HOR-846's Holy Grail stays its own page.** Cain could keep it later, as the genre study suggests.

## Sources

- **D2 1.14d's tables,** through blizzhackers/d2data's `1.14d` branch:
  - misc.txt: `ass`, `bbb`, `xyz`, `tr2`, `toa`, `tr1`, `bks`, `bkd`;
  - weapons.txt: `hdm`, `leg`;
  - objects.txt: StoneAlpha-Theta (`S1`-`S6`), Gibbet (`GI`), Inifuss (`IT`), the cain portal, Wirt's body;
  - monstats.txt: `cain1`-`cain6`;
  - levels.txt: Tristram;
  - sounds.txt: `cursor_questdone`, `cairn_*`, `object_gibbet_*`, `cain_*`, `akara_act1_q4_*` and the heroes'
    `act1_*` lines.
- **D2R's English string tables,** its `master` branch: the quest texts, item names and boxes, dialogue and
  `Playersubtitles23`.
- **D2's quest rewards,** once each difficulty: Almar's guide to permanent rewards,
  https://almarsguides.com/computer/games/diablo2/quests/permanentrewards/
- **Akara's ring's item levels** (7, 28, 49) and the Rogues' rescue: Diablo Wiki,
  https://diablo.fandom.com/wiki/Search_for_Cain, and the Diablo II wiki's Act I quests,
  https://diablo2.diablowiki.net/Quests_Act_One
- **The code and the measurements** are cited in place. Balance: [2026-10-21-batch-gate.md](../balance/2026-10-21-batch-gate.md),
  [2026-10-17-boss-levels.md](../balance/2026-10-17-boss-levels.md) (act boss fights 37-75 s at the median on fresh
  Normal), [the chests audit](../audits/2026-10-20-chests.md), and HOR-1318's and HOR-980's Linear comments for
  Charsi's ranks.
