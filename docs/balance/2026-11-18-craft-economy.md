# Tools of the Trade's decided economy, in play (HOR-8111), 18 Nov 2026

The lead, before the endgame ships: align the mode's costs and drops with [the endgame economy](2026-11-17-endgame-economy.md#tools-of-the-trades-currency-hor-8111), decided 17 Nov, and measure them. Built on `claude/hor-8111-craft-economy` (base `origin/endgame/next` at 156409e9):

- **Costs:** a raise 1, 2 and 3 Festering Essences of Destruction (white to blue, blue to yellow, yellow to unique); a reroll 1 Charged Essence of Hatred. Before: 1 a raise.
- **Drops:** a wave's end a Festering at its number × 2.5%, a Charged at × 1.5%, Larzuk's Essence at 3%; The Smith a Festering always, a Charged and Larzuk's 1 in 4; Griswold and Hephasto one of each of the two. No kill drops an essence, and Magic Find raises none. Before: every kill, the Charged 1 in 1,600, the Festering 1 in 2,000 and Larzuk's 1 in 24,000, an elite's 5 times, raised by Magic Find.

## How

- `node tools/harness/depth.ts --craft --tiers 101 --seeds 3 --builds bowazon,trapsin,whirlwind,fury,bone,hammerdin,meteor --workers 3 --power N`, in Node, on the base and on the branch, each in a fresh folder: one build a class, 3 seeds each (21 runs a strength), at the three strengths of [the first record](2026-11-17-tools-of-the-trade.md#how): below the unlock (`--power 1`), at the unlock (2) and strong (6). The bot takes the best card each pick, all seven waves, then the smiths; it never rerolls or raises, so a run's essences are what it found.
- **Runs to an item:** `tools/balance/craft-economy.ts` (through `tests/craftEconomyRun.test.ts`) plays a player's crafts on the game's own deal (`craft.ts` `dealCards`), run after run, each run's essences drawn from these 21 and banked as it ends. The player wants a third of the base's lines, takes the best wanted card, rerolls when none is wanted (while a Charged is banked, else the run is spoiled), and raises the card toward the goal (unique while one is still needed, else yellow). **Good:** every line wanted, 2 unique and the rest yellow or better. **Perfect:** 6 unique. A player who hasn't made it in 300 runs counts 300. The tier odds at 0% and 400% Magic Find are `craft.ts` `tierOdds`.
- **Two players.** The **saver** (200 a cell) spends in a run only while the bank could finish it: a Charged for every third pick left, and 3 Festering for each unique line still needed. The **greedy** player (400 a cell) spends as it goes, so a run spoiled late has spent for nothing.
- **The base's** costs are the flat 1; the branch's the decided. Deaths are the depth runs' own (a lost run pays no smith's drop on the branch); every run here reaches its pick.

## Essences a run

| Strength | Kills a run | Won | Charged, before → after | Festering, before → after | Larzuk's, before → after |
| --- | --: | --: | --- | --- | --- |
| below the unlock | 1,540 → 1,480 | 17 → 19 of 21 | 2.19 (0-6) → 0.95 (0-4) | 1.76 (0-6) → 1.81 (0-4) | 0.29 → 0.52 |
| the unlock | 2,560 → 2,410 | 18 → 18 | 4.05 (0-11) → 0.62 (0-3) | 3.24 (0-8) → 1.62 (0-4) | 0.29 → 0.43 |
| strong | 4,260 → 4,460 | 17 → 16 | 6.10 (0-23) → 0.86 (0-3) | 4.43 (0-10) → 1.33 (0-4) | 0.38 → 0.57 |

- **The branch pays the decided run, whatever the kills:** about 1.7 Festering and 0.67 Charged on a win (more with Griswold or Hephasto), as the economy wrote. The Barbarian's 130-kill run found as much as the Sorceress's 3,600. Before, the per-kill rolls paid a strong hero 2.5 times an unlocker's Festering and 3 times his Charged.
- **Larzuk's Essence** rises from about 0.3 to about 0.5 a run (the economy's 0.46): about 3 an hour at 9.5 minutes a run.
- A strong hero's lost runs (5 of 21) pay no smith's Festering, so his mean is the lowest.

## Runs to an item

Median / mean / 90th percentile runs, before (flat costs, per-kill drops) and after (decided):

| Strength | Goal | MF | Saver, before | Saver, after | Greedy, before | Greedy, after |
| --- | --- | --: | --- | --- | --- | --- |
| below the unlock | good | 0% | 6 / 6.5 / 12 | 10 / 12.5 / 25 | 7 / 9.1 / 19 | 17 / 23.8 / 49 |
| | good | 400% | 4 / 4.2 / 7 | 6 / 7.4 / 15 | 4 / 4.4 / 8 | 6 / 7.4 / 16 |
| | perfect | 0% | 9 / 9.7 / 14 | 14 / 16.1 / 26 | 18 / 26.0 / 59 | 168 / 167 / 300 |
| | perfect | 400% | 8 / 8.1 / 12 | 12 / 13.0 / 21 | 7 / 8.2 / 16 | 36 / 51.5 / 116 |
| the unlock | good | 0% | 3 / 3.9 / 6 | 12 / 15.3 / 32 | 4 / 4.5 / 8 | 21 / 32.9 / 73 |
| | good | 400% | 3 / 3.0 / 5 | 7 / 9.0 / 19 | 3 / 3.1 / 5 | 8 / 10.6 / 23 |
| | perfect | 0% | 6 / 6.0 / 9 | 19 / 21.9 / 39 | 7 / 9.7 / 20 | 207 / 194 / 300 |
| | perfect | 400% | 5 / 5.6 / 8 | 13 / 15.0 / 24 | 3 / 4.3 / 8 | 49 / 69.7 / 150 |
| strong | good | 0% | 3 / 3.2 / 5 | 13 / 15.8 / 31 | 3 / 3.4 / 6 | 22 / 28.7 / 62 |
| | good | 400% | 2 / 2.7 / 4 | 7 / 8.0 / 15 | 2 / 2.6 / 4 | 7 / 9.0 / 18 |
| | perfect | 0% | 5 / 5.0 / 7 | 19 / 21.6 / 39 | 5 / 6.0 / 11 | 199 / 188 / 300 |
| | perfect | 400% | 4 / 4.5 / 6 | 14 / 15.2 / 24 | 3 / 3.4 / 6 | 56 / 71.9 / 152 |

The decided drops rolled over the unlock's 21 run shapes (rather than its measured essences, which ran a little short of the decided means by chance: 0.62 Charged against 0.84) give the saver good 12 / 5 runs and perfect 15 / 11 at 0% / 400% (medians).

## What it says

- **Before, the craft was far too cheap for the strong:** a perfect item in 5-6 runs (under an hour) for a hero at the unlock or stronger, where the economy asks an evening. The per-kill drops paid the strong most.
- **After, a player who saves gets the economy's numbers:** a good item in 10-13 runs at 0% Magic Find and 6-7 at 400% (the economy's 10 and 5), a perfect one in 14-19 and 12-14 (its 16 and 10). At 9.5 minutes a run: a good item 1-2 hours, a perfect one 2-3, the evening asked. Every strength alike, as the drops no longer follow kills.
- **A player who spends as he goes pays for it:** a perfect item 36-56 runs at 400% and 170-200 (many never) at 0%. The Charged Essence binds, not the Festering. A third of the lines wanted leaves no wanted card on about 30% of the picks, about 1.8 rerolls a run, against the 0.6-0.95 a run pays. Essences raised into a run that a missing reroll spoils later are lost with it. The economy read the Charged as 2.5 times what a craft spends; that holds for one finished craft, not for the runs a player spoils on the way.
- **Not changed here:** these are the owner's decided numbers, as the ticket asks, and they hold for the careful player. If the casual, greedy player should get there too, the knob is the Charged's rate (the wave's × 1.5%, or the Smith's 1 in 4). For the lead and the owner.
- **Odd but real:** the saver reaches a perfect item at 0% about as fast as a good one, as a perfect goal makes him bank until he can pay for six unique lines, where a good goal lets him spend on yellow early.

## Not measured

- The depth kits at a damage factor stand for real heroes, as in the first record. The drops no longer move with kills, so only deaths (lost smiths' drops) depend on the hero.
- The handicaps' cost: a perfect item's six unique handicaps make its Smith the hardest fight of the three modes. The bot takes the best tier each pick, so these runs carried top handicaps already; the deaths above are theirs.
- One player model; a player who wants more of the lines, or leaves a spoiled run early, spends fewer runs.

## The Charged doubled (the owner's call, 18 Nov evening)

The owner, on the finding above ("let's try it that way"): the Charged Essence's wave drop doubles, from its number × 1.5% to × 3% (the seventh wave's 21%); the Festering unchanged. Built on `claude/endgame-fixes-craft-5j05t8` (base `origin/endgame/next` at 6fe43074d, `craftRun.ts` `WAVE_DROPS`). A full run of seven waves now pays about 1.09 Charged (0.84 from the waves and the Smith's 1 in 4), 0.67 before.

### How

- `node tools/harness/depth.ts --craft --tiers 101 --seeds 3 --builds bowazon,trapsin,whirlwind,fury,bone,hammerdin,meteor --workers 3 --power N` at 1, 2 and 6 on the branch (42f1073f), in fresh folders, on the cloud VM in Node: the run shapes (waves ended, smiths that came, won or lost) and each run's essences.
- `tools/balance/craft-economy.ts` (through `tests/craftEconomyRun.test.ts`, `--silent=false` to print its table) on those 63 runs, the saver at 200 players a cell and the greedy player (the spender) at 400, the decided costs, each run's essences rolled on the decided drops over its shape (`CRAFT_DROPS=decided`): **before** in a worktree of the commit before the change (× 1.5%), **after** on the branch (× 3%), the same shapes and the same stream. The measured essences of the branch's runs (`CRAFT_DROPS=measured`) agree with the decided roll (below).
- **Which essence binds:** the same players with the Charged unlimited, then the Festering unlimited (`craft-economy.ts`'s `runsToGoal` and `decidedRun`, the unlock's shapes, 300 players a cell; a scratch run, not kept).

### Essences a run

| Strength | Won | Kills a run | Charged, measured | Festering, measured | Larzuk's, measured | Charged, decided roll before → after |
| --- | --: | --: | --- | --- | --: | --- |
| below the unlock | 16 of 21 | 1,550 | 1.67 (0-5) | 1.90 (0-5) | 0.33 | 1.16 → 1.55 |
| the unlock | 16 of 21 | 2,440 | 1.57 (0-4) | 1.81 (0-4) | 0.33 | 1.09 → 1.47 |
| strong | 16 of 21 | 4,450 | 1.33 (0-4) | 2.05 (0-5) | 0.57 | 1.24 → 1.61 |

Griswold or Hephasto came in 7-9 of each 21 runs, and each drops a Charged and a Festering: that's why a run pays more than the 1.09 Charged and 1.7 Festering of a lone Smith's. The Festering's decided roll is 1.92-2.05, unchanged.

### Runs to an item

Median / mean / 90th percentile runs, before (× 1.5%) and after (× 3%), on the same shapes:

| Strength | Goal | MF | Saver, before | Saver, after | Spender, before | Spender, after |
| --- | --- | --: | --- | --- | --- | --- |
| below the unlock | good | 0% | 9 / 11.3 / 20 | 9 / 11.2 / 22 | 14 / 18.7 / 40 | 12 / 16.9 / 37 |
| | good | 400% | 5 / 6.5 / 13 | 5 / 5.5 / 10 | 6 / 7.1 / 14 | 5 / 6.0 / 11 |
| | perfect | 0% | 13 / 14.4 / 24 | 13 / 13.8 / 23 | 113 / 135 / 300 | 105 / 130 / 300 |
| | perfect | 400% | 10 / 10.4 / 15 | 10 / 9.9 / 14 | 30 / 40.7 / 86 | 27 / 35.8 / 78 |
| the unlock | good | 0% | 9 / 11.7 / 23 | 8 / 10.2 / 20 | 16 / 22.2 / 49 | 14 / 18.3 / 39 |
| | good | 400% | 6 / 6.5 / 12 | 5 / 5.4 / 10 | 6 / 7.7 / 14 | 5 / 6.2 / 12 |
| | perfect | 0% | 13 / 15.2 / 28 | 12 / 14.1 / 24 | 109 / 135 / 300 | 108 / 133 / 300 |
| | perfect | 400% | 10 / 10.7 / 15 | 9 / 10.3 / 15 | 28 / 38.9 / 83 | 27 / 36.8 / 80 |
| strong | good | 0% | 9 / 10.5 / 19 | 8 / 10.5 / 24 | 14 / 18.7 / 39 | 13 / 16.7 / 37 |
| | good | 400% | 5 / 6.5 / 12 | 4 / 5.5 / 11 | 5 / 6.4 / 13 | 5 / 5.9 / 11 |
| | perfect | 0% | 12 / 13.7 / 24 | 13 / 13.9 / 22 | 98 / 128 / 300 | 95 / 125 / 300 |
| | perfect | 400% | 10 / 11.2 / 19 | 9 / 10.0 / 16 | 26 / 36.4 / 85 | 26 / 33.0 / 71 |

The branch's measured essences (each run's own) give the same within the noise: the spender's good item 12-13 / 5 runs, perfect 104-144 / 25-28; the saver's good 9 / 5, perfect 11-13 / 10.

**Which essence binds** (the unlock's shapes, after; median / mean):

| Player | Goal | MF | As built | Charged unlimited | Festering unlimited |
| --- | --- | --: | --- | --- | --- |
| spender | good | 0% | 14 / 17.4 | 10 / 13.6 | 3 / 4.1 |
| | good | 400% | 5 / 6.5 | 3 / 3.6 | 4 / 4.1 |
| | perfect | 0% | 92 / 126 | 90 / 123 | 3 / 4.2 |
| | perfect | 400% | 29 / 39.3 | 27 / 36.7 | 3 / 4.0 |
| saver | good | 0% | 8 / 10.5 | 7 / 9.0 | 4 / 5.0 |
| | perfect | 0% | 12 / 13.8 | 12 / 13.2 | 4 / 4.6 |

### What it says

- **The doubling helps the spender's good item a little and its perfect one hardly at all:** a good item from 14-16 to 12-14 runs at 0% Magic Find (means 19-22 to 17-18) and from 5-6 to 5 at 400%; a perfect item 98-113 to 95-108 runs at 0% and 26-30 to 26-27 at 400%. The saver moves by a run or less: the economy's numbers hold for him as before (a good item in 8-9 runs at 0% and 4-5 at 400%, a perfect one in 12-13 and 9-10).
- **The Festering binds the perfect item, not the Charged.** With the Charged unlimited, the spender's perfect item still takes 90 runs at 0% and 27 at 400%; with the Festering unlimited, 3. A perfect item asks 36 Festering (6 lines × 1+2+3 from white), and the spender raises cards into runs that a later pick spoils (no unique offered in time, or a line he doesn't want), losing them. The Charged binds only his good item, and there the doubling took about a third of what unlimited rerolls would give (at the unlock, 0%: 16 runs before, 14 after, 10 with the Charged unlimited).
- **This corrects the finding above.** "The Charged binds, not the Festering" read the spender's runs from measured drops that ran short of the decided means by chance (0.62 Charged a run where the decided roll pays 0.84 on those shapes): on the decided roll the spender's perfect item takes about 110 runs at 0%, not 170-200, and unlimited Charged doesn't bring it down.
- **For the owner:** the doubling stands as asked, and it does what it was for on the good item. If the spender should reach a perfect item in an evening too, the knob is the Festering lost to spoiled runs, not the Charged: a refund of a spoiled run's raises, or the Festering's own rate. Nothing else changed here.
