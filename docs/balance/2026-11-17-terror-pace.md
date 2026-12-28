# What sets a Terror tier's clear time at depth (HOR-8136), 17 Nov 2026

A player deep in Terror on the beta reports that past about T300 every tier clears in about 2:30 whatever her damage, so tempering feels pointless. Discord says the same: a Corpse Explosion Necromancer clears in 2:30 at any tier to T500, a Sorceress in 2:30-3:30 up to T700. The owner, 17 Nov: study it first, then options with numbers. The owner also asked two more questions: is climbing too fast (is nearly everyone skipping +3)? Are the bosses too easy to matter? Nothing in the game was changed. The harness's tier record gained each wave's seconds (`tools/harness/driver.ts` `paceTier`, `pace.byWave`).

## In short

- **There is a floor, and it is about 2:00-2:30.** The waves' own pace takes 108 s of every clear: 9 waves of about 12 s at the soonest. A clear also takes 10-30 s of first wave past its pace and a few seconds of boss. The strongest heroes clear in 2:00-2:35 at every tier they can kill fast enough. On the live boards, the fastest Barbarians clear in 1:57-2:16 at every tier from T150 to T600.
- **It binds only above a kill rate: about 2,350 kills a minute at T100, 2,750 at T300 and 3,100 at T700.** That is what it takes to kill a wave as fast as it comes in. A hero below it is held by her own kills, and gear does buy time there. Doubling every temper took the Sorceress's T700 clear from 5:53 to 3:29 and the Necromancer's T300 clear from 5:18 to 3:40. A hero above it gains little. The same doubling took the Barbarian's T300 clear from 2:35 to 2:25 and his T500 clear to 2:27.
- **The reporter's Sorceress is held by the field, not the clock.** With the waves' timer removed, her clears moved by 0-10%: she kills what reaches her, and at most 80-150 monsters stand, entering at the field's edge and walking in. The Barbarian and the Necromancer at the floor gained 25-40%. With the timer removed and the field twice as deep, every hero cleared about twice as fast, the Sorceress too (T700: 3:30 to 1:51 with doubled tempers), and gear still showed.
- **The jump is near universal near the floor.** +3 tiers comes under 3:30, about 80 s above the floor. 78 of the 80 clears our strong and temper2 heroes made at T100-T300, the Necromancer's T300 aside, skipped +3. On the live boards at T455-T705, 49-58% of all clears skip +3 and 83-88% skip at least +2.
- **The bosses don't matter to the time.** Every boss fell in 1-9 s, at every tier and kit, even where the horde before him took 9 minutes: 1-4% of the clear.

## The live boards (17 Nov)

The public leaderboard (`/api/leaderboard/boards/tier-N`), Softcore, Uber Tristram's finale runs left out (it has no waves and no floor, by design: HOR-6643). The fastest clear, then the median of the fastest ten, then (in brackets) the runs read (a board's first 100 by time):

| Tier | Barbarian | Sorceress | Necromancer |
| --: | --: | --: | --: |
| 150 | 1:57 / 2:01 (98) | 2:32 / 3:45 (25) | 2:18 / 3:53 (95) |
| 200 | 1:57 / 2:01 (100) | 2:51 / 4:27 (16) | 2:21 / 5:39 (17) |
| 300 | 2:00 / 2:06 (100) | 2:52 / 5:31 (3) | 4:33 (1) |
| 400 | 2:01 / 2:13 (100) | 4:40 / 8:45 (2) | – |
| 500 | 2:12 / 2:18 (57) | 4:07 (1) | – |
| 600 | 2:16 / 2:27 (30) | 4:35 (1) | – |
| 700 | 2:27 / 2:52 (19) | – | – |
| 800 | 2:46 / 3:50 (7) | – | – |

Every class's clears at a tier (its first 100 by time, so the faster end where a board holds more), the share under 3:30 (+3 tiers, `rules.ts` `FAST_CLEARS`) and under 5:00 (+2), and the 10th, 50th and 90th percentile:

| Tier | Runs on the board | Read | Under 3:30 | Under 5:00 | p10 | p50 | p90 |
| --: | --: | --: | --: | --: | --: | --: | --: |
| 5 | 20,943 | 89 | 100% | 100% | 1:49 | 1:50 | 1:52 |
| 55 | 10,849 | 18 | 100% | 100% | 1:52 | 1:56 | 1:58 |
| 105 | 4,019 | 100 | 100% | 100% | 2:07 | 2:22 | 2:31 |
| 205 | 788 | 100 | 100% | 100% | 2:17 | 2:41 | 2:52 |
| 305 | 272 | 100 | 95% | 100% | 2:20 | 2:42 | 3:23 |
| 355 | 178 | 100 | 59% | 100% | 2:21 | 3:12 | 4:01 |
| 405 | 118 | 100 | 61% | 100% | 2:30 | 3:13 | 4:31 |
| 455 | 80 | 80 | 49% | 88% | 2:37 | 3:34 | 5:29 |
| 505 | 57 | 57 | 51% | 88% | 2:25 | 3:19 | 5:10 |
| 605 | 24 | 24 | 58% | 88% | 2:46 | 3:26 | 5:37 |
| 705 | 18 | 18 | 56% | 83% | 2:43 | 3:21 | 6:23 |

From T455 down the whole board is read: those rows are every clear, not the fastest. Above it the share under 3:30 is of the fastest 100 and overstates the whole board's.

## How it was measured

- **The heroes.** The ladder's builds in its one kit (`depth.ts`) are far too weak to stand in for this player's gear: at T300 they killed 10-170 monsters a minute against the 1,900 a 2:30 clear takes. So each class's deepest live hero was taken off the public board with `live-heroes.ts --pick --deep 3 --steps 1 --api`, and the first of each played:
  - Sorceress, best T600: Static Field, Meteor, Fire Bolt and Fire Ball (live 1,540 kills a minute).
  - Necromancer, best T352: Corpse Explosion and Revive (live 1,398).
  - Barbarian, best T1195: Whirling Axes, Frenzy, Double Throw (live 1,899).
  - All three are level 99 and wear 9-10 items with Charsi's Forge. None hires a mercenary. No player is named.
- **The gear levels.**
  - **mid:** her gear without the Forge (`liveHeroes.ts` `kitHero` `noforge`: tempers, Hellforge and upgrade off).
  - **strong:** as she wore it.
  - **temper2:** every temper she holds doubled (each line's count ×2, so each tempered line's +40% a temper twice over).
- **The runs.** Each hero in each kit at T100, T200, T300, T400, T500 and T700, 5 seeds (Acts I, III, V, I, III), 270 runs. `live-heroes.ts --play --seeds 5 --workers 4`, in Node, seeded and pinned. The bot kites by her archetype, with 99 Resurrects so a death goes on and counts. A tier lost in its 10 minutes counts as not cleared. On batch/next 825838c8 with this branch's tally (1b484a56).
- **The split.** The record keeps the second each wave began, the ninth was done and the boss came (`pace.waves`, `doneAt`, `bossAt`). Each wave of the first eight moves on once all of it has been sent and it began at least 11 s ago (`terrorWaves.ts:179`). It comes in a twelfth a second, while fewer than its cap stand (`stage.ts:539-556`). So a wave of the first eight lasts 12 s at the soonest: that is the waves' pace. Any second past 12 is the field standing at its cap, the batches held back until she kills: that is her kills. The ninth's 12 s are its pace too, and its mop-up past them her kills. The 40% line that also moves a wave on (`WAVE_NEXT`) never binds from T100 on: a wave is 470-620 monsters, so 40% is 188-248, above the field's cap of 80-150.
- **The options** were played the same way, on throwaway worktrees of the same commit with one constant changed, with `live-heroes.ts --play --root`. Strong and temper2 at T100, T300, T500 and T700 (C: T100, T300 and T700), 3 seeds. Nothing of them is committed.

## What sets the floor, in the code

- **The hold:** each of the first eight waves is held at least `WAVE_SECONDS - 1` = 11 s (`src/game/terrorWaves.ts:179`, `WAVE_SECONDS` at :120), and the ninth's batches take as long. Nine waves: `FASTEST_WAVES` = 99 s (:236).
- **The batch rate:** a wave comes in `waveBatch` = a twelfth of it a second (:134; `stage.ts:539` sets the second's timer, :556 sends the batch). A wave is `tierMonsters(tier) / 9` (:129): 470 at T100, 553 at T300, 619 at T700. To sit at the floor a hero must kill 39-52 a second of the waves' own monsters, 2,350-3,100 a minute, plus the 22-27% more that elite packs and the act's events bring.
- **The field cap:** batches come only while fewer than `waveField` stand, 80 for the first wave climbing to 150 by the ninth (`terrorWaves.ts:104-112`, `stage.ts:548`). They come just off-screen (`enemies.ts:880` `offscreenPoint`) and walk in at D2's pace. A hero who kills everything near her waits for the next to arrive.
- **The boss:** he comes only once the ninth is done (`stage.ts:413`, then :618) and falls in seconds (below).
- **The first wave:** it took 1-48 s past its pace in every kit (the median strong hero's 3-48 s). The field opens at 80, and the cap counts every monster standing (`stage.ts:548`), so the act's own (its events, elite packs) most likely take room under it though they aren't the wave's: not traced here. A wave cut off by `WAVE_MOST`'s 60 s (:118) shows as 48.
- **The leaderboard's own floor:** the service refuses a tier clear under 90 s (`src/leaderboard/rules.ts:101` `TIER_TIME_FLOOR`, `server/leaderboardClean.ts:97`, `src/leaderboard/climb.ts`'s `timeFloor`). Any option that speeds the waves has to lower it in the same release, or legit clears are refused.

## Clear time by tier, kit and class

Medians of the cleared runs; each part is its own median, so the parts don't add to the clear exactly. "Waves' pace" is the nine waves' seconds up to 12 each (108 when every wave took 12 or more). "+3 / +2" is how many of the cleared runs skipped three and two tiers.

### Sorceress

| Tier | Kit | Cleared | Clear (range) | Waves' pace | Wave 1 past its pace | Waves 2-8 past their pace | Ninth's mop-up | Boss | Kills a minute | +3 / +2 |
| --: | -- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 100 | mid | 5/5 | 4:31 (3:38-5:29) | 108 s | 18 s | 111 s | 17 s | 7 s | 1246 | 0 / 4 |
| 100 | strong | 5/5 | 2:29 (2:25-2:42) | 108 s | 7 s | 30 s | 2 s | 2 s | 2053 | 5 / 0 |
| 100 | temper2 | 5/5 | 2:20 (2:12-2:30) | 108 s | 8 s | 21 s | 2 s | 1 s | 2200 | 5 / 0 |
| 200 | mid | 4/5 | 7:45 (6:52-9:05) | 108 s | 46 s | 246 s | 54 s | 13 s | 821 | 0 / 0 |
| 200 | strong | 5/5 | 2:58 (2:49-3:02) | 108 s | 13 s | 51 s | 3 s | 2 s | 1924 | 5 / 0 |
| 200 | temper2 | 5/5 | 2:37 (2:34-2:48) | 108 s | 10 s | 33 s | 3 s | 2 s | 2142 | 5 / 0 |
| 300 | mid | 0/5 | – | | | | | | | |
| 300 | strong | 5/5 | 3:20 (3:03-3:24) | 108 s | 15 s | 71 s | 5 s | 2 s | 1901 | 5 / 0 |
| 300 | temper2 | 5/5 | 2:54 (2:49-2:56) | 108 s | 13 s | 48 s | 2 s | 2 s | 2059 | 5 / 0 |
| 400 | mid | 0/5 | – | | | | | | | |
| 400 | strong | 5/5 | 3:26 (3:19-3:56) | 108 s | 16 s | 74 s | 6 s | 3 s | 1825 | 3 / 2 |
| 400 | temper2 | 5/5 | 3:01 (2:54-3:06) | 108 s | 13 s | 56 s | 3 s | 2 s | 2035 | 5 / 0 |
| 500 | mid | 0/5 | – | | | | | | | |
| 500 | strong | 5/5 | 4:06 (3:43-4:42) | 108 s | 25 s | 96 s | 8 s | 5 s | 1554 | 0 / 5 |
| 500 | temper2 | 5/5 | 3:12 (2:56-3:15) | 108 s | 15 s | 62 s | 4 s | 2 s | 2015 | 5 / 0 |
| 700 | mid | 0/5 | – | | | | | | | |
| 700 | strong | 5/5 | 5:53 (4:25-7:07) | 108 s | 26 s | 176 s | 21 s | 6 s | 1256 | 0 / 2 |
| 700 | temper2 | 5/5 | 3:29 (3:25-3:48) | 108 s | 18 s | 75 s | 7 s | 2 s | 1952 | 3 / 2 |

### Necromancer (Corpse Explosion)

| Tier | Kit | Cleared | Clear (range) | Waves' pace | Wave 1 past its pace | Waves 2-8 past their pace | Ninth's mop-up | Boss | Kills a minute | +3 / +2 |
| --: | -- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 100 | mid | 5/5 | 7:20 (6:39-8:32) | 108 s | 37 s | 265 s | 33 s | 6 s | 756 | 0 / 0 |
| 100 | strong | 5/5 | 2:07 (2:06-2:10) | 108 s | 3 s | 7 s | 5 s | 5 s | 2368 | 5 / 0 |
| 100 | temper2 | 5/5 | 2:01 (1:57-2:03) | 108 s | 1 s | 4 s | 2 s | 4 s | 2512 | 5 / 0 |
| 200 | mid | 1/5 | 9:33 | 108 s | 48 s | 336 s | 71 s | 10 s | 596 | 0 / 0 |
| 200 | strong | 5/5 | 3:14 (3:01-3:19) | 108 s | 13 s | 57 s | 7 s | 5 s | 1826 | 5 / 0 |
| 200 | temper2 | 5/5 | 2:43 (2:23-2:46) | 108 s | 6 s | 31 s | 10 s | 4 s | 2176 | 5 / 0 |
| 300 | mid | 0/5 | – | | | | | | | |
| 300 | strong | 5/5 | 5:18 (5:00-6:14) | 108 s | 29 s | 150 s | 22 s | 4 s | 1197 | 0 / 0 |
| 300 | temper2 | 5/5 | 3:40 (3:18-3:42) | 108 s | 15 s | 69 s | 16 s | 3 s | 1711 | 2 / 3 |
| 400 | mid | 0/5 | – | | | | | | | |
| 400 | strong | 5/5 | 7:56 (7:36-8:05) | 108 s | 47 s | 266 s | 41 s | 6 s | 888 | 0 / 0 |
| 400 | temper2 | 5/5 | 5:18 (5:16-6:00) | 108 s | 30 s | 150 s | 28 s | 4 s | 1225 | 0 / 0 |
| 500 | mid | 0/5 | – | | | | | | | |
| 500 | strong | 4/5 | 8:48 (7:58-9:55) | 108 s | 48 s | 315 s | 52 s | 4 s | 782 | 0 / 0 |
| 500 | temper2 | 5/5 | 6:55 (6:22-7:36) | 108 s | 36 s | 243 s | 38 s | 4 s | 1034 | 0 / 0 |
| 700 | mid | 0/5 | – | | | | | | | |
| 700 | strong | 0/5 | – | | | | | | | |
| 700 | temper2 | 5/5 | 9:22 (7:24-9:51) | 108 s | 48 s | 336 s | 67 s | 4 s | 773 | 0 / 0 |

### Barbarian (Whirling Axes)

| Tier | Kit | Cleared | Clear (range) | Waves' pace | Wave 1 past its pace | Waves 2-8 past their pace | Ninth's mop-up | Boss | Kills a minute | +3 / +2 |
| --: | -- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| 100 | mid | 4/5 | 9:25 (6:10-9:28) | 108 s | 48 s | 336 s | 64 s | 8 s | 585 | 0 / 0 |
| 100 | strong | 5/5 | 2:32 (2:14-3:09) | 108 s | 21 s | 10 s | 2 s | 5 s | 2179 | 5 / 0 |
| 100 | temper2 | 5/5 | 2:14 (2:08-2:17) | 108 s | 10 s | 4 s | 1 s | 5 s | 2358 | 5 / 0 |
| 200 | mid | 1/5 | 8:50 (8:50-8:50) | 108 s | 48 s | 311 s | 55 s | 8 s | 687 | 0 / 0 |
| 200 | strong | 5/5 | 2:30 (2:15-5:27) | 108 s | 16 s | 19 s | 1 s | 6 s | 2270 | 4 / 0 |
| 200 | temper2 | 5/5 | 2:25 (2:15-3:38) | 108 s | 20 s | 17 s | 1 s | 4 s | 2480 | 4 / 1 |
| 300 | mid | 0/5 | – | | | | | | | |
| 300 | strong | 5/5 | 2:35 (2:26-3:07) | 108 s | 25 s | 12 s | 1 s | 6 s | 2366 | 5 / 0 |
| 300 | temper2 | 5/5 | 2:25 (2:14-3:24) | 108 s | 20 s | 9 s | 2 s | 5 s | 2597 | 5 / 0 |
| 400 | mid | 0/5 | – | | | | | | | |
| 400 | strong | 4/5 | 2:52 (2:45-4:46) | 108 s | 37 s | 14 s | 3 s | 8 s | 2193 | 3 / 1 |
| 400 | temper2 | 5/5 | 2:40 (2:16-2:53) | 108 s | 18 s | 23 s | 2 s | 5 s | 2369 | 5 / 0 |
| 500 | mid | 0/5 | – | | | | | | | |
| 500 | strong | 5/5 | 5:55 (2:36-9:27) | 108 s | 39 s | 178 s | 5 s | 8 s | 1168 | 2 / 0 |
| 500 | temper2 | 5/5 | 2:27 (2:19-2:35) | 108 s | 21 s | 11 s | 1 s | 7 s | 2651 | 5 / 0 |
| 700 | mid | 0/5 | – | | | | | | | |
| 700 | strong | 5/5 | 4:04 (2:44-9:47) | 108 s | 48 s | 65 s | 16 s | 9 s | 1677 | 2 / 1 |
| 700 | temper2 | 5/5 | 3:19 (2:29-4:54) | 108 s | 32 s | 45 s | 2 s | 8 s | 2069 | 4 / 1 |

- **mid** (no Forge) clears nothing past T200 in its 10 minutes: the Forge is worth more than any tier's step here, as the 9 Nov record found (×3-5, [2026-11-09-gear-scaling.md](2026-11-09-gear-scaling.md)).
- **Where the floor binds:** the Barbarian strong from T100 to T400 and temper2 to T500 (waves 2-8 at most 23 s past their pace in all), the Necromancer at T100. Doubling his tempers bought the Barbarian 10-25 s there, mostly in the first wave. At T700 temper2 cut 45 s (4:04 to 3:19) as he came off the floor.
- **Where it doesn't:** the Sorceress at every tier (waves 2-8 take 21-176 s past their pace, so 3-25 s each), the Necromancer from T200. Here gear buys time all the way: temper2 is 6-41% faster than strong.

## The jump and the boss (the owner's two questions)

- **The jump.** A clear under 3:30 skips +3 (`rules.ts:141` `FAST_CLEARS`), and the floor is 2:00-2:30. So a hero near the floor skips +3 on nearly every clear: 78 of the 80 cleared runs of strong and temper2 at T100-T300 did, the Necromancer's T300 left out (2 of its 10). The 3:30 line reads "near the floor", not "fast for this tier". On the live boards every clear of the fastest 100 skips +3 up to T305, and at T455-T705 (whole boards) 49-58% skip +3 and 83-88% skip at least +2. A climb from T300 to T700 at +3 a clear is 133 clears, 5-6 hours at 2:30. Whether that's too fast is the owner's call; any option below that brings clears under the floor makes +3 still more certain unless the line moves with it.
- **The boss.** Every boss in every cleared run fell in 1-9 s: 1-4% of the clear, at T100 as at T700, and in the mid kit too (6-13 s). Where the Necromancer took 9:22 over the horde at T700 he took 4 s over the boss. A tier's act boss takes his life from the same tier scaling as the horde (/players and the monster level), and `terrorBalance.ts:207` `BOSS_FIGHT_LIFE` set him at a ~48 s fight at tier 1 on the ladder's heroes (HOR-872). A deep hero deals hundreds of times their damage, with Corpse Explosion from the horde's corpses and Static Field's share of his life, so he lasts seconds. He doesn't set the time, and he isn't much of a fight either.

## Options

Each option stays in the simulation (`terrorWaves.ts` and `stage.ts`), on the world's clock, so the page and the replay play it alike: a replay re-runs the same rules from the same seed, as `npm run balance:replay` checks. Each needs `TIER_TIME_FLOOR` (90 s) and `climb.ts`'s `timeFloor` lowered in the same release, or the service refuses legit clears under it (`leaderboardClean.ts:97`). It's a balance release, so its boards start again from it (`SOFTCORE_TERROR_FROM`), as the waves' own release did. A kill-count trigger, one of Discord's asks, is what the waves already do from T100: a wave moves once it has all come and her kills have made room, since its 40% line never binds. Without the hold and the batch rate it is option A.

Times in seconds, medians of 3 seeds, the same seeds and acts as now's first three; "cleared" and deaths over the 3.

| Hero | Tier | Now | A: no hold (`WAVE_SECONDS` 1) | B: half the hold (`WAVE_SECONDS` 6) |
| -- | --: | --: | --: | --: |
| Sorceress strong | 100 | 148 | 140 | 146 |
| Sorceress strong | 300 | 200, 1 death | 188 | 188 |
| Sorceress strong | 500 | 246 | 240 | 240 |
| Sorceress strong | 700 | 365, 10 deaths | 330, 18 deaths | 330, 18 deaths |
| Sorceress temper2 | 100 | 140 | 136 | – |
| Sorceress temper2 | 300 | 174, 3 deaths | 166 | – |
| Sorceress temper2 | 500 | 192 | 190 | – |
| Sorceress temper2 | 700 | 210, 4 deaths | 222, 4 deaths | – |
| Necromancer strong | 100 | 127 | 94 | 97 |
| Necromancer strong | 300 | 318, 4 deaths | 301, 4 deaths | 301, 4 deaths |
| Necromancer strong | 500 | 496, 28 deaths | 529, 32 deaths | 529, 32 deaths |
| Necromancer strong | 700 | 0/3 cleared, 15 deaths | 509 (1/3 cleared), 41 deaths | 509 (1/3 cleared), 41 deaths |
| Necromancer temper2 | 100 | 121 | 75 | – |
| Necromancer temper2 | 300 | 220 | 213 | – |
| Necromancer temper2 | 500 | 415, 6 deaths | 459, 3 deaths | – |
| Necromancer temper2 | 700 | 562, 48 deaths | 575.5 (2/3 cleared), 37 deaths | – |
| Barbarian strong | 100 | 152 | 103 | 96 |
| Barbarian strong | 300 | 155 | 273 | 302 |
| Barbarian strong | 500 | 388, 1 death | 175 (2/3 cleared) | 172 (2/3 cleared) |
| Barbarian strong | 700 | 244 | 199.5 (2/3 cleared) | 192 (2/3 cleared) |
| Barbarian temper2 | 100 | 134 | 89 | – |
| Barbarian temper2 | 300 | 173 | 96 | – |
| Barbarian temper2 | 500 | 155 | 126 | – |
| Barbarian temper2 | 700 | 152, 1 death | 140 | – |

### A: the next wave as soon as the field has room (`WAVE_SECONDS` 12 to 1)

A wave comes as fast as the field takes it and moves on once it has all come: no 11 s hold, no twelfth a second. This is closest to D2, where an area's monsters are all there and a clear's time is the player's kill speed and steps.

- **What it does:** heroes at the floor clear 25-40% faster, and doubled tempers show. The Barbarian temper2 goes 134 to 89 s at T100 and 173 to 96 s at T300; the Necromancer 121-127 to 75-94 s at T100. Heroes held by their kills don't move: the Sorceress at every tier (140-330 s, within 10% of now) and the Necromancer from T300.
- **Risks:**
  - **Stalls.** A whole wave sent at once seems to fill the ranged cap (`field.ts:171` `rangedCap`): its ranged picks wait, the wave can't finish sending and runs to `WAVE_MOST`'s 60 s with nothing near her. The Barbarian strong T300 in Act III went 3:07 to 7:41, in Act V 2:31 to 4:33. The ninth already lifts the ranged cap when it holds (`stage.ts:1359-1361` `RANGED_HELD`, `RANGED_GIVE`); A needs that for every wave, or a batch kept at a few seconds.
  - **The boards.** Clears of 72-89 s come in (6 of A's 72 runs), under today's 90 s floor. The leaderboard race becomes a kill-speed race, and every board starts again.
  - **The jump.** Still more clears under 3:30.

### B: half the hold (`WAVE_SECONDS` 12 to 6)

The waves keep their shape, at twice the pace: 54 s of pace where it's 108 now.

- **What it does:** for these heroes, the same as A. No hero here kills fast enough to be held by a 6 s wave (only the Barbarian's T100 differs: 96 against 103 s). Where a hero never meets a wave's hold, a 1 s and a 6 s hold play the same seeded run, so the kill-bound rows are equal to A's to the second.
- **Risks:** the same as A's (the Barbarian strong T300's stalls show here too: 6:28 in Act III), with a floor of about 60-70 s left for the heroes to come. The service's floor goes to about 45 s.

### C: A, with a field twice as deep (`WAVE_FIELD` 150 to 300, `WAVE_FIELD_FROM` 80 to 160)

The Sorceress isn't held by the waves' clock but by how many monsters reach her. C keeps A and lets twice as many stand, so twice as many walk in.

Times in seconds, medians of 3 seeds as above.

| Hero | Tier | Now | A | C: A and the field ×2 |
| -- | --: | --: | --: | --: |
| Sorceress strong | 100 | 148 | 140 | 71 |
| Sorceress strong | 300 | 200, 1 death | 188 | 99 |
| Sorceress strong | 700 | 365, 10 deaths | 330, 18 deaths | 192, 6 deaths |
| Sorceress temper2 | 100 | 140 | 136 | 67 |
| Sorceress temper2 | 300 | 174, 3 deaths | 166 | 85 |
| Sorceress temper2 | 700 | 210, 4 deaths | 222, 4 deaths | 111, 4 deaths |
| Necromancer strong | 100 | 127 | 94 | 46 |
| Necromancer strong | 300 | 318, 4 deaths | 301, 4 deaths | 154 |
| Necromancer strong | 700 | 0/3 cleared, 15 deaths | 509 (1/3 cleared), 41 deaths | 438, 11 deaths |
| Necromancer temper2 | 100 | 121 | 75 | 42 |
| Necromancer temper2 | 300 | 220 | 213 | 105 |
| Necromancer temper2 | 700 | 562, 48 deaths | 575.5 (2/3 cleared), 37 deaths | 297, 18 deaths |
| Barbarian strong | 100 | 152 | 103 | 70 |
| Barbarian strong | 300 | 155 | 273 | 79 |
| Barbarian strong | 700 | 244 | 199.5 (2/3 cleared) | 402.5 (2/3 cleared), 2 deaths |
| Barbarian temper2 | 100 | 134 | 89 | 57 |
| Barbarian temper2 | 300 | 173 | 96 | 80 |
| Barbarian temper2 | 700 | 152, 1 death | 140 | 86 |

- **What it does:** every hero clears about twice as fast, the Sorceress too. Her temper2 goes 174 to 85 s at T300 and 210 to 111 s at T700; the Necromancer temper2's T700 goes 562 to 297 s. Gear still shows: the Sorceress strong takes 192 s at T700, temper2 111. Deaths fell where there were any (the Sorceress strong at T700 from 18 to 6, the Necromancer strong from 41 to 11): a shorter clear is less time under the blows. This is what holds a strong hero's kills at depth: how many monsters reach her, which tops out near 2,000-2,600 a minute on a field of 80-150 walking in. The clock only matters once that is solved.
- **Risks:**
  - **The weaker heroes.** The cap is there because a deeper field killed them: uncapped, waves of 390 left the harness's Terror arms clearing 18 of 42 runs where the capped field cleared 31 (HOR-3067, `terrorWaves.ts:99-104`). So the field would have to grow only for a hero who keeps it down: its cap climbing with her kill pace, as the elite packs already come by her pace past a normal player's (`elitePacks.ts` `pacePay`, D2's farming curve, HOR-993). D2 itself has no cap: an area's monsters are all there for whoever clears them.
  - **A's stalls**, which C keeps: the Barbarian strong at T700 went 244 to 402 s (2 of 3 cleared).
  - **The boards and the jump**, as A, more so: clears of 42-86 s, all under today's floor and far under 3:30.
- **Not measured:** C without A (the deeper field with the hold kept). The Barbarian at the floor would keep his 108 s of pace, but the Sorceress, who never meets the hold, would gain about as here.

**The lean, for the owner:** C's cause is the deeper one. A hero's clear at depth is capped by how many monsters reach her before it's capped by the clock: at 80-150 standing, the strong heroes here topped out at 1,900-2,600 kills a minute, and doubling their tempers moved that by a tenth where they had reached it. A field that grows while she keeps it down, with A's hold gone and its ranged-cap stall fixed, lets gear buy time at every tier, as in D2. It needs the pacing arms (fresh and afk) to show the weaker heroes untouched, the service's floor lowered with it, and the +3 jump read again, all in one balance release.

## Not done here

- **Monsters faster with depth** (Discord's other ask) isn't an option here: a tier-scaled move speed is a flat multiplier D2 doesn't have (docs/working.md's design rules). D2's own fast monsters are Extra Fast and Fanatic champions (`difficulty.ts` `CHAMPIONS`), and players already pick the Extra Fast tier affix for faster clears.
- **The first wave's 10-48 s** past its pace (most likely the act's own monsters taking room under its cap of 80) is HOR-8163, whatever is chosen: it is the biggest share of a floor-bound clear's time past the pace.
- **Five seeds a cell** is thin where acts differ: the Barbarian strong at T500 ran 2:36-9:27 (Act III's waves cut at 60 s).
