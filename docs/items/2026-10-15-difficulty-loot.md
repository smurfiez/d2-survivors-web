# Each difficulty's loot a step up, 2026-10-15 (HOR-220)

The user wants each difficulty's loot to be a clear step up: Nightmare's items better than Normal's, even Normal's
endgame (Act V, Baal), and Hell's better than Nightmare's. In D2 that comes from the monster levels: Nightmare's Act I
monsters are level 36 to 43, Hell's 67 to 73. A drop's item level is its monster's level, and the item level decides
the bases its treasure class reaches (exceptional and elite ones in Nightmare and Hell), the affixes it can roll and
the uniques it can be.

Sets, runes and runewords are deferred (HOR-174, HOR-180): none of this adds any. The treasure classes' gold, Junk and
Good picks, Hell's essences and their Set column are left out. Drops here roll no set quality, and a gamble's set roll
falls back to magic, as before.

## How it's measured

`tools/loot-ladder.ts` rolls each source exactly as the game does. `LOOT_LADDER=2000 npx vitest run
tests/lootLadder.test.ts --silent=false` prints the "after" side of the tables below, with 2,000 items a cell. The
"before" side came from the same measurement run on the code before this change. With `itemstats.json` under
`public/d2`, uniques roll their D2 properties.

- **Sources.** The sources are the horde (`combat.ts DROPS.horde`), champions, super uniques and the act boss's two
  drops (quest and ordinary). Gambling is `meta.ts gambleLevel`/`gambleOn`, after a best time that ended in the act's
  last minute; Charsi's stock is `rollStock` at that time. Chests hold no items (`upgrades.ts openChest`: level-ups
  and gold), so they aren't a source.
- **Columns.** Item level; D2's affix level (`affixLevel`); the weapons' and armour's mean qlvl and their share of
  normal, exceptional and elite bases; and the mean **worth** of magic and rare items, averaged over the nine slots.
  Each cell has 1,400 items before and 2,000 after (seed 220), cycling the seven classes.
- **Worth (`itemScore`).** Worth is what `gearTotals` makes of the item, as in play: a weapon's D2 damage, Enhanced
  Damage and added damage become Attack Damage, and attack speed and mana leech become Faster Cast Rate. Each total is
  then weighted in tenths of a level-up pick (`upgrades.ts`):
  - A Dexterity pick (+3% Attack Damage, +1% crit) is 10, so a point of Attack Damage or +% Damage is 2.5, and a
    Strength, Dexterity or Energy point (a fifth of a pick) is 2.
  - A Vitality pick's 20 life is 10, so a life point is 0.5, and a point of Damage Reduction is 1.5.
  - A Replenish Life pick (+1 a second) is 10. A Faster Cast Rate pick (8% quicker) is 10, so 1.2 a point. A Faster
    Run/Walk pick (+10%) is 10.
  - A +1 to a tree pick is 10, so +1 to the class's skills or to all skills is 30. A single skill is 5.
  - A resistance point is 0.5, an elemental mastery's 2, Deadly Strike 2, a percent of Attack Rating 0.16 (its crit),
    Magic Find 0.2.
  - Anything but a weapon is scored beside a plain Broad Sword, less the sword's own worth. Another class's skills count
    nothing.

  The weights only have to rank items of one slot and rarity against each other, so their exact values matter little.
- **The bar.** For each slot and rarity, the mean worth of an act's drops is weighted by how many each source gives in
  an act (`actMix`):
  - the horde: 2 (at most one item every 180 s);
  - champions: about 0.8 a pack, every 90 s;
  - super uniques: half of them, so 2.5 to 9.5 an act;
  - the act boss: 2.

## What dropped before

- **Bases followed the run's minute, not the difficulty.** `pickBase` took one of a kind's two best bases "this
  minute", with Nightmare 6 minutes and Hell 12 minutes ahead (`affixMinutes`).
  - So Normal's Act V dropped 30% elite bases: Phase Blades, Berserker Axes, Shakos, Dusk Shrouds.
  - Nightmare's Act I dropped only normal ones (base qlvl 7), and Hell's Act I 91% normal (qlvl 16).
- **This game's own affixes went by the minute too.** These are Fine to King's, Strong to Blessed, the life, regen,
  speed, gold and magic find suffixes, and the class +skills. So Nightmare's first minutes rolled Normal's minute 6 to
  12 tiers.
- **Only the D2 rows (HOR-227/230) and uniques went by D2's item level.**
- **Result: early Nightmare was worse than late Normal.** In Nightmare's Act I a magic item averaged 20 against
  Normal Act V's 33, and a rare 36 against 53. Hell's Act I (26, 45) was likewise below Nightmare's Act V (36, 56).

## What changed, and why (D2's sources)

1. **Item level from the area's monster level on the difficulty** (`items.ts AREA_LEVELS`, `dropItemLevel`).
   - **Source.** levels.txt MonLvl1Ex, MonLvl2Ex and MonLvl3Ex for the area each act's phase stands for (the area's
     first level for several: Catacombs Level 1, Durance of Hate Level 1, Worldstone Keep Level 1).
   - **Used by.** `pickups.ts dropItem` takes it from `world.act` and the act's time. Charsi's stock and the gamble's
     character level take it at the class's best time (`runItemLevel`).
   - **Why.** D2's item level is the monster's level, and on Nightmare and Hell that is its area's. Normal's Act V is
     mostly outdoors at 24 to 29 (Bloody Foothills to Ancients' Way); only the Arreat Summit, the Worldstone Keep and
     the Throne are 37 to 43. The run's old even ramp (`itemLevelAt`, 35 to 43 over Act V) put all of Act V near
     Nightmare's start.
   - **Unchanged.** `itemLevelAt` and `DIFFICULTY_ITEM_LEVELS` stay for experience (`experience.ts monsterLevel`) and
     the Druid's pets.
2. **Bases by their qlvl against the drop's treasure class** (`EQUIP_TREASURE`, `baseCap`, `pickBase`).
   - **Source.** TreasureClassEx.txt's "Act 1 Equip A" to "Act 5 (H) Equip C": each one's level and the highest
     weapN/armoN group it picks (a group holds the bases of qlvl N-2 to N).
   - **Rule.** A monster drops from the highest Equip treasure class its level reaches (D2's treasure class upgrade),
     so a base's qlvl is at most that class's top group. For example, item level 36 reaches qlvl 39, 38 reaches 42, 80
     reaches 78, and 85 reaches 87.
   - **Kept.** This game's twist stays: one of a kind's two highest bases in reach. (Until HOR-330: drops now go
     down D2's whole Equip chain, see the end of this note.)
   - **Effect.** Normal never drops an elite base. Its highest cap is 45 (the Throne), and the lowest elite is the
     Truncheon at qlvl 52. Nightmare drops exceptional ones, then elite ones from its Act IV. Hell drops elite ones.
3. **Exceptional and elite tiers of anyone's bases** (120 new bases; the tables are in
   [2026-10-15-bases.md](2026-10-15-bases.md)).
   - **What.** Every normal base of anyone's types the game had now has its weapons.txt/armor.txt UberCode and
     UltraCode: helms, body armour, shields, gloves, belts, boots, bows, swords, axes, maces, clubs, hammers, staves,
     javelins and throwing axes. Four normal bases come too (Crystal Sword, Bone Shield, Light Plate, Light Plated
     Boots), as their art is already one the game has.
   - **Numbers.** Each has D2's damage, size, speed, qlvl and a shield's block.
     - **Armour.** Its Damage Reduction is its armor.txt defense (minac-maxac's average) on its slot's log curve,
       fitted to the slot's bases already in the game: helms 0.46 + 1.35 ln, body 0.09 + 1.70 ln, shields 0.95 ln +
       1.36, gloves 0.79 ln + 0.11, belts 0.25 ln + 1.12, boots 0.76 ln + 0.13. No existing base's number changes.
     - **Staves.** A staff's spell damage is the War Staff's 26 plus a quarter for each qlvl past its 24, as wands
       climb.
   - **Gamble cost.** It goes by `Base.level`, which for these is the Normal minute whose item level reaches their
     qlvl, at most 30.
   - **Art.** Each shares the D2 art (invfile) of the base it's the tier of (`Base.art`). `itemArt.ts` and
     `classes/gear.ts` draw it with that base's icon, floor drop and look on a hero until an extraction lists it
     under its own name (`tools/item-codes.ts` has them all).
4. **This game's own affixes by item level** (`ownAffixLevel`, `inReach`).
   - **Rule.** Each opens at the item level of the Normal minute it opened at before.
   - **On Normal.** Nothing changes, as Normal's item level is the even ramp's at its minute.
   - **On Nightmare and Hell.** They open by the difficulty's item level instead of 6 or 12 minutes ahead. Nightmare's
     first drops (36) have the tiers of Normal's 25th minute: King's, Blessed, of the Mammoth, +3 to a tree, +2 to
     class skills. `DIFFICULTY.affixMinutes` is now `priceMinutes`: it only moves Item.level, which is a drop's sell
     price.
5. **The act bosses' Nightmare and Hell treasure classes** (`ACT_BOSS_TREASURE_LEVELS`, `combat.ts`).
   - **Source.** Each boss's TC names an Equip treasure class per difficulty: Andariel → Act 2 Equip A,
     Andariel (N) → Act 2 (N) Equip A, Andariel (H) → Act 2 (H) Equip A.
   - **Levels.** Normal 12/20/26/32/38, Nightmare 44/50/56/62/68, Hell 73/77/80/83/84.
   - **Effect.** Their two drops keep their monster level as item level (`ACT_BOSS_ITEM_LEVELS`), but their bases cap
     at their treasure class's. Baal's Normal drops are item level 60 on Nightmare Act I's bases (qlvl 42 at most).
6. **A unique only on a base its treasure class reaches** (`pickUnique`).
   - **Why.** D2 rolls the unique on the base the treasure class gave.
   - **Example.** Baal's Normal drop is never a Que-Hegan's Wisdom (a Mage Plate, qlvl 60). Jewellery is qlvl 1, so it
     is always in reach. A unique's Required Level (HOR-175) was unchanged; HOR-260 has since removed it.
7. **Unchanged.**
   - Drop rates, rarity odds and unique boosts.
   - Every existing base's numbers.
   - The game's affix values, the class-aware bias (HOR-145) and requirements (uniques asked their D2 level, no
     Str/Dex; since HOR-260 no item asks anything).

## After: the ladder

Before → after, each act's means. Worth is the slot-averaged worth of magic and rare items.

### Normal

| Act | Source | ilvl | affix lvl | base qlvl | normal / exc / elite % | magic worth | rare worth |
|---|---|---|---|---|---|---|---|
| N I | horde | 5 → 5 | 4 → 5 | 3 → 3 | 100 / 0 / 0 → 100 / 0 / 0 | 15 → 15 | 24 → 24 |
| N I | champion | 5 → 5 | 4 → 5 | 3 → 3 | 100 / 0 / 0 → 100 / 0 / 0 | 15 → 15 | 24 → 24 |
| N I | super unique | 4 → 5 | 4 → 5 | 2 → 3 | 100 / 0 / 0 → 100 / 0 / 0 | 15 → 15 | 24 → 25 |
| N I | act boss | 12 → 12 | 11 → 10 | 4 → 6 | 100 / 0 / 0 → 100 / 0 / 0 | - → - | 27 → 29 |
| N I | gamble | 9 → 11 | 8 → 9 | 4 → 7 | 100 / 0 / 0 → 100 / 0 / 0 | 15 → 17 | 27 → 28 |
| N I | Charsi | 9 → 11 | 8 → 9 | 4 → 7 | 100 / 0 / 0 → 100 / 0 / 0 | 15 → 17 | 27 → 27 |
| N II | horde | 13 → 15 | 11 → 12 | 7 → 10 | 100 / 0 / 0 → 100 / 0 / 0 | 18 → 20 | 30 → 33 |
| N II | champion | 13 → 15 | 11 → 12 | 7 → 9 | 100 / 0 / 0 → 100 / 0 / 0 | 19 → 20 | 30 → 33 |
| N II | super unique | 13 → 15 | 11 → 12 | 7 → 9 | 100 / 0 / 0 → 100 / 0 / 0 | 18 → 21 | 29 → 33 |
| N II | act boss | 22 → 22 | 19 → 18 | 9 → 12 | 100 / 0 / 0 → 100 / 0 / 0 | - → - | 34 → 40 |
| N II | gamble | 18 → 13 | 14 → 11 | 11 → 9 | 100 / 0 / 0 → 100 / 0 / 0 | 20 → 18 | 39 → 29 |
| N II | Charsi | 18 → 14 | 14 → 11 | 11 → 8 | 100 / 0 / 0 → 100 / 0 / 0 | 19 → 18 | 33 → 31 |
| N III | horde | 21 → 22 | 17 → 17 | 15 → 16 | 93 / 7 / 0 → 99 / 1 / 0 | 22 → 25 | 37 → 40 |
| N III | champion | 21 → 22 | 17 → 17 | 14 → 16 | 93 / 7 / 0 → 99 / 1 / 0 | 22 → 24 | 37 → 40 |
| N III | super unique | 21 → 22 | 17 → 17 | 14 → 16 | 92 / 8 / 0 → 99 / 1 / 0 | 23 → 24 | 38 → 41 |
| N III | act boss | 26 → 26 | 23 → 21 | 22 → 15 | 75 / 19 / 6 → 89 / 11 / 0 | - → - | 40 → 43 |
| N III | gamble | 25 → 24 | 23 → 19 | 31 → 16 | 56 / 36 / 8 → 97 / 3 / 0 | 24 → 25 | 43 → 41 |
| N III | Charsi | 26 → 25 | 23 → 20 | 32 → 15 | 54 / 36 / 10 → 98 / 2 / 0 | 24 → 24 | 43 → 42 |
| N IV | horde | 30 → 27 | 25 → 21 | 31 → 19 | 61 / 31 / 8 → 82 / 18 / 0 | 27 → 26 | 46 → 41 |
| N IV | champion | 30 → 27 | 25 → 21 | 30 → 19 | 63 / 29 / 8 → 82 / 18 / 0 | 27 → 26 | 46 → 41 |
| N IV | super unique | 30 → 27 | 25 → 21 | 29 → 18 | 61 / 31 / 7 → 85 / 15 / 0 | 27 → 25 | 44 → 41 |
| N IV | act boss | 40 → 40 | 33 → 31 | 28 → 24 | 61 / 31 / 7 → 64 / 36 / 0 | - → - | 51 → 51 |
| N IV | gamble | 34 → 28 | 29 → 22 | 35 → 18 | 50 / 36 / 14 → 86 / 14 / 0 | 29 → 27 | 47 → 43 |
| N IV | Charsi | 35 → 28 | 29 → 22 | 36 → 17 | 47 / 40 / 13 → 87 / 13 / 0 | 29 → 27 | 52 → 42 |
| N V | horde | 38 → 35 | 34 → 23 | 43 → 31 | 39 / 31 / 30 → 39 / 61 / 0 | 33 → 30 | 53 → 47 |
| N V | champion | 38 → 34 | 35 → 23 | 41 → 29 | 43 / 29 / 28 → 45 / 55 / 0 | 32 → 29 | 54 → 47 |
| N V | super unique | 38 → 34 | 34 → 24 | 40 → 28 | 45 / 29 / 25 → 46 / 54 / 0 | 32 → 28 | 52 → 48 |
| N V | act boss | 60 → 60 | 52 → 49 | 43 → 31 | 42 / 29 / 29 → 33 / 67 / 0 | - → - | 58 → 54 |
| N V | gamble | 42 → 43 | 42 → 28 | 44 → 39 | 43 / 28 / 30 → 8 / 92 / 0 | 32 → 31 | 42 → 54 |
| N V | Charsi | 43 → 43 | 40 → 28 | 43 → 38 | 43 / 27 / 29 → 10 / 90 / 0 | 33 → 32 | 53 → 52 |

### Nightmare

| Act | Source | ilvl | affix lvl | base qlvl | normal / exc / elite % | magic worth | rare worth |
|---|---|---|---|---|---|---|---|
| NM I | horde | 38 → 38 | 36 → 24 | 7 → 35 | 100 / 0 / 0 → 19 / 81 / 0 | 20 → 32 | 36 → 52 |
| NM I | champion | 39 → 38 | 36 → 24 | 8 → 34 | 99 / 1 / 0 → 19 / 81 / 0 | 20 → 31 | 34 → 51 |
| NM I | super unique | 39 → 38 | 36 → 25 | 8 → 33 | 100 / 0 / 0 → 25 / 75 / 0 | 20 → 30 | 36 → 50 |
| NM I | act boss | 49 → 49 | 44 → 37 | 15 → 32 | 93 / 7 / 0 → 34 / 66 / 0 | - → - | 39 → 54 |
| NM I | gamble | 42 → 41 | 37 → 28 | 11 → 39 | 100 / 0 / 0 → 7 / 93 / 0 | 22 → 31 | 38 → 54 |
| NM I | Charsi | 48 → 42 | 44 → 27 | 11 → 39 | 100 / 0 / 0 → 8 / 92 / 0 | 23 → 31 | 38 → 54 |
| NM II | horde | 45 → 46 | 39 → 29 | 15 → 39 | 92 / 8 / 0 → 9 / 91 / 0 | 25 → 33 | 40 → 55 |
| NM II | champion | 44 → 45 | 39 → 30 | 15 → 38 | 92 / 8 / 0 → 12 / 88 / 0 | 25 → 33 | 42 → 53 |
| NM II | super unique | 44 → 45 | 39 → 30 | 15 → 38 | 92 / 8 / 0 → 15 / 85 / 0 | 26 → 32 | 40 → 52 |
| NM II | act boss | 55 → 55 | 45 → 41 | 29 → 38 | 61 / 32 / 6 → 22 / 78 / 0 | - → - | 45 → 54 |
| NM II | gamble | 48 → 48 | 38 → 32 | 30 → 40 | 60 / 32 / 8 → 9 / 91 / 0 | 27 → 32 | 48 → 50 |
| NM II | Charsi | 54 → 48 | 43 → 32 | 32 → 40 | 55 / 35 / 11 → 10 / 90 / 0 | 27 → 33 | 44 → 52 |
| NM III | horde | 50 → 52 | 40 → 33 | 31 → 44 | 60 / 32 / 8 → 3 / 97 / 0 | 29 → 33 | 49 → 55 |
| NM III | champion | 51 → 51 | 40 → 34 | 31 → 43 | 59 / 33 / 9 → 5 / 94 / 1 | 29 → 33 | 49 → 52 |
| NM III | super unique | 50 → 51 | 40 → 34 | 30 → 42 | 62 / 30 / 8 → 8 / 92 / 0 | 29 → 33 | 52 → 54 |
| NM III | act boss | 59 → 59 | 48 → 45 | 34 → 40 | 47 / 44 / 9 → 20 / 78 / 1 | - → - | 53 → 56 |
| NM III | gamble | 54 → 55 | 42 → 38 | 36 → 45 | 48 / 39 / 13 → 4 / 95 / 1 | 31 → 34 | 51 → 57 |
| NM III | Charsi | 60 → 55 | 47 → 38 | 35 → 45 | 50 / 37 / 13 → 3 / 95 / 1 | 32 → 33 | 55 → 55 |
| NM IV | horde | 56 → 57 | 44 → 39 | 42 → 46 | 41 / 30 / 29 → 4 / 91 / 5 | 34 → 34 | 57 → 56 |
| NM IV | champion | 57 → 57 | 45 → 39 | 41 → 46 | 42 / 32 / 26 → 6 / 88 / 6 | 34 → 34 | 54 → 53 |
| NM IV | super unique | 56 → 57 | 45 → 39 | 41 → 45 | 42 / 33 / 26 → 7 / 88 / 5 | 34 → 35 | 53 → 56 |
| NM IV | act boss | 62 → 62 | 54 → 46 | 44 → 45 | 39 / 32 / 29 → 19 / 58 / 22 | - → - | 57 → 56 |
| NM IV | gamble | 60 → 58 | 52 → 41 | 44 → 47 | 42 / 28 / 30 → 5 / 85 / 10 | 33 → 34 | 44 → 54 |
| NM IV | Charsi | 66 → 58 | 55 → 40 | 42 → 46 | 45 / 28 / 27 → 3 / 86 / 11 | 30 → 34 | 57 → 56 |
| NM V | horde | 62 → 63 | 54 → 42 | 49 → 52 | 37 / 23 / 40 → 3 / 61 / 37 | 36 → 34 | 56 → 56 |
| NM V | champion | 62 → 63 | 54 → 43 | 48 → 51 | 38 / 22 / 40 → 4 / 61 / 35 | 35 → 35 | 58 → 56 |
| NM V | super unique | 62 → 63 | 54 → 43 | 48 → 50 | 38 / 23 / 39 → 7 / 61 / 32 | 36 → 35 | 55 → 56 |
| NM V | act boss | 75 → 75 | 66 → 59 | 46 → 50 | 37 / 26 / 37 → 14 / 35 / 51 | - → - | 57 → 57 |
| NM V | gamble | 65 → 66 | 56 → 43 | 43 → 58 | 45 / 23 / 32 → 0 / 29 / 71 | 33 → 34 | 58 → 54 |
| NM V | Charsi | 66 → 66 | 56 → 42 | 42 → 58 | 45 / 24 / 31 → 0 / 32 / 68 | 30 → 34 | 60 → 57 |

### Hell

| Act | Source | ilvl | affix lvl | base qlvl | normal / exc / elite % | magic worth | rare worth |
|---|---|---|---|---|---|---|---|
| H I | horde | 69 → 69 | 63 → 45 | 16 → 58 | 91 / 9 / 0 → 0 / 31 / 69 | 26 → 36 | 45 → 57 |
| H I | champion | 69 → 69 | 62 → 46 | 16 → 57 | 90 / 9 / 0 → 2 / 31 / 67 | 27 → 35 | 42 → 56 |
| H I | super unique | 68 → 69 | 62 → 46 | 16 → 56 | 90 / 10 / 0 → 3 / 30 / 66 | 26 → 36 | 46 → 56 |
| H I | act boss | 75 → 75 | 65 → 59 | 31 → 54 | 59 / 30 / 11 → 14 / 19 / 67 | - → - | 45 → 57 |
| H I | gamble | 70 → 72 | 59 → 50 | 31 → 60 | 56 / 36 / 8 → 0 / 12 / 88 | 27 → 35 | 37 → 54 |
| H I | Charsi | 78 → 72 | 67 → 50 | 32 → 61 | 55 / 36 / 8 → 0 / 11 / 89 | 27 → 34 | 47 → 54 |
| H II | horde | 72 → 77 | 60 → 60 | 31 → 65 | 59 / 33 / 8 → 0 / 12 / 88 | 29 → 37 | 49 → 59 |
| H II | champion | 72 → 77 | 60 → 61 | 32 → 64 | 58 / 33 / 8 → 2 / 12 / 86 | 30 → 36 | 51 → 57 |
| H II | super unique | 72 → 77 | 61 → 61 | 32 → 63 | 58 / 31 / 11 → 3 / 13 / 84 | 30 → 36 | 50 → 58 |
| H II | act boss | 88 → 88 | 82 → 81 | 40 → 56 | 40 / 37 / 23 → 15 / 14 / 71 | - → - | 53 → 58 |
| H II | gamble | 74 → 78 | 62 → 64 | 36 → 65 | 49 / 37 / 14 → 0 / 16 / 84 | 30 → 35 | 52 → 58 |
| H II | Charsi | 81 → 79 | 71 → 64 | 35 → 66 | 50 / 37 / 13 → 0 / 13 / 87 | 30 → 35 | 51 → 59 |
| H III | horde | 76 → 81 | 63 → 67 | 44 → 68 | 36 / 33 / 31 → 0 / 9 / 91 | 35 → 36 | 54 → 58 |
| H III | champion | 76 → 81 | 63 → 67 | 41 → 67 | 42 / 31 / 27 → 2 / 10 / 88 | 34 → 37 | 55 → 57 |
| H III | super unique | 76 → 81 | 64 → 67 | 43 → 66 | 40 / 31 / 29 → 4 / 10 / 86 | 33 → 37 | 55 → 57 |
| H III | act boss | 87 → 87 | 81 → 80 | 48 → 59 | 38 / 20 / 41 → 13 / 14 / 72 | - → - | 58 → 59 |
| H III | gamble | 77 → 82 | 69 → 71 | 44 → 74 | 43 / 28 / 29 → 0 / 5 / 95 | 33 → 35 | 42 → 55 |
| H III | Charsi | 85 → 83 | 78 → 71 | 43 → 74 | 43 / 26 / 31 → 0 / 4 / 96 | 34 → 35 | 59 → 58 |
| H IV | horde | 79 → 84 | 70 → 72 | 49 → 75 | 36 / 22 / 42 → 0 / 3 / 97 | 35 → 37 | 58 → 58 |
| H IV | champion | 79 → 84 | 70 → 73 | 50 → 73 | 34 / 24 / 42 → 2 / 3 / 95 | 34 → 38 | 59 → 57 |
| H IV | super unique | 79 → 84 | 70 → 73 | 49 → 72 | 37 / 22 / 41 → 4 / 3 / 93 | 34 → 36 | 58 → 59 |
| H IV | act boss | 94 → 94 | 91 → 91 | 49 → 65 | 35 / 21 / 44 → 12 / 8 / 80 | - → - | 57 → 59 |
| H IV | gamble | 80 → 85 | 73 → 75 | 45 → 76 | 42 / 27 / 32 → 0 / 0 / 100 | 32 → 36 | 38 → 58 |
| H IV | Charsi | 85 → 85 | 77 → 75 | 43 → 75 | 43 / 27 / 30 → 0 / 0 / 100 | 34 → 36 | 56 → 60 |
| H V | horde | 83 → 83 | 74 → 71 | 50 → 73 | 36 / 23 / 42 → 0 / 5 / 95 | 36 → 36 | 59 → 57 |
| H V | champion | 83 → 83 | 74 → 72 | 49 → 72 | 35 / 24 / 41 → 2 / 5 / 93 | 36 → 36 | 56 → 59 |
| H V | super unique | 83 → 83 | 74 → 71 | 49 → 71 | 37 / 20 / 43 → 3 / 5 / 92 | 37 → 37 | 58 → 58 |
| H V | act boss | 99 → 99 | 99 → 99 | 47 → 66 | 39 / 21 / 41 → 14 / 5 / 81 | - → - | 57 → 60 |
| H V | gamble | 84 → 84 | 78 → 74 | 45 → 76 | 41 / 29 / 30 → 0 / 0 / 100 | 34 → 36 | 59 → 60 |
| H V | Charsi | 85 → 85 | 78 → 74 | 41 → 75 | 47 / 24 / 28 → 0 / 0 / 100 | 33 → 37 | 57 → 61 |

### The bar: an act's drops, slot by slot

Mean worth of an act's drops of each slot and rarity (`mixScore`, before → after). **N V** is Normal's Act V with
Baal; **NM I** is Nightmare's Act I with Andariel.

| magic | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon | 113 → 94 | 68 → 103 | 128 → 123 | 90 → 129 | 134 → 140 |
| head | 30 → 28 | 13 → 28 | 33 → 31 | 19 → 29 | 33 → 32 |
| body | 32 → 28 | 18 → 30 | 34 → 33 | 23 → 34 | 33 → 35 |
| shield | 47 → 42 | 31 → 45 | 51 → 55 | 44 → 56 | 49 → 49 |
| gloves | 13 → 13 | 9 → 13 | 12 → 12 | 10 → 12 | 11 → 14 |
| belt | 21 → 19 | 13 → 20 | 20 → 20 | 14 → 20 | 19 → 17 |
| boots | 16 → 16 | 12 → 17 | 17 → 16 | 13 → 17 | 16 → 17 |
| ring | 8 → 7 | 6 → 8 | 12 → 10 | 9 → 10 | 11 → 9 |
| amulet | 15 → 12 | 7 → 15 | 16 → 13 | 12 → 15 | 21 → 16 |
| **mean** | 33 → 29 | 20 → 31 | 36 → 35 | 26 → 36 | 36 → 36 |

| rare | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon | 170 → 151 | 128 → 159 | 191 → 188 | 157 → 196 | 198 → 203 |
| head | 48 → 41 | 20 → 43 | 57 → 47 | 33 → 45 | 53 → 52 |
| body | 51 → 44 | 29 → 47 | 50 → 49 | 36 → 50 | 51 → 53 |
| shield | 69 → 60 | 47 → 68 | 63 → 73 | 52 → 69 | 65 → 69 |
| gloves | 25 → 27 | 21 → 26 | 23 → 26 | 22 → 26 | 24 → 26 |
| belt | 36 → 36 | 24 → 36 | 35 → 36 | 25 → 35 | 34 → 32 |
| boots | 27 → 27 | 21 → 27 | 27 → 28 | 25 → 28 | 29 → 30 |
| ring | 19 → 17 | 16 → 19 | 21 → 21 | 23 → 21 | 23 → 22 |
| amulet | 38 → 38 | 25 → 38 | 39 → 35 | 29 → 41 | 39 → 41 |
| **mean** | 54 → 49 | 37 → 51 | 56 → 56 | 45 → 57 | 57 → 59 |

| unique | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon | 198 → 188 | 183 → 183 | 257 → 236 | 294 → 270 | 289 → 312 |
| head | 74 → 50 | 58 → 57 | 79 → 101 | 97 → 94 | 106 → 105 |
| body | 84 → 79 | 83 → 73 | 94 → 89 | 88 → 94 | 96 → 104 |
| shield | 81 → 58 | 72 → 57 | 121 → 110 | 108 → 133 | 127 → 104 |
| gloves | 40 → 31 | 40 → 37 | 35 → 37 | 35 → 34 | 35 → 35 |
| belt | 24 → 24 | 24 → 24 | 23 → 24 | 24 → 24 | 42 → 48 |
| boots | 66 → 39 | 39 → 38 | 74 → 98 | 96 → 92 | 66 → 66 |
| ring | 43 → 39 | 28 → 34 | 55 → 56 | 57 → 61 | 46 → 29 |
| amulet | 93 → 101 | 103 → 95 | 107 → 107 | 105 → 107 | 108 → 109 |
| **mean** | 78 → 68 | 70 → 67 | 94 → 95 | 100 → 101 | 102 → 101 |

- **Nightmare's Act I over Normal's Act V.**
  - **Magic:** every slot is up or level, 29 → 31 on average (before: 33 → 20, a step down).
  - **Rare:** 49 → 51. Five slots are up (weapon, helm, body, shield, ring); four are level within sampling noise
    (gloves, belt, boots, amulet).
  - **Weapons and shields** gain the most, from exceptional bases and Andariel's Nightmare treasure class.
  - **Uniques** are about level (68 → 67). As in D2, Normal's Act V uniques reach item level 43, and Baal's reach 60
    on jewellery. Nightmare's Act I reaches 43, and Andariel's 49.
- **Hell's Act I over Nightmare's Act V.**
  - **Up:** weapons and body armour (magic and rare, from elite bases), and magic shields, magic boots and amulets.
  - **Overall:** magic 35 → 36, rare 56 → 57.
  - **Level or a little down:** gloves, belts and rings are level, helms and rare shields 2 to 4 down.
  - **Why so flat.** These slots' affixes are all open by Nightmare: this game's own by item level 37, and most of the
    D2 rows they take by affix level 45. Elite armour adds only 0 to 1 point of Damage Reduction over exceptional
    (gloves, belts and boots none). And an elite base lowers the affix level by half its qlvl (D2's rule: a Wyrmhide's
    affixes at item level 69 roll at 36).
  - **What would fix it.** D2's own ladder for these slots is affix families this game hasn't got (open question 3).
- **Normal itself is weaker at its end.**
  - **Bases:** no elite bases any more.
  - **Item level:** Act V is at D2's 24 to 43 rather than 35 to 43.
  - **Worth:** Normal Act V's magic items go 33 → 29 and rares 54 → 49. Acts I to III are a little better (Act II's
    areas are 14 to 18 where the ramp had 9 to 18).
  - **Why:** this is the step D2 has, and what the bar needs: Normal's endgame had Hell's bases.

### Elites at their own levels (HOR-262)

The tables above drop every monster at its area's level. HOR-220's decision 5 added D2's elite levels to drops.

- **D2's rule.** On every difficulty, a champion is 2 levels above the monster it is. A unique, a super unique and a
  unique's minions are 3 above. The monster is its area's level on Nightmare and Hell, and its monstats.txt Level on
  Normal. Act bosses keep their monstats.txt Level, Level(N) and Level(H).
  - **Where it comes from.** It's hard-coded (the Arreat Summit's monster bonuses). No 1.14d table has it: monstats.txt
    has only Level, Level(N) and Level(H), MonUMod.txt's constants are the elites' life, to-hit and damage, and
    DifficultyLevels.txt their damage.
  - **The drop.** Its item level is the monster's level. Its treasure class is upgraded within its TreasureClassEx
    group to the highest level the monster reaches: Act 1 (N) Champ A to C are group 13 at levels 38, 40 and 41, and
    the Super A to C classes are group 18. "Cow King" has no group, so it isn't upgraded.
- **Here.** `experience.ts ELITE_LEVELS` / `eliteLevels`, which experience already used, go to `pickups.ts dropItem`.
  - An elite's drop rolls at the area's level plus its levels, capped at 99 (Baal on Hell). That one level is both the
    item level and the treasure level.
  - Act bosses and the Cow King pass their own levels, which win. His is the farm's + 3, as before.
- **Effect** (seed 220, 2,000 items a cell). Champions' and super uniques' item levels rise by 2 and 3 everywhere, for
  example Nightmare I's 38 → 40 and 41.
  - Their elite bases: Nightmare V 35% / 32% → 47% / 48%, Hell I 67% / 66% → 80% / 83%.
  - Their exceptional bases on Normal IV: 18% / 15% → 42% / 49%.
- **The bar still holds.** Mean worth, averaged over six seeds at 4,000 items a cell, before → after:

| | N V | NM I | NM V | H I |
|---|---|---|---|---|
| Magic, slot average | 28.3 → 29.2 | 30.1 → 30.8 | 34.4 → 34.5 | 34.5 → 34.7 |
| Rare, slot average | 48.4 → 49.4 | 50.9 → 51.5 | 55.1 → 55.5 | 55.9 → 55.9 |
| Magic weapon | 95.8 → 98.5 | 100.8 → 103.4 | 127.5 → 128.4 | 129.6 → 131.1 |
| Rare weapon | 154.0 → 156.1 | 159.8 → 161.2 | 186.3 → 189.5 | 194.4 → 195.6 |

- **Steps.** Every act gains a little. Nightmare I over Normal V is about the same: weapons +5.0 → +4.9 magic and
  +5.9 → +5.1 rare. Hell I over Nightmare V too: +2.2 → +2.7 magic and +8.2 → +6.0 rare.
- **The bar test** now draws 4,000 items a cell. At 1,500, seed 220's sample put Nightmare I's magic weapons 0.2 below
  Normal V's, within that sample size's noise of about 3.

### Sample drops

Each is the item nearest its cell's mean worth, out of 300 of that slot and rarity (a champion's, found by a
Barbarian, seed 7, with the D2 tables).

- **Rare weapon** (worth 141 / 152 / 193):
  - Normal V: Bone Bite, Great Sword (normal, qlvl 33, item level 27). +2 to Combat Skills, +24% Enhanced Damage, 5%
    Life Stolen Per Hit.
  - Nightmare I: Raven Gnarl, Petrified Wand (exceptional, qlvl 38, item level 36). Adds 37-89 Fire Damage, +6 Poison
    Damage over 2 Seconds, 4% Life Stolen Per Hit.
  - Hell I: Grim Song, Walking Stick (elite, qlvl 58, item level 72). Two-Hand Damage 69 to 85, +10% Faster Cast Rate,
    Adds 1-260 Lightning Damage, Adds 12-31 Cold Damage.
- **Magic body armour** (29 / 29 / 33):
  - Normal V: Glorious Serpentskin Armor of Regeneration (exceptional, item level 29). Damage Reduction 8% + 5%,
    Replenish Life +1.
  - Nightmare I: Light Plate of the Tiger (normal, qlvl 35, item level 37). Damage Reduction 8%, +34 to Life.
  - Hell I: Blessed Mage Plate of Regeneration (exceptional, qlvl 60, item level 68). Damage Reduction 9% + 6%,
    Replenish Life +1.
- **Rare shield** (57 / 57 / 67):
  - Normal V: Beast Aegis, Bone Shield (normal, item level 29). +57 to Life, Damage Reduced by 8%.
  - Nightmare I: Bone Tower, Sexton Trophy (exceptional, item level 42). +1 to Necromancer Skill Levels, +40 to Life,
    Damage Reduced by 8%.
  - Hell I: Soul Badge, Sacred Targe (elite, item level 67). +2 to Paladin Skill Levels, All Resistances +9, Replenish
    Life +1, Damage Reduced by 8%.
- **Magic helm** (30 / 34 / 35):
  - Normal V: Rage Mask of the Tiger (exceptional, item level 43). +36 to Life.
  - Nightmare I: Spirit Mask of the Mammoth (normal, item level 37). +47 to Life.
  - Hell I: Shako of the Mammoth (elite, item level 69). +53 to Life.
- **Rare amulet** (34 / 37 / 43):
  - Normal V: Ghoul Heart. +3 to Warcries, +18 to Attack Rating, 3% Mana Stolen Per Hit.
  - Nightmare I: Rune Scarab. +1 to Barbarian Skill Levels, +12 to Attack Rating, 69% Extra Gold.
  - Hell I: Brimstone Necklace. +3 to Masteries, +10% Faster Cast Rate, +17 to Attack Rating.
- **Act bosses' rare weapons** (172 / 162 / 188):
  - Baal (Normal): Dread Weaver, Burnt Wand (exceptional, qlvl 31, item level 60). +10% Faster Cast Rate, Adds 80-100
    Fire Damage.
  - Andariel (Nightmare): Wraith Chant, Cedar Staff (exceptional, item level 49). +10% IAS, +20% Faster Cast Rate,
    Adds 1-85 Lightning Damage.
  - Andariel (Hell): Dread Stinger, Stygian Pilum (elite, item level 75). +85% Enhanced Damage, +10% IAS, +61 to
    Attack Rating.

## Needs a local extraction, and a look

- **Re-extract on main: `items`, then `gear`.**
  - `items.json` and `itemstats.json` then list the 120 new bases under their own names: their icons and floor drops,
    their armor.txt defense, block and requirements.
  - `gear.json` gets their looks on a hero.
  - Until then the game draws each with the base whose D2 art it shares (`Base.art`, the same invfile), and a new
    shield blocks with its own armor.txt block (`Base.block`) when the tables are loaded.
- **Check visually after extracting.** The looks of exceptional and elite body armour on a hero: their armor.txt
  rArm/lArm/Torso/Legs weights can differ from their normal base's, which the fallback borrows.
- **Not checked in a browser here.** This work is unit tests and the measurement above.
- **The other 165 bases need art the mirror hasn't got:**
  - normal bases the game never had, and their tiers (Hard Leather Armor, Full Helm, Spiked Club, Sabre...);
  - crossbows, spears, polearms and daggers.

  They need a local extraction. They are filed in Backlog as HOR-259.

## Tests

- **`tests/lootLadder.test.ts`:**
  - each difficulty's area levels, and every act above the same act of the difficulty below;
  - Charsi's and the gamble's level;
  - `baseCap` against TreasureClassEx;
  - no drop above its cap, no elite on Normal, Nightmare's Act V mostly exceptional, Hell's mostly elite;
  - a Hell-top body armour is an Archon Plate or a Wyrmhide;
  - Nightmare's first swords exceptional and Normal's Bloody Foothills' normal;
  - the act bosses' treasure classes, and no Que-Hegan's Wisdom from Baal on Normal;
  - the gamble's offer;
  - King's opens at Normal's minute 22 as before and at Nightmare's item level 36.
- **`tests/eliteDrops.test.ts` and `tests/farmDrops.test.ts`** (HOR-262):
  - the elite levels: champion 2, unique and minion 3, act boss none;
  - what each kill passes to `dropItem`;
  - the levels' sum, and its cap at 99;
  - an act boss's or the Cow King's own level winning;
  - a Nightmare champion reaching bases the horde can't.
- **The bar, in `tests/lootLadder.test.ts`** (4,000 items a cell since HOR-262):
  - weapons and body armour step up at both steps, magic and rare;
  - every slot from Normal V to Nightmare I is up, or within 1.5 below;
  - the slot average is at least 3% higher.
- **`tests/itemBases.test.ts`:**
  - class bases' tiers match the table;
  - every anyone's normal base has its exceptional and elite tier, of its type and kind;
  - the 120 new bases share art with a base from before, of the same type and kind;
  - `tools/item-codes.ts` lists every base.

## Open questions for the user

1. **Normal's endgame gets weaker:** no elite bases on Normal, and Act V at D2's area levels. It is D2's way and what
   the step needs. Say if Normal's Act V should keep some of what it had.
2. **Baal on Normal (item level 60) still out-rolls Andariel on Nightmare (49) on affixes.** D2's monster levels say
   so, though his bases are now Nightmare Act I's. Act by act the bar holds; boss to boss it doesn't for rares
   (172 against 162 for a weapon).
3. **Hell over Nightmare for helms, gloves, belts and rings** needs affix tiers that keep growing past item level 45.
   D2's are families this game hasn't got: resistances (Azure... Chromatic), attributes (of Strength... of Atlus),
   Enhanced Defense past Blessed (Saintly, Holy, Godly), life past the Mammoth (Colossus, Squid), of Acceleration. They
   would change Normal's armour and jewellery drops too, so they are filed in Backlog as HOR-258 for the user's OK.
   Done in HOR-258: [2026-10-15-armour-affixes.md](2026-10-15-armour-affixes.md), with the ladder re-run.
4. **Magic and rare elite bases have no Required Level** (D2's armor.txt levelreq, e.g. 63 for an Archon Plate). Only
   uniques asked one, by the user's HOR-175 call. Settled since: no item asks a level (HOR-260, which closes HOR-231).
5. **D2's champion (+2) and unique (+3) monster levels** were in `experience.ts` but not in a drop's item level.
   Decided yes; done in HOR-262 (above).

## HOR-330: bases down D2's whole Equip chain

A drop took one of its kind's two highest bases in reach, and D2's affix level takes half a base's qlvl off the item
level, so armour's affix level barely moved between difficulties (Normal V 23 and Nightmare I 24, Nightmare V 42 and
Hell I 45): each difficulty's higher item level went into higher bases, which halved it back.

**D2's rule, as it is** (`EQUIP_TCS`, `groupOdds`, `pickBase` in `src/game/items.ts`). TreasureClassEx.txt's Equip
treasure classes pick a weapN or armoN group by its Prob, or fall back to the Equip treasure class below by its own
(Act 5 (H) Equip C: armo81 1, armo84 3, armo87 7 and 1, Act 5 (H) Equip B 1530), all the way down to Act 1 Equip A; then
a base of the group by its armor.txt / weapons.txt rarity (a Cap 1, a Skull Cap 4). This game keeps its own first two
steps (an item type by `TYPE_WEIGHTS`, then a kind, the class's own more often, circlets at `CIRCLET_WEIGHT`), so within
the kind a base comes as often as D2 would drop it among the kind's: its group's odds × its rarity ÷ the whole D2
group's rarity (`GROUP_RARITY`, every spawnable base of armor.txt or weapons.txt, not only those here). The cap is the
same (the treasure class's highest group, `baseCap`).

So Hell drops normal bases too, most of all, as D2's does: about half of Hell's top treasure class's armour comes from
groups 3 to 12. Plain drops' mean qlvl, tiers (normal / exceptional / elite) and affix level, before → after:

| Act | item level | base qlvl | tiers after | affix level |
|---|---|---|---|---|
| N V | 34 | 30 → 13 | 93 / 7 / 0 | 23 → 29 |
| NM I | 38 | 35 → 14 | 92 / 8 / 0 | 24 → 33 |
| NM V | 63 | 52 → 17 | 84 / 16 / 1 | 42 → 57 |
| H I | 69 | 58 → 19 | 81 / 17 / 2 | 45 → 61 |
| H V | 84 | 73 → 22 | 76 / 14 / 10 | 72 → 77 |

The affix level now steps with the difficulty: +4 from Normal V to Nightmare I, +4 from Nightmare V to Hell I, +34 from
Nightmare I to Hell I (it was +1, +3 and +21).

**Kept as HOR-220's pick** (`DropOptions.bestBases`, and the gamble's own): Charsi's stock and her gamble, as D2's
vendors and gamble sell from their own lists, not the treasure classes; and a finished hero's carried gear
(carryOver.ts), the best of many drops.

**HOR-220's bar holds with D2's rule as it is**, so no adjustment was needed: each slot of Nightmare I over Normal V
(within 1.5) and of Hell I over Nightmare V (within 1), weapons and body armour strictly, the slot average 2% and 1.5%
up (`tests/lootLadder.test.ts`, four seeds of 4,000 items a cell).

**The ladder** (`LOOT_LADDER=2000`, seed 220, each act's drops by slot), HOR-329 (cf75054) → HOR-330:

| Slot, rarity | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon, magic | 86 → 70 | 89 → 72 | 116 → 81 | 117 → 86 | 132 → 95 |
| head, magic | 17 → 16 | 19 → 18 | 22 → 19 | 22 → 19 | 24 → 20 |
| body, magic | 18 → 17 | 19 → 18 | 22 → 21 | 25 → 21 | 26 → 22 |
| shield, magic | 36 → 32 | 38 → 36 | 46 → 38 | 46 → 38 | 48 → 42 |
| gloves, magic | 12 → 12 | 12 → 12 | 13 → 14 | 14 → 15 | 17 → 16 |
| belt, magic | 11 → 11 | 11 → 12 | 14 → 15 | 15 → 17 | 18 → 18 |
| boots, magic | 12 → 13 | 13 → 13 | 16 → 17 | 17 → 19 | 21 → 19 |
| ring, magic | 8 → 7 | 8 → 8 | 10 → 9 | 10 → 11 | 12 → 11 |
| amulet, magic | 16 → 17 | 18 → 17 | 20 → 21 | 20 → 19 | 21 → 19 |
| weapon, rare | 121 → 108 | 124 → 111 | 146 → 125 | 158 → 131 | 172 → 139 |
| head, rare | 33 → 31 | 31 → 31 | 35 → 31 | 36 → 33 | 39 → 33 |
| body, rare | 31 → 31 | 31 → 31 | 36 → 32 | 38 → 34 | 41 → 37 |
| shield, rare | 50 → 47 | 53 → 49 | 60 → 52 | 59 → 54 | 64 → 54 |
| gloves, rare | 25 → 26 | 26 → 28 | 30 → 31 | 32 → 31 | 35 → 32 |
| belt, rare | 26 → 25 | 26 → 27 | 29 → 31 | 30 → 32 | 34 → 36 |
| boots, rare | 29 → 30 | 29 → 33 | 35 → 34 | 36 → 35 | 39 → 36 |
| ring, rare | 20 → 20 | 20 → 20 | 26 → 26 | 24 → 24 | 28 → 25 |
| amulet, rare | 47 → 52 | 51 → 51 | 52 → 47 | 51 → 52 | 48 → 51 |
| weapon, unique | 185 → 191 | 186 → 180 | 268 → 250 | 278 → 270 | 301 → 320 |
| head, unique | 62 → 57 | 60 → 61 | 102 → 121 | 124 → 126 | 120 → 116 |
| body, unique | 80 → 76 | 82 → 92 | 105 → 105 | 105 → 98 | 110 → 102 |
| shield, unique | 67 → 65 | 69 → 68 | 117 → 125 | 131 → 140 | 126 → 115 |
| boots, unique | 43 → 43 | 43 → 43 | 94 → 101 | 95 → 102 | 60 → 70 |

- **Armour and jewellery about level** with before (magic 16.2 → 15.6 in Normal V without weapons, 21.1 → 19.9 in Hell
  I; rare 32.6 → 32.8 and 38.2 → 36.9): lower bases' Damage Reduction against higher affix levels' rows (Godly, of
  the Whale, Chromatic, of Anima from Nightmare V).
- **Weapons lose most**, a fifth in Normal V and a quarter to a third in Nightmare and Hell (magic 86 → 70, 117 → 86,
  132 → 95): a weapon's worth is mostly its base's damage, and most drops are normal bases now, as in D2.
- **Uniques** keep their own pick (`pickUnique`): their bases are the uniques', unchanged.

