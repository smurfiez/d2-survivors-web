# A Terror tier's acts as hard as each other (HOR-8320), 19 Nov 2026

The owner, 19 Nov: "act 1 in TZ N should be as hard as act 5 in same TZ tier". Behind it, Discord #suggestion (+12): monster damage in Acts III-V far above Acts I-II at the same tier, a one-hit at 52k life; and HOR-6412: AFK at Terror 130+ in Acts I-II, dying at 90 in Acts III-V. Measured on endgame/next 73ac8b35 (the Pit), in Node.

## In short

- **Where the gap came from.** Not the monster level: every act of a tier stands at one level (85 + the tier, `src/game/terror.ts` `tierLevel`), and the monsters' attack rating goes by that level alone (`src/game/defense.ts` `monsterAttackRating`), so it's the same in every act. Each act's roster is evened to one mean life and damage (`src/game/terrorBalance.ts` `rosterStrength`, HOR-872), and then scaled by what play measured (`TIER_PLAYED`). That table was tuned on 19-20 Oct at tier 1, on the bot's Hell's Baal heroes: it left Act I's average monster at 0.45 of Act V's life and Act II's at 0.56, and Acts III and IV hitting 2.5 and 3.1 times as hard as Acts I and V. A ratio holds at every tier, so the gap was the same at T50 as at T800.
- **One more source.** A Fire Enchanted unique's death blast is a share of its life at the tier's level, but left the act's balance out (`src/game/enemies.ts` `burstLife`), so an Act IV or V unique, whose kind has 2.25 times Act I's life at a level, blasted for that much more at the same tier. It takes the act's balance now, as a Pandemonium level's has since HOR-6202. Lightning's bolts and Cold's nova go by the monster's level alone and were already even.
- **What it did in play** (the depth test's heroes at T50 and T150, each against Act V's): Act I's monsters fell 1.5-1.7 times as fast and killed her 0.75 and 0.26 times as often; Act II's 1.4 times as fast and 0.25 and 0.11 times as often. Act III killed her 5.0 and 1.9 times as often, Act IV 12.5 and 2.5 times.
- **The change.** Act V is the mark (the owner's). `TIER_PLAYED`, re-measured in three passes: Act I life 0.45 → 1.3 and damage 0.3 → 0.7; Act II 0.56 → 1.2 and 0.22 → 0.67; Act III 0.88 → 1 and 0.76 → 0.57; Act IV 0.89 → 1.1 and 0.97 → 0.34; Act V and the Cow tier as they were. No level, no experience, no drop and no server limit moves.
- **After, at T50 and T150, against Act V:** her pace through the horde is within 0.93-1.14 in every act; deaths a run 1.14 and 0.73 (Act I), 0.86 and 1.37 (Act II), 1.86 and 0.69 (Act III), 5.0 and 0.60 (Act IV); lives lost a minute 0.71-1.57 in every act but Act IV at T50 (2.0).
- **What's left.** Act IV's Venom Lords kill more than Act V's crowd at T50 and less at T150: their danger falls with the tier faster than the other acts', which one factor per act can't follow; 0.34 is the middle. At T400 and T800 no hero kills more than a few monsters a minute, and every act kills her about half as often as Act V's Demon Imps, before and after.
- **Who it reaches.** Every place a tier's act plays: the Pit's offers and replays, The Siege's and The Infernal Siege's acts, Tools of the Trade, the training ground. Three offers of five acts hold Act I or II nine times in ten, and players climb on the easiest offer, which is now harder; the tenth offer (III, IV, V) still holds an unchanged Act V. So the climb gets harder, as a balance release does.

## How it was measured

- **The heroes:** the depth test's (`tools/harness/depth.ts`, HOR-4942): four builds of the archetype ladder, Blizzard, Hammerdin, Javazon and Whirlwind, each on her class's fixed Terror hero in one kit at level 99, 99 Resurrects, the bot kiting (the melee builds wading). In Node, seeded and pinned.
- **The acts:** `--acts 0,1,2,3,4` (new here): seed N plays the list's (N - 1) % 5'th act, each record keeping it. Before and after: 2 seeds an act and build at T400 and T800, 2 (before) and 3 (after) at T50 and T150: 160 and 200 runs. The passes between played T50 and T150 alone.
- **The report:** `node tools/harness/act-parity.ts <out>` (new here): per tier and act, deaths a run and the first's second, lives lost a minute (damage taken over her life), her pace through the horde (the damage she dealt it a minute over the life of what she killed, in monsters as met) and kills a minute, the monsters' life as they fell, the average raw blow and their chance to hit her, each against Act V's.
- **Why pace, not kills:** none of these heroes clears a tier's set count in its 10 minutes, even at T50, so seconds to clear say nothing; and kills a minute count what a Fallen Shaman raises again, so Act I's read 3 times Act V's where her pace through it was 1.03 times.
- **Why deaths and lives lost both:** lives lost a minute read chip damage, deaths read the blows that take her from full; Act I's Fallen took her life as fast as Act V's crowd at T50 (1.08) while killing her far less often.
- **On paper** (`tools/balance/act-paper.ts`, `ACT_PARITY=1 npx vitest run tests/actParityRun.test.ts --silent=false`): each act's average ordinary monster at the tier, its life, its first attack's damage and the attack rating all acts share.

## On paper, before (T150; every tier the same ratios)

| Act | Life | ×V | Damage | ×V | Attack rating |
|---|---|---|---|---|---|
| I | 3,178k | 0.45 | 2.6k | 0.97 | 6,513 |
| II | 3,955k | 0.56 | 1.9k | 0.71 | 6,513 |
| III | 6,215k | 0.88 | 6.7k | 2.45 | 6,513 |
| IV | 6,285k | 0.89 | 8.5k | 3.13 | 6,513 |
| V | 7,062k | 1.00 | 2.7k | 1.00 | 6,513 |

## Played, before and after

Each act against Act V's at the same tier. Deaths a run, lives lost a minute (damage taken over her life) and pace (the damage she dealt the horde over the life of what fell).

| Tier | Act | Deaths ×V before | after | Lives lost ×V before | after | Pace ×V before | after |
|---|---|---|---|---|---|---|---|
| 50 | I | 0.75 | 1.14 | 1.08 | 1.44 | 1.52 | 0.94 |
| 50 | II | 0.25 | 0.86 | 1.07 | 1.07 | 1.44 | 0.97 |
| 50 | III | 5.00 | 1.86 | 1.65 | 1.57 | 1.21 | 1.14 |
| 50 | IV | 12.50 | 5.00 | 2.54 | 2.01 | 1.00 | 0.94 |
| 150 | I | 0.26 | 0.73 | 0.84 | 0.95 | 1.66 | 1.03 |
| 150 | II | 0.11 | 1.37 | 0.48 | 0.97 | 1.35 | 0.94 |
| 150 | III | 1.92 | 0.69 | 1.32 | 0.71 | 1.12 | 1.03 |
| 150 | IV | 2.49 | 0.60 | 3.05 | 1.10 | 1.02 | 0.93 |

Act V itself: 0.50 and 0.58 deaths a run at T50 (before, after; the after's 3 seeds against 2), 6.6 and 7.0 at T150; its numbers moved only with the seeds and the Fire Enchanted blast.

At T400 and T800 no hero kills more than 13 monsters a minute, so pace says little; deaths a run against Act V's, whose Demon Imps killed her 33 and 43 times a run, before and after:

| Tier | I before | after | II | after | III | after | IV | after |
|---|---|---|---|---|---|---|---|---|
| 400 | 0.45 | 0.57 | 0.63 | 0.63 | 0.70 | 0.49 | 0.60 | 0.56 |
| 800 | 0.44 | 0.40 | 0.46 | 0.47 | 0.57 | 0.58 | 0.57 | 0.53 |

## The passes

| Pass | I life, damage | II | III | IV | What it read (T150, against Act V) |
|---|---|---|---|---|---|
| Before | 0.45, 0.3 | 0.56, 0.22 | 0.88, 0.76 | 0.89, 0.97 | I and II fell 1.4-1.7 times as fast and killed her a tenth to a quarter as often; III and IV 2-2.5 times as often |
| 1 (I, II, V) | 1, 0.45 | 1, 0.44 | | | I's and II's deaths 0.25 and 0.34 |
| 2 | 1.3, 0.9 | 1.2, 0.8 | 1, 0.57 | 1.1, 0.44 | pace even in every act (0.95-1.08); deaths 1.3, 2.2, 0.6, 0.7 |
| After | 1.3, 0.7 | 1.2, 0.67 | 1, 0.57 | 1.1, 0.34 | the table above |

Each pass moved a damage by its deaths and lives lost against Act V's, read at T50 and T150 together, at the slope the pass before measured (deaths rose 1.5-2.6 times as fast as the damage, in log).

## The pacing arms and the ladder

- **`npm run balance:ladder`** on endgame/next and on the branch: the same report to the line. The hero's power doesn't move.
- **The pacing arms `fresh` and `afk-1`** (2 runs a class, Node), on both: they play Normal, where neither change reaches (`TIER_PLAYED` is read in a tier alone, and the blast's life is the same outside one). Their runs aren't seeded, so every run differs from its twin, and the arms' reads moved within that noise: fresh's Level at Baal 65 and 67, its runs that die 1 and 3 of 14, its kills a minute in Act I 230 and 221; afk-1's seconds to her death 129 and 155, all 14 past 60 s on both.

## Not changed, and why

- **No monster level per act.** A level offset is no ratio: past monlvl.txt's 109 a level adds a fixed step of life and damage (`src/game/monlvl.ts`), so an offset that evens T50 is a tenth of that at T800, and it would move experience, item level and the server's limits. The act's balance is a ratio, holds at every tier and touches none of them.
- **No flat multiplier.** The hero's damage and defence don't move, and the same hero meets the same tier from 1 to infinite (HOR-5902).
- **The Pandemonium levels and Uber Tristram** keep their factors (`LEVELS_PLAYED`): they're set against the evened mean, not against `TIER_PLAYED`, so they meet her as before; a plain tier's Act I and II are harder beside them now.
- **The act bosses** (`BOSS_FIGHT_LIFE`, their damage evened) are their own measure, untouched.
