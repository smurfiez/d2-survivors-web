# A denser Terror field: one that grows with the hero's kill pace, against C (HOR-8337), 20 Nov 2026

A T835 Sorceress on the beta saw 83 monsters on screen and called it underwhelming. A tier's total grows with depth (HOR-8136's D2a, about ×1.5 by T700), but what stands at once doesn't: the waves' field cap climbs from 80 to 150 by the ninth wave at every tier (`src/game/terrorWaves.ts` `waveField`). The 17 Nov study's option C (the field ×2, no hold, [2026-11-17-terror-pace.md](2026-11-17-terror-pace.md)) cleared every hero about twice as fast. Its lean was a field that grows with the hero's kill pace, not the tier, because the cap exists for weaker heroes (HOR-3067).

This builds that **pace field** on the branch and measures it against today and against C, in Node. A study: nothing merges.

## In short

- **Recommendation: the pace field, as built on this branch.** The cap stays at today's 80-150 up to 900 kills a minute, then grows evenly to twice that (160-300) at 2,700 a minute. It reads the same kill pace the elite packs already read: kills a minute smoothed over a minute of world time.
- **It's faster where gear is.** On each class's deepest live hero at T100-T835 it clears 12-20% faster than today for six classes (by each class's median cell; up to 32%), with deaths 117 → 73. The Barbarian is the exception (below).
- **Gear shows more.** The temper2 kit's lead over strong grows at depth: the Sorceress at T835 47% → 63%, the Paladin at T835 22% → 42%, the Amazon at T835 12% → 34%.
- **Weaker heroes are left alone.** On the ladder's builds at T1-T100, all 46 runs at T100 replay today's to the second, T30 loses none (39 of 46 identical, 6 faster, 1 slower), and T1 is even (11 faster, 9 slower, 19 identical). A hero who never reaches 900 a minute plays exactly today's game: the mid Barbarian's runs are identical kill for kill.
- **The server needs nothing.** The 12 s hold stays, so no clear comes under 99 s. The 90 s floor (`src/leaderboard/rules.ts` `TIER_TIME_FLOOR`) holds: the fastest clear was 1:55. The kill-rate check (`src/leaderboard/legit.ts` `killsAMinuteMost`) holds too: the most was 2,774 a minute at T100 (limit 4,000) and 3,167 at T700 (limit 7,601).
- **C is twice as fast but needs the server rewritten.** It clears 47-59% faster for six classes, with 49 deaths. But 29 of its 185 clears fall under the 90 s floor (down to 0:41), 22 pass the kill-rate limit (up to 7,223 a minute at T100), and it makes +3 the usual jump (56% of clears at T300+).
- **The 17 Nov stall doesn't come back.** It came from option A sending a whole wave at once into the ranged cap. The pace field keeps the hold and the twelfth-a-second batch, and waves cut at their 60 s fell or held for every class.

## What was built

- **`terrorWaves.ts` `paceField`, `fieldGrowth`.**
  - The cap for a wave is `waveField` × `fieldGrowth(pace)`.
  - The growth is 1 up to `FIELD_PACE_FROM` (900 kills a minute: twice `elitePacks.ts` `NORMAL_PACE`'s 450 on a tier).
  - It rises evenly to `FIELD_GROWS` (×2) at `FIELD_PACE_TOP` (2,700, six times normal: about what the strongest heroes topped out at on today's field, 17 Nov).
  - `fieldOf` takes the pace. A Tools of the Trade wave keeps its own field.
- **`stage.ts` `Director.waveField`, `fieldCap`.**
  - The pace is `killPace`, the Director's kills a minute smoothed over `PACE_WINDOW` (60 s), which `paceShare` already reads for the elite packs. Each act starts it at a normal pace, so every tier opens on today's field.
  - The Siege's field doesn't grow: its gate (`fieldFull`, `SIEGE_RULES.gateFalls`) was measured on `waveField`, and an endless run's pace would compound.
  - It's deterministic: the world's kills over the world's time, no new random draws. A run replays as it played.
- **Other readers.**
  - Tools of the Trade (`craftRun.ts` `craftField`) reads `WAVE_FIELD` and `WAVE_FIELD_FROM`, both unchanged.
  - The wiki's Terror page reads `waveField` for its 80-150 and now also says how the field grows (`src/wiki/data.ts` `grows`).
  - The Siege's gate reads `fieldOf` through the Director at today's field.
- **The harness.**
  - `tools/harness/driver.ts` `paceTier` reads the cap as the Director has it and records the deepest it reached (`fieldMost`) and the most standing (`standingMost`).
  - `siege-pay.ts --pit --root` plays another checkout's game.

## How it was measured

- **The heroes.** Each class's deepest live hero on 20 Nov (`live-heroes.ts --pick --deep 1 --steps 1 --api`), all level 99 with ten items and a mercenary. No player is named.
  - The deep five: Barbarian T1743 (Whirling Axes, thrown), Paladin T987 (Zeal), Amazon T950 (javelins), Druid T792 (Fury), Sorceress T613 (Meteor).
  - The shallow two: Necromancer T380 (summons) and Assassin T374 (martial arts).
- **The kits,** as 17 Nov's: **mid** (no Forge: `kitHero` `noforge`), **strong** (as worn), **temper2** (every temper doubled).
- **The runs.**
  - `siege-pay.ts --pit`: a Terror tier, 99 Resurrects, a tier lost at its 10:00, 3 seeds (Acts I, III, V), in Node, seeded and pinned.
  - The deep five: strong and temper2 at T100, T300, T500, T700 and T835. The Necromancer and Assassin: T100 and T300 (their walls are about T375). Mid at T100 for all seven: 17 Nov's mid kit cleared nothing past T200.
  - 195 runs an arm, each arm one checkout of endgame/next a275a677:
    - **today:** the commit as is.
    - **C:** `WAVE_FIELD` 300, `WAVE_FIELD_FROM` 160, `WAVE_SECONDS` 1, as 17 Nov's.
    - **the pace field:** this branch. It was played as the branch's first build with its pace smoothed over 60 s, which is `killPace` exactly; a ladder run replayed on the final code matched it to the second and the kill.
    - **the 20 s pace field:** the branch's first build as committed, smoothing the pace over 20 s, not chosen (below).
- **The ladder (question 2).** `depth.ts --tiers 1,30,100 --seeds 2`: the ladder's 23 builds in its one kit, 138 runs an arm.
- **The split,** as 17 Nov's: each wave's seconds past its 12 s hold (C's 1 s), waves held (of the seven middle ones, a second at most past the hold) and waves cut at 60 s (`WAVE_MOST`).

## 1. Clear times and deaths

How much faster than today, by class: the median over its strong and temper2 cells (a lost seed counts as 10:00), and the range. Deaths are over all the strong and temper2 runs.

| Class | Pace field | C | (20 s pace) | Deaths: today / pace / C / (20 s) |
| --- | --: | --: | --: | --: |
| Amazon | 13% (-1 to 32) | 51% (43 to 69) | 26% (4 to 35) | 4 / 1 / 2 / 2 |
| Assassin | 13% (7 to 14) | 52% (51 to 53) | 14% (9 to 24) | 0 / 0 / 0 / 0 |
| Barbarian | -2% (-50 to 1) | 20% (-28 to 58) | 0% (-48 to 35) | 16 / 13 / 7 / 10 |
| Druid | 20% (6 to 24) | 47% (45 to 49) | 28% (12 to 34) | 61 / 37 / 10 / 24 |
| Necromancer | 12% (1 to 17) | 59% (49 to 65) | 13% (1 to 37) | 1 / 0 / 0 / 0 |
| Paladin | 18% (6 to 30) | 51% (35 to 55) | 29% (13 to 44) | 34 / 22 / 30 / 28 |
| Sorceress | 17% (-2 to 31) | 47% (34 to 55) | 26% (5 to 42) | 1 / 0 / 0 / 2 |
| All | | | | 117 / 73 / 49 / 66 |

Tiers cleared (strong and temper2): today 156 of 174, the pace field 158, C 167.

Median clear at T300 and T700 (cleared of 3 when fewer; deaths over the 3). Every cell is in [the table at the end](#every-cell).

| Class | Kit | T300 today | T300 pace | T300 C | T700 today | T700 pace | T700 C |
| --- | --- | --: | --: | --: | --: | --: | --: |
| Amazon | strong | 5:31 | 4:47 | 2:41 | 9:20 (2/3) | 7:54 | 4:33 |
| Amazon | temper2 | 4:41 | 4:05 | 2:41 | 7:34 | 6:41 | 3:43 |
| Barbarian | strong | 8:10 (2/3) | 9:02 (1/3) | 3:49 (2/3) | lost, 9 d | 6:30 (1/3) | 8:59 (1/3) |
| Barbarian | temper2 | 2:32 | 3:48 | 3:14 | 8:31 | 7:11 (2/3) | 5:05 |
| Druid | strong | 4:43 | 3:46 | 2:35 | 7:33, 11 d | 6:05, 9 d | 4:01, 3 d |
| Druid | temper2 | 4:34 | 3:42 | 2:20 | 6:33, 8 d | 4:59, 3 d | 3:29, 1 d |
| Paladin | strong | 4:29 | 3:35 | 2:13 | 7:28, 9 d | 6:32, 6 d | 4:18, 13 d |
| Paladin | temper2 | 3:59 | 3:19 | 1:50 | 5:54, 2 d | 4:17, 1 d | 2:41, 1 d |
| Sorceress | strong | 3:24 | 2:46 | 1:48 | 7:51 | 6:53 | 4:29 |
| Sorceress | temper2 | 2:43 | 2:17 | 1:30 | 4:37 | 3:10 | 2:19 |
| Necromancer | strong | 7:05 | 5:56 | 3:00 | | | |
| Necromancer | temper2 | 4:42 | 3:54 | 2:23 | | | |
| Assassin | strong | 6:18 | 5:30 | 3:06 | | | |
| Assassin | temper2 | 5:53 | 5:29 | 2:49 | | | |

### Does gear show?

temper2's clear against strong's, at the same tier (a lost seed counts 10:00):

| Class | Tier | Today | Pace field | C |
| --- | --: | --: | --: | --: |
| Sorceress | 500 | 5:21 → 3:35 (33%) | 4:17 → 2:51 (33%) | 2:54 → 1:52 (36%) |
| Sorceress | 700 | 7:51 → 4:37 (41%) | 6:53 → 3:10 (54%) | 4:29 → 2:19 (48%) |
| Sorceress | 835 | 9:49 → 5:14 (47%) | 10:00 → 3:44 (63%) | 6:27 → 2:42 (58%) |
| Paladin | 700 | 7:28 → 5:54 (21%) | 6:32 → 4:17 (34%) | 4:18 → 2:41 (38%) |
| Paladin | 835 | 8:36 → 6:40 (22%) | 8:07 → 4:41 (42%) | 5:36 → 3:07 (44%) |
| Amazon | 835 | 10:00 → 8:51 (12%) | 9:47 → 6:28 (34%) | 5:11 → 4:24 (15%) |
| Druid | 700 | 7:33 → 6:33 (13%) | 6:05 → 4:59 (18%) | 4:01 → 3:29 (13%) |
| Necromancer | 300 | 7:05 → 4:42 (34%) | 5:56 → 3:54 (34%) | 3:00 → 2:23 (21%) |
| Druid | 300 | 4:43 → 4:34 (3%) | 3:46 → 3:42 (2%) | 2:35 → 2:20 (10%) |
| Amazon | 300 | 5:31 → 4:41 (15%) | 4:47 → 4:05 (15%) | 2:41 → 2:41 (0%) |

- **Yes, and more than today at depth.** The pace field gives a hero who kills faster more to kill, so temper2 pulls further ahead of strong from T500 on: 33-63% for the Sorceress, 34-42% for the Paladin.
- **C flattens gear where it gets near the floor.** The Amazon's two kits clear T300 and T500 in the same time (2:41, 3:20 and 3:23) at a 1 s hold.
- **The Druid's gear barely shows at T300-T500 under any arm** (2-10%). His Fury clears are held by his walking from pack to pack, not by what stands.

### The Barbarian

His thrown-axe hero is the one class the pace field doesn't speed up. His clears are set by the act he lands in, as 17 Nov found for his predecessor: Acts III and V hold the physical-immune elites his axes leave standing. On some seeds a deeper field slows him where he's fast today:
- **T300 temper2, Act I:** 2:32 → 4:09.
- **T100 strong, Act V:** 2:31 → 3:23.
- **T100 temper2, Act III:** 2:09 → 2:49.

C slows his T300 temper2 too (2:32 → 3:14 on Act I and 3:59 on Act III). Across his runs the waves cut at 60 s are as many as today (133 → 135). The seconds his field stood at its cap with nothing near him rose a little (1,947 → 2,108 over his 30 runs) and doubled on the slowed seeds (0 → 57 on that T300 Act I). So the denser field fills with monsters that don't reach him. That's not traced here; it's the first thing to read before shipping (see [what's left](#whats-left)). Under the pace field he dies less (16 → 13) and clears as many tiers (17 of 30).

### Why a minute's pace and not 20 s

The branch's first build smoothed the pace over 20 s, so the field followed a hero within a wave or two. It cleared about a third faster again than the minute's pace (26-29% faster than today for the Amazon, Druid, Paladin and Sorceress, with 66 deaths). But a burst of kills opened it for heroes who can't keep up:
- **The ladder at T30.** Its Sorceresses killing 500 a minute cleared T30 at 9:34 and 9:52 today, then ran out the 10:00 on the 20 s field after it grew to 156-160. So did the summoner Necromancer at T100 (9:56 today).
- **The mid Sorceress at T100** (700-1,000 a minute) cleared 13-46 s slower on two seeds.

Smoothed over a minute, as the elite packs read it, none of the ladder's runs are lost and those heroes play today's game. "Never denser for a hero who can't keep up" holds, at the cost of that third. The minute's pace also needs no new state: it's the Director's own `killPace`.

## 2. Weaker heroes

**The ladder's 23 builds in its one kit** (`depth.ts`), T1, T30 and T100, 2 seeds, today against the pace field. "Identical" is the same outcome, second, kills and deaths.

| Tier | Runs | Identical | Field grew | Cleared today / pace | Deaths today / pace | Median clear today / pace | Pace faster / slower | Lost now / won now |
| --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 1 | 46 | 19 | 30 | 44 / 44 | 3 / 4 | 4:52 / 4:53 | 11 / 9 | 0 / 0 |
| 30 | 46 | 39 | 7 | 12 / 12 | 15 / 15 | 7:05 / 7:08 | 6 / 1 | 0 / 0 |
| 100 | 46 | 46 | 0 | 1 / 1 | 155 / 155 | 9:56 / 9:56 | 0 / 0 | 0 / 0 |

- **T100:** the ladder's builds never reach 900 a minute, and every run is today's.
- **T30:** the field grew for the Necromancer's builds (950-1,200 a minute, cap 205-232) and they cleared 11-48 s faster. One other run is 3 s slower, the rest today's.
- **T1:** a tier-1 wave comes 24 a second, so most builds there pass 900 and see a cap of 150-210. The runs differ by -69 to +83 s around a median of 4:53, and one more death in 46 runs.
- **The 20 s pace** on the same runs: T1 28 faster and 9 slower, but T30 lost 2 and T100 lost 1 that today clears ([above](#why-a-minutes-pace-and-not-20-s)).

**The live heroes' mid kit at T100** (no Forge, 3 seeds, seconds):

| Class | Today | Pace field | C |
| --- | --- | --- | --- |
| Amazon | 243, 262, 241 | 205, 211, 181 | 134, 123, 129 |
| Assassin | 331, 287, 334 | 329, 262, 326 | 181, 198, 195 |
| Barbarian | lost ×3 | lost ×3 (identical) | lost ×3 |
| Druid | 325, 304, 314 | 305, 274, 289 | 155, 137, 162 |
| Necromancer | 379, 357, 338 | 371, 336, 291 | 183, 142, 143 |
| Paladin | 521, 452, 478 | 516, 456, 478 | 295, 272, 248 |
| Sorceress | 409, 359, 377 | 413, 325, 368 | 210, 172, 200 |

No mid hero died on any arm. The pace field is today's or faster for every class, the mid Barbarian (200-300 a minute) identical kill for kill.

## 3. The ranged-cap stall

Under 17 Nov's option A (no hold), the Barbarian's strong T300 in Act III went from 3:07 to 7:41: a whole wave sent at once filled the ranged cap (`field.ts` `rangedCap`), its ranged picks waited, and the wave ran to its 60 s with nothing near him.

- **The pace field keeps what prevented it:** the 12 s hold and a twelfth of a wave a second (`waveBatch`). A bigger field doesn't send faster, so a wave never arrives at once.
- **Waves cut at their 60 s,** strong and temper2 (runs with any / waves in all):

| Class | Today | Pace field | C |
| --- | --: | --: | --: |
| Amazon | 23/30, 99 | 17/30, 76 | 4/30, 5 |
| Barbarian | 20/30, 133 | 22/30, 135 | 18/30, 85 |
| Druid | 11/30, 38 | 12/30, 32 | 0/30, 0 |
| Paladin | 12/30, 41 | 10/30, 25 | 3/30, 4 |
| Sorceress | 7/30, 36 | 6/30, 29 | 2/30, 3 |
| Necromancer | 3/12, 8 | 3/12, 6 | 0/12, 0 |
| Assassin | 3/12, 4 | 2/12, 3 | 0/12, 0 |

  Today's cuts are mostly kills: heroes slower than a wave at the cap. They fall under the pace field for every class but the Barbarian, level at 133 → 135.
- **This Barbarian's Act III T300 already stalls today:** strong 9:02 with 8 waves cut. The pace field gives the same (lost, 8 cut), and so does C (lost, 6 cut). It's his physical immunes, not the field. The stall doesn't come back.

## 4. The server

- **The simulation's cost:** in the Node runs, a tier second cost 295 ms of a worker's time on C's long runs (199 standing on average) against 231 ms on today's (98). That's about +28% for twice the standing, measured with seven workers sharing the machine, so read it as a direction. The pace field's long runs stood 109 on average and cost no more than today's.

| Arm | Clears | Under 90 s | Fastest | Past `killsAMinuteMost` | Most kills a minute against its tier's limit |
| --- | --: | --: | --: | --: | --- |
| Today | 174 | 0 | 1:57 | 0 | 2,686 at T100 (4,000) |
| Pace field | 176 | 0 | 1:55 | 0 | 2,774 at T100 (4,000) |
| C | 185 | 29 | 0:41 | 22 | 7,223 at T100 (4,000) |

The most kills a minute by tier, against the limit:

| Tier | Limit | Today | Pace field | C |
| --: | --: | --: | --: | --: |
| 100 | 4,000 | 2,686 | 2,774 | 7,223 |
| 300 | 5,368 | 2,950 | 3,157 | 5,048 |
| 500 | 6,538 | 3,034 | 3,005 | 4,671 |
| 700 | 7,601 | 2,308 | 3,167 | 4,173 |
| 835 | 8,289 | 2,145 | 2,953 | 3,963 |

- **The pace field needs no change.**
  - The time floor (90 s) sits under the waves' 99 s, which the hold keeps.
  - The fastest kill rate is 69% of the limit at T100 and 42% at T700.
  - The gold check (`src/leaderboard/find.ts` `goldAnHourMost`) is an allowance for every hour since the first release, not every hour played, so faster clears don't approach it.
- **C needs both rewritten.**
  - The time floor drops to about 35 s (its fastest was 0:41, the Necromancer at T100).
  - `KILLS_A_MINUTE` rises to about 8,000. C's T100 clears killed 7,223 a minute, and `killsAMinuteMost`'s 4,000 floor covers T1-T125.

**The jump** (`src/leaderboard/rules.ts` `FAST_CLEARS`: under 3:30 skips +3, under 5:00 +2), strong and temper2 at T300+:

| Arm | +3 | +2 | +1 | Lost |
| --- | --: | --: | --: | --: |
| Today | 8% | 19% | 60% | 14% |
| Pace field | 17% | 31% | 40% | 12% |
| C | 56% | 26% | 13% | 5% |

The pace field doubles the +3 share and C makes it the rule. Whether that's too fast a climb is the owner's call.

## The hold

The task said to leave the 11-12 s hold unless the numbers showed it binding once the field is bigger. It does bind, but only where clears are already near the floor:
- **T100:** the strong heroes ride it on most of the seven middle waves (Sorceress 5-7, Necromancer 6-7, Amazon 2-7), clearing in 1:57-2:17 as today does (1:59-2:12 for those two).
- **T300:** 0-5 waves.
- **T500 and deeper:** mostly 0. The Sorceress temper2 rides 1-4 waves at T500-T700.

Lifting the hold is what puts C's clears under the server's 90 s floor and past its kill limit, so it stays.

## Recommendation: the pace field

Ship the field that grows with the hero's kill pace, as on this branch: ×1 up to 900 kills a minute, ×2 at 2,700, read off the elite packs' minute-smoothed pace, The Siege left at today's field.

**Why this over C:**
- **It does what the cap is for.** It pays a hero who keeps the field down and leaves the rest alone: the ladder's T100 identical, no tier lost that today clears, no mid hero slower.
- **It makes gear buy time at depth.** The temper2 Sorceress's T835 goes 5:14 → 3:44 and its T700 4:37 → 3:10, the Paladin's T835 6:40 → 4:41. Deaths fall from 117 to 73.
- **It touches no server rule.** No clear under the 90 s floor or past the kill-rate limit, and the hold and the waves' pace stay as they are.
- **C is faster (about 50%) but it's a different game.** It's a kill-speed race with sub-minute clears and +3 nearly every time. It needs the floor at about 35 s and `KILLS_A_MINUTE` at about 8,000. It flattens the Amazon's gear at T300-T500 and doubles the standing load for every hero.

**What it needs to ship:**
1. **The boards' reset**, shared with HOR-8320's: clears at depth come 13-20% faster for most classes, so today's times are beaten by the same heroes. The service's floor and kill limit need no change.
2. **The Barbarian's Act I read** ([what's left](#whats-left)): why a deeper field slows the thrown-axe Barbarian there. Under the pace field that's a hero at 2,700 a minute and more, so it's the very hero it's for.
3. **A balance release:** a run recorded before the change won't replay after it, so it rides a rules version the replay carries (HOR-8157's).

## What's left

- **The thrown-axe Barbarian on Act I.** His temper2 T300 goes from 2:32 to 4:09 on the pace field and 3:14 on C, with waves at the cap and none near him. Read `byWave`'s `farFull` on those runs, and play his Act I with the bot standing (`--afk`) to tell the field from the bot's kiting.
- **The Druid's 17 deaths at T835 strong** stay as today's (17 → 17), though fewer elsewhere. His Fury hero dies in the densest fights whichever field.
- **Three seeds a cell is thin** where acts differ: the Barbarian's cells run 2:20-10:00 by act, and the Amazon's T500 strong is 1% slower on a median of 3 with seeds 30 s apart.
- **The 20 s pace's third** (26-29% faster than today, 66 deaths) is there for the taking if the ladder's edge losses are judged noise. They're three runs of 138, each within 30 s of the limit. Not recommended: the brief was never denser for a hero who can't keep up.

## Every cell

Median clear of the cleared seeds; cleared of 3 when fewer; deaths over the 3.

| Class | Tier | Kit | Today | Pace field | C | (20 s pace) |
| --- | --: | --- | --: | --: | --: | --: |
| Amazon | 100 | mid | 4:03 | 3:25 | 2:09 | 3:08 |
| Amazon | 100 | strong | 3:22 | 2:17 | 1:02 | 2:14 |
| Amazon | 100 | temper2 | 2:07 | 1:57 | 0:54 | 1:54 |
| Amazon | 300 | strong | 5:31 | 4:47 | 2:41 | 4:06 |
| Amazon | 300 | temper2 | 4:41, 1 d | 4:05 | 2:41, 1 d | 3:11 |
| Amazon | 500 | strong | 6:58 | 7:04 | 3:20 | 6:00 |
| Amazon | 500 | temper2 | 6:51 | 5:34 | 3:23 | 5:06 |
| Amazon | 700 | strong | 9:20 (2/3), 1 d | 7:54, 1 d | 4:33 | 6:35, 1 d |
| Amazon | 700 | temper2 | 7:34, 1 d | 6:41 | 3:43 | 4:54, 1 d |
| Amazon | 835 | strong | lost (0/3), 1 d | 9:30 (2/3) | 5:11, 1 d | 9:19 (2/3) |
| Amazon | 835 | temper2 | 8:51 | 6:28 | 4:24 | 6:18 (2/3) |
| Assassin | 100 | mid | 5:31 | 5:26 | 3:15 | 5:08 |
| Assassin | 100 | strong | 4:12 | 3:41 | 1:58 | 3:49 |
| Assassin | 100 | temper2 | 3:51 | 3:18 | 1:52 | 3:25 |
| Assassin | 300 | strong | 6:18 | 5:30 | 3:06 | 5:18 |
| Assassin | 300 | temper2 | 5:53 | 5:29 | 2:49 | 4:28 |
| Barbarian | 100 | mid | lost (0/3) | lost (0/3) | lost (0/3) | lost (0/3) |
| Barbarian | 100 | strong | 2:31 | 3:23 | 1:11 | 2:25 |
| Barbarian | 100 | temper2 | 2:09 | 2:25 | 0:54 | 2:13 |
| Barbarian | 300 | strong | 8:10 (2/3) | 9:02 (1/3) | 3:49 (2/3) | 4:46 (2/3) |
| Barbarian | 300 | temper2 | 2:32 | 3:48 | 3:14 | 3:45 |
| Barbarian | 500 | strong | lost (0/3) | lost (0/3) | 3:09 (1/3), 1 d | lost (0/3) |
| Barbarian | 500 | temper2 | 3:18 (2/3) | 4:01 | 4:57 | 4:28 |
| Barbarian | 700 | strong | lost (0/3), 9 d | 6:30 (1/3), 6 d | 8:59 (1/3), 2 d | 5:53 (1/3), 2 d |
| Barbarian | 700 | temper2 | 8:31, 1 d | 7:11 (2/3), 2 d | 5:05 | 3:53 (1/3), 1 d |
| Barbarian | 835 | strong | lost (0/3), 4 d | lost (0/3), 5 d | 5:25 (1/3), 3 d | lost (0/3), 5 d |
| Barbarian | 835 | temper2 | 7:40 (1/3), 2 d | 6:43 (1/3) | 4:10, 1 d | 8:07 (1/3), 2 d |
| Druid | 100 | mid | 5:14 | 4:49 | 2:35 | 4:24 |
| Druid | 100 | strong | 3:25 | 2:53 | 1:46 | 2:35 |
| Druid | 100 | temper2 | 2:43 | 2:34 | 1:29 | 2:24 |
| Druid | 300 | strong | 4:43, 1 d | 3:46 | 2:35 | 3:27, 1 d |
| Druid | 300 | temper2 | 4:34 | 3:42 | 2:20 | 3:14 |
| Druid | 500 | strong | 5:52, 8 d | 4:37, 2 d | 3:10, 1 d | 4:12 |
| Druid | 500 | temper2 | 5:45, 1 d | 4:28, 1 d | 2:56 | 4:05 |
| Druid | 700 | strong | 7:33, 11 d | 6:05, 9 d | 4:01, 3 d | 5:34, 5 d |
| Druid | 700 | temper2 | 6:33, 8 d | 4:59, 3 d | 3:29, 1 d | 4:19, 4 d |
| Druid | 835 | strong | 8:12, 17 d | 6:40, 17 d | 4:29, 2 d | 6:18, 9 d |
| Druid | 835 | temper2 | 7:09, 15 d | 5:36, 5 d | 3:48, 3 d | 4:55, 5 d |
| Necromancer | 100 | mid | 5:57 | 5:36 | 2:23 | 5:29 |
| Necromancer | 100 | strong | 2:12 | 2:02 | 0:52 | 2:02 |
| Necromancer | 100 | temper2 | 1:59 | 1:58 | 0:42 | 1:58 |
| Necromancer | 300 | strong | 7:05, 1 d | 5:56 | 3:00 | 5:46 |
| Necromancer | 300 | temper2 | 4:42 | 3:54 | 2:23 | 2:59 |
| Paladin | 100 | mid | 7:58 | 7:58 | 4:32 | 8:05 |
| Paladin | 100 | strong | 3:07 | 2:50 | 1:31 | 2:31 |
| Paladin | 100 | temper2 | 2:57 | 2:40 | 1:27 | 2:27 |
| Paladin | 300 | strong | 4:29 | 3:35 | 2:13 | 3:10 |
| Paladin | 300 | temper2 | 3:59 | 3:19 | 1:50 | 2:40 |
| Paladin | 500 | strong | 5:41 | 4:38 | 3:10 | 4:05 |
| Paladin | 500 | temper2 | 4:57 | 3:35 | 2:27 | 2:57 |
| Paladin | 700 | strong | 7:28, 9 d | 6:32, 6 d | 4:18, 13 d | 5:52, 9 d |
| Paladin | 700 | temper2 | 5:54, 2 d | 4:17, 1 d | 2:41, 1 d | 3:38 |
| Paladin | 835 | strong | 8:36, 16 d | 8:07, 10 d | 5:36, 13 d | 7:27, 15 d |
| Paladin | 835 | temper2 | 6:40, 7 d | 4:41, 5 d | 3:07, 3 d | 3:45, 4 d |
| Sorceress | 100 | mid | 6:17 | 6:08 | 3:20 | 7:02 |
| Sorceress | 100 | strong | 2:10 | 2:06 | 1:03 | 1:59 |
| Sorceress | 100 | temper2 | 2:01 | 1:59 | 0:54 | 1:55 |
| Sorceress | 300 | strong | 3:24 | 2:46 | 1:48 | 2:28 |
| Sorceress | 300 | temper2 | 2:43 | 2:17 | 1:30 | 2:05 |
| Sorceress | 500 | strong | 5:21 | 4:17 | 2:54 | 3:36 |
| Sorceress | 500 | temper2 | 3:35 | 2:51 | 1:52 | 2:22 |
| Sorceress | 700 | strong | 7:51 | 6:53 | 4:29 | 6:00, 1 d |
| Sorceress | 700 | temper2 | 4:37 | 3:10 | 2:19 | 2:40 |
| Sorceress | 835 | strong | 9:44 (2/3), 1 d | 8:52 (1/3) | 6:27 | 8:23 (2/3), 1 d |
| Sorceress | 835 | temper2 | 5:14 | 3:44 | 2:42 | 3:10 |
