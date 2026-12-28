# A Terror field that grows with the tier, on top of the pace field (HOR-8337), 26 Nov 2026

The 20 Nov study built and recommended the **pace field**: the waves' cap (80 climbing to 150 by the ninth wave, `src/game/terrorWaves.ts` `waveField`) grows with the hero's minute kill pace, up to twice it ([2026-11-20-terror-density.md](2026-11-20-terror-density.md)). The owner then asked for the cap to grow with the tier too. On 21 Nov, on raising it with the tier: "yes thats what i want! i have the hero to feel overwelmed". A T835 wave today holds 1,013 monsters and comes 83 at a time.

This builds the **tier field** on top of the pace field and measures it, in Node, against today and the pace field alone. A study: nothing merges.

## In short

- **Recommendation: the tier field, as built on this branch, at ×3 at most.** Past tier 100 the cap grows as the wave does (×1.4 at T300, ×1.98 at T700, ×2.16 at T835), times the pace field's growth, held to three times `waveField`: 240 climbing to 450.
- **The crowd triples at depth.** On the deep heroes at T700-T1000 an average of 225-249 stand at once, peaking at 415-435 (today: 99-104 on average, 150 at most).
- **It clears twice as fast.** Each class's median cell clears 43-62% faster than today on the deep heroes, T300-T1000 (the pace field alone: 13-25%). The Barbarian is the exception: by median 0%, but he clears 15 of his 30 runs where today he clears 5.
- **Fewer deaths, more tiers.** Deaths 99 → 73 over 150 runs; cleared 113 → 135. The Druid's deaths fall 40 → 7. The Amazon clears T835 and T1000 strong, which she loses today.
- **Gear still shows.** temper2's lead over strong holds or grows at depth: the Paladin at T835 43%, the Sorceress at T835 51%, the Amazon at T1000 51%.
- **Weaker heroes are left alone.** Up to T100 the tier's growth is 1, so the ladder's builds meet the pace field alone. No tier is lost at T1 or T30. At T100 one run in 46 is lost: the summoner Necromancer, who clears at 9:52 today, runs out the 10:00 when the pace field grows his cap by one monster ([2. Weaker heroes](#2-weaker-heroes)).
- **The server needs nothing.** No clear comes under the 90 s floor (the fastest was 1:59). Kills a minute peak at 4,504 at T835, 54% of its limit. The hold, the waves' batches and every leaderboard rule stay as they are.
- **The +3 jump becomes the usual clear.** At T300-T1000, 60% of clears come under 3:30 (today 7%, the pace field 15%). How fast heroes climb after the reset is the owner's call ([the jump](#the-jump)).

## What was built

- **`terrorWaves.ts` `tierGrowth`, `FIELD_MOST`, `fieldGrowth`, `grownField`.**
  - `tierGrowth(size)`: 1 up to tier 100 (`DEEP_FROM`), then a wave's size over tier 100's (470). So the field stands the same share of its wave at every depth. HOR-8136 made a tier's count climb past 100 while its field stood still.
  - `paceGrowth(pace)`: the pace field as the study built it (1 up to 900 kills a minute, ×2 at 2,700).
  - `fieldGrowth = min(FIELD_MOST, tierGrowth × paceGrowth)`, `FIELD_MOST` 3. Past about T1,500 the tier alone stands at 3, and the pace adds nothing.
  - `fieldOf(w, pace)`: a wave's own field (Tools of the Trade's) never grows; without a pace (The Siege's) it's `waveField`'s at every tier.
- **`stage.ts` `Director.waveField`.** The tier's waves pass the Director's `killPace`; The Siege passes none, so its gate keeps the field it was measured on (HOR-8245).
- **The wiki's Terror page** says the field grows past tier 100, about ×2 at tier 700, and at most ×3 with the pace (`src/wiki/data.ts` `grows`).
- **Nothing of the hero moves** (the owner's rule, HOR-5902): only how many monsters stand at once.

## How it was measured

- **The heroes.** Each class's deepest live hero on 26 Nov (`live-heroes.ts --pick --deep 1 --steps 1 --api`): the same seven as 20 Nov. Barbarian T1743 (thrown axes), Paladin T990 (Zeal), Amazon T950 (javelins), Druid T792 (Fury), Sorceress T617 (Meteor), Necromancer T386 (summons), Assassin T374 (martial arts). No player is named.
- **The kits:** strong (as worn) and temper2 (every temper doubled), as the 17 and 20 Nov studies. The mid kit (no Forge) plays T100, where the tier's growth is 1, so it wasn't replayed.
- **The runs.** `siege-pay.ts --pit` (a Terror tier, 99 Resurrects, lost at its 10:00, Acts I, III and V by seed, in Node, seeded and pinned):
  - the deep five at T300, T500, T700 and T835;
  - the Amazon, Barbarian and Paladin at T1000;
  - the Necromancer and Assassin at T300.
- **The arms:** 150 runs each, every one on a worktree of batch/next 8542a5e35, played the same night on the Mac, 2 workers:
  - **today:** batch/next as is;
  - **the pace field:** the study's commits on it;
  - **the tier field:** this branch (`FIELD_MOST` 3);
  - **the tier field ×2:** this branch with `FIELD_MOST` 2, for the owner to see the knob.
- **The ladder:** `depth.ts --tiers 1,30,100 --seeds 2`, the ladder's 23 builds in its one kit, today and the tier field, 138 runs each.

## 1. Clear times and deaths

How much faster than today, by class: the median over its cells (each cell the median of its 3 seeds, a lost seed counted 10:00), and the range. Deaths over all its runs.

| Class | Pace field | Tier field | Tier field ×2 | Deaths: today / pace / tier / ×2 | Cleared: today / tier |
| --- | --: | --: | --: | --: | --: |
| Amazon | 13% (0 to 36) | 62% (37 to 70) | 51% (20 to 56) | 2 / 1 / 1 / 1 | 21 / 30 of 30 |
| Assassin | 20% (20 to 21) | 43% (41 to 46) | 40% (39 to 41) | 0 / 0 / 0 / 0 | 6 / 6 of 6 |
| Barbarian | 0% (-32 to 31) | 0% (-2 to 57) | 0% (-2 to 42) | 5 / 8 / 18 / 19 | 5 / 15 of 30 |
| Druid | 20% (14 to 23) | 55% (40 to 60) | 45% (38 to 48) | 40 / 35 / 7 / 13 | 24 / 24 of 24 |
| Necromancer | 25% (24 to 26) | 48% (41 to 54) | 46% (42 to 49) | 2 / 0 / 0 / 2 | 6 / 6 of 6 |
| Paladin | 19% (4 to 31) | 50% (35 to 62) | 42% (29 to 53) | 49 / 53 / 44 / 54 | 29 / 30 of 30 |
| Sorceress | 19% (0 to 36) | 52% (26 to 56) | 42% (26 to 49) | 1 / 0 / 3 / 1 | 22 / 24 of 24 |
| All | | | | 99 / 97 / 73 / 90 | 113 / 135 of 150 |

The deepest cells, median clear (cleared of 3 when fewer, deaths over the 3):

| Class | Tier | Kit | Today | Pace field | Tier field |
| --- | --: | --- | --: | --: | --: |
| Amazon | 835 | strong | lost (0/3) | 9:02 (2/3) | 4:06 |
| Amazon | 1000 | temper2 | 9:36 (2/3), 2 d | 8:22 (2/3) | 3:05 |
| Druid | 835 | strong | 8:20, 14 d | 6:42, 12 d | 3:21, 5 d |
| Paladin | 835 | temper2 | 6:16, 6 d | 4:33, 8 d | 2:27, 5 d |
| Paladin | 1000 | strong | 9:37 (2/3), 13 d | 9:14, 17 d | 5:22, 17 d |
| Sorceress | 835 | strong | 9:39 (1/3), 1 d | 8:52 (1/3) | 4:50, 3 d |
| Sorceress | 835 | temper2 | 5:14 | 3:44 | 2:23 |
| Barbarian | 1000 | temper2 | lost (0/3) | 9:03 (1/3), 1 d | 8:37 |

- **Why it's this much faster.** Today a deep hero kills what comes in range, then waits on the next batch: the waves are held by the cap, not by her. Waves cut at their 60 s show it: the Amazon's 145 today fall to 7, the Druid's 37 to 0, the Paladin's 69 to 4. A wave of 929 at T700 that comes 150 at a time leaves her walking an emptied field; at 300-450 it stays round her.
- **Why fewer deaths.** A clear in half the time is half the exposure. The Druid's Fury hero, who died in the densest fights whichever field on 20 Nov, dies 7 times here against 40: he no longer walks from pack to pack through the field's edge.

### Does gear show?

temper2's clear against strong's at the same tier (a lost seed counted 10:00):

| Class | Tier | Today | Pace field | Tier field |
| --- | --: | --: | --: | --: |
| Sorceress | 700 | 7:51 → 4:59 (37%) | 6:53 → 3:10 (54%) | 3:38 → 2:12 (39%) |
| Sorceress | 835 | 10:00 → 5:14 (48%) | 10:00 → 3:44 (63%) | 4:50 → 2:23 (51%) |
| Paladin | 835 | 8:47 → 6:16 (29%) | 8:07 → 4:33 (44%) | 4:20 → 2:27 (43%) |
| Paladin | 1000 | 9:37 → 7:16 (24%) | 9:14 → 5:00 (46%) | 5:22 → 2:45 (49%) |
| Amazon | 835 | 10:00 → 8:46 (12%) | 9:04 → 6:58 (23%) | 4:06 → 2:38 (36%) |
| Amazon | 1000 | 10:00 → 9:50 (2%) | 10:00 → 8:59 (10%) | 6:19 → 3:05 (51%) |
| Druid | 835 | 8:20 → 7:10 (14%) | 6:42 → 5:30 (18%) | 3:21 → 2:51 (15%) |
| Paladin | 300 | 4:18 → 4:02 (6%) | 3:36 → 3:06 (14%) | 2:35 → 2:38 (-2%) |
| Assassin | 300 | 6:15 → 5:53 (6%) | 4:57 → 4:42 (5%) | 3:22 → 3:30 (-4%) |

- **Yes, at depth.** From T700 temper2 is 36-51% ahead for the Amazon, Paladin and Sorceress, as much as the pace field or more.
- **Not near the waves' floor.** At T300 both kits clear in 2:10-3:30, near the 1:51 the nine waves and the boss take, so gear stops showing there (the Paladin -2%, the Assassin -4%). The pace field kept a lead there (5-30%).

### The Barbarian

His thrown-axe hero is still the one the field doesn't speed up by median, as on 20 Nov: his clears are set by the act he lands in (Acts III and V hold the physical-immune elites his axes leave standing). But the tier field lets him through more of them:
- **Cleared:** 5 of 30 today, 8 on the pace field, 15 on the tier field (11 at ×2). temper2 clears T500 3/3 (today 2/3), T835 2/3 and T1000 3/3 (today none).
- **Deaths:** 5 → 18, 11 of them on the strong kit's T835, lost on every arm.
- **The field at its cap with none near him** (the 20 Nov study's lead): 2,354 s today, 2,429 on the pace field, 1,329 on the tier field. Waves cut at 60 s: 198 → 150. The deeper field reaches him more, not less.

## 2. Weaker heroes

**The ladder's 23 builds in its one kit** (`depth.ts`), T1, T30 and T100, 2 seeds, today against the tier field. Up to T100 the tier field is the pace field alone (`tierGrowth` is 1, `tests/terrorWaves.test.ts`), so this is the pace field's ladder on today's code. "Identical" is the same outcome, second, kills and deaths.

| Tier | Runs | Identical | Field grew | Cleared today / tier | Deaths today / tier | Median clear today / tier | Faster / slower | Lost now / won now |
| --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 1 | 46 | 14 | 33 | 43 / 43 | 4 / 4 | 4:37 / 4:31 | 20 / 11 | 0 / 0 |
| 30 | 46 | 40 | 6 | 10 / 10 | 21 / 21 | 5:03 / 5:02 | 5 / 1 | 0 / 0 |
| 100 | 46 | 45 | 1 | 1 / 0 | 114 / 114 | 9:52 / – | 0 / 1 | 1 / 0 |

- **T1 and T30:** none lost, the same deaths. T1's builds pass 900 kills a minute on its small waves, so the pace field grows and they clear a little faster (-29 to +75 s around 4:31).
- **T100:** the ladder's one T100 clear, the summoner Necromancer's seed 2, cleared at 9:52 today and runs out the 10:00 on the new field, with 31 kills fewer by then. His pace touched 900 kills a minute and the cap stood at 151 for a moment, one over today's. It's the pace field's edge, the 20 Nov study's own on its 20 s pace (the same build, 9:56 today), not the tier's growth, and it can go either way: the T1 runs it grew for are 20 faster and 11 slower.

## 3. The crowd on screen

What stood round the hero through the horde, the deep heroes' runs by tier: the average each second, and the median of each run's most.

| Tier | Today | Pace field | Tier field | Tier field ×2 |
| --: | --: | --: | --: | --: |
| 300 | 91 / 149 | 110 / 224 | 145 / 279 | 144 / 263 |
| 500 | 96 / 150 | 115 / 258 | 190 / 371 | 169 / 285 |
| 700 | 99 / 150 | 119 / 254 | 225 / 417 | 184 / 295 |
| 835 | 100 / 150 | 120 / 249 | 238 / 416 | 186 / 297 |
| 1000 | 104 / 151 | 118 / 201 | 249 / 435 | 191 / 299 |

- **Today the crowd is the same at every depth**, about 100 on average: the report's 83.
- **The pace field** adds about a fifth on average. It grows only while the hero keeps the field down, so it rarely stands full.
- **The tier field** grows with the depth: 2.3-2.4 times today's at T700-T1000, peaking near its 450.
- **×2** stops near 300 from T500 on and stands about 185-190 on average: three quarters of ×3's crowd, for 42-51% faster clears where ×3 gives 43-62%.

## 4. The server and the jump

| Arm | Clears | Under 90 s | Fastest | Most kills a minute (tier: limit) |
| --- | --: | --: | --: | --- |
| Today | 113 | 0 | 2:31 | 2,857 (T300: 5,368) |
| Pace field | 121 | 0 | 2:17 | 3,167 (T700: 7,601) |
| Tier field | 135 | 0 | 1:59 | 4,504 (T835: 8,289) |
| Tier field ×2 | 131 | 0 | 1:59 | 3,926 (T835: 8,289) |

The tier field's most by tier against `src/leaderboard/legit.ts` `killsAMinuteMost`: T300 3,515 of 5,368 (65%), T500 4,081 of 6,538, T700 4,436 of 7,601, T835 4,504 of 8,289, T1000 4,237 of 9,099.

- **No rule moves.**
  - The 90 s floor (`src/leaderboard/rules.ts` `TIER_TIME_FLOOR`) sits under the waves' 99 s, which the 11 s hold keeps: a bigger field doesn't send faster. The fastest clear was 1:59.
  - The kill limit is a run's kills over its time, 1.5 times a tier's count over those 99 s. The field adds no monster to the count, so a clear can't pass it while the hold stands.
  - The Pit's gold, items and experience are paid by its boss and bounded by the tier's count (`online/src/runLimits.ts`), not by the minute: faster clears don't approach them.

### The jump

`src/leaderboard/rules.ts` `FAST_CLEARS`: under 3:30 skips +3, under 5:00 +2. Every run at T300-T1000:

| Arm | +3 | +2 | +1 | Lost |
| --- | --: | --: | --: | --: |
| Today | 7% | 16% | 53% | 25% |
| Pace field | 15% | 28% | 37% | 19% |
| Tier field | 60% | 20% | 10% | 10% |
| Tier field ×2 | 41% | 31% | 15% | 13% |

The tier field makes +3 the usual clear for a deep hero, as 17 Nov's option C did. The heroes keep their tiers through the reset, so they'd climb fast from where they stand until their wall, which moves deeper too (the Amazon and Barbarian clear T1000). If that's too fast a climb, the lever is `FAST_CLEARS` (the jump's thresholds), not the field: the field is what the owner asked to feel.

## Recommendation: the tier field, ×3 at most

Ship the tier field as on this branch: past tier 100 the cap grows as the wave does, the pace field on top, held to three times `waveField` (240-450), The Siege and Tools of the Trade left at theirs.

**Why:**
- **It's what was asked.** At T835 a deep hero meets 240 standing on average and 400-450 at the peak, where today's is 100 and 150 at every tier. The crowd grows with the tier and keeps growing to T1,500.
- **It plays better at depth.** Clears 43-62% faster, deaths 99 → 73, 22 more tiers cleared of 150, waves no longer stalled on an empty field, and gear's lead held at depth.
- **It leaves the climb's first hundred tiers alone.** The ladder's builds and every new Terror hero meet the pace field alone, which lost one T100 edge run of 46.
- **It touches no server rule** and no stat of the hero.

**Why not ×2:** it gives three quarters of the crowd for almost the same speed (42-51% faster) and more deaths (90). The overwhelm the owner asked for is the crowd, and ×3 has more of it for nothing the numbers can see against it.

**What it needs to ship:**
1. **The owner's word, and the balance release's board reset** (it shares HOR-8320's): every deep clear comes about twice as fast, so the boards' times aren't comparable.
2. **His call on the jump:** 60% of deep clears skip +3. Keep it, or move `FAST_CLEARS` in the same release.
3. **A rules version a replay carries** (HOR-8157's): a run recorded before won't replay after.
4. **A changelog fragment** (`changes/HOR-8337.json`, no `"balance": true` without the owner) and the wiki's Terror page, already updated on the branch.

## What's left

- **The summoner Necromancer's T100 edge:** one ladder run 8 s past its 10:00 when the pace field grows by one monster. If it matters, `FIELD_PACE_FROM` could start the pace's growth past T100 only; not done, since the pace field was measured and recommended as is.
- **The Barbarian at T835 strong** dies 11 times in 3 lost runs (today 0, lost too): a denser field kills the build that can't clear it, faster. Lost either way.
- **Three seeds a cell is thin** where acts differ: the Barbarian's cells run 3:09-10:00 by act.
- **The Druid and the Paladin at T300** clear near the waves' floor (2:35-2:46) on both kits, so their gear can't show there.

## Every cell

Median clear of the cleared seeds; cleared of 3 when fewer; deaths over the 3.

| Class | Tier | Kit | Today | Pace field | Tier field (×3) | Tier field ×2 |
| --- | --: | --- | --: | --: | --: | --: |
| Amazon | 300 | strong | 5:00 | 4:40 | 2:45 | 3:17 |
| Amazon | 300 | temper2 | 4:35 | 3:16 | 2:10 | 2:09 |
| Amazon | 500 | strong | 7:45 | 5:57 | 3:00 | 3:52 |
| Amazon | 500 | temper2 | 6:24 | 5:43 | 2:23 | 3:05 |
| Amazon | 700 | strong | 9:23 (2/3) | 8:15 | 3:15 | 4:36 |
| Amazon | 700 | temper2 | 7:26 (2/3) | 5:03, 1 d | 2:40 | 4:24 |
| Amazon | 835 | strong | lost (0/3) | 9:02 (2/3) | 4:06 | 5:28 |
| Amazon | 835 | temper2 | 8:46 | 6:58 | 2:38 | 3:49 |
| Amazon | 1000 | strong | lost (0/3) | lost (0/3) | 6:19, 1 d | 7:57, 1 d |
| Amazon | 1000 | temper2 | 9:36 (2/3), 2 d | 8:22 (2/3) | 3:05 | 4:41 |
| Assassin | 300 | strong | 6:15 | 4:57 | 3:22 | 3:41 |
| Assassin | 300 | temper2 | 5:53 | 4:42 | 3:30 | 3:34 |
| Barbarian | 300 | strong | lost (0/3) | 6:29 (1/3) | 6:32 (1/3) | 8:39 (2/3) |
| Barbarian | 300 | temper2 | 3:09 | 4:09 | 3:13 | 3:13 |
| Barbarian | 500 | strong | lost (0/3), 1 d | 9:00 (1/3), 1 d | 6:37 (1/3) | 5:01 (1/3) |
| Barbarian | 500 | temper2 | 6:08 (2/3) | 4:26 (2/3) | 3:15 | 4:22 (2/3) |
| Barbarian | 700 | strong | lost (0/3), 1 d | lost (0/3), 1 d | 9:54 (1/3), 3 d | lost (0/3), 3 d |
| Barbarian | 700 | temper2 | lost (0/3) | lost (0/3) | 3:25 (1/3), 1 d | 3:12 (1/3), 1 d |
| Barbarian | 835 | strong | lost (0/3) | lost (0/3), 2 d | lost (0/3), 11 d | lost (0/3), 2 d |
| Barbarian | 835 | temper2 | lost (0/3) | lost (0/3) | 7:04 (2/3) | 8:52 (1/3), 2 d |
| Barbarian | 1000 | strong | lost (0/3), 3 d | lost (0/3), 3 d | lost (0/3), 3 d | lost (0/3), 9 d |
| Barbarian | 1000 | temper2 | lost (0/3) | 9:03 (1/3), 1 d | 8:37 | 4:58 (1/3), 2 d |
| Druid | 300 | strong | 4:37 | 3:58 | 2:46 | 2:52 |
| Druid | 300 | temper2 | 4:37 | 3:42 | 2:42 | 2:44 |
| Druid | 500 | strong | 5:53, 3 d | 4:55, 2 d | 2:44 | 3:17 |
| Druid | 500 | temper2 | 5:34, 1 d | 4:28, 1 d | 2:40 | 3:09 |
| Druid | 700 | strong | 7:37, 11 d | 5:53, 6 d | 3:23, 1 d | 3:56, 4 d |
| Druid | 700 | temper2 | 6:35, 6 d | 5:24, 8 d | 2:49 | 3:28, 1 d |
| Druid | 835 | strong | 8:20, 14 d | 6:42, 12 d | 3:21, 5 d | 4:26, 4 d |
| Druid | 835 | temper2 | 7:10, 5 d | 5:30, 6 d | 2:51, 1 d | 3:43, 4 d |
| Necromancer | 300 | strong | 6:02, 1 d | 4:36 | 2:47 | 3:06, 2 d |
| Necromancer | 300 | temper2 | 4:10, 1 d | 3:05 | 2:27 | 2:24 |
| Paladin | 300 | strong | 4:18 | 3:36 | 2:35 | 2:39 |
| Paladin | 300 | temper2 | 4:02 | 3:06 | 2:38 | 2:28 |
| Paladin | 500 | strong | 5:33, 1 d | 4:47 | 2:48 | 3:17 |
| Paladin | 500 | temper2 | 4:37 | 3:39 | 2:14 | 2:27 |
| Paladin | 700 | strong | 7:32, 7 d | 6:30, 11 d | 3:46, 5 d | 4:21, 5 d |
| Paladin | 700 | temper2 | 6:02, 5 d | 4:14 | 2:18, 2 d | 2:51, 1 d |
| Paladin | 835 | strong | 8:47, 9 d | 8:07, 15 d | 4:20, 9 d | 5:32, 17 d |
| Paladin | 835 | temper2 | 6:16, 6 d | 4:33, 8 d | 2:27, 5 d | 3:09, 6 d |
| Paladin | 1000 | strong | 9:37 (2/3), 13 d | 9:14, 17 d | 5:22, 17 d | 6:49, 17 d |
| Paladin | 1000 | temper2 | 7:16, 8 d | 5:00, 2 d | 2:45, 6 d | 3:42, 8 d |
| Sorceress | 300 | strong | 3:24 | 2:46 | 2:17 | 2:18 |
| Sorceress | 300 | temper2 | 2:43 | 2:17 | 2:00 | 2:00 |
| Sorceress | 500 | strong | 5:21 | 4:17 | 2:36 | 2:56 |
| Sorceress | 500 | temper2 | 3:35 | 2:51 | 2:05 | 2:11 |
| Sorceress | 700 | strong | 7:51 | 6:53 | 3:38 | 4:25, 1 d |
| Sorceress | 700 | temper2 | 4:59 | 3:10 | 2:12 | 2:33 |
| Sorceress | 835 | strong | 9:39 (1/3), 1 d | 8:52 (1/3) | 4:50, 3 d | 5:53 |
| Sorceress | 835 | temper2 | 5:14 | 3:44 | 2:23 | 2:41 |
