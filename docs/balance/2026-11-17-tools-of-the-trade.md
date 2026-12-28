# Tools of the Trade: the wave step, The Smith and the essences (17 Nov)

HOR-8111 ([the design](../design/2026-11-16-tools-of-the-trade.md), [the mode](../reference/tools-of-the-trade.md)): what the design leaves to the harness, measured on `claude/endgame-craft` before it was set: the wave step, The Smith's strength, and the drop rates of the mode's two essences (and Larzuk's Essence, which the three modes' plan gives this mode).

## How

- `node tools/harness/depth.ts --craft --tiers 101 --seeds 1 --builds bowazon,trapsin,whirlwind,fury,bone,hammerdin,meteor --workers 3` (one build a class), in Node, seeded and pinned: each class's fixed Terror hero dressed in the depth test's one kit at level 99, with 99 Resurrects so a death is counted and the run goes on, her best tier 100, started from Charsi's menu, the best card taken every pick (`__craftAuto`), all seven waves then The Smith. Each run's `record.craft` logs its waves, the smiths' coming and the end.
- **Three strengths.** The depth heroes alone (`--power 1`) are below the unlock: none clears a T100 tier in its 10 minutes (99-371 kills a minute). `--power 2` (monsters take twice the damage) stands for a hero at the unlock: the Bone Necromancer and the Meteor Sorceress clear T100 at 9:09 and 9:29 with one or two deaths, the rest don't. `--power 6` stands for a strong one.
- **The act matters.** The depth test's T100 runs play Acts I, III and V by seed; the craft plays Act IV, whose tier balance is 0.89 life and 0.97 damage against Act I's 0.45 and 0.30 (`terrorBalance.ts` `TIER_PLAYED`). Its monsters at wave 1 carry about 4 times the Act I run's life a monster and hit 4.5 times as hard: a T100 Act IV tier, as the design asks ("Terror 100's strength", the map's act's own roster).
- **A first build gave the River of Flame's Lava 1 roster alone** (Urdars, Pit Lords): five times a T100 tier's monster life, and every wave waited on its last Pit Lord unique. Two changes before these numbers: the stage plays Act IV's own roster a phase a wave (`craftClock`), and a wave moves on as a tier's first eight do (40% left, or `CRAFT_WAVE_MOST` 150 s in), never waiting on a straggler.

## The wave step

The seventh wave plays at 100 + 6 × the step. First deaths by wave, and the runs lost (all 99 Resurrects spent), one run a class:

| Step (7th wave) | Strength | Won | First death, by build's wave (median) | Deaths a run (median) |
|---|---|---|---|---|
| 25 (T250) | unlock (power 2) | 6 of 7 | wave 2 (1-3) | 23 |
| 25 (T250) | strong (power 6) | 6 of 7 | wave 1-4; the two strong builds 3 and 4 | 51 |
| 15 (T190) | unlock (power 2) | 5 of 7 | wave 1-3 (2) | 63 |
| 40 (T340) | unlock (power 2) | 4 of 7 | wave 1-4 (2) | 37 |
| 25 (T250) | below the unlock (power 1) | 6 of 7 | — | 23 |

- **Wave length:** a wave of 940 at the unlock's strength takes its 150 s cap (280-650 kills a minute in Act IV); the strong builds clear the T100 wave in 66-94 s (the design's "about 70 s") and later ones in 51-150 s.
- **One seed a build doesn't part 15 from 25:** at 15 the Meteor Sorceress lost her run in its sixth wave, where at 25 she won it; the bot's scatter between runs is wider than the step's ten tiers. 40 against 25 parts (4 of 7 won, against 6).
- **Set: 25** (`craftRun.ts` `WAVE_STEP`). At 25 a hero at the unlock first dies about the second or third wave (T125-150) and a strong one about the third or fourth (T150-175), where the Pit's record puts a mid hero's wall (T150-200, [the record](2026-11-17-terror-d2a-bosses.md)): leaving early, with three or four lines, is the unlocker's choice, all seven the strong hero's. At 40 the waves past the fourth kill the unlocker outright (3 of 7 lost); at 25 one build (the Fury Druid, which dies in every arm) did. The handicaps come on top: each pick's +% life, damage or monsters raises every wave after it.

## The Smith

- **His fight** (`SMITH_LIFE` 1, a T250 act boss's numbers sized as Act IV's, with Griswold in these runs, and a tier boss's doom): the strong Meteor Sorceress fells them in 59 s; every other run takes 172-220 s, the doom's grace and ebb ending it ([runs.md](../reference/runs.md)). No build was stuck on him.
- **Set: 1.** A strong hero's fight of about a minute, a weaker one's bounded by the doom, as a tier boss's. His life is the knob if the owner wants him harder for the strong.

## The essences

Found a run (seven waves and the fight; Larzuk's at the old rate of 1 in 6,000 kills):

| Strength | Kills a run | Charged Essence of Hatred | Festering Essence of Destruction | Larzuk's Essence |
|---|---|---|---|---|
| below the unlock | 59-1,365 | 0-4 | 0-7 | 0-1 |
| unlock | 270-5,449 | 0-5 | 0-6 | 0-5 |
| strong | 773-8,496 | 1-11 | 1-10 | 1-6 |

- **Set: the Charged Essence of Hatred 1 in 1,600 kills, the Festering Essence of Destruction 1 in 2,000**, an elite's five times, raised by Magic Find as Larzuk's Essence is (`CRAFT_DROPS`): 2-5 of each a run at the unlock, about 10 for a strong hero, so a run pays its own rerolls and raises, the mode's currency earned in the mode (the owner, 16 Nov).
- **Larzuk's Essence: 1 in 24,000** (was 1 in 6,000 at first): at 6,000 the strong Meteor Sorceress found 6 in one run, where a Terror tier's boss pays one about every 8 clears. At 24,000: about one a strong hero's run, one in three an unlocker's.
- **No Burning Essence of Terror** drops in the mode: only Terror pays those (the three modes' plan).

## Not measured

- Real heroes at the unlock (the live heroes' test needs the owner's leaderboard backup, on the Mac): these are the depth test's kits at a damage factor, a proxy. A pass with `tools/harness/live-heroes.ts`'s T100 and T700 heroes would set the step against the real walls.
- The tier odds' Magic Find curve against the leaderboard's records (`numbers.magicFind`, the design's "big" MF): `craft.ts` `tierOdds` gives white 21% at 100% MF, 10.4% at 300%, 7.8% at 500% and 5.8% at 1,000% (yellow and unique together 42%, 55% and 63% at 100, 300 and 1,000), the design's draft.
- One seed a build: the bot's scatter between seeds is ±10-25% on a class's kills (docs/working.md), so the steps' rows read as bands.
