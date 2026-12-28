# Charsi's endless gold sink: ranks past the maximum, and Imbue (HOR-380)

2026-10-16. Charsi's wares (`POWER_UPS`, `src/game/meta.ts`) stopped at their `maxRank` (2-10, 115,000 gold in all).
After that a player had nothing to spend gold on but her stock and her gamble. Now there are two sinks that never run
out:

1. **Ranks past the maximum.** Once a ware's last rank is bought, the next rank past it is for sale, then another, with
   no end. Each is worth less and costs more. Her box writes the rank "10 + 7", and the tile says "+ 7".
2. **D2's Imbue** (Charsi's reward for Tools of the Trade). She shows the hero a white base. For gold, she makes it a
   rare of the class's item level. D2 gives it once; here it can be bought again and again, at a price that rises each
   time.

## Which wares

The four attributes, Gold Find, Magic Find, Damage Reduced and Replenish Life go on past their maximum. Their effects
take fractions: +0.35% physical damage or +0.12% crit chance is a real number. Reroll, Skip, Banish and Resurrect stop
at their maximum. A fifth of a reroll is no thing, and a fifth of a Resurrect would soften death, which the user turned
down.

The ranks past the maximum go on the hero (`applyPowerUps`) and not on a run's starting attribute points
(`applyRunPowerUps`). A saved run's points are checked as whole ranks of 5 up to 50 (`resume.ts`). They are kept apart
from `ranks` (`Save.extraRanks`), so the harness's carried kits (`carryOver.ts`) and everything else that reads whole
ranks reads them as before.

## The curve

- **Worth.** The kth rank past the maximum is worth `0.2 / √k` of a normal rank (`extraRankWorth`). The first is a
  fifth of a rank, the tenth 6%, the hundredth 2%. Together, 10 are worth 1.0 rank, 20 1.5, 50 2.6, 100 3.7 and
  1,000 12.4. This never stops growing, but slowly.
- **Price.** The kth costs the last normal rank's price times `(1 + k/4)²` (`extraRankCost`). The first costs 1.56
  times the last rank, the 4th 4 times, the 12th 16 times, the 40th 121 times. For a 3,160-gold last rank (each
  attribute, Gold Find):

  | Rank past the max | 1 | 5 | 10 | 20 | 50 | 100 |
  |---|---|---|---|---|---|---|
  | Price | 4,940 | 16,000 | 38,710 | 113,760 | 575,910 | 2,136,160 |
  | Worth (of a rank) | 0.20 | 0.089 | 0.063 | 0.045 | 0.028 | 0.020 |

  The first ten cost 195,000 and the first twenty 962,000. Gold per rank of power grows about as k^2.5: the 20th costs
  over 100 times what the first does per rank of power.
- **What 100 cost.** Spread evenly over the eight wares (12-13 each), 2.5 million gold. Placed where they help most,
  6.9 million. A full Hell run banks about 39,000 (Normal's 6,500 per clear, three times Hell's piles, doubled by
  Gold Find), so 100 ranks are 65-175 Hell clears. That is a sink that lasts.
- **Cap.** At most 999 past the maximum per ware (`MAX_EXTRA_RANKS`): the thousandth would cost some 200 million.
  A save that says more wasn't written by the game.

## 100 extra ranks against a difficulty's step

The step between two difficulties in Charsi's ranks is what a class carries into Hell over what it carries into
Nightmare: `CARRY.hell.ranks` over `CARRY.nightmare.ranks` (`carryOver.ts`, the harness's `--carry`). That is 4 more
ranks of each attribute and Gold Find, 5 of Magic Find, 2 of Damage Reduced, 1 of Replenish Life and 1 of Resurrect.

`tests/endlessRanks.test.ts` measures power on a fresh level-1 hero of each class after `applyPowerUps`. Power is
damage times life over damage taken. Damage is the better of physical damage (Strength, Dexterity's Attack Damage and
crit) and the spells' (Energy). Life adds a minute of Replenish Life. To keep the step small, the measure leaves out
the step's Resurrect. Then it puts 100 extra ranks, one at a time, wherever each adds the most power (greedy, the worst
case):

| Class | The step (Nightmare kit to Hell kit) | 100 extra ranks on the Hell kit, placed greedily |
|---|---|---|
| Amazon | 1.94× | 1.36× |
| Assassin | 1.94× | 1.36× |
| Barbarian | 1.98× | 1.35× |
| Druid | 1.85× | 1.36× |
| Necromancer | 1.88× | 1.37× |
| Paladin | 1.92× | 1.35× |
| Sorceress | 1.89× | 1.38× |

In log space, 100 extra ranks are about half a step (0.44-0.51 of it), and the test holds it under 0.55. Spread evenly, they
are less. The step is only Charsi's part of a difficulty. Hell's monsters also have 1.3-1.4 times Nightmare's life and
hit harder (`difficulty.ts` `TAKEN`), and the gear changes. So 100 extra ranks, millions of gold, are a nudge and not a
tier.

## Imbue

- **The base.** A white base of the class's own kinds (as the gamble picks them), never jewellery: D2 has no white
  rings or amulets. Its item level is the class's gamble level (`gambleLevel`, the item level of the furthest it has
  fought). It is rolled when first shown and kept (`Save.imbueByClass`) until it is imbued or the class runs again. A
  save code doesn't carry it, as it doesn't carry her stock.
- **The result.** A rare of that base at that item level, its affixes a drop's (`items.ts` `imbue`). It goes into the
  hero's inventory, and she shows another base. Without the gold or the room, nothing changes.
- **The price.** `3 gambles on the base × (Imbues so far + 1)^1.5` (`imbueCost`), where a gamble's price is
  `gamblePrice`: the base's cost raised with the class's level. The first Imbue costs as much as 3 gambles, while a
  gamble comes out rare 1 time in 10, so the first Imbues are good value. The 2nd costs 2.8 times the first, the 5th
  11.2 times, the 10th 31.6 times. The count (`Save.imbues`) is the save's, shared by every hero, like her ranks. At
  Hell's level a first Imbue is about 5,500 gold and the 3rd about 28,000 (seen in the browser: 28,370).

## Saves

`extraRanks` and `imbues` are kept in the save and carried by save codes. They are read strictly
(`readEndless`): an extra-rank count must be a whole number from 1 to 999, for a ware that has extra ranks and is at
its maximum. The Imbue count must be a whole number from 1 to 100,000. Anything else is dropped. Her bases to imbue
(stored saves only) must be white bases `readItem` accepts, not jewellery, of a known class. A save with no extra ranks
plays exactly as before, so the harness's carried kits and `balance:quick` are unchanged.
