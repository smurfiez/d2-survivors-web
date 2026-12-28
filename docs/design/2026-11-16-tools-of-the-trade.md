# Tools of the Trade (design, approved 16 Nov)

A game mode in which the hero crafts an item by surviving waves: one card pick after each wave, the item's base first, then one line a pick, each card bringing a handicap for the rest of the run. HOR-8111.

The owner, 16 Nov (the ticket): "idea to new game mode to plan, review and implement when it's possible." The player faces waves; each wave ends in a pick of 3 cards; the first pick is the item type, the next ones a mod line each; each card carries a handicap, harder the better its rarity and mod; each wave is harder; if the hero dies the item is lost; currency rerolls a card or improves it a rarity tier; "there might be some PoE mechanics here that we can ingest."

The owner's comment, 16 Nov: "in this mode you generate the currency for this mode · in this model is very rare to get item drops · in this mode you can get essence, sockets, etc · you can improve the same line until it gets max rarity · it's mean to create powerful items but also a challenge · charsi is the enabler for this mode."

The owner's answers in the planning session, 16 Nov, are the decisions below. The goal, in his words: "the goal is not to generate a good yellow item. is to create a trully unique item." The game's online beta comes first (the ticket's "out of scope for now"): this is the plan for his review, and nothing is built before his yes.

The owner on the first draft, 16 Nov: the socket line counts the base's elite ("elite"); the item type's card carries no handicap ("yes", to none); "a big amount of MF (not sure whats a big amount, should be check from leaderboard) should almost guarantee no white rolls (but not 100% of cases) and increase the changes for yellow and unique"; the costs, the wave step, the boss's strength and the drop rates come from the balance harness ("yes"); "lave should not be possible to step on it. like a 'pond' on lava. players and enemies go around."

Approved by the owner on 16 Nov ("i think it looks good"), the draft handicap pool with it. Its numbers, the tier odds, the costs, the wave step, the boss's strength and the drop rates are set with the balance harness when it's built.

## What D2 has

- **Tools of the Trade** is D2's Act I quest: the Smith has stolen Charsi's Horadric Malus, and bringing it back earns her Imbue. The game has the Smith (Act I's field at 5:45), the Malus (a Cain reward that pays one Imbue) and the Imbue, but no quest or feature by that name.
- **D2's three smiths** are already fightable super uniques: the Smith (Act I), Griswold (Act I, Tristram's smith) and Hephasto the Armorer (Act IV, by the Hellforge).
- **Crafted items** are D2's orange quality, named from the rare names' word lists (rareprefix.txt, raresuffix.txt). The game has none: its wiki says so, and orange is used only for a tempered line.
- **Affix groups:** each of D2's magic affixes sits in a group, and an item holds one affix of a group. Most groups are several rows climbing in range: +Life runs from "of the Jackal" (+1-5) to "of the Whale" (+41-60).
- **Sockets:** a base holds at most its gemsockets, capped by its item type (itemtypes.txt MaxSock). Boots, gloves, belts, rings, amulets, charms, quivers and throwing weapons hold none.
- **Two of D2's five essences are unused:** the Charged Essence of Hatred (misc.txt `ceh`) and the Festering Essence of Destruction (`fed`). The Twisted Essence of Suffering is drawn as Larzuk's Essence, and the Burning Essence of Terror pays for Charsi's Forge.

## What the genre does

- **Path of Exile's Ultimatum** is this mode's loop: rounds of monsters, a pick of one of three modifiers after each round that makes the rest harder, the reward shown and growing, and a choice after each round to take it or go on; a death loses it. Its lesson: some modifiers killed without warning. Every handicap here is one the player can read and play around.
- **Path of Exile's Expedition** puts a bonus and a drawback on the same pick, as these cards do. Its smith Rog offers an item and a few changes at each step until the player stops.
- **Hades' boons** come in rarities, each colour a bigger number for the same boon. The cards' colours here work the same way.
- **Not taken:** Path of Exile's many crafting currencies (locking a line, rerolling only one kind of line). The owner wants it simple: two currencies.

## The design

### Unlock and entry

- **It unlocks when the class's hero clears Terror 100.** Charsi then wears D2's (!) in the camp (`campView.ts`'s npcalert, `cainSearch.ts` `questGivers`, as she does for a carried Malus) until the first run.
- **It starts from Charsi's menu:** a Tools of the Trade line beside Trade, Temper, Clean, Hellforge and Upgrade.
- **Free to enter.** Played with the class's banked hero, as a Terror tier is; her mercenary comes along.
- **Not on the leaderboards:** its runs post no record to any board.

### The run

- **About 8-10 minutes:** at most 7 waves, each about 70 s, then the final fight.
- **The first wave is at Terror 100's strength:** monster level 185, /players 107 for life and damage, Terror's caps (`terrorCaps.ts`). Each wave after is stronger. The step is measured with the balance harness, as a Terror tier's pace is ([progression.md](../reference/progression.md#the-terror-tiers)).
- **A wave** is a Terror wave's machinery (`terrorWaves.ts`) sized to about 70 s: about two of tier 100's waves (470 monsters each), to be measured.
- **The monsters** are the map's act's own roster at the wave's monster level, as a Terror tier's are. Not every act's at once: each kind's art is held in the bank's memory budget (`stage.ts`).
- **The map** is a wide open field, as every area of a run is: the River of Flame's floor (`terrain.ts` `river-of-flame`) with its lava rocks and spires as scenery, and pools of lava on it. Nothing steps into a pool: the hero, her mercenary and the monsters go round it, and missiles fly over it. Today's obstacles (`scenery.ts` `pushOut`) are circles that push a body out of them, and a monster walks straight at the hero; a pool is larger, so monsters steer round it rather than pile against its edge. That steering is new work. No pool lies where a wave comes in or where the boss stands. The Barracks has no floor in the extraction (the Monastery's courtyard is the nearest), so it waits.
- **No experience and no gold.** Items drop very rarely. Essences drop: Larzuk's Essence, the Burning Essence of Terror, and the two new ones. Their rates are measured with the harness.

### The picks

After each wave the run pauses on three cards, as a level-up does: picked with 1-3 or a click.

- **The first pick is the item's base:** one of D2's exceptional bases. Class bases (orbs, Paladin shields, Necromancer heads, Barbarian helms, Druid pelts, claws, Amazon bows and spears) are offered only to their class (`ITEM_TYPES[itype].cls`).
- **Each pick after is one line**, at most 6, so a full run is 7 picks. A line is one of two kinds:
  - **A D2 magic affix** the base can take (its rows' itype and etype), whatever its prefix or suffix side.
  - **A line from D2's uniques:** +skills, an aura when equipped, a chance to cast, -% to enemy resistance, Cannot Be Frozen, Ignore Target's Defense, Crushing Blow, Deadly Strike, life leech, Mosaic's kept charges: whatever makes the best uniques good. A line is offered on an item type a D2 unique of that type carries it on, so a weapon's lines stay on weapons. A class's line (Mosaic's charges) is offered only to that class.
  - Only stats the game reads (`itemStats.ts` `EFFECTS`), and never two lines of the same affix group or the same stat.
- **A socket line** is a card too, for a base that takes sockets. The item has none otherwise.
- **The card shows its line, its tier and its handicap** before the pick. No handicap is hidden.

### The tiers

- **4 tiers, the card's colour:** white, blue, yellow, unique (gold). The colour is the card's only; the item is crafted orange.
- **A tier sets the line's number,** with no roll within it. A line's range is its whole group's span: lowest row's minimum to highest row's maximum (+Life 1-60). White is the minimum, unique the maximum, blue and yellow a third and two thirds of the way.
- **No two tiers give the same number** (the owner: an upgrade must never give nothing). A line with fewer than 4 numbers drops its lowest tiers: a range of 3 numbers starts at blue, a yes/no line (Cannot Be Frozen) is unique only.
- **A socket line's number** counts the base's elite (the owner: "elite"), so the item upgraded at the Forge can hold them all: the elite's most sockets at unique, stepping down a tier at a time, by the same rule:

  | Base's most | White | Blue | Yellow | Unique |
  |---|---|---|---|---|
  | 6 | 2 | 3 | 5 | 6 |
  | 4 | 1 | 2 | 3 | 4 |
  | 3 | | 1 | 2 | 3 |
  | 2 | | | 1 | 2 |

- **Which tier a card comes at** is rolled, and Magic Find raises it as D2 raises a unique's chance (`diminishedMagicFind`'s unique factor, as `essenceChance` uses it). The draft odds at 0% Magic Find: white 50%, blue 30%, yellow 15%, unique 5%.
  - **A big Magic Find almost never sees a white card**, never quite none, and sees yellow and unique cards more often (the owner).
  - **"Big" is read from the leaderboard:** each run's record carries the hero's Magic Find (`numbers.magicFind`), so the curve is set so that what the deepest tenth of Terror heroes carry gives white a few cards in a hundred.
  - Measured before they're set.

### The two currencies

- **Charged Essence of Hatred** (misc.txt `ceh`): rerolls the three cards of a pick. Draft cost: 1.
- **Festering Essence of Destruction** (misc.txt `fed`): raises one card a tier, one step at a time, up to unique. Its handicap rises with it. Draft cost: 1 a step.
- Both are D2's own items, with their names and pictures, stacking to 99 beside the other essences, and drop only in this mode. Charsi buys them as she buys the others.

### The handicaps

Each card carries one, drawn at random from the pool, not aimed at the hero's build. The rarer the card's tier, the bigger it is. They stack for the rest of the run: the same handicap twice adds up, to its ceiling. The item type's card carries none.

The draft pool, for the owner to cut and add to. Every number is a draft, measured before it's set.

| Handicap | White | Blue | Yellow | Unique | Ceiling |
|---|---|---|---|---|---|
| -% Fire Damage (Cold, Lightning, Poison, Magic and Physical each its own) | -10% | -15% | -25% | -40% | -75% |
| -Faster Cast Rate | -10 | -20 | -30 | -40 | -80 |
| -Increased Attack Speed | -10 | -20 | -30 | -40 | -80 |
| -All Resistances | -5 | -10 | -20 | -30 | -60 |
| -% Life Regeneration | -25% | -50% | -75% | -100% | -100% |
| -% Healing (potions, Replenish Life; Terror's Healing -40%) | -10% | -20% | -30% | -40% | -80% |
| -% Faster Run/Walk | -5% | -10% | -15% | -25% | -50% |
| More monsters in each wave | +10% | +20% | +30% | +50% | +150% |
| Monsters deal more damage | +5% | +10% | +20% | +30% | +100% |
| Monsters have more life | +10% | +20% | +30% | +50% | +150% |
| A Terror affix on the elites (Extra Strong, Extra Fast, Cursed, an Enchanted, Mana Burn, Spectral Hit, Stone Skin, Multiple Shots) | one | one | two | two | every one |
| More elite packs | | +25% | +50% | +75% | +150% |
| A monster aura on every unique (Might, Fanaticism, Conviction, Holy Freeze) | | | one | one | two |
| No Potions in the Belt | | | | yes | |
| Another boss at the end: Griswold, then Hephasto | | | Griswold | Griswold, then Hephasto | both |

New code: nothing lowers the hero's damage by type, Faster Cast Rate, Increased Attack Speed or regeneration today. Monster damage and life, the Terror affixes, the auras and the shut belt exist. A hero-side handicap is the run's, not the tier's, so it stands beside the owner's rule that nothing of the hero's grows or shrinks with the tier (HOR-5902): the player chose it on a card.

### Leaving and the final fight

- **Every run ends in the final fight.** After any pick the player can leave, and leaving is always through the boss. After the 7th pick, the boss comes.
- **The boss is D2's Smith**, at a Terror boss's strength for the wave reached, placed as Uber Tristram's are (`uberTristram.ts`, `statsAs: 'actBoss'`). Griswold and Hephasto join him when a handicap brought them, all at once.
- Leaving early means fewer lines and fewer handicaps, so a weaker boss fight. Going on means a better item and a harder fight.
- **Beating him keeps the item:** it goes to the inventory, else the stash.

### A death

- **Softcore:** the item is lost, and with it the essences spent in the run. The essences picked up in the run are kept.
- **Hardcore:** the hero is lost too, as any Hardcore death.

### The item

- **Crafted quality, D2's orange,** a new quality beside magic, rare, set, unique and runeword.
- **Its name** is generated from D2's rare names' word lists (`RARE_PREFIXES`, `RARE_SUFFIXES`), as D2 names a crafted item: "Doom Grip".
- **Its box** shows its base's lines, then its lines in blue, then "Socketed (n)", as D2's.
- **Charsi's Forge** takes it as any crafted item: Temper and Clean on its lines, the Hellforge, and Upgrade from exceptional to elite (6 Burning Essences of Terror), every line kept. The Forge's rules for lines hold: no temper on a yes/no line or a chance capped as D2 caps it (`NEVER_MOD`, HOR-8026's `UNTEMPERED_STATS`) ([items.md](../reference/items.md#charsis-forge)).
- **Larzuk's Essence** gives it 1 socket once crafted, only if it has none, as it works today (it refuses an item with sockets).

### Online

The service replays the run, so its items count in verified climbs (the owner: "a. server replays").

- On the online beta (`batch/next`), a run's seed comes from the server, its draws come from `simRandom`, and its batches carry the input log that `tools/replay` plays. The mode's cards, tiers, handicaps, rerolls and upgrades all draw from the run's seed, and each pick, reroll, upgrade and the leave are inputs in its log.
- The replay rebuilds the item. The service keeps its print (base, name, lines), as it keeps a forged item's (`ForgeRow`), and a later save's item must match it.
- The essences spent are taken from the server's save as the run starts, the run's own ledger records each spend, and the replay holds the two equal.
- What refuses a crafted item today, each to change: no `ItemRarity` or packed code for it (`pack.ts` `RARITY_CODES`); `baseRollProblem` refuses a unique's stat as a line; `rollMatches` re-rolls only drops; the service's `rollFault` refuses D2 stats on an item that isn't a unique and holds magic lines to `MOD_CEILINGS`.

## What it touches

- **The mode:** a new stage beside the Cow tier and the Pandemonium levels (`acts/index.ts`, `terrain.ts`), the waves (`terrorWaves.ts`), the final fight (`uberTristram.ts`'s placing), the lava pools and the monsters' steering round them, the camp's (!) and Charsi's menu.
- **The cards:** the level-up card screen with a crafting hand: the cards' draw, tiers, Magic Find's raise, reroll and upgrade.
- **The handicaps:** the run's modifiers, with the new hero-side ones.
- **Items:** the crafted quality, its lines from affixes and uniques' properties, its name, its box, its pack code, `saveCheck.ts`, the Forge's acceptance, the two essences' extraction (`tools/charm-codes.ts` `FORGE_BASES`, as `bet` is).
- **The service:** the replay of the mode's runs, the crafted item's print, its checks in `rolls.ts`.
- **Docs:** a new reference doc for the mode, items.md's crafted quality and essences, the wiki's items page.

## Open questions

1. **The handicap pool:** which to cut, which to add, and its numbers.
2. **The tier odds,** and Magic Find's curve read from the leaderboard's records.
3. **Each currency's cost, the wave step, the boss's strength and the drop rates:** measured with the balance harness before they're set (the owner: "yes").

## Not in this design

- The Barracks as a map, and a map that changes with depth (the Barracks, Tristram, the River of Flame).
- A leaderboard for the mode.
- Any other currency or crafting action.
