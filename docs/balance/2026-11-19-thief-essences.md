# The treasure thief's Burning Essences (HOR-8313), 19 Nov 2026

The owner, 19 Nov, picked a players' #suggestion (+32/-0) for the endgame release: Treasure Goblins should drop a good amount of essence. This record sets how many the thief pays and measures what it does to the endgame economy's hours ([the economy](2026-11-17-endgame-economy.md), [the measure in The Siege](2026-11-18-endgame-measured.md)).

## The call

- **Which essence: the Burning Essence of Terror alone.** It's the one players spend at Charsi's Forge, and the one the suggestion means. The Charged and Festering Essences stay Tools of the Trade's own: its design keeps its currency earned in its run. Larzuk's Essence stays the Pit's boss's and Tools of the Trade's.
- **How many: what a tier's boss always drops at the tier he's caught in** (`items.ts` `bossEssences`, now `thiefEssences`): 1 below tier 50, one more every 50 tiers (2 at T50, 7 at T300, 21 at T1,000), one stack, at most a stack's 99. Without the Pit boss's extras: no Act III/IV one, no stray from T100, no Magic Find chance. Outside the tiers (a Normal, Nightmare or Hell run) one.
- **Why by the tier:** he runs in The Siege, whose tier climbs with the clock. A flat count would be nothing at T500 and too much at T5. By the boss's own count, a catch is worth a Pit clear's base at the same depth: a jackpot that grows as the run does, which is what "a decent amount" asks.
- **D2 first, the genre second:** D2 has no treasure carrier (the owner chose to add one, HOR-2552); Diablo III's goblins drop crafting materials and currency beside their gold, so a currency drop is the genre's own.

## How it was measured

- **The heroes:** each class's deepest live hero off the public board, the economy's three classes (`live-heroes.ts --pick --deep 1 --steps 1 --api`, 19 Nov): the Barbarian (best T1369), the Necromancer (T380) and the Sorceress (T611), as worn (the "strong" kit). No player is named.
- **The runs:** `tools/harness/siege-pay.ts --siege --pick farm --kits . --seeds 2`: The Siege from Terror 1, a farming player's doors (the thief's when one holds him, else a key holder's act), her own Resurrects, in Node. The same 6 runs on endgame/next 73ac8b352 (before) and on this branch (after). Pay counted to the economy's overrun, an hour as that plus a minute between runs.
- **The essences:** the driver's own tally of each stack dropped (`essences`). The report read a stack's count off its price over the cheapest stack's, which reads one stack as one; it now reads the count the record carries (`driver.ts` loot rows).

## What it pays

| Class | Seed | Pay counted | Thieves met (caught) | Their tiers | Burning Essences | An hour |
| --- | --: | --: | --: | --- | --: | --: |
| Barbarian | 1 | 13:28 | 0 | | 0 | 0 |
| Barbarian | 2 | 19:28 | 1 (1) | T50-99 | 2 | 5.9 |
| Necromancer | 1 | 15:40 | 0 | | 0 | 0 |
| Necromancer | 2 | 14:40 | 2 (2) | T50-99, T250-299 | 8 | 30.6 |
| Sorceress | 1 | 23:11 | 0 | | 0 | 0 |
| Sorceress | 2 | 24:11 | 2 (2) | T1-49, T400-449 | 10 | 23.8 |

Before: the same thieves caught, 0 essences. Every other number the same: 5 of the 6 runs played tick for tick alike; the Barbarian's second parted after his catch (the bot walked to the stack) and ended at T946 against T1173, its pay to the overrun the same.

Each hero over her two runs, against an hour of the Pit for the same hero (her best tier's essences an hour, [the 18 Nov measure](2026-11-18-endgame-measured.md#the-pit-the-decided-chest)):

| Class | Thieves' essences an hour in The Siege | The Pit's essences an hour | Share |
| --- | --: | --: | --: |
| Barbarian | 3.4 | 91 (T100) | 4% |
| Necromancer | 14.8 | 88 (T100) | 17% |
| Sorceress | 12.1 | 129 (T500) | 9% |

- **A catch pays 1-9 here, 4 on average**, a Pit clear's base at the tier he came at. 5 thieves in 38 acts (the 25% door's), all caught.
- **An hour of The Siege pays about a tenth of the Pit's essences** for a player who takes every thief door, 4-17% by hero. The Pit stays their source: a strong kit's 320 essences take about 3 hours of the push and 20-95 of thief doors.
- **Luck spreads it:** a run with no thief pays none; a run with two deep ones (the Necromancer's second) paid a third of a Pit hour's rate. Deeper heroes meet him deeper: a thief at T1,000 pays 21.
- **The rest of the game:** a Normal, Nightmare or Hell thief comes about one run in ten and pays one, a first taste of the Forge before Terror. No damage, monster or drop chance moved, so no pacing arm was run.

## Online

The drop is the simulation's: one stack laid after his item rolls, from no draw of the run's generator (its id from the ids' own stream). A Normal run with a thief for sure (`?thief=60&power=10`, the bot chasing him as `matrix.ts --thief chase` does) caught him, his 4 items and 1 Burning Essence fell, and its replay from the log alone held every checksum. The batches' guard holds a run's essences to its thieves before any replay (`itemCheck.ts` `essencesMost`): a run of The Siege one thief's an act begun at the deepest tier its clock can have reached, a ticket outside Terror one a difficulty (three). `online/test/siege.test.ts` and `refusedItems.test.ts` keep an honest drop and refuse an inflated one.
