# Tools of the Trade's waves pay off (HOR-9023), 3 Dec 2026

The owner, 3 Dec: "yes, make waves pay off more" … "do all agreed". Built on `claude/hor-9023` (cut from `origin/claude/next-release` at 1d3cd7aca).

## The problem

A craft run has up to seven waves (`craft.ts` `CRAFT_PICKS`), a card pick after each, and after any pick the player may Face The Smith. The decided economy ([17 Nov](2026-11-17-endgame-economy.md#tools-of-the-trades-currency-hor-8111), [measured 18 Nov](2026-11-18-craft-economy.md)) paid:

- **A wave's end** (`craftRun.ts` `WAVE_DROPS`): a Festering Essence of Destruction at the wave's number × 2.5%, a Charged Essence of Hatred at × 3%, Larzuk's Essence at 3%. All seven waves: 0.7 Festering, 0.84 Charged, 0.21 Larzuk's.
- **The Smith** (`SMITH_DROPS`): a Festering always, a Charged and Larzuk's 1 in 4, however many waves came before him.

So the sure Festering was most of a run's pay, and it came as fast as a player reached the fight. Pick once, Face The Smith: about 1.03 Festering in about a minute, where the full run paid 1.7 in about 9.5. About 60 an hour against 11. The best play skipped the mode's waves.

## The change

Raising the waves' drops alone can't beat the rush without flooding the economy: the rush keeps its sure Festering a minute whatever the waves pay. So, the lead's build of the owner's call:

1. **Waves pay more** (`WAVE_DROPS`): the Festering and the Charged each at the wave's number × 4% (the seventh's 28%). Larzuk's unchanged at 3%.
2. **The smiths pay by the waves played** (`smithDropChance`): every smith's chance (The Smith's, Griswold's and Hephasto's) times the waves whose end came before the final fight, over seven (`CraftWorld.ended`, counted in `craftWaveLoot`; a wave that ends on its 150-second clock counts). After all seven, The Smith's Festering is sure, as before; after one, 1 in 7.

## The numbers

Expected essences a run, by the waves played before the fight (The Smith alone, won):

| Waves played | Festering, before → after | Charged, before → after | Larzuk's, before → after |
| --: | --- | --- | --- |
| 1 | 1.03 → 0.18 | 0.28 → 0.08 | 0.28 → 0.07 |
| 2 | 1.08 → 0.41 | 0.34 → 0.19 | 0.31 → 0.13 |
| 4 | 1.25 → 0.97 | 0.55 → 0.54 | 0.37 → 0.26 |
| 7 | 1.70 → 2.12 | 1.09 → 1.37 | 0.46 → 0.46 |

The math: waves 1 to n pay `perWave` × (1 + … + n) = `perWave` × n(n+1)/2, and The Smith his chance × n/7. Seven waves: 0.04 × 28 = 1.12, plus 1 Festering and 0.25 Charged. One wave: 0.04 + 1/7 ≈ 0.18 Festering.

**An hour:** a full run at about 9.5 minutes pays 2.12 × 60 / 9.5 ≈ 13.4 Festering an hour; a one-minute rush 0.18 × 60 ≈ 11. Before: 10.7 against about 61. The full run now wins, and a player who stops midway (four waves, about 5 minutes) gets about 11.6.

**What a full run's player gets:** about a quarter more Festering (2.12 against 1.7) and Charged (1.37 against 1.09) a run, Larzuk's the same. A player who plays the waves should need fewer runs to an item than the 18 Nov record's; not re-measured here.

**The server's bound is unchanged** (`online/itemCheck.ts` `essencesMost`, `craftDropsMost`): still one essence a wave's end and one a smith at most, 10 Festering, 10 Charged and 8 Larzuk's a run.

## Measured

`node tools/harness/depth.ts --craft --tiers 101 --seeds 3 --builds bowazon,trapsin,whirlwind,fury,bone,hammerdin,meteor --workers 2 --power 2` on the branch, in Node (no browser), 3 Dec: one build a class, 3 seeds each, 21 runs at the unlock's strength. The bot takes the best card each pick and plays all seven waves, then the smiths; it never rerolls or raises, so a run's essences are what it found. Read from each run's `record.craft` (`Game.ts` `craftNote`). The depth report itself marks every craft run errored, "no tier" (`tools/harness/depthRows.ts` finds no tier in a craft run's record); the runs played to their end and their logs are whole.

- **Shapes:** 20 of 21 won; the lost one (a Sorceress, seed 2) died in the seventh wave with 6 ended and no smith. Griswold came in 9 runs, Hephasto in 7 (the bot's handicap picks). Every wave ran its 150-second clock: a won run took about 1,250 seconds of play (1,194-1,271), the fight about 200 (143-220).
- **Essences a run, measured (after):** Festering **2.62** (1-5), Charged **2.05** (0-4), Larzuk's **0.67** (0-2).
- **Expected on the same 21 shapes** (the waves ended, the smiths that came, won or lost; the drop tables, no dice): Festering 2.41 before → **2.82** after, Charged 1.83 → **2.11**, Larzuk's 0.45 → 0.45. The measured counts sit within the dice of the after column (Larzuk's 0.67 against 0.45 is 14 drops in 21 runs where 9.5 were expected). More than the table above because Griswold and Hephasto, each a sure Festering and Charged after seven waves, came in 9 of the 21 runs.
- **The bot's own clock:** at its 21 minutes a full run, 2.62 Festering is about 7.5 an hour. A rush on its clock is the first wave's 150 seconds and a fight at tier 100 (about 150-200 s): about 5-6 minutes, so about 2 Festering an hour after (0.18 a rush), about 11 before (1.03). On the bot's clock as on a player's, the full run wins after and lost before.

## Not measured

- **The rush itself:** the depth bot plays all seven waves; the one-wave numbers above are the drop tables' expectation (and `tests/craftDrops.test.ts`, 20,000 Smith falls after one wave: his Festering 1 in 7), not played runs.
- **The runs to an item** (`tools/balance/craft-economy.ts`, now paying the smiths by the waves played): not re-run here; it needs the extraction's item tables and the 18 Nov method's three strengths.
- **The Charged against the Festering:** a wave's end now drops the two alike (the owner's 18 Nov call had the Charged ahead, × 3% against × 2.5%, so a player who spends as he goes could reroll). The Charged still rises more per run than before (1.12 from the waves against 0.84), and a reroll costs one where a raise costs up to three.
