# Terror D2a and harder bosses, built and measured (HOR-8136 part 3), 17 Nov 2026

The owner, 17 Nov, after parts 1 and 2 ([what sets the clear time](2026-11-17-terror-pace.md), [the difficulty options](2026-11-17-terror-difficulty.md)): "yes, meaningful climb. with harder bosses too". The boards past T100 may reset (beta), and "whatever the harness recommends". Part 2 recommended D2b, twice the monsters by T700. That needs the Corpse Explosion Necromancer's fix first, which is on hold, so this builds part 2's fallback, **D2a: 1.5 times the monsters by T700**, plus **harder act bosses**. Both pivot at T100, so T100 and below are unchanged.

## In short

- **The count.** Past T100 a tier holds 9.285 / 2 = 4.64 more monsters a tier (`src/game/terrorWaves.ts` `DEEP_MONSTERS`, `DEEP_FROM`): 5,157 at T200, 5,904 at T300, 7,191 at T500, 8,361 at T700, against 4,698, 4,977, 5,337 and 5,571 today. The field that stands at once is unchanged (`waveField`), so the standing load and the spawn edge (HOR-3421) are the same. Only the waves' total grows.
- **The boss.** An act boss carried 12-22 of his horde's average monsters' life by each cell's median (9-31 a run, 0.1-0.5% of the tier's) and fell in 1-16 s to every hero at every depth, the mid ones at their wall too. Past T100 his life now counts 7 more players a tier than his monsters' (`src/game/difficulty.ts` `tierBossPlayers`, `BOSS_PLAYERS_PAST`), D2's ×(n+1)/2: ×4.4 his old life at T200, ×5.5 at T300, ×6.5 at T500 and ×6.9 at T700: 60-118 horde monsters' worth by each cell's median (41-211 a run). His damage and experience keep the tier's.
- **What a fight looks like now.** The strong kit at the tiers it clears with +1 or +2 fights him for 14-31 s: the Barbarian 14 s at T500 and 23 s at T700 (15-41), the Sorceress 17 s at T500 (10-40) and 31 s at T700 (20-73). A mid hero at its wall (T200) kills him in 18-31 s. No hero died to him in 349 boss fights (217 of them at the two new slopes), so his damage stays as it was. The temper2 kit still kills him in 3-9 s, and the Corpse Explosion Necromancer in 4-6 s at any life (his explosions deal a share of the corpses' life, not the boss's): see [the boss](#the-boss).
- **The climb.** The +3 share of strong and temper2 clears at T200-T700 falls from 46% to 27% (strong) and from 73% to 50% (temper2). The climb from T300 to T700 in clear time: the temper2 Sorceress 7.1 h to 15.0 h, the strong Sorceress 18.6 h to 33.9 h, the strong Barbarian 22.0 h to 26.3 h. The temper2 Barbarian stays at 6.2 h: he still clears T300-T700 under 3:30 on most seeds. The Necromancer's temper2 wall moves from past T700 to between T500 and T700, as part 2 found for D2a.
- **The hold.** The temper2 Barbarian rode the 12 s hold on 4-6 of the 7 middle waves at T700 today; now on 0-4 (seeds 4, 2, 0, 3, 2). The others were already off it past T300.
- **Gear buys time** at every tier and class: mid slower than strong slower than temper2, where a kit clears.
- **T100 and below are untouched**: all 27 T100 runs replayed identically on the branch, to the second and the kill. The pacing arms and the balance check: [below](#weaker-and-newer-heroes-the-pacing-arms-and-the-balance-check).
- **The server follows the count**: the most kills a minute past T100 (`killsAMinuteMost`), a clear's gold (`clearGold`), an act's experience (`actXpMost`). The tier time floor (90 s) holds as it was: the waves' 99 s are unchanged.

## How it was measured

- **The heroes and kits:** part 2's, unchanged: the deepest live Sorceress (Static Field, Meteor, Fire Bolt, Fire Ball), Necromancer (Corpse Explosion, Revive) and Barbarian (Whirling Axes, Frenzy, Double Throw), each in mid (no Forge), strong (as worn) and temper2 (every temper doubled). `tools/harness/live-heroes.ts --play`, in Node, seeded and pinned, 99 Resurrects, a tier lost in its 10 minutes counts as not cleared.
- **The tiers:** strong and temper2 at T100, T200, T300, T500 and T700, mid at T100-T300. 3 seeds (Acts I, III, V), and 5 (Acts I, III, V, I, III) for the 18 cells close to a line (a jump's 3:30 or 5:00, or cleared on some seeds and lost on others): 153 runs on each of today and the branch.
- **Today** is batch/next 8f846d07, played on a worktree; it gave the same seconds as part 2's today on every run. **The branch** is this commit's game (the harness's one addition, `pace.bossLife`, records the boss's life as he comes). **Slope 3** is the branch with 3 boss players a tier in place of 7, 3 seeds.
- **The split:** as parts 1 and 2. Past pace is each wave's seconds past its 12 s hold, the first wave apart; mop-up is the ninth past its hold; boss is from his coming to his death. Held counts the waves of 2-8 at the hold (of 7). Boss life is his life as he came over the horde's mean monster (its damage dealt over its kills).

## The boss

### What sets his life on a tier

An act boss's life on a tier is his monstats life, boss-sized (`src/game/enemies.ts` `ACT_BOSS_LIFE`, `CONTINUED_BOSS`). Three things scale it:

- **His monster level**, the tier's + 3 (`src/game/terror.ts` `tierBossLevel`), through monlvl.txt's Hell life (`tierScale`).
- **The tier's /players** (`src/game/difficulty.ts` `tierPlayersTop`, `src/game/enemies.ts` `lifeScale`, HOR-1119), as every monster on the tier has.
- **His act's fight-length factor** (`src/game/terrorBalance.ts` `tierBossBalance`, `BOSS_FIGHT_LIFE`), set on tiers 1-7 for fights of 40-120 s.

Each of these climbs with the tier exactly as his horde's monsters do. So he stays a fixed number of them: 12-22 by each cell's median today. At depth a hero kills 1,000-2,700 a minute, so he falls in 1-16 s, as the table below shows for every class, kit and tier, the mid hero at its wall included.

### Three D2-native ways, and the one taken

1. **His level above the tier's** (D2's act bosses stand over their areas: Hell's Baal 99 over the Worldstone's 85, +14). This is no lever at depth. monlvl.txt past 99 carries life on by a fixed step of 115 a level, which is 0.65% of a T100 monster's life and 0.13% of a T700 monster's. His + 3 gives him 2.0% more life than his horde at T100 and 0.4% at T700. Baal's + 14 would add 7.0% more at T100 and 1.5% at T700. To give him ×4.4 at T200 by level alone, he would stand about 870 levels over the tier. Not played: its effect is the arithmetic above.
2. **D2's boss rules.** Crushing Blow takes a boss's life over 8, not 4 (`src/game/strikes.ts` `CRUSH_BOSS`). Static Field takes a third of its share on an elite or a boss, and nothing past Hell's half (`src/game/classes/sorceress.ts`). Both are in already, so there is nothing left to take from D2 here. They also don't touch what kills him: the strong kits' raw damage, and Corpse Explosion's share of the corpses' life.
3. **His own players count, taken.** D2 gives a boss the game's /players as it gives every monster. A tier's boss now counts players of his own past T100: the tier's, plus `BOSS_PLAYERS_PAST` more a tier. D2's own ×(n+1)/2 makes that his life, while his damage and experience keep the tier's players (`playersAt`). It needs no new mechanic: /players past 8 is already how a tier hardens (HOR-547), and this reads the same table further for the one monster the tier ends on. It was measured at 3 and at 7 players a tier.

| Players a tier past T100 | His life at T200 / T300 / T500 / T700 (× today's) |
| --- | --- |
| 3 (slope 3) | ×2.5 / ×3.0 / ×3.4 / ×3.5 |
| 7 (slope 7, the branch) | ×4.4 / ×5.5 / ×6.5 / ×6.9 |

### What each slope did

Boss seconds (median, range) and his life over the horde's mean monster. Today and slope 7 have 5 seeds in the close cells; slope 3 has 3 everywhere.

| Class | Kit | Tier | Today | Slope 3 | Slope 7 (the branch) |
| --- | --- | --: | --: | --: | --: |
| Barbarian | mid | 200 | 8 s (8-8), ×15 | lost (0/3) | 22 s (22-22), ×60 |
| Barbarian | strong | 200 | 6 s (5-7), ×16 | 6 s (5-8), ×41 | 7 s (5-12), ×72 |
| Barbarian | temper2 | 200 | 4 s (4-6), ×16 | 4 s (4-5), ×41 | 4 s (3-5), ×71 |
| Barbarian | mid | 300 | lost (0/3) | lost (0/3) | lost (0/3) |
| Barbarian | strong | 300 | 6 s (5-8), ×17 | 8 s (6-8), ×51 | 9 s (6-12), ×95 |
| Barbarian | temper2 | 300 | 5 s (4-6), ×16 | 7 s (5-9), ×51 | 7 s (5-10), ×96 |
| Barbarian | strong | 500 | 8 s (5-10), ×17 | 10 s (8-12), ×44 | 14 s (11-17), ×85 |
| Barbarian | temper2 | 500 | 7 s (5-8), ×17 | 8 s (5-10), ×59 | 9 s (6-12), ×114 |
| Barbarian | strong | 700 | 9 s (6-12), ×17 | 18 s (11-25), ×83 | 23 s (15-41), ×116 |
| Barbarian | temper2 | 700 | 8 s (4-11), ×16 | 7 s (6-12), ×61 | 8 s (6-16), ×118 |
| Necromancer | mid | 200 | 10 s (10-10), ×22 | 14 s (14-14), ×57 | 18 s (18-18), ×102 |
| Necromancer | strong | 200 | 6 s (5-6), ×16 | 4 s (3-5), ×40 | 4 s (4-5), ×71 |
| Necromancer | temper2 | 200 | 4 s (4-5), ×16 | 3 s (3-4), ×40 | 3 s (3-4), ×72 |
| Necromancer | mid | 300 | lost (0/3) | lost (0/3) | lost (0/3) |
| Necromancer | strong | 300 | 4 s (4-5), ×16 | 5 s (5-20), ×45 | 6 s (5-20), ×85 |
| Necromancer | temper2 | 300 | 3 s (3-6), ×16 | 5 s (5-5), ×49 | 5 s (4-5), ×91 |
| Necromancer | strong | 500 | 4 s (3-6), ×15 | 4 s (4-4), ×79 | 5 s (4-5), ×106 |
| Necromancer | temper2 | 500 | 6 s (4-6), ×16 | 5 s (3-16), ×49 | 5 s (3-16), ×96 |
| Necromancer | strong | 700 | lost (0/3) | lost (0/3) | lost (0/3) |
| Necromancer | temper2 | 700 | 4 s (3-8), ×14 | lost (0/3) | lost (0/3) |
| Sorceress | mid | 200 | 13 s (9-19), ×12 | 24 s (19-29), ×30 | 31 s (31-31), ×67 |
| Sorceress | strong | 200 | 3 s (2-5), ×16 | 3 s (2-4), ×39 | 3 s (2-5), ×70 |
| Sorceress | temper2 | 200 | 2 s (2-3), ×15 | 2 s (1-4), ×40 | 3 s (1-4), ×72 |
| Sorceress | mid | 300 | lost (0/3) | lost (0/3) | lost (0/3) |
| Sorceress | strong | 300 | 2 s (2-2), ×15 | 5 s (4-11), ×46 | 6 s (4-17), ×87 |
| Sorceress | temper2 | 300 | 2 s (2-2), ×16 | 2 s (1-6), ×47 | 3 s (2-6), ×89 |
| Sorceress | strong | 500 | 5 s (2-10), ×15 | 11 s (7-25), ×54 | 17 s (10-40), ×101 |
| Sorceress | temper2 | 500 | 2 s (1-2), ×16 | 2 s (2-7), ×55 | 3 s (3-12), ×105 |
| Sorceress | strong | 700 | 6 s (4-14), ×16 | 23 s (13-40), ×57 | 31 s (20-73), ×112 |
| Sorceress | temper2 | 700 | 2 s (1-5), ×16 | 5 s (5-13), ×57 | 7 s (4-22), ×111 |

- **Slope 7 gives the strong kit a fight at the tiers it clears with +1 or +2.** The Barbarian fights him for 14 s at T500 and 23 s at T700 (15-41). The Sorceress fights him for 17 s at T500 (10-40) and 31 s at T700 (20-73). Slope 3 gave 10-18 s and 11-23 s.
- **A mid hero at its wall still kills him.** At T200 the Barbarian took 22 s, the Necromancer 18 s and the Sorceress 31 s, on the seeds that cleared. One mid Sorceress seed at T200 met him at 9:17 and lost the tier at the 10:00 limit, 43 s later. Today she would have had him in about 13 s. One strong Barbarian seed at T700 met him at 9:48 (the bigger horde: today it cleared at 8:38) and lost it the same way, at slope 3 as at 7. A boss that is a fight costs the seeds whose horde ends that close to the limit.
- **The temper2 kit still kills him in 3-9 s, and the Corpse Explosion Necromancer in 4-6 s at every slope.**
  - Temper2's clears are held by the field: by how fast monsters reach her, not by her damage (part 1). So the tier it clears at +1 or +2 is no measure of its damage, and the boss is the one part of a tier that reads it. A life that gave temper2 a 20-45 s fight (×30-60 today's) would give the strong kit 100-200 s at the same tier. That runs into the boss's doom at 130 s and the tier's 10:00, and walls the mid hero. The gap between the kits is the gear buying time.
  - Corpse Explosion deals a share of each corpse's life, and the horde's corpses don't grow with the boss. His life doesn't slow it. That is the Necromancer's own question, on hold with his fix.
- **Deaths at the boss: none**, at either slope, in 217 fights. His damage keeps the tier's: the numbers don't call for more.
- **Why 7 over 3:** 3 lengthened the strong fights by 2-17 s, short of a fight at T500, and its +3 share and climb came out the same as 7's within a seed (the count sets those). 7 makes the boss a fight for the kits whose damage it can read, without walling the mid hero. Past 7 the strong kit's deepest fights would run into the doom and the 10:00.

## The climb

### The +3 share

Clears under 3:30 (+3 tiers), under 5:00 (+2), the rest (+1) and lost, of the strong and temper2 runs at T200-T700. Then each class's +3 share over both kits.

| | Strong +3 / +2 / +1 / lost | Temper2 +3 / +2 / +1 / lost | Barbarian +3 | Necromancer +3 | Sorceress +3 |
| --- | --- | --- | --: | --: | --: |
| Today | 46% / 15% / 31% / 8% | 73% / 15% / 13% / 0% | 76% | 29% | 65% |
| The branch | 27% / 15% / 42% / 15% | 50% / 25% / 19% / 6% | 61% | 21% | 26% |

The Sorceress's +3 share falls most (65% to 26%). Her clears grow with the count: she kills what reaches her. The Barbarian keeps most of his: he still kills a wave as it comes on Act I seeds, and only the acts with physical-immune elites slow him (part 2).

### The climb from T300 to T700

Hours of clear time from T300 to T700 (loot, town and menus not counted). Each clear jumps +3, +2 or +1 by its time, read off the medians at T300, T500 and T700, straight between them. A "wall" names the band where the medians stop clearing on most seeds.

| | Barbarian strong | Barbarian temper2 | Necromancer strong | Necromancer temper2 | Sorceress strong | Sorceress temper2 |
| --- | --: | --: | --: | --: | --: | --: |
| Today | 22.0 h | 6.1 h | wall T500-T700 | 41.7 h | 18.6 h | 7.1 h |
| The branch | 26.3 h | 6.2 h | wall T500-T700 | wall T500-T700 | 33.9 h | 15.0 h |

### Each class's wall

The deepest tier played that each kit clears on most seeds (a "+" where it cleared the deepest, T700).

| | Barbarian mid / strong / temper2 | Necromancer mid / strong / temper2 | Sorceress mid / strong / temper2 |
| --- | --- | --- | --- |
| Today | T100 / T700+ / T700+ | T100 / T500 / T700+ (9:22, 48 deaths in 3 runs) | T200 (4 of 5) / T700+ / T700+ |
| The branch | T100 / T700 (4 of 5) / T700+ | T100 / T300 (T500 2 of 5) / T500 | T100 (T200 2 of 5) / T700 (8:20) / T700+ |

- **The Necromancer walls first**, as part 2 found for D2a: his temper2 kit's T500 is at its 10 minutes (9:27) and T700 is lost. His fix is on hold; part 2's D2b waits on it.
- **The mid Sorceress loses T200** (4 of 5 seeds today, 2 of 5 now): her horde there runs at the limit, and the boss's fight costs the rest.
- **The hold.** The temper2 Barbarian rode the 12 s hold on 4-6 of the 7 middle waves at T700 today (seeds 6, 5, 5, 4, 4), and on 0-4 now (4, 2, 0, 3, 2). The Sorceress and the Necromancer were off it past T200 and stay off.
- **Gear buys time:** mid slower than strong slower than temper2 at every tier and class where a kit clears, on both.

## Clear time by tier, kit and class

Today against the branch. T100 is the same on both, run for run ("="). Boss life is over the horde's mean monster.

| Class | Kit | Tier | Clear today | Clear branch | Boss today | Boss branch | Boss life today / branch (horde monsters) | Held today / branch | +3 / +2 today | +3 / +2 branch | Deaths today / branch |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 100 | 9:26 | = | 9 s (6-10) | = | 14 / = | 0 / = | 0 / 0 | = | 0 / = |
| Barbarian | strong | 100 | 2:32 | = | 6 s (5-9) | = | 16 / = | 4 / = | 3 / 0 | = | 0 / = |
| Barbarian | temper2 | 100 | 2:14 | = | 5 s (4-6) | = | 17 / = | 6 / = | 3 / 0 | = | 0 / = |
| Barbarian | mid | 200 | 8:50 (1/5) | 9:48 (1/5) | 8 s (8-8) | 22 s (22-22) | 15 / 60 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 0 |
| Barbarian | strong | 200 | 2:30 | 2:34 | 6 s (5-7) | 7 s (5-12) | 16 / 72 | 5 / 4 | 4 / 0 | 4 / 1 | 0 / 0 |
| Barbarian | temper2 | 200 | 2:25 | 2:27 | 4 s (4-6) | 4 s (3-5) | 16 / 71 | 5 / 5 | 4 / 1 | 5 / 0 | 0 / 0 |
| Barbarian | mid | 300 | 0/3 | 0/3 | – | – | – / – | – / – | 0 / 0 | 0 / 0 | 1 / 0 |
| Barbarian | strong | 300 | 2:35 | 2:47 | 6 s (5-8) | 9 s (6-12) | 17 / 95 | 5 / 4 | 5 / 0 | 4 / 0 | 0 / 0 |
| Barbarian | temper2 | 300 | 2:25 | 2:26 | 5 s (4-6) | 7 s (5-10) | 16 / 96 | 5 / 5 | 5 / 0 | 3 / 2 | 0 / 0 |
| Barbarian | strong | 500 | 5:55 | 5:32 (4/5) | 8 s (5-10) | 14 s (11-17) | 17 / 85 | 3 / 1 | 2 / 0 | 0 / 1 | 1 / 0 |
| Barbarian | temper2 | 500 | 2:35 | 2:42 | 7 s (5-8) | 9 s (6-12) | 17 / 114 | 6 / 5 | 3 / 0 | 3 / 0 | 0 / 1 |
| Barbarian | strong | 700 | 4:04 | 5:24 (4/5) | 9 s (6-12) | 23 s (15-41) | 17 / 116 | 2 / 0 | 2 / 1 | 0 / 1 | 0 / 1 |
| Barbarian | temper2 | 700 | 3:19 | 3:12 | 8 s (4-11) | 8 s (6-16) | 16 / 118 | 5 / 2 | 4 / 1 | 4 / 0 | 1 / 0 |
| Necromancer | mid | 100 | 6:58 | = | 7 s (4-11) | = | 14 / = | 0 / = | 0 / 0 | = | 1 / = |
| Necromancer | strong | 100 | 2:07 | = | 5 s (4-5) | = | 17 / = | 5 / = | 3 / 0 | = | 0 / = |
| Necromancer | temper2 | 100 | 2:01 | = | 3 s (3-6) | = | 16 / = | 6 / = | 3 / 0 | = | 0 / = |
| Necromancer | mid | 200 | 9:33 (1/5) | 9:37 (1/5) | 10 s (10-10) | 18 s (18-18) | 22 / 102 | 0 / 0 | 0 / 0 | 0 / 0 | 2 / 5 |
| Necromancer | strong | 200 | 3:14 | 3:25 | 6 s (5-6) | 4 s (4-5) | 16 / 71 | 0 / 0 | 3 / 0 | 3 / 0 | 0 / 0 |
| Necromancer | temper2 | 200 | 2:44 | 2:40 | 4 s (4-5) | 3 s (3-4) | 16 / 72 | 2 / 1 | 3 / 0 | 3 / 0 | 0 / 0 |
| Necromancer | mid | 300 | 0/3 | 0/3 | – | – | – / – | – / – | 0 / 0 | 0 / 0 | 4 / 41 |
| Necromancer | strong | 300 | 5:18 | 6:30 | 4 s (4-5) | 6 s (5-20) | 16 / 85 | 0 / 0 | 0 / 0 | 0 / 0 | 4 / 2 |
| Necromancer | temper2 | 300 | 3:40 | 4:12 | 3 s (3-6) | 5 s (4-5) | 16 / 91 | 0 / 0 | 2 / 3 | 0 / 5 | 0 / 1 |
| Necromancer | strong | 500 | 8:48 (4/5) | 9:39 (2/5) | 4 s (3-6) | 5 s (4-5) | 15 / 106 | 0 / 0 | 0 / 0 | 0 / 0 | 30 / 36 |
| Necromancer | temper2 | 500 | 6:55 | 9:27 | 6 s (4-6) | 5 s (3-16) | 16 / 96 | 0 / 0 | 0 / 0 | 0 / 0 | 6 / 5 |
| Necromancer | strong | 700 | 0/3 | 0/3 | – | – | – / – | – / – | 0 / 0 | 0 / 0 | 15 / 23 |
| Necromancer | temper2 | 700 | 9:22 | 0/3 | 4 s (3-8) | – | 14 / – | 0 / – | 0 / 0 | 0 / 0 | 48 / 17 |
| Sorceress | mid | 100 | 4:31 | = | 7 s (4-14) | = | 16 / = | 0 / = | 0 / 4 | = | 0 / = |
| Sorceress | strong | 100 | 2:28 | = | 2 s (2-3) | = | 16 / = | 3 / = | 3 / 0 | = | 0 / = |
| Sorceress | temper2 | 100 | 2:20 | = | 1 s (1-2) | = | 16 / = | 2 / = | 3 / 0 | = | 0 / = |
| Sorceress | mid | 200 | 7:45 (4/5) | 7:42 (2/5) | 13 s (9-19) | 31 s (31-31) | 12 / 67 | 0 / 0 | 0 / 0 | 0 / 0 | 70 / 30 |
| Sorceress | strong | 200 | 2:52 | 3:04 | 3 s (2-5) | 3 s (2-5) | 16 / 70 | 1 / 0 | 3 / 0 | 3 / 0 | 0 / 0 |
| Sorceress | temper2 | 200 | 2:35 | 2:41 | 2 s (2-3) | 3 s (1-4) | 15 / 72 | 1 / 1 | 3 / 0 | 3 / 0 | 0 / 0 |
| Sorceress | mid | 300 | 0/3 | 0/3 | – | – | – / – | – / – | 0 / 0 | 0 / 0 | 36 / 9 |
| Sorceress | strong | 300 | 3:20 | 3:49 | 2 s (2-2) | 6 s (4-17) | 15 / 87 | 0 / 0 | 5 / 0 | 0 / 5 | 2 / 0 |
| Sorceress | temper2 | 300 | 2:54 | 3:08 | 2 s (2-2) | 3 s (2-6) | 16 / 89 | 0 / 0 | 3 / 0 | 3 / 0 | 3 / 0 |
| Sorceress | strong | 500 | 4:06 | 5:36 | 5 s (2-10) | 17 s (10-40) | 15 / 101 | 0 / 0 | 0 / 5 | 0 / 0 | 0 / 0 |
| Sorceress | temper2 | 500 | 3:12 | 4:06 | 2 s (1-2) | 3 s (3-12) | 16 / 105 | 0 / 0 | 5 / 0 | 0 / 5 | 2 / 5 |
| Sorceress | strong | 700 | 5:53 | 8:20 | 6 s (4-14) | 31 s (20-73) | 16 / 112 | 0 / 0 | 0 / 2 | 0 / 0 | 18 / 21 |
| Sorceress | temper2 | 700 | 3:29 | 5:16 | 2 s (1-5) | 7 s (4-22) | 16 / 111 | 0 / 0 | 3 / 2 | 0 / 0 | 5 / 2 |

### Every cell, today

| Class | Kit | Tier | Cleared | Clear (range) | Past pace: 1st / 2nd-8th | Mop-up | Boss (range) | Boss life (horde monsters) | Kills/min | Held | +3 / +2 | Deaths (at the boss) |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 100 | 3/3 | 9:26 (9:24-9:28) | 48 / 336 | 65 | 9 (6-10) | 14 | 578 | 0 | 0 / 0 | 0 (0) |
| Barbarian | strong | 100 | 3/3 | 2:32 (2:15-3:09) | 21 / 12 | 1 | 6 (5-9) | 16 | 2,179 | 4 | 3 / 0 | 0 (0) |
| Barbarian | temper2 | 100 | 3/3 | 2:14 (2:08-2:17) | 10 / 9 | 1 | 5 (4-6) | 17 | 2,358 | 6 | 3 / 0 | 0 (0) |
| Barbarian | mid | 200 | 1/5 | 8:50 (8:50-8:50) | 48 / 311 | 55 | 8 (8-8) | 15 | 687 | 0 | 0 / 0 | 1 (0) |
| Barbarian | strong | 200 | 5/5 | 2:30 (2:15-5:27) | 16 / 19 | 1 | 6 (5-7) | 16 | 2,270 | 5 | 4 / 0 | 0 (0) |
| Barbarian | temper2 | 200 | 5/5 | 2:25 (2:15-3:38) | 20 / 17 | 1 | 4 (4-6) | 16 | 2,480 | 5 | 4 / 1 | 0 (0) |
| Barbarian | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 1 (0) |
| Barbarian | strong | 300 | 5/5 | 2:35 (2:26-3:07) | 25 / 12 | 1 | 6 (5-8) | 17 | 2,366 | 5 | 5 / 0 | 0 (0) |
| Barbarian | temper2 | 300 | 5/5 | 2:25 (2:14-3:24) | 20 / 9 | 2 | 5 (4-6) | 16 | 2,597 | 5 | 5 / 0 | 0 (0) |
| Barbarian | strong | 500 | 5/5 | 5:55 (2:36-9:27) | 39 / 178 | 5 | 8 (5-10) | 17 | 1,168 | 3 | 2 / 0 | 1 (0) |
| Barbarian | temper2 | 500 | 3/3 | 2:35 (2:19-2:35) | 21 / 11 | 1 | 7 (5-8) | 17 | 2,651 | 6 | 3 / 0 | 0 (0) |
| Barbarian | strong | 700 | 5/5 | 4:04 (2:44-9:47) | 48 / 65 | 16 | 9 (6-12) | 17 | 1,677 | 2 | 2 / 1 | 0 (0) |
| Barbarian | temper2 | 700 | 5/5 | 3:19 (2:29-4:54) | 32 / 45 | 2 | 8 (4-11) | 16 | 2,069 | 5 | 4 / 1 | 1 (0) |
| Necromancer | mid | 100 | 3/3 | 6:58 (6:39-8:32) | 37 / 226 | 33 | 7 (4-11) | 14 | 756 | 0 | 0 / 0 | 1 (0) |
| Necromancer | strong | 100 | 3/3 | 2:07 (2:06-2:09) | 3 / 7 | 5 | 5 (4-5) | 17 | 2,368 | 5 | 3 / 0 | 0 (0) |
| Necromancer | temper2 | 100 | 3/3 | 2:01 (1:57-2:03) | 1 / 4 | 2 | 3 (3-6) | 16 | 2,512 | 6 | 3 / 0 | 0 (0) |
| Necromancer | mid | 200 | 1/5 | 9:33 (9:33-9:33) | 48 / 336 | 71 | 10 (10-10) | 22 | 596 | 0 | 0 / 0 | 2 (0) |
| Necromancer | strong | 200 | 3/3 | 3:14 (3:11-3:19) | 14 / 57 | 5 | 6 (5-6) | 16 | 1,727 | 0 | 3 / 0 | 0 (0) |
| Necromancer | temper2 | 200 | 3/3 | 2:44 (2:40-2:46) | 6 / 31 | 11 | 4 (4-5) | 16 | 2,030 | 2 | 3 / 0 | 0 (0) |
| Necromancer | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 4 (0) |
| Necromancer | strong | 300 | 3/3 | 5:18 (5:00-6:14) | 34 / 150 | 18 | 4 (4-5) | 16 | 1,197 | 0 | 0 / 0 | 4 (0) |
| Necromancer | temper2 | 300 | 5/5 | 3:40 (3:18-3:42) | 15 / 69 | 16 | 3 (3-6) | 16 | 1,711 | 0 | 2 / 3 | 0 (0) |
| Necromancer | strong | 500 | 4/5 | 8:48 (7:58-9:55) | 48 / 315 | 52 | 4 (3-6) | 15 | 782 | 0 | 0 / 0 | 30 (0) |
| Necromancer | temper2 | 500 | 3/3 | 6:55 (6:51-7:36) | 43 / 247 | 38 | 6 (4-6) | 16 | 1,034 | 0 | 0 / 0 | 6 (0) |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 15 (0) |
| Necromancer | temper2 | 700 | 3/3 | 9:22 (7:24-9:34) | 48 / 336 | 67 | 4 (3-8) | 14 | 773 | 0 | 0 / 0 | 48 (0) |
| Sorceress | mid | 100 | 5/5 | 4:31 (3:38-5:29) | 18 / 111 | 17 | 7 (4-14) | 16 | 1,246 | 0 | 0 / 4 | 0 (0) |
| Sorceress | strong | 100 | 3/3 | 2:28 (2:25-2:42) | 7 / 30 | 1 | 2 (2-3) | 16 | 1,938 | 3 | 3 / 0 | 0 (0) |
| Sorceress | temper2 | 100 | 3/3 | 2:20 (2:12-2:30) | 8 / 19 | 2 | 1 (1-2) | 16 | 2,200 | 2 | 3 / 0 | 0 (0) |
| Sorceress | mid | 200 | 4/5 | 7:45 (6:52-9:05) | 46 / 246 | 54 | 13 (9-19) | 12 | 821 | 0 | 0 / 0 | 70 (0) |
| Sorceress | strong | 200 | 3/3 | 2:52 (2:49-3:02) | 13 / 47 | 3 | 3 (2-5) | 16 | 1,901 | 1 | 3 / 0 | 0 (0) |
| Sorceress | temper2 | 200 | 3/3 | 2:35 (2:34-2:48) | 11 / 33 | 3 | 2 (2-3) | 15 | 2,089 | 1 | 3 / 0 | 0 (0) |
| Sorceress | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 36 (0) |
| Sorceress | strong | 300 | 5/5 | 3:20 (3:03-3:24) | 15 / 71 | 5 | 2 (2-2) | 15 | 1,901 | 0 | 5 / 0 | 2 (0) |
| Sorceress | temper2 | 300 | 3/3 | 2:54 (2:54-2:55) | 14 / 46 | 2 | 2 (2-2) | 16 | 2,059 | 0 | 3 / 0 | 3 (0) |
| Sorceress | strong | 500 | 5/5 | 4:06 (3:43-4:42) | 25 / 96 | 8 | 5 (2-10) | 15 | 1,554 | 0 | 0 / 5 | 0 (0) |
| Sorceress | temper2 | 500 | 5/5 | 3:12 (2:56-3:15) | 15 / 62 | 4 | 2 (1-2) | 16 | 2,015 | 0 | 5 / 0 | 2 (0) |
| Sorceress | strong | 700 | 5/5 | 5:53 (4:25-7:07) | 26 / 176 | 21 | 6 (4-14) | 16 | 1,256 | 0 | 0 / 2 | 18 (0) |
| Sorceress | temper2 | 700 | 5/5 | 3:29 (3:25-3:48) | 18 / 75 | 7 | 2 (1-5) | 16 | 1,952 | 0 | 3 / 2 | 5 (0) |

### Every cell, the branch

| Class | Kit | Tier | Cleared | Clear (range) | Past pace: 1st / 2nd-8th | Mop-up | Boss (range) | Boss life (horde monsters) | Kills/min | Held | +3 / +2 | Deaths (at the boss) |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 100 | 3/3 | 9:26 (9:24-9:28) | 48 / 336 | 65 | 9 (6-10) | 14 | 578 | 0 | 0 / 0 | 0 (0) |
| Barbarian | strong | 100 | 3/3 | 2:32 (2:15-3:09) | 21 / 12 | 1 | 6 (5-9) | 16 | 2,179 | 4 | 3 / 0 | 0 (0) |
| Barbarian | temper2 | 100 | 3/3 | 2:14 (2:08-2:17) | 10 / 9 | 1 | 5 (4-6) | 17 | 2,358 | 6 | 3 / 0 | 0 (0) |
| Barbarian | mid | 200 | 1/5 | 9:48 (9:48-9:48) | 48 / 336 | 74 | 22 (22-22) | 60 | 676 | 0 | 0 / 0 | 0 (0) |
| Barbarian | strong | 200 | 5/5 | 2:34 (2:17-4:10) | 22 / 10 | 2 | 7 (5-12) | 72 | 2,553 | 4 | 4 / 1 | 0 (0) |
| Barbarian | temper2 | 200 | 5/5 | 2:27 (2:18-2:38) | 16 / 15 | 2 | 4 (3-5) | 71 | 2,560 | 5 | 5 / 0 | 0 (0) |
| Barbarian | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 (0) |
| Barbarian | strong | 300 | 5/5 | 2:47 (2:36-5:09) | 28 / 20 | 2 | 9 (6-12) | 95 | 2,560 | 4 | 4 / 0 | 0 (0) |
| Barbarian | temper2 | 300 | 5/5 | 2:26 (2:19-3:46) | 21 / 9 | 1 | 7 (5-10) | 96 | 3,031 | 5 | 3 / 2 | 0 (0) |
| Barbarian | strong | 500 | 4/5 | 5:32 (3:55-7:46) | 40 / 164 | 6 | 14 (11-17) | 85 | 1,620 | 1 | 0 / 1 | 0 (0) |
| Barbarian | temper2 | 500 | 3/3 | 2:42 (2:34-2:51) | 31 / 11 | 1 | 9 (6-12) | 114 | 3,182 | 5 | 3 / 0 | 1 (0) |
| Barbarian | strong | 700 | 4/5 | 5:24 (3:39-9:00) | 48 / 134 | 6 | 23 (15-41) | 116 | 1,885 | 0 | 0 / 1 | 1 (0) |
| Barbarian | temper2 | 700 | 5/5 | 3:12 (2:39-6:49) | 40 / 29 | 3 | 8 (6-16) | 118 | 3,148 | 2 | 4 / 0 | 0 (0) |
| Necromancer | mid | 100 | 3/3 | 6:58 (6:39-8:32) | 37 / 226 | 33 | 7 (4-11) | 14 | 756 | 0 | 0 / 0 | 1 (0) |
| Necromancer | strong | 100 | 3/3 | 2:07 (2:06-2:09) | 3 / 7 | 5 | 5 (4-5) | 17 | 2,368 | 5 | 3 / 0 | 0 (0) |
| Necromancer | temper2 | 100 | 3/3 | 2:01 (1:57-2:03) | 1 / 4 | 2 | 3 (3-6) | 16 | 2,512 | 6 | 3 / 0 | 0 (0) |
| Necromancer | mid | 200 | 1/5 | 9:37 (9:37-9:37) | 48 / 336 | 67 | 18 (18-18) | 102 | 633 | 0 | 0 / 0 | 5 (0) |
| Necromancer | strong | 200 | 3/3 | 3:25 (3:16-3:29) | 14 / 66 | 11 | 4 (4-5) | 71 | 1,817 | 0 | 3 / 0 | 0 (0) |
| Necromancer | temper2 | 200 | 3/3 | 2:40 (2:24-3:24) | 8 / 29 | 6 | 3 (3-4) | 72 | 2,217 | 1 | 3 / 0 | 0 (0) |
| Necromancer | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 41 (0) |
| Necromancer | strong | 300 | 3/3 | 6:30 (6:12-6:58) | 38 / 212 | 22 | 6 (5-20) | 85 | 1,184 | 0 | 0 / 0 | 2 (0) |
| Necromancer | temper2 | 300 | 5/5 | 4:12 (3:49-4:43) | 23 / 96 | 18 | 5 (4-5) | 91 | 1,727 | 0 | 0 / 5 | 1 (0) |
| Necromancer | strong | 500 | 2/5 | 9:39 (9:37-9:41) | 48 / 336 | 83 | 5 (4-5) | 106 | 925 | 0 | 0 / 0 | 36 (0) |
| Necromancer | temper2 | 500 | 3/3 | 9:27 (9:12-9:38) | 48 / 336 | 59 | 5 (3-16) | 96 | 977 | 0 | 0 / 0 | 5 (0) |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 23 (0) |
| Necromancer | temper2 | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 17 (0) |
| Sorceress | mid | 100 | 5/5 | 4:31 (3:38-5:29) | 18 / 111 | 17 | 7 (4-14) | 16 | 1,246 | 0 | 0 / 4 | 0 (0) |
| Sorceress | strong | 100 | 3/3 | 2:28 (2:25-2:42) | 7 / 30 | 1 | 2 (2-3) | 16 | 1,938 | 3 | 3 / 0 | 0 (0) |
| Sorceress | temper2 | 100 | 3/3 | 2:20 (2:12-2:30) | 8 / 19 | 2 | 1 (1-2) | 16 | 2,200 | 2 | 3 / 0 | 0 (0) |
| Sorceress | mid | 200 | 2/5 | 7:42 (7:28-7:55) | 33 / 227 | 63 | 31 (31-31) | 67 | 895 | 0 | 0 / 0 | 30 (0) |
| Sorceress | strong | 200 | 3/3 | 3:04 (3:00-3:06) | 15 / 55 | 3 | 3 (2-5) | 70 | 2,019 | 0 | 3 / 0 | 0 (0) |
| Sorceress | temper2 | 200 | 3/3 | 2:41 (2:40-2:54) | 11 / 37 | 4 | 3 (1-4) | 72 | 2,175 | 1 | 3 / 0 | 0 (0) |
| Sorceress | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 9 (0) |
| Sorceress | strong | 300 | 5/5 | 3:49 (3:34-3:59) | 21 / 84 | 6 | 6 (4-17) | 87 | 1,933 | 0 | 0 / 5 | 0 (0) |
| Sorceress | temper2 | 300 | 3/3 | 3:08 (3:06-3:29) | 15 / 57 | 5 | 3 (2-6) | 89 | 2,209 | 0 | 3 / 0 | 0 (0) |
| Sorceress | strong | 500 | 5/5 | 5:36 (5:03-6:06) | 36 / 158 | 13 | 17 (10-40) | 101 | 1,622 | 0 | 0 / 0 | 0 (0) |
| Sorceress | temper2 | 500 | 5/5 | 4:06 (4:01-4:16) | 26 / 102 | 8 | 3 (3-12) | 105 | 2,133 | 0 | 0 / 5 | 5 (0) |
| Sorceress | strong | 700 | 5/5 | 8:20 (6:30-9:53) | 48 / 280 | 33 | 31 (20-73) | 112 | 1,299 | 0 | 0 / 0 | 21 (0) |
| Sorceress | temper2 | 700 | 5/5 | 5:16 (5:04-5:21) | 35 / 150 | 12 | 7 (4-22) | 111 | 1,924 | 0 | 0 / 0 | 2 (0) |

## What follows the count

- **The most kills a minute** (`src/leaderboard/legit.ts` `killsAMinuteMost`). It was a flat 4,000 (`KILLS_A_MINUTE`). Past T100 a tier holds more monsters, and a hero on the hold kills them as fast as they come: the count (`src/leaderboard/rules.ts` `tierMonsterCount`, the leaderboard's own copy of `tierMonsters`, held equal at every tier by `tests/terrorWaves.test.ts`) over the waves' 99 s (`TIER_FASTEST_WAVES`), a minute. 1.5 times that (`KILLS_COUNT_MARGIN`) holds a tier's elites and minions on top: a clear kills 1.1-1.25 times its count. The cap is 4,000 to about T117, 4,689 at T200, 5,368 at T300, 6,538 at T500 and 7,601 at T700. The branch's fastest clear killed 3,182 a minute (the temper2 Barbarian's T500); part 2's D2b reached 3,995, 5 under the old cap.
- **A clear's gold** (`src/leaderboard/find.ts` `clearGold`), behind `goldAnHourMost` and the `ranks` check. A clear's piles and drops are counted kills; past T100 both come as many times more as the tier holds monsters more (×1.5 at T700). The allowance is 3.15 times tier 90's at T190 (2.9 before) and 7.33 at T300 (6.2), to T500's 20.7 (15). It stays generous for a hero on the hold, whose clears keep their 2:30 while each pays more. Gold an hour rises with kills an hour: the fastest hero's T700 went from 2,618 to 3,148 kills a minute (+20%).
- **An act's experience** (`online/src/runLimits.ts` `actXpMost`, the service's refusal of a run's experience past its acts'). Past the last measured tier it carried T19's; past T100 it now grows by the same count share.
  - Found, not fixed: a hero under 99 earns an act's experience by monlvl.txt's column and her level over the monster's. That is about 1.8 times T19's at T100, 2.5 at T300 and 2.9 at T700 for the same hero and count, while the bound stays T19's ×2. Every hero this deep played at 99, which earns none.
- **The tier time floor** (`TIER_TIME_FLOOR`, 90 s) holds as it was. The waves' 99 s at the soonest (`FASTEST_WAVES`) are unchanged, and the count and the boss only make clears longer.
- **The waves' field** is unchanged (`waveField`, 80 to 150 standing): only each wave's total grows. The standing load and HOR-3421's spawn edge see what they saw. Spawns a second follow the kills, at most +20% for the fastest hero played.
- **Replays** play the same rules from the same seeds, so a run replays as it played. A replay recorded before this build replays under its own build's rules (HOR-8157 owns determinism; nothing of it was touched).
- **The boards past T100** want the reset the owner allowed: every clear past T100 is slower than the same hero's before, and every boss past T100 longer. The `"balance": true` the lead adds with the owner's word does that (`changes/HOR-8136.json` leaves it out).

## Weaker and newer heroes: the pacing arms and the balance check

Nothing up to T100 changed: the count, the boss's players and every server limit pivot there, and the live heroes' 27 T100 runs replayed identically.

- **The pacing arms** (`npm run balance:pacing -- --arms fresh,afk-1 --runs 2`, 14 runs each, on today's worktree and on the branch). The pacing check's own runs aren't seeded, so a class picks other skills from one play to the next. Its first pair read as scatter: the fresh arm's build full at 37:48 against 36:48, the AFK median 116 s against 133 s. So the same arms were played seeded and pinned (`matrix.ts --seed 1 --pin-math`), on both.
  - 26 of the 28 seeded runs were the same on both, to the kill and the drop: all 14 AFK runs and 12 of the 14 fresh runs.
  - The other two (the Barbarian's and the Necromancer's second fresh Normal run) drift mid-run: at minute 31 and minute 13. They drift the same way when today's worktree plays them twice, so it's the harness's own drift, not this change.
  - Seeded, the AFK arm stands 117 s from Act I's start on both (14 of 14 past 60 s). The fresh arm reads the same on both but for those two runs: level 10 at 1:58, kills a minute I 242, II 483, III 729 on both. Its verdicts are 4 PASS, 2 WARN, 10 FAIL today and 6 PASS, 0 WARN, 10 FAIL on the branch, the difference being the drifting Necromancer run. The 10 FAILs are main's (the baseline fails them too).
- **The balance check** (`npm run balance:check`, its fixed heroes, the arena and tiers 1 and 25): **PASS on both**, with the same Moved lines against the 5 Nov baseline (the Assassin's and the Sorceress's arena gains, the Assassin's tier 25: other tickets' since then). Over every class it reads the same on both, but for Hell's kills a minute: 589.9 today and 588.6 on the branch, one drifting run again.

## Risks and what's left

- **The Necromancer.** Corpse Explosion walls first under the count: his temper2 kit's T500 is at its 10 minutes, and T700 is lost. His boss falls in 4-6 s at any life, since his explosions deal a share of the corpses' life. Both wait on his fix (on hold), and part 2's D2b waits on it too.
- **The 10:00 limit.** A boss that is a fight costs the seeds whose horde ends within a minute of the limit: 2 tiers lost of 124 boss fights on the branch (a mid Sorceress at her wall, a strong Barbarian's slowest T700). A hero there clears the tier below and climbs on, as today.
- **Very deep tiers.** The count goes on climbing 4.64 a tier past T700 (10,008 at T1,000, 15,147 at T2,000, 53,442 at T9,999), and the boss's players 8 a tier. Only the live Barbarians stand past T700 today (best T1,195). The kill cap follows the count (48,584 a minute at T9,999), so nothing refuses them; a run there takes longer, as the owner asked.
- **The boards.** Past T100 every clear is slower and every boss longer than before: the boards there want the reset the owner allowed, through `"balance": true`, which the lead adds with the owner's word.
- **The experience bound** (found, not fixed): past T19 a run's act experience is held to T19's measure ×2, while a hero under 99 earns more from about T300 by monlvl.txt's own column. It is untouched by this but for the count's share. A hero that deep is 99 in every run measured.

## The checks

`npx tsc` and `npx tsc -p desktop` pass. `npx vitest run`: 27 tests in 13 files fail, each the same on today's code or alone: the dist/ release layout, rsync, the SQLite fixtures, the D2-table tests (forge, runeword bases, the wiki's Runewords page), timeouts under load (the ladder's Javazon times out at 120 s on today's worktree too), and `tests/replayBox.test.ts`, which passes alone on both. The new tests pass: the count at the named tiers and the leaderboard's copy of it (`tests/terrorWaves.test.ts`), the boss's life at a tier (`tests/terrorRamp.test.ts`), the kill cap and the clear's gold (`tests/leaderboardLegit.test.ts`, `tests/leaderboardFind.test.ts`), and an act's experience (`online/test/runLimits.test.ts`).
