# Audit: items and loot against D2 1.14d's code, 2026-10-24

How the game makes and values items, set against what D2 1.14d's own code and tables do, looking for departures that
are likely bugs rather than intended changes. One of four audits run together (the others: monsters, the hero's damage
and skills, life and progression). No game code changed.

- **Commit:** `main` at `e6b4846e` (HOR-2581 merged). Line numbers are at that commit.
- **Code read:** `items.ts` (item level, treasure classes, base pick, `rollItem`, `rollQuality`, `qualityChance`,
  `diminishedMagicFind`, `itemRatioOf`, `pickUnique`, `UNIQUE_WEIGHT`, `affixLevel`, `rowWeight`, `pickAffix`,
  `rollOn`, `rollRareAffixes`, `automagic`, the rare names, `gamble`, `imbue`, `baseCost`, `sellPrice`, `poisonText`,
  `STAT_TEXT`), `itemStats.ts` (`rollUniqueStats`, `procLevel`, `rollDefense`, `describeStat`, `describeStats`),
  `pickups.ts` (`dropItem`, gold, barrels and containers), `combat.ts` (`DROPS`, `kill`, `hordeItem`),
  `experience.ts` (`eliteLevels`), `terrorAffixes.ts` (`NO_DROP`).
- **D2's code:** redivivus (1.14d) first: D2Game's drop and quality roll, the magic, rare and automagic affix rolls,
  the affix-group check, the unique pick, the base defense; D2Common's itemratio row pick and the Uber test, the
  chance-to-cast and charges property functions; D2Client's poison line. D2MOO (1.10) for the quality roll's Magic
  Find divisors and the property functions, to cross-check. Described here in words only.
- **D2's tables:** blizzhackers/d2data, branch `1.14d` (docs/cloud.md), compared by script with what the code holds,
  and the main checkout's `public/d2/itemstats.json` for what the game reads at run time.
- **Checks:** a scratch Vitest file on the game's own functions and the real itemstats.json (not committed), and
  Node scripts over d2data. No harness, no browser.

## The findings, worst first

Three are filed (Backlog, Bug). Two are noted, not filed: one is negligible, the other a comment that disagrees with
its code where either could be the intended one.

| | Finding | Sure | Player impact | Linear |
|---|---|---|---|---|
| 1 | Level-0 chance-to-cast procs roll by the wrong formula: six uniques 1 to 5 levels low | Certain | Moderate, on six uniques | HOR-2826 |
| 2 | Rare names use this game's own word lists: invented words, D2's words on the wrong types, 22 of D2's first words missing | Certain | Cosmetic | HOR-2827 |
| 3 | Two poison affixes on one weapon read a second too long | Certain | Cosmetic, rare | HOR-2828 |
| 4 | A gamble's unique pick says D2's rarity but uses HOR-866's softened weights | Which is meant is unclear | Small: 1 gamble in 2,000 | Noted |
| 5 | Magic Find of 1 to 10 is diminished for uniques, sets and rares; D2 takes it whole | Certain | Negligible | Noted |

### 1. Level-0 procs (HOR-2826)

- **D2:** a chance-to-cast or a charge whose uniqueitems.txt level (its max column) is 0 takes its level from the item
  level: the item level less the skill's skills.txt reqlevel, a quarter of that, plus one, at least 1 and at most the
  skill's maxlvl. A negative level is another rule: the item level's climb from the reqlevel, over the range to 99
  split into that many steps. 1.14d's chance-to-cast and charges functions both do this, and D2MOO's 1.10 alike.
- **Ours:** `src/game/itemStats.ts:258` (`procLevel`) scales the climb from reqlevel to 99 onto 1 to maxlvl, the
  negative rule with maxlvl in the level's place, for a level of 0.
- **Why a bug:** no ticket or comment chooses it; its comment's example (The Rising Sun's Meteor, level 13 at item
  level 73) is a point where the two formulas happen to agree.
- **Which:** seven uniques have a level-0 proc: Stormrider, Boneslayer Blade, Snowclash, Hellslayer, Lightsabre,
  Stormspire and The Rising Sun. With the game's own `rollUniqueStats` on the extraction's tables:

  | | item level 60 | 73 | 85 | 99 |
  |---|---|---|---|---|
  | Stormrider, Charged Bolt | 12 (D2 15) | 14 (19) | 17 (20) | 20 (20) |
  | Stormspire, Charged Bolt | 12 (15) | 14 (19) | 17 (20) | 20 (20) |
  | Boneslayer Blade, Holy Bolt | 11 (14) | 14 (17) | 16 (20) | 20 (20) |
  | Hellslayer, Fire Ball | 11 (13) | 14 (16) | 16 (19) | 20 (20) |
  | Lightsabre, Chain Lightning | 10 (11) | 13 (14) | 16 (17) | 20 (20) |
  | Snowclash, Blizzard | 9 (10) | 13 (13) | 16 (16) | 20 (19) |
  | The Rising Sun, Meteor | 9 (10) | 13 (13) | 16 (16) | 20 (19) |

- **Impact:** the procs fire as real skills (`gearSkills.ts`), so their damage is that of a level 3 to 4 lower on
  Stormrider, Stormspire and Boneslayer Blade at Hell's item levels, about 3 on Hellslayer. The hero-damage audit may
  want this beside its proc findings.

### 2. Rare names (HOR-2827)

- **D2:** a rare's name is one word of rareprefix.txt (45 words, any item) and one of raresuffix.txt whose item types
  take the base (each row's itype and etype, through itemtypes.txt).
- **Ours:** `src/game/items.ts:2718` (`RARE_FIRST`, `RARE_SECOND`, `RARE_WEAPON`), picked at `items.ts:3269`: lists
  written with the first gear commit (`d7dad0cc`) and never set against the tables. In 27,000 rolled rares on nine
  bases:
  - words D2 never uses: Orb, Sphere, Shard and Glare on orbs, Road and Stalk on boots, Mauler on maces and
    sceptres; and Dragon and Vengeance as first words;
  - D2's words on types D2 keeps them off: Coil on belts (rings only), Star and Eye on orbs, Mallet on sceptres;
  - 25 first words, of which D2 has 23, against its 45.
- **Why a bug:** "an item box shows D2's text and nothing else" (docs/working.md); no reason given for the lists.
- **Impact:** cosmetic. The Korean of any new word comes from D2R's tables like the rest.

### 3. Poison seconds (HOR-2828)

- **D2:** the item box's poison line divides the length by the poison count in whole frames, then writes the seconds
  as that over 25, rounded down, and the dose as value × length over 256, rounded.
- **Ours:** `src/game/items.ts:3136` (`poisonOf`) keeps the average's half frame, and `items.ts:3148` (`poisonText`)
  rounds the seconds to the nearest. A rare weapon with a poison prefix (group 140) and suffix (group 16) of different
  lengths reads high: Envenomed (75) with of Venom (100) is "+32 Poison Damage over 4 Seconds", D2's "over 3". Septic
  (50) with of Blight (75) reads 3 seconds for D2's 2.
- **Why a bug:** a rounding rule with no reason, against D2's own text.
- **Impact:** text only, on a rare combination. Uniques' poison lengths are all multiples of 25, so
  `itemStats.ts:766`'s rounding never shows.

### 4. A gamble's unique pick (noted)

- **D2:** a gambled unique is one of its base's uniques that the item level reaches, by uniqueitems.txt's rarity.
- **Ours:** `src/game/items.ts:4863` weighs them by `UNIQUE_WEIGHT`, HOR-866's square-root softening, while
  `gamble`'s comment (`items.ts:4851`) says "by D2's rarity among them". A gambled ring is a Stone of Jordan about 1
  in 4 Nagelrings, where D2's is 1 in 15.
- **Why noted, not filed:** HOR-866 softened the weights for drops on the user's word; whether gambling was meant to
  share it isn't written down. Either the comment or the call is wrong. At 1 gamble in 2,000 unique, the effect is
  small.

### 5. Magic Find of 10 or less (noted)

- **D2:** Magic Find is diminished for uniques, sets and rares only past 10 (the divisor's test is above 110); up to
  10 it counts whole.
- **Ours:** `src/game/items.ts:4709` (`diminishedMagicFind`) diminishes any Magic Find: 10 counts 9 for uniques, 5
  counts 4.
- **Impact:** a hundredth of a unique's chance at 10% Magic Find, and less below. Not worth a ticket.

## What matches D2

Every rule below was compared with D2 1.14d's code or tables and holds.

| Rule | D2 1.14d | Ours | How checked |
|---|---|---|---|
| Quality roll | unique, set, rare, magic in turn, each 128 in a chance of (ratio − (ilvl − qlvl) / divisor) × 128, Magic Find dividing it (×100 / (100 + MF)), held at the row's min, less the treasure class's column in 1024ths | `qualityChance`, `rollQuality` (`items.ts:4702`, `4731`) | read side by side; integer steps alike |
| Magic Find's diminishing | MF × 250 / (MF + 250) for uniques, × 500 for sets, × 600 for rares, whole for magic | `MF_FACTOR`, `diminishedMagicFind` | read; but finding 5 |
| itemratio.txt row | Lord of Destruction's rows; Uber when the base's code is its ubercode or ultracode; Class Specific by its item type's class | `itemRatioOf` | the extraction's rows against the table; the Uber test against all 495 bases: no difference |
| Always magic, never white | rings, amulets, circlets (itemtypes.txt Magic) | `rollOn` | read |
| Equip treasure classes | TreasureClassEx.txt "Act 1 Equip A" to "Act 5 (H) Equip C": levels, weap and armo groups, Probs, the chain | `EQUIP_TCS`, `groupOdds` | all 44 rows by script: match |
| A base's share of its group | weapons.txt and armor.txt rarity over the group's spawnable total | `BASE_RARITY`, `GROUP_RARITY` | 495 bases' rarity and qlvl, and both groups' 29 totals, by script: match |
| Item level | the monster's level: area's MonLvlEx on each difficulty, +2 a champion, +3 a unique and its minions; act bosses their own | `AREA_LEVELS`, `ACT_BOSS_ITEM_LEVELS`, `eliteLevels` | all 41 areas against levels.txt: match |
| Affix level | item level (at least qlvl) plus magic lvl; without one, less half the qlvl, or twice the item level less 99 near the top; 1 to 99 | `affixLevel` | read; magic lvl of every staff, wand, orb and circlet by script (the Elite wands have none, as `NO_MAGIC_LEVEL` says) |
| Affix weight | frequency; level × frequency on a base with a magic lvl | `rowWeight` | read |
| Affix in reach | level ≤ alvl ≤ maxlevel; a blank rare column on magic items only | `inReach` | read |
| One affix a group | checked across prefixes and suffixes together | per table (`exclusive`) | the same: prefix groups are 101-142 and suffix groups 1-45 |
| A magic item's affixes | a prefix on a coin toss; a suffix on another, or surely without a prefix | `rollOn` (HOR-1022) | read |
| A rare's affixes | 3, 4, 4, 5, 5, 5, 6 or 6 aimed at, each side on a coin toss, at most 3 a side, a failed roll not counted | `rollRareAffixes` (HOR-922) | read |
| Automagic | on every quality but set and unique, always one row of the base's group, by the same weight and reach | `automagic` | read; automagic.txt's 36 rows against `AUTOMAGIC`: match |
| Uniques | uniqueitems.txt: name, base, lvl, rarity, ethereal | `UNIQUES`, `UNIQUE_RARITY` | all 368 enabled drop uniques by script: match (D2's other 10 are quest items, charms and a jewel) |
| A unique's properties | each rolled once, min to max inclusive; per-level stats as their param; the item box's per-level value at the character level by itemstatcost.txt's op shift | `rollUniqueStats`, `describeStat` | read; per-level shifts in itemstats.json (1 for Attack Rating's, 3 for the rest) |
| A unique's defense | minac to maxac, or maxac + 1 with Enhanced Defense | `rollDefense` | read |
| Failed unique | no unique for the base at the item level gives a rare | `rollItem`, `gamble` | read |
| NoDrop with players | the NoDrop share raised to (players + 1) / 2 | `NO_DROP` (Terror tiers' gold only) | the values: 0.625, 0.39, 0.24, 0.15 |

## Intended departures, not findings

Each has a ticket or a comment with its reason: the loot model's knobs (`ITEM_CHANCE`, `NORMAL_ITEM_GAP`,
`ELITE_ITEM_SHARE`, `UNIQUE_BOOST`, `RARE_BOOST`, `ENDGAME_UNIQUE`, HOR-155, HOR-961, HOR-993, HOR-1135); a unique
picked among every base in reach rather than the dropped base's, with HOR-866's softened weights, the class's own
three times in four and the outlevelled at a quarter (HOR-866, HOR-2513's measure); the class +skills only for the
class playing (HOR-223, HOR-281) and this game's own affixes' levels by minute; the type then kind then group pick of a
base (HOR-311, HOR-330); sets skipped in the quality roll (HOR-174); Charsi's stock and carried gear at flat odds
(HOR-973); the economy's own prices, gold drops, gamble and sell prices (HOR-123, HOR-173, HOR-380); no level
requirements (HOR-260, HOR-490); no sockets or durability; ethereal only on D2's four ethereal uniques (HOR-1024),
the rest deferred (HOR-1501).

## Not checked

- Gamble's odds and item level, and every affix row's numbers: the 2026-10-19 items audit measured them, and nothing
  there moved.
- Gold's amounts against D2's: the game's economy is its own.
- The item box's every line against D2's string tables: spot checks only (Magic Find, Gold Find, resistances, leech,
  per-level stats, procs and charges all read as D2's).

## For the other audits

- **Hero damage and skills:** finding 1 lowers the level, and so the damage, of six uniques' procs.
