# Do Terror tiers get harder fast enough? Four options measured (HOR-8136 part 2), 17 Nov 2026

The owner, 17 Nov, after part 1 ([2026-11-17-terror-pace.md](2026-11-17-terror-pace.md)): tiers don't get harder fast enough. From T100 to T700 the count goes from 4,230 to 5,571 and monster life from ×2.81 to ×13.77 of T1's, a pool ×6.5, while tempering buys 5-20×. Four options were asked, each played on a throwaway worktree against today on the same seeds:

- **D1, steeper life:** monster life ×2 (D1a) and ×4 (D1b) of today's by T700, damage unchanged.
- **D2, more monsters:** the count ×1.5 (D2a) and ×2 (D2b) of today's by T700.
- **D3:** D1a and D2a together.
- **C:** a 1 s wave hold (`WAVE_SECONDS` 1) and a field of 300 (`WAVE_FIELD` 300, `WAVE_FIELD_FROM` 160), part 1's fastest option.

Nothing in the game was changed on this branch. The patches lived on throwaway worktrees and are listed under [How it was measured](#how-it-was-measured).

## In short

- **The premise understates today's growth, and that's why life alone doesn't move the top.** Monster life on a tier is its monster level's (`src/game/terror.ts` `tierLevel`, 85 + the tier, monlvl past 109 in `src/game/monlvl.ts` `monLvl`) times /players, which climbs one player a tier (`src/game/difficulty.ts` `tierPlayersTop`, `src/game/enemies.ts` `lifeScale`). From T100 to T700 the level gives ×4.9 and /players ×6.6 (54 to 354), so a monster's life grows ×32 and the tier's pool ×42, not ×6.5. Yet the top barely notices. The Barbarian's thrown axes overkill by far (his T700 temper2 clear is 2:32, against 2:14 at T100), and Static Field and Corpse Explosion take a share of the life, so they scale with it for free.
- **Only more monsters stops the hold binding at the top.** Today the temper2 Barbarian rides the 12 s hold on 5-6 of the 7 middle waves at T500 and T700. Under D1a he still did (4-5 at T700). D1b broke him on the acts with physical-immune elites instead (2 of 3 seeds lost) and left the third on the hold. D2b took the hold off on all three seeds at T700 (0, 0, 0), D3 nearly (1, 0, 0), D2a on one (4, 2, 0). C doesn't take the hold off: it lowers it, and the Barbarian and the Sorceress ride the new 1 s hold on 4-7 waves.
- **Gear buys time under every option where a kit clears.** Today's two inversions (the Barbarian strong faster than temper2 at T200 and T300, both on the floor) are gone under D1a, D2a, D2b and D3. D1b inverts at the Barbarian's T700, where his temper2 lost 2 seeds of 3 that his strong cleared. The Necromancer under every D option loses both strong and temper2 at T700 (and under D2b at T500), so his order there reads "both fail".
- **The +3 share (T200-T700, strong and temper2 clears under 3:30):** today 47% and 69%. C 58% and 89%. D1a 31% and 56%, D1b 22% and 50%. D2a 31% and 53%, D2b 17% and 39%. D3 17% and 47%.
- **A mid hero's wall** is at T200 today: 1, 1 and 2 of 3 seeds clear T200 (Barbarian, Necromancer, Sorceress), none clears T300. D2 leaves it there (D2b: 1, 1 and 2 of 3), since its extra count is small at T200 (×1.20). D1a, D1b and D3 bring it below T200 (0-1 of 3). C moves the Barbarian's below T200 and the casters' past T300.
- **The climb from T300 to T700** (clear time only, +3/+2/+1 by each clear's time): the temper2 Sorceress takes 7.1 h today, 3.6 h under C, 9.2-17.0 h under D1, 13.6-27.8 h under D2 and 22.1 h under D3. The temper2 Barbarian takes 5.9 h today, 6.1-7.6 h under D2 and 21.6 h under D3. The full table is under [The climb](#the-climb-from-t300-to-t700).
- **Recommendation: D2, the count ×2 by T700:** 9.285 more monsters per tier past T100 (5,625 at T200, 6,831 at T300, 9,054 at T500, 11,142 at T700). It is the only option that ends the hold at the top for every class while gear keeps buying time and the mid hero's wall stays where it is. It leaves life, damage and the leaderboard's damage checks alone. Three things go with it or first: `KILLS_A_MINUTE` (4,000) must follow the count, so must the clear's gold (`clearGold`), and the Corpse Explosion Necromancer needs his own fix. He is already the weakest at depth, and he walls at T300-T500 under it. See [the recommendation](#recommendation-d2-the-count-2-by-t700).

## How it was measured

- **The heroes and kits:** part 1's, unchanged ([How it was measured](2026-11-17-terror-pace.md#how-it-was-measured)). They are the deepest live Sorceress (Static Field, Meteor, Fire Bolt and Fire Ball), Necromancer (Corpse Explosion and Revive) and Barbarian (Whirling Axes, Frenzy, Double Throw), each level 99. Each played three kits: mid (no Forge), strong (as worn) and temper2 (every temper doubled).
- **The runs:** `tools/harness/live-heroes.ts --play --seeds 3 --workers 4`, in Node, seeded and pinned, with 99 Resurrects so a death goes on and counts. A tier lost in its 10 minutes counts as not cleared. Base batch/next c3ad111f. Each option ran on a throwaway worktree of it with `--root`.
- **The tiers:** T100, T200, T300, T500 and T700.
  - **Today and C:** strong and temper2 at all five tiers, mid at T100-T300 (117 runs each).
  - **The D options:** they pivot at T100, so T100 plays as today and its rows are today's. Strong and temper2 at T200-T700, mid at T200 (81 runs each).
  - **Mid at T300 under D:** not played. No mid hero clears T300 today, and every D option is at least as hard there.
- **3 seeds, not 5** (Acts I, III, V). Seven configurations at 5 seeds would have taken about 4 hours of harness; 3 took about 2.5. Each cell shows its range, and the seed spread is large where an act holds physical-immune elites (below). Read a cell's median of 3 as a direction, not to the second.
- **The patches:**
  - **D1:** in `monLvl`, monster life past level 185 (T100) climbs K× its step: K 2.256 for ×2 at T700 (D1a, D3), K 4.769 for ×4 (D1b). The life against today's: ×1.49, ×1.71, ×1.91 and ×2.00 (D1a) or ×2.49, ×3.13, ×3.72 and ×4.00 (D1b) at T200, T300, T500 and T700. This covers every monster past level 185, so the Cow tier, the Pandemonium levels and Uber Tristram's bosses too.
  - **D2:** `tierMonsters` gains E·(tier − 100) past T100, rounded to whole waves: E 4.6425 for ×1.5 at T700 (D2a, D3), E 9.285 for ×2 (D2b). The counts are 5,157, 5,904, 7,191 and 8,361 (D2a) or 5,625, 6,831, 9,054 and 11,142 (D2b) at T200, T300, T500 and T700, against today's 4,698, 4,977, 5,337 and 5,571.
  - **C:** the three constants in `src/game/terrorWaves.ts` above.
- **The split:** as part 1's. Pace is each wave's seconds up to its hold (12 s; C 1 s). Past pace is the seconds over it, for the first wave and for waves 2-8 (the field at its cap, held back until she kills). Mop-up is the ninth wave past its pace, and boss is from his coming to his death. Held counts the waves of 2-8 that took at most a second over the hold (of 7). Kills/min is the tier's kills over its clear. +3 / +2 counts the clears under 3:30 and under 5:00 (`src/leaderboard/rules.ts` `FAST_CLEARS`).

## Median clear by option

Every kit, class and tier side by side. "=" is today's (the D options start past T100). A cell clearing fewer than 3 seeds shows its count.


**temper2**, median clear (cleared of 3 when fewer):

| Class | Tier | Today | C | D1a | D1b | D2a | D2b | D3 |
| --- | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | 100 | 2:14 | 0:57 | = | = | = | = | = |
| Barbarian | 200 | 3:13 | 1:08 | 2:29 | 2:25 | 2:19 | 2:32 | 2:20 |
| Barbarian | 300 | 2:53 | 1:20 | 2:39 | 2:23 | 2:24 | 2:27 | 2:27 |
| Barbarian | 500 | 2:35 | 1:35 | 3:19 | 2:44 | 2:39 | 3:02 | 4:44 |
| Barbarian | 700 | 2:32 | 1:26 | 3:26 | 2:39 (1/3) | 3:10 | 3:47 | 6:06 |
| Necromancer | 100 | 2:01 | 0:42 | = | = | = | = | = |
| Necromancer | 200 | 2:44 | 1:17 | 2:19 | 2:28 | 2:40 | 2:43 | 2:36 |
| Necromancer | 300 | 3:40 | 1:45 | 3:39 | 4:30 | 4:19 | 5:05 | 4:17 |
| Necromancer | 500 | 6:55 | 3:18 | 6:36 | 6:54 | 9:27 | 9:28 (1/3) | 8:17 |
| Necromancer | 700 | 9:22 | 4:57 | 0/3 | 9:00 (1/3) | 0/3 | 0/3 | 0/3 |
| Sorceress | 100 | 2:20 | 1:07 | = | = | = | = | = |
| Sorceress | 200 | 2:35 | 1:15 | 2:47 | 2:39 | 2:41 | 2:59 | 2:53 |
| Sorceress | 300 | 2:54 | 1:25 | 2:52 | 3:04 | 3:05 | 3:39 | 3:23 |
| Sorceress | 500 | 3:12 | 1:36 | 3:19 | 3:50 | 4:05 | 5:09 | 4:35 |
| Sorceress | 700 | 3:30 | 1:51 | 4:08 | 5:58 | 5:06 | 6:38 | 6:08 |

**strong**, median clear (cleared of 3 when fewer):

| Class | Tier | Today | C | D1a | D1b | D2a | D2b | D3 |
| --- | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | 100 | 2:32 | 1:10 | = | = | = | = | = |
| Barbarian | 200 | 2:30 | 1:24 | 3:17 | 2:52 | 2:33 | 2:49 | 2:48 |
| Barbarian | 300 | 2:35 | 1:19 | 5:48 | 4:23 | 2:41 | 5:22 | 4:50 |
| Barbarian | 500 | 6:28 | 5:21 | 8:12 | 8:30 (1/3) | 5:44 (2/3) | 5:55 | 6:14 (2/3) |
| Barbarian | 700 | 4:04 | 6:43 (2/3) | 7:12 (2/3) | 8:27 (2/3) | 4:59 | 7:42 (2/3) | 3:58 (1/3) |
| Necromancer | 100 | 2:07 | 0:46 | = | = | = | = | = |
| Necromancer | 200 | 3:14 | 1:40 | 3:21 | 3:30 | 3:24 | 3:39 | 3:43 |
| Necromancer | 300 | 5:18 | 2:34 | 5:43 | 6:16 | 6:30 | 7:24 | 6:34 |
| Necromancer | 500 | 8:16 | 4:41 | 9:21 (2/3) | 0/3 | 9:35 (1/3) | 0/3 | 0/3 |
| Necromancer | 700 | 0/3 | 7:18 | 0/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| Sorceress | 100 | 2:28 | 1:11 | = | = | = | = | = |
| Sorceress | 200 | 2:52 | 1:28 | 2:52 | 3:09 | 3:03 | 3:14 | 3:08 |
| Sorceress | 300 | 3:20 | 1:39 | 3:24 | 4:26 | 3:39 | 4:14 | 4:17 |
| Sorceress | 500 | 4:06 | 2:25 | 5:17 | 7:57 | 5:25 | 6:50 | 7:27 |
| Sorceress | 700 | 6:05 | 3:12 | 7:50 | 9:24 (1/3) | 8:28 | 9:03 (2/3) | 8:44 (1/3) |

## The hold at the top, and gear

The temper2 hero at T700, the deepest tier played: the waves of 2-8 at the hold, per seed (Acts I, III, V; x for a lost seed), and at T500.

| Option | Barbarian T500 | Barbarian T700 | Necromancer T500 | Necromancer T700 | Sorceress T500 | Sorceress T700 |
| --- | --- | --- | --- | --- | --- | --- |
| Today | 6, 6, 6 | 6, 5, 5 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 |
| C (1 s hold) | 7, 5, 5 | 7, 7, 6 | 0, 1, 2 | 0, 0, 0 | 7, 6, 7 | 6, 4, 5 |
| D1a | 3, 5, 1 | 5, 4, 5 | 0, 0, 0 | x, x, x | 0, 0, 0 | 0, 0, 0 |
| D1b | 6, 6, 4 | 5, x, x | 0, 0, 0 | x, x, 0 | 0, 0, 0 | 0, 0, 0 |
| D2a | 5, 5, 4 | 4, 2, 0 | 0, 0, 0 | x, x, x | 0, 0, 0 | 0, 0, 0 |
| D2b | 4, 2, 1 | 0, 0, 0 | x, x, 0 | x, x, x | 0, 0, 0 | 0, 0, 0 |
| D3 | 2, 3, 3 | 1, 0, 0 | 0, 0, 0 | x, x, x | 0, 0, 0 | 0, 0, 0 |

- **Only the Barbarian is on the hold at the top today.** The Sorceress comes off it by T300 and the Necromancer by T200 (part 1). So "the hold stops binding for temper2 at its frontier" is a question about him. His frontier is past T700 today: he clears it at the floor, 2:32.
- **Life doesn't take him off it.** His thrown axes overkill a T700 monster many times over, so doubling its life (D1a) costs him a few waves of the seven. Quadrupling it (D1b) breaks him only on Acts III and V, which hold the physical-immune elites he can't kill fast. There the waves run to their 60 s limit (`WAVE_MOST`), and he lost 2 seeds of 3. On Act I he still rode the hold on 5 waves. D1 makes the act decide his clear, not his gear.
- **The count does.** Twice the monsters asks 6,190 kills a minute to ride the hold at T700 (11,142 over 108 s), against 3,095 today. He kills 3,466 under D2b and takes 3:32-6:27. D2a asks 4,645: he still rode the hold on 4 and 2 waves of two seeds, none on the third. D3 asks D2a's count at twice the life: it took him off on every seed (1, 0, 0 waves) and slowed him most (6:06).
- **C lowers the hold rather than lifting it.** At 1 s a wave the floor is about 9 s plus the field's walk-in, so the Barbarian and the Sorceress ride it again on 4-7 waves at T500-T700, clearing in 1:26-1:51.
- **Gear still buys time.** The order checked: mid slower than strong slower than temper2 (a lost seed counts as slowest), at every tier played.
  - Today breaks it twice: the Barbarian's strong is faster than his temper2 at T200 (2:30 against 3:13) and T300 (2:35 against 2:53). Both are on the floor, where an act's first wave decides.
  - C breaks it once: the Barbarian's T300 (1:19 against 1:20).
  - D1a, D2a, D2b and D3 keep it wherever a kit clears.
  - D1b breaks it at the Barbarian's T700, through his temper2's lost seeds.
  - Every D option loses the Necromancer's strong and temper2 at T700, and D2b also at T500, so his order there is "both fail".

## The +3 share

Clears under 3:30 (+3 tiers), under 5:00 (+2), the rest (+1) and lost, of the strong and temper2 runs at T200-T700 (36 runs per kit; T100 is the same under every D option). Then the +3 share of each class over both kits.

| Option | Strong +3 / +2 / +1 / lost | Temper2 +3 / +2 / +1 / lost | Barbarian +3 | Necromancer +3 | Sorceress +3 |
| --- | --- | --- | --: | --: | --: |
| Today | 47% / 14% / 31% / 8% | 69% / 14% / 17% / 0% | 79% | 29% | 67% |
| C | 58% / 22% / 17% / 3% | 89% / 8% / 3% / 0% | 67% | 54% | 100% |
| D1a | 31% / 11% / 44% / 14% | 56% / 28% / 8% / 8% | 46% | 25% | 58% |
| D1b | 22% / 17% / 31% / 31% | 50% / 19% / 19% / 11% | 50% | 17% | 42% |
| D2a | 31% / 19% / 33% / 17% | 53% / 19% / 19% / 8% | 63% | 25% | 38% |
| D2b | 17% / 22% / 39% / 22% | 39% / 19% / 28% / 14% | 46% | 13% | 25% |
| D3 | 17% / 25% / 28% / 31% | 47% / 22% / 22% / 8% | 42% | 17% | 38% |

- **C makes +3 near certain:** the temper2 Sorceress skips +3 on every clear to T700.
- **D2b halves it for temper2 and nearly thirds it for strong.** It cuts most where the hero was skipping most, the Sorceress (67% to 25%), as her clears now grow with the count.
- **D1 cuts it least for the casters.** Static Field and Corpse Explosion take a share of the life, so life doesn't slow them much (the temper2 Sorceress's T700 is 3:30 today, 4:08 under D1a).
- **Where the remaining +3 clears are:** T200-T300 under every D option. The pivot is at T100 and the slope is gentle near it.

## A mid hero's wall

Mid (her gear without the Forge), seeds cleared of 3:

| Option | Barbarian T100 / T200 / T300 | Necromancer T100 / T200 / T300 | Sorceress T100 / T200 / T300 | Wall |
| --- | --- | --- | --- | --- |
| Today | 3 / 1 / 0 | 3 / 1 / 0 | 3 / 2 / 0 | T200 |
| C | 2 / 0 / 0 | 3 / 3 / 3 | 3 / 3 / 2 | Barbarian T100-T200; casters T300 and past |
| D1a | 3 / 0 / – | 3 / 0 / – | 3 / 1 / – | below T200 |
| D1b | 3 / 0 / – | 3 / 0 / – | 3 / 0 / – | below T200 |
| D2a | 3 / 0 / – | 3 / 1 / – | 3 / 2 / – | T200 |
| D2b | 3 / 1 / – | 3 / 1 / – | 3 / 2 / – | T200, as today |
| D3 | 3 / 0 / – | 3 / 0 / – | 3 / 1 / – | below T200 |

- **D2 leaves the mid hero where he is.** At T200 its count is only ×1.10 (D2a) or ×1.20 (D2b) of today's. The extra difficulty lands where the gear is.
- **D1 and D3 bring him down a band.** D1a's life is already ×1.49 at T200.
- **C swamps the mid Barbarian.** A field of 300 stands around a thrower who can't kill it. C helps the mid casters, whose blasts hit twice the bodies (the Necromancer clears T300 3 of 3, in 8:38).

## The climb from T300 to T700

Hours of clear time from T300 to T700 (loot, town and menus not counted). Each clear jumps +3, +2 or +1 by its time, and the time is read off the medians at T300, T500 and T700, straight between them. "Wall" names the band where the medians stop clearing (2 of 3 seeds).

| Option | Barbarian strong | Barbarian temper2 | Necromancer strong | Necromancer temper2 | Sorceress strong | Sorceress temper2 |
| --- | --: | --: | --: | --: | --: | --: |
| Today | 25.4 h | 5.9 h | wall T500-T700 | 41.7 h | 19.3 h | 7.1 h |
| C | 25.6 h | 3.3 h | 24.2 h | 9.5 h | 5.4 h | 3.6 h |
| D1a | 49.0 h | 7.1 h | wall T500-T700 | wall T500-T700 | 30.2 h | 9.2 h |
| D1b | wall T300-T500 | wall T500-T700 | wall T300-T500 | wall T500-T700 | wall T500-T700 | 17.0 h |
| D2a | 26.4 h | 6.1 h | wall T300-T500 | wall T500-T700 | 32.7 h | 13.6 h |
| D2b | 41.5 h | 7.6 h | wall T300-T500 | wall T300-T500 | 42.6 h | 27.8 h |
| D3 | wall T500-T700 | 21.6 h | wall T300-T500 | wall T500-T700 | wall T500-T700 | 22.1 h |

- **Today a typical temper2 climb is 6-7 h:** 134 clears, every one +3. The Necromancer is the exception, crawling at 6-9 minutes a clear.
- **D2b makes the temper2 Sorceress's climb 4× longer (28 h)** and the strong one's twice (43 h). The temper2 Barbarian gains least (7.6 h): his T300 and T500 medians are still under 3:30 (2:27, 3:02), and T700's is 3:47.
- **D3 is the one that evens the two temper2 heroes** (Barbarian 21.6 h, Sorceress 22.1 h). It also walls both strong heroes before T700 and the Necromancer before T500.
- **C halves every climb** that isn't already set by kills.

## Why the Barbarian's seeds split

His clears are two-valued: about 2:30 on Act I and 4-8 minutes on Acts III and V under the steeper options. The record's immunity tally shows why. Acts III and V hold most of the physical-immune elites, and his axes leave them standing. Their waves can't empty and run to the 60 s limit, and his kills a minute fall to a few hundred for minutes at a time. Life (D1) feeds that pocket directly. The count (D2) feeds it only as one more body among many, which is one more reason D2 slows him evenly and D1 by the act.

## Per option, every cell

The split columns are in seconds; clear and range in minutes. T100 under the D options is today's, so their tables start at T200.

### Today

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 100 | 3/3 | 9:26 (9:24-9:28) | 108 | 48 / 336 | 65 | 9 | 578 | 0 | 0 / 0 | 0 |
| Barbarian | strong | 100 | 3/3 | 2:32 (2:15-3:09) | 108 | 21 / 12 | 1 | 6 | 2,179 | 4 | 3 / 0 | 0 |
| Barbarian | temper2 | 100 | 3/3 | 2:14 (2:08-2:17) | 108 | 10 / 9 | 1 | 5 | 2,358 | 6 | 3 / 0 | 0 |
| Barbarian | mid | 200 | 1/3 | 8:50 (8:50-8:50) | 108 | 48 / 311 | 55 | 8 | 687 | 0 | 0 / 0 | 1 |
| Barbarian | strong | 200 | 3/3 | 2:30 (2:18-2:53) | 108 | 16 / 19 | 1 | 7 | 2,270 | 5 | 3 / 0 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 3:13 (2:25-3:38) | 108 | 22 / 18 | 1 | 5 | 1,744 | 4 | 2 / 1 | 0 |
| Barbarian | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 1 |
| Barbarian | strong | 300 | 3/3 | 2:35 (2:31-3:07) | 108 | 25 / 10 | 1 | 6 | 2,331 | 5 | 3 / 0 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 2:53 (2:25-3:24) | 108 | 21 / 30 | 2 | 5 | 2,088 | 4 | 3 / 0 | 0 |
| Barbarian | strong | 500 | 3/3 | 6:28 (2:36-9:27) | 108 | 39 / 226 | 5 | 8 | 1,004 | 2 | 1 / 0 | 1 |
| Barbarian | temper2 | 500 | 3/3 | 2:35 (2:19-2:35) | 108 | 21 / 11 | 1 | 7 | 2,651 | 6 | 3 / 0 | 0 |
| Barbarian | strong | 700 | 3/3 | 4:04 (3:23-8:38) | 108 | 48 / 65 | 16 | 10 | 1,677 | 3 | 1 / 1 | 0 |
| Barbarian | temper2 | 700 | 3/3 | 2:32 (2:29-3:19) | 108 | 24 / 8 | 2 | 8 | 2,618 | 5 | 3 / 0 | 1 |
| Necromancer | mid | 100 | 3/3 | 6:58 (6:39-8:32) | 108 | 37 / 226 | 33 | 7 | 756 | 0 | 0 / 0 | 1 |
| Necromancer | strong | 100 | 3/3 | 2:07 (2:06-2:09) | 108 | 3 / 7 | 5 | 5 | 2,368 | 5 | 3 / 0 | 0 |
| Necromancer | temper2 | 100 | 3/3 | 2:01 (1:57-2:03) | 108 | 1 / 4 | 2 | 3 | 2,512 | 6 | 3 / 0 | 0 |
| Necromancer | mid | 200 | 1/3 | 9:33 (9:33-9:33) | 108 | 48 / 336 | 71 | 10 | 596 | 0 | 0 / 0 | 1 |
| Necromancer | strong | 200 | 3/3 | 3:14 (3:11-3:19) | 108 | 14 / 57 | 5 | 6 | 1,727 | 0 | 3 / 0 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:44 (2:40-2:46) | 108 | 6 / 31 | 11 | 4 | 2,030 | 2 | 3 / 0 | 0 |
| Necromancer | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 4 |
| Necromancer | strong | 300 | 3/3 | 5:18 (5:00-6:14) | 108 | 34 / 150 | 18 | 4 | 1,197 | 0 | 0 / 0 | 4 |
| Necromancer | temper2 | 300 | 3/3 | 3:40 (3:18-3:41) | 108 | 17 / 71 | 16 | 4 | 1,711 | 0 | 1 / 2 | 0 |
| Necromancer | strong | 500 | 3/3 | 8:16 (7:58-9:55) | 108 | 48 / 294 | 40 | 4 | 794 | 0 | 0 / 0 | 28 |
| Necromancer | temper2 | 500 | 3/3 | 6:55 (6:51-7:36) | 108 | 43 / 247 | 38 | 6 | 1,034 | 0 | 0 / 0 | 6 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 15 |
| Necromancer | temper2 | 700 | 3/3 | 9:22 (7:24-9:34) | 108 | 48 / 336 | 67 | 4 | 773 | 0 | 0 / 0 | 48 |
| Sorceress | mid | 100 | 3/3 | 4:59 (3:38-5:29) | 108 | 18 / 141 | 17 | 7 | 1,131 | 0 | 0 / 2 | 0 |
| Sorceress | strong | 100 | 3/3 | 2:28 (2:25-2:42) | 108 | 7 / 30 | 1 | 2 | 1,938 | 3 | 3 / 0 | 0 |
| Sorceress | temper2 | 100 | 3/3 | 2:20 (2:12-2:30) | 108 | 8 / 19 | 2 | 1 | 2,200 | 2 | 3 / 0 | 0 |
| Sorceress | mid | 200 | 2/3 | 7:45 (7:07-8:23) | 108 | 46 / 245 | 54 | 13 | 821 | 0 | 0 / 0 | 22 |
| Sorceress | strong | 200 | 3/3 | 2:52 (2:49-3:02) | 108 | 13 / 47 | 3 | 3 | 1,901 | 1 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:35 (2:34-2:48) | 108 | 11 / 33 | 3 | 2 | 2,089 | 1 | 3 / 0 | 0 |
| Sorceress | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 36 |
| Sorceress | strong | 300 | 3/3 | 3:20 (3:09-3:23) | 108 | 13 / 71 | 6 | 2 | 1,901 | 0 | 3 / 0 | 1 |
| Sorceress | temper2 | 300 | 3/3 | 2:54 (2:54-2:55) | 108 | 14 / 46 | 2 | 2 | 2,059 | 0 | 3 / 0 | 3 |
| Sorceress | strong | 500 | 3/3 | 4:06 (3:43-4:33) | 108 | 26 / 96 | 8 | 8 | 1,554 | 0 | 0 / 3 | 0 |
| Sorceress | temper2 | 500 | 3/3 | 3:12 (2:56-3:14) | 108 | 14 / 58 | 4 | 2 | 2,005 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 700 | 3/3 | 6:05 (4:36-7:07) | 108 | 26 / 189 | 23 | 6 | 1,220 | 0 | 0 / 1 | 10 |
| Sorceress | temper2 | 700 | 3/3 | 3:30 (3:25-3:48) | 108 | 18 / 75 | 7 | 2 | 1,952 | 0 | 1 / 2 | 4 |

### C

Pace counts each wave up to its 1 s hold, so most of a clear shows as past pace.

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 100 | 2/3 | 6:20 (6:02-6:38) | 9 | 42 / 289 | 34 | 8 | 892 | 1 | 0 / 0 | 0 |
| Barbarian | strong | 100 | 3/3 | 1:10 (0:58-1:25) | 9 | 13 / 36 | 3 | 5 | 4,677 | 6 | 3 / 0 | 0 |
| Barbarian | temper2 | 100 | 3/3 | 0:57 (0:56-0:57) | 9 | 13 / 27 | 3 | 4 | 5,441 | 7 | 3 / 0 | 0 |
| Barbarian | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 1:24 (1:03-3:31) | 9 | 17 / 45 | 5 | 7 | 3,982 | 6 | 2 / 1 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 1:08 (1:01-1:28) | 9 | 14 / 38 | 3 | 6 | 4,985 | 6 | 3 / 0 | 0 |
| Barbarian | mid | 300 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 300 | 3/3 | 1:19 (1:14-6:17) | 9 | 21 / 37 | 5 | 7 | 4,435 | 6 | 2 / 0 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 1:20 (1:05-1:22) | 9 | 16 / 34 | 4 | 5 | 4,551 | 7 | 3 / 0 | 0 |
| Barbarian | strong | 500 | 3/3 | 5:21 (4:05-8:10) | 9 | 39 / 241 | 24 | 7 | 1,344 | 2 | 0 / 1 | 0 |
| Barbarian | temper2 | 500 | 3/3 | 1:35 (1:17-1:48) | 9 | 21 / 54 | 5 | 5 | 3,880 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 700 | 2/3 | 6:43 (4:31-8:54) | 9 | 51 / 304 | 30 | 9 | 1,115 | 2 | 0 / 1 | 2 |
| Barbarian | temper2 | 700 | 3/3 | 1:26 (1:14-1:30) | 9 | 25 / 33 | 4 | 8 | 4,697 | 7 | 3 / 0 | 0 |
| Necromancer | mid | 100 | 3/3 | 3:38 (2:55-3:57) | 9 | 21 / 145 | 32 | 6 | 1,478 | 0 | 1 / 2 | 1 |
| Necromancer | strong | 100 | 3/3 | 0:46 (0:46-1:01) | 9 | 6 / 24 | 7 | 5 | 6,317 | 7 | 3 / 0 | 0 |
| Necromancer | temper2 | 100 | 3/3 | 0:42 (0:39-0:46) | 9 | 6 / 19 | 5 | 3 | 7,311 | 7 | 3 / 0 | 0 |
| Necromancer | mid | 200 | 3/3 | 7:37 (6:15-8:04) | 9 | 37 / 315 | 60 | 5 | 789 | 0 | 0 / 0 | 2 |
| Necromancer | strong | 200 | 3/3 | 1:40 (1:29-1:59) | 9 | 12 / 56 | 14 | 5 | 3,316 | 7 | 3 / 0 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 1:17 (1:04-1:22) | 9 | 8 / 42 | 13 | 3 | 4,242 | 7 | 3 / 0 | 0 |
| Necromancer | mid | 300 | 3/3 | 8:38 (8:35-8:58) | 9 | 59 / 389 | 53 | 9 | 744 | 0 | 0 / 0 | 26 |
| Necromancer | strong | 300 | 3/3 | 2:34 (1:55-3:49) | 9 | 19 / 97 | 28 | 4 | 2,363 | 3 | 2 / 1 | 0 |
| Necromancer | temper2 | 300 | 3/3 | 1:45 (1:45-2:04) | 9 | 13 / 67 | 15 | 5 | 3,265 | 7 | 3 / 0 | 0 |
| Necromancer | strong | 500 | 3/3 | 4:41 (4:11-4:48) | 9 | 27 / 168 | 39 | 5 | 1,416 | 0 | 0 / 3 | 13 |
| Necromancer | temper2 | 500 | 3/3 | 3:18 (3:08-3:42) | 9 | 20 / 122 | 34 | 5 | 1,955 | 1 | 2 / 1 | 3 |
| Necromancer | strong | 700 | 3/3 | 7:18 (4:42-7:25) | 9 | 42 / 314 | 53 | 5 | 988 | 0 | 0 / 1 | 11 |
| Necromancer | temper2 | 700 | 3/3 | 4:57 (4:05-5:15) | 9 | 34 / 202 | 38 | 5 | 1,308 | 0 | 0 / 2 | 18 |
| Sorceress | mid | 100 | 3/3 | 3:03 (1:58-4:17) | 9 | 14 / 107 | 44 | 9 | 1,770 | 2 | 2 / 1 | 0 |
| Sorceress | strong | 100 | 3/3 | 1:11 (1:10-1:15) | 9 | 8 / 45 | 7 | 2 | 4,034 | 7 | 3 / 0 | 0 |
| Sorceress | temper2 | 100 | 3/3 | 1:07 (1:03-1:07) | 9 | 8 / 40 | 6 | 1 | 4,549 | 7 | 3 / 0 | 0 |
| Sorceress | mid | 200 | 3/3 | 4:55 (4:21-9:02) | 9 | 25 / 184 | 55 | 18 | 1,237 | 0 | 0 / 2 | 20 |
| Sorceress | strong | 200 | 3/3 | 1:28 (1:26-1:35) | 9 | 9 / 59 | 8 | 2 | 3,629 | 7 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 1:15 (1:13-1:18) | 9 | 9 / 48 | 7 | 2 | 4,370 | 7 | 3 / 0 | 0 |
| Sorceress | mid | 300 | 2/3 | 7:42 (6:49-8:35) | 9 | 42 / 298 | 93 | 21 | 900 | 0 | 0 / 0 | 16 |
| Sorceress | strong | 300 | 3/3 | 1:39 (1:31-1:42) | 9 | 11 / 65 | 10 | 2 | 3,501 | 7 | 3 / 0 | 0 |
| Sorceress | temper2 | 300 | 3/3 | 1:25 (1:22-1:28) | 9 | 10 / 56 | 8 | 3 | 4,093 | 7 | 3 / 0 | 0 |
| Sorceress | strong | 500 | 3/3 | 2:25 (1:51-2:27) | 9 | 13 / 98 | 16 | 5 | 2,673 | 4 | 3 / 0 | 0 |
| Sorceress | temper2 | 500 | 3/3 | 1:36 (1:34-1:40) | 9 | 12 / 62 | 11 | 2 | 3,948 | 7 | 3 / 0 | 0 |
| Sorceress | strong | 700 | 3/3 | 3:12 (2:18-3:25) | 9 | 17 / 133 | 21 | 5 | 2,159 | 0 | 3 / 0 | 6 |
| Sorceress | temper2 | 700 | 3/3 | 1:51 (1:42-1:54) | 9 | 13 / 72 | 12 | 2 | 3,556 | 5 | 3 / 0 | 4 |

### D1a

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 3:17 (2:37-3:44) | 108 | 21 / 51 | 9 | 5 | 1,696 | 2 | 2 / 1 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 2:29 (2:21-4:36) | 108 | 20 / 14 | 1 | 6 | 2,318 | 5 | 2 / 1 | 0 |
| Barbarian | strong | 300 | 3/3 | 5:48 (2:36-6:20) | 108 | 24 / 182 | 6 | 9 | 1,038 | 2 | 1 / 0 | 1 |
| Barbarian | temper2 | 300 | 3/3 | 2:39 (2:12-3:35) | 108 | 18 / 12 | 1 | 6 | 2,437 | 5 | 2 / 1 | 0 |
| Barbarian | strong | 500 | 3/3 | 8:12 (6:30-9:19) | 108 | 48 / 321 | 5 | 10 | 822 | 0 | 0 / 0 | 1 |
| Barbarian | temper2 | 500 | 3/3 | 3:19 (2:35-3:42) | 108 | 24 / 57 | 2 | 8 | 1,969 | 3 | 2 / 1 | 0 |
| Barbarian | strong | 700 | 2/3 | 7:12 (4:28-9:56) | 108 | 48 / 208 | 58 | 10 | 1,079 | 1 | 0 / 1 | 1 |
| Barbarian | temper2 | 700 | 3/3 | 3:26 (2:34-4:47) | 108 | 48 / 38 | 3 | 7 | 1,982 | 5 | 2 / 1 | 0 |
| Necromancer | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 7 |
| Necromancer | strong | 200 | 3/3 | 3:21 (3:16-3:26) | 108 | 15 / 61 | 14 | 4 | 1,748 | 0 | 3 / 0 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:19 (2:14-2:21) | 108 | 8 / 16 | 5 | 3 | 2,381 | 3 | 3 / 0 | 0 |
| Necromancer | strong | 300 | 3/3 | 5:43 (5:03-5:58) | 108 | 34 / 164 | 26 | 5 | 1,121 | 0 | 0 / 0 | 0 |
| Necromancer | temper2 | 300 | 3/3 | 3:39 (3:30-3:46) | 108 | 17 / 73 | 11 | 7 | 1,694 | 0 | 0 / 3 | 1 |
| Necromancer | strong | 500 | 2/3 | 9:21 (9:11-9:31) | 108 | 48 / 336 | 65 | 5 | 711 | 0 | 0 / 0 | 6 |
| Necromancer | temper2 | 500 | 3/3 | 6:36 (5:57-8:02) | 108 | 45 / 217 | 29 | 3 | 1,066 | 0 | 0 / 0 | 13 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 8 |
| Necromancer | temper2 | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 5 |
| Sorceress | mid | 200 | 1/3 | 8:51 (8:51-8:51) | 108 | 48 / 306 | 55 | 14 | 727 | 0 | 0 / 0 | 11 |
| Sorceress | strong | 200 | 3/3 | 2:52 (2:49-3:01) | 108 | 13 / 42 | 4 | 2 | 2,015 | 0 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:47 (2:45-2:47) | 108 | 12 / 43 | 2 | 1 | 2,017 | 1 | 3 / 0 | 0 |
| Sorceress | strong | 300 | 3/3 | 3:24 (3:12-3:36) | 108 | 14 / 70 | 6 | 3 | 1,757 | 0 | 2 / 1 | 0 |
| Sorceress | temper2 | 300 | 3/3 | 2:52 (2:45-2:57) | 108 | 12 / 46 | 3 | 2 | 2,015 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 500 | 3/3 | 5:17 (4:09-5:38) | 108 | 27 / 147 | 19 | 6 | 1,258 | 0 | 0 / 1 | 2 |
| Sorceress | temper2 | 500 | 3/3 | 3:19 (3:11-3:24) | 108 | 18 / 66 | 4 | 2 | 1,990 | 0 | 3 / 0 | 1 |
| Sorceress | strong | 700 | 3/3 | 7:50 (5:33-8:08) | 108 | 40 / 268 | 34 | 12 | 964 | 0 | 0 / 0 | 26 |
| Sorceress | temper2 | 700 | 3/3 | 4:08 (3:42-4:10) | 108 | 22 / 96 | 7 | 3 | 1,716 | 0 | 0 / 3 | 6 |

### D1b

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 2:52 (2:38-3:23) | 108 | 31 / 12 | 2 | 8 | 1,998 | 5 | 3 / 0 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 2:25 (2:16-2:31) | 108 | 18 / 8 | 2 | 5 | 2,542 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 300 | 3/3 | 4:23 (3:51-6:16) | 108 | 39 / 99 | 7 | 9 | 1,403 | 3 | 0 / 2 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 2:23 (2:18-3:00) | 108 | 20 / 7 | 1 | 6 | 2,517 | 6 | 3 / 0 | 0 |
| Barbarian | strong | 500 | 1/3 | 8:30 (8:30-8:30) | 108 | 48 / 336 | 11 | 7 | 771 | 0 | 0 / 0 | 0 |
| Barbarian | temper2 | 500 | 3/3 | 2:44 (2:30-3:31) | 108 | 31 / 12 | 2 | 8 | 2,373 | 6 | 2 / 1 | 0 |
| Barbarian | strong | 700 | 2/3 | 8:27 (7:20-9:33) | 108 | 48 / 283 | 51 | 17 | 828 | 0 | 0 / 0 | 2 |
| Barbarian | temper2 | 700 | 1/3 | 2:39 (2:39-2:39) | 108 | 30 / 8 | 7 | 6 | 2,492 | 5 | 1 / 0 | 0 |
| Necromancer | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 2 |
| Necromancer | strong | 200 | 3/3 | 3:30 (3:26-3:54) | 108 | 16 / 69 | 12 | 5 | 1,662 | 0 | 1 / 2 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:28 (2:27-2:32) | 108 | 9 / 20 | 7 | 4 | 2,287 | 3 | 3 / 0 | 0 |
| Necromancer | strong | 300 | 3/3 | 6:16 (5:51-6:19) | 108 | 37 / 184 | 28 | 5 | 1,012 | 0 | 0 / 0 | 2 |
| Necromancer | temper2 | 300 | 3/3 | 4:30 (4:23-5:05) | 108 | 26 / 85 | 49 | 5 | 1,287 | 0 | 0 / 2 | 0 |
| Necromancer | strong | 500 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 20 |
| Necromancer | temper2 | 500 | 3/3 | 6:54 (6:07-9:15) | 108 | 44 / 232 | 38 | 4 | 1,036 | 0 | 0 / 0 | 12 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 24 |
| Necromancer | temper2 | 700 | 1/3 | 9:00 (9:00-9:00) | 108 | 48 / 336 | 44 | 4 | 716 | 0 | 0 / 0 | 26 |
| Sorceress | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 5 |
| Sorceress | strong | 200 | 3/3 | 3:09 (3:00-3:16) | 108 | 13 / 57 | 4 | 3 | 1,895 | 0 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:39 (2:39-2:46) | 108 | 9 / 38 | 3 | 3 | 2,051 | 1 | 3 / 0 | 0 |
| Sorceress | strong | 300 | 3/3 | 4:26 (3:27-4:26) | 108 | 20 / 112 | 13 | 6 | 1,469 | 0 | 1 / 2 | 0 |
| Sorceress | temper2 | 300 | 3/3 | 3:04 (2:57-3:14) | 108 | 13 / 58 | 4 | 2 | 1,954 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 500 | 3/3 | 7:57 (5:31-8:35) | 108 | 39 / 269 | 31 | 13 | 846 | 0 | 0 / 0 | 1 |
| Sorceress | temper2 | 500 | 3/3 | 3:50 (3:31-4:30) | 108 | 17 / 88 | 7 | 5 | 1,619 | 0 | 0 / 3 | 0 |
| Sorceress | strong | 700 | 1/3 | 9:24 (9:24-9:24) | 108 | 48 / 336 | 57 | 15 | 795 | 0 | 0 / 0 | 14 |
| Sorceress | temper2 | 700 | 3/3 | 5:58 (4:15-6:11) | 108 | 25 / 184 | 20 | 7 | 1,245 | 0 | 0 / 1 | 15 |

### D2a

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 2:33 (2:17-4:02) | 108 | 22 / 7 | 2 | 5 | 2,565 | 5 | 2 / 1 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 2:19 (2:18-2:38) | 108 | 16 / 9 | 2 | 4 | 2,699 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 300 | 3/3 | 2:41 (2:34-5:06) | 108 | 28 / 20 | 1 | 6 | 2,607 | 4 | 2 / 0 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 2:24 (2:19-3:42) | 108 | 22 / 6 | 1 | 5 | 3,023 | 6 | 2 / 1 | 0 |
| Barbarian | strong | 500 | 2/3 | 5:44 (3:50-7:38) | 108 | 40 / 184 | 5 | 8 | 1,680 | 1 | 0 / 1 | 0 |
| Barbarian | temper2 | 500 | 3/3 | 2:39 (2:33-2:49) | 108 | 31 / 11 | 1 | 7 | 3,201 | 5 | 3 / 0 | 1 |
| Barbarian | strong | 700 | 3/3 | 4:59 (3:29-9:57) | 108 | 48 / 123 | 7 | 9 | 1,961 | 0 | 1 / 1 | 1 |
| Barbarian | temper2 | 700 | 3/3 | 3:10 (3:03-6:42) | 108 | 40 / 39 | 1 | 6 | 3,159 | 2 | 2 / 0 | 0 |
| Necromancer | mid | 200 | 1/3 | 9:27 (9:27-9:27) | 108 | 48 / 336 | 67 | 8 | 638 | 0 | 0 / 0 | 5 |
| Necromancer | strong | 200 | 3/3 | 3:24 (3:15-3:29) | 108 | 14 / 66 | 11 | 3 | 1,826 | 0 | 3 / 0 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:40 (2:24-3:24) | 108 | 8 / 29 | 6 | 3 | 2,216 | 1 | 3 / 0 | 0 |
| Necromancer | strong | 300 | 3/3 | 6:30 (6:11-6:57) | 108 | 38 / 212 | 22 | 5 | 1,184 | 0 | 0 / 0 | 2 |
| Necromancer | temper2 | 300 | 3/3 | 4:19 (3:49-4:42) | 108 | 23 / 96 | 15 | 5 | 1,727 | 0 | 0 / 3 | 1 |
| Necromancer | strong | 500 | 1/3 | 9:35 (9:35-9:35) | 108 | 48 / 336 | 80 | 3 | 878 | 0 | 0 / 0 | 36 |
| Necromancer | temper2 | 500 | 3/3 | 9:27 (9:12-9:38) | 108 | 48 / 336 | 59 | 5 | 977 | 0 | 0 / 0 | 5 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 23 |
| Necromancer | temper2 | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 17 |
| Sorceress | mid | 200 | 2/3 | 8:19 (7:06-9:32) | 108 | 41 / 279 | 60 | 12 | 849 | 0 | 0 / 0 | 9 |
| Sorceress | strong | 200 | 3/3 | 3:03 (2:59-3:03) | 108 | 15 / 55 | 3 | 2 | 2,032 | 0 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:41 (2:39-2:54) | 108 | 11 / 37 | 4 | 2 | 2,186 | 1 | 3 / 0 | 0 |
| Sorceress | strong | 300 | 3/3 | 3:39 (3:37-3:45) | 108 | 20 / 84 | 6 | 3 | 1,953 | 0 | 0 / 3 | 0 |
| Sorceress | temper2 | 300 | 3/3 | 3:05 (3:03-3:28) | 108 | 15 / 57 | 5 | 1 | 2,218 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 500 | 3/3 | 5:25 (4:55-5:36) | 108 | 36 / 158 | 13 | 6 | 1,660 | 0 | 0 / 1 | 0 |
| Sorceress | temper2 | 500 | 3/3 | 4:05 (4:05-4:08) | 108 | 25 / 102 | 8 | 2 | 2,085 | 0 | 0 / 3 | 3 |
| Sorceress | strong | 700 | 3/3 | 8:28 (6:19-9:13) | 108 | 48 / 302 | 34 | 7 | 1,165 | 0 | 0 / 0 | 3 |
| Sorceress | temper2 | 700 | 3/3 | 5:06 (5:00-5:15) | 108 | 34 / 150 | 11 | 3 | 1,941 | 0 | 0 / 0 | 2 |

### D2b

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 200 | 1/3 | 9:45 (9:45-9:45) | 108 | 48 / 336 | 85 | 8 | 733 | 0 | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 2:49 (2:30-3:42) | 108 | 22 / 29 | 3 | 6 | 2,529 | 3 | 2 / 1 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 2:32 (2:32-2:37) | 108 | 24 / 15 | 1 | 4 | 2,605 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 300 | 3/3 | 5:22 (2:40-5:47) | 108 | 29 / 163 | 2 | 7 | 1,639 | 2 | 1 / 0 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 2:27 (2:25-2:41) | 108 | 24 / 11 | 1 | 6 | 3,251 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 500 | 3/3 | 5:55 (4:15-9:43) | 108 | 48 / 189 | 10 | 8 | 1,742 | 0 | 0 / 1 | 0 |
| Barbarian | temper2 | 500 | 3/3 | 3:02 (2:35-4:48) | 108 | 48 / 18 | 2 | 6 | 3,557 | 2 | 2 / 1 | 0 |
| Barbarian | strong | 700 | 2/3 | 7:42 (7:02-8:22) | 108 | 48 / 275 | 21 | 11 | 1,664 | 0 | 0 / 0 | 0 |
| Barbarian | temper2 | 700 | 3/3 | 3:47 (3:32-6:27) | 108 | 48 / 58 | 5 | 8 | 3,466 | 0 | 0 / 2 | 0 |
| Necromancer | mid | 200 | 1/3 | 9:44 (9:44-9:44) | 108 | 48 / 336 | 87 | 5 | 688 | 0 | 0 / 0 | 11 |
| Necromancer | strong | 200 | 3/3 | 3:39 (3:31-3:55) | 108 | 17 / 77 | 12 | 5 | 1,825 | 0 | 0 / 3 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:43 (2:37-2:49) | 108 | 11 / 32 | 7 | 5 | 2,526 | 0 | 3 / 0 | 0 |
| Necromancer | strong | 300 | 3/3 | 7:24 (6:50-7:40) | 108 | 42 / 275 | 25 | 6 | 1,238 | 0 | 0 / 0 | 0 |
| Necromancer | temper2 | 300 | 3/3 | 5:05 (4:41-5:35) | 108 | 26 / 133 | 12 | 6 | 1,642 | 0 | 0 / 1 | 1 |
| Necromancer | strong | 500 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 20 |
| Necromancer | temper2 | 500 | 1/3 | 9:28 (9:28-9:28) | 108 | 48 / 336 | 72 | 4 | 1,094 | 0 | 0 / 0 | 30 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 39 |
| Necromancer | temper2 | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 48 |
| Sorceress | mid | 200 | 2/3 | 8:43 (7:35-9:51) | 108 | 48 / 296 | 58 | 14 | 871 | 0 | 0 / 0 | 21 |
| Sorceress | strong | 200 | 3/3 | 3:14 (3:13-3:18) | 108 | 16 / 63 | 5 | 2 | 2,079 | 0 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:59 (2:59-3:02) | 108 | 13 / 54 | 4 | 2 | 2,200 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 300 | 3/3 | 4:14 (4:07-4:18) | 108 | 23 / 108 | 9 | 2 | 1,972 | 0 | 0 / 3 | 3 |
| Sorceress | temper2 | 300 | 3/3 | 3:39 (3:37-3:39) | 108 | 21 / 81 | 5 | 1 | 2,212 | 0 | 0 / 3 | 0 |
| Sorceress | strong | 500 | 3/3 | 6:50 (5:47-6:56) | 108 | 48 / 228 | 21 | 3 | 1,658 | 0 | 0 / 0 | 3 |
| Sorceress | temper2 | 500 | 3/3 | 5:09 (5:08-5:11) | 108 | 33 / 153 | 13 | 1 | 2,073 | 0 | 0 / 0 | 3 |
| Sorceress | strong | 700 | 2/3 | 9:03 (8:23-9:43) | 108 | 48 / 322 | 60 | 6 | 1,506 | 0 | 0 / 0 | 14 |
| Sorceress | temper2 | 700 | 3/3 | 6:38 (6:13-6:41) | 108 | 48 / 220 | 20 | 2 | 2,038 | 0 | 0 / 0 | 7 |

### D3

| Class | Kit | Tier | Cleared | Clear (range) | Pace | Past pace: 1st / 2nd-8th | Mop-up | Boss | Kills/min | Held | +3 / +2 | Deaths |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 0 |
| Barbarian | strong | 200 | 3/3 | 2:48 (2:28-6:01) | 108 | 28 / 24 | 1 | 7 | 2,225 | 3 | 2 / 0 | 0 |
| Barbarian | temper2 | 200 | 3/3 | 2:20 (2:18-2:59) | 108 | 17 / 9 | 1 | 6 | 2,714 | 6 | 3 / 0 | 0 |
| Barbarian | strong | 300 | 3/3 | 4:50 (4:40-7:56) | 108 | 35 / 127 | 2 | 9 | 1,483 | 3 | 0 / 2 | 0 |
| Barbarian | temper2 | 300 | 3/3 | 2:27 (2:17-2:34) | 108 | 22 / 9 | 2 | 7 | 2,902 | 5 | 3 / 0 | 0 |
| Barbarian | strong | 500 | 2/3 | 6:14 (3:38-8:50) | 108 | 45 / 195 | 17 | 10 | 1,661 | 0.5 | 0 / 1 | 0 |
| Barbarian | temper2 | 500 | 3/3 | 4:44 (2:43-4:55) | 108 | 48 / 118 | 2 | 8 | 1,840 | 3 | 1 / 2 | 0 |
| Barbarian | strong | 700 | 1/3 | 3:58 (3:58-3:58) | 108 | 45 / 65 | 12 | 8 | 2,436 | 0 | 0 / 1 | 3 |
| Barbarian | temper2 | 700 | 3/3 | 6:06 (3:18-7:49) | 108 | 48 / 199 | 2 | 9 | 1,575 | 0 | 1 / 0 | 0 |
| Necromancer | mid | 200 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 5 |
| Necromancer | strong | 200 | 3/3 | 3:43 (3:26-3:58) | 108 | 15 / 73 | 13 | 5 | 1,687 | 0 | 1 / 2 | 0 |
| Necromancer | temper2 | 200 | 3/3 | 2:36 (2:28-2:52) | 108 | 9 / 28 | 7 | 4 | 2,354 | 0 | 3 / 0 | 0 |
| Necromancer | strong | 300 | 3/3 | 6:34 (6:22-6:39) | 108 | 42 / 213 | 27 | 4 | 1,157 | 0 | 0 / 0 | 1 |
| Necromancer | temper2 | 300 | 3/3 | 4:17 (4:06-4:17) | 108 | 24 / 97 | 20 | 5 | 1,737 | 0 | 0 / 3 | 0 |
| Necromancer | strong | 500 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 13 |
| Necromancer | temper2 | 500 | 3/3 | 8:17 (7:58-9:59) | 108 | 48 / 297 | 39 | 4 | 1,061 | 0 | 0 / 0 | 15 |
| Necromancer | strong | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 16 |
| Necromancer | temper2 | 700 | 0/3 | – |  |  |  |  |  |  | 0 / 0 | 16 |
| Sorceress | mid | 200 | 1/3 | 8:44 (8:44-8:44) | 108 | 48 / 287 | 70 | 11 | 788 | 0 | 0 / 0 | 6 |
| Sorceress | strong | 200 | 3/3 | 3:08 (3:05-3:18) | 108 | 15 / 58 | 5 | 4 | 1,987 | 0 | 3 / 0 | 0 |
| Sorceress | temper2 | 200 | 3/3 | 2:53 (2:49-2:55) | 108 | 13 / 46 | 2 | 2 | 2,142 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 300 | 3/3 | 4:17 (3:47-4:32) | 108 | 23 / 114 | 8 | 5 | 1,641 | 0 | 0 / 3 | 0 |
| Sorceress | temper2 | 300 | 3/3 | 3:23 (3:12-3:26) | 108 | 17 / 67 | 4 | 3 | 2,128 | 0 | 3 / 0 | 0 |
| Sorceress | strong | 500 | 3/3 | 7:27 (5:45-7:42) | 108 | 40 / 255 | 29 | 7 | 1,261 | 0 | 0 / 0 | 3 |
| Sorceress | temper2 | 500 | 3/3 | 4:35 (4:03-4:57) | 108 | 27 / 124 | 10 | 2 | 1,944 | 0 | 0 / 3 | 1 |
| Sorceress | strong | 700 | 1/3 | 8:44 (8:44-8:44) | 108 | 48 / 323 | 39 | 6 | 1,207 | 0 | 0 / 0 | 5 |
| Sorceress | temper2 | 700 | 3/3 | 6:08 (5:13-6:08) | 108 | 44 / 188 | 17 | 4 | 1,704 | 0 | 0 / 0 | 7 |

## Risks, per option

### The leaderboard races

- **D1 and D2:** every clear past T100 slows (D2b's temper2 Sorceress: 3:30 to 6:38 at T700). Today's times past T100 can't be matched, so those boards want a reset or a new season. T1-T100 stay comparable, since every D option pivots at T100.
- **C:** every clear speeds up by half, so today's boards are beaten by anyone and want a reset too. C as played also breaks two checks the service makes:
  - **The time floor.** `TIER_TIME_FLOOR` (90 s, `src/leaderboard/rules.ts`) refuses 43 of C's 89 strong and temper2 clears (15 of its 30 cells by median), down to 0:39. It would have to drop below about 0:35.
  - **The kill rate.** `KILLS_A_MINUTE` (4,000, `src/leaderboard/legit.ts`) refuses 38 of those 89 clears, which kill up to 7,556 a minute.
- **D2:** its count raises the kill rate that rides the hold. That is 4,645 a minute at T700 under D2a and 6,190 under D2b, so a hero strong enough to ride the hold would be refused as `pace`. One played already came within 5: the temper2 Barbarian's D2b T500 on Act I, 3,995 a minute over its 2:35. `KILLS_A_MINUTE` must climb with `tierMonsters` (its comment already derives it from the count and `FASTEST_WAVES`).
- **D1:** `tierLifeScale` and `TIER_HELL_HP` (`src/leaderboard/rules.ts`) carry the least damage a kill may cost and the most damage a second (`src/leaderboard/legit.ts`). Both must follow the new life, or the least is a half to a quarter of the real cost and the most is set against the old life.
- **D2 and the gold check:** each clear pays for its count. `clearGold` (`src/leaderboard/find.ts`) prices a clear by piles and drops counted at today's sizes, and `goldAnHourMost` hangs on it. Gold an hour rises with kills an hour: the temper2 Barbarian's T700 goes from 2,618 to 3,466 kills a minute (+32%). Re-measure CLEAR_GOLD at the new counts.

### Replay determinism

All four change only numbers the simulation reads (a life column, a count, three wave constants), drawn from the same seeded streams. A run replays identically under its own rules. A replay recorded before the change will not replay after it: the change must ride a rules version the replay carries. HOR-8157 owns determinism; this is a flag for it, not a change here.

### The Cow tier, the Pandemonium levels and Uber Tristram

`src/game/terrorBalance.ts` evens each act's life and damage on a tier (`TIER_PLAYED`) and each Pandemonium level's (`LEVELS_PLAYED`). Its factors were fitted on today's clears and kill rates.

- **D1:** steepens `monLvl` itself, so every monster past level 185 takes it: the Cow tier, the Pandemonium levels and Uber Tristram's bosses too. The evening between acts holds, since its factors multiply, but every one of those fights grows ×2-4 at T700. The act bosses' life was fitted by fight length (HOR-872), and their fights would want re-fitting.
- **D2:** the waves start on every tier stage but Tristram, training and the finale (`src/game/stage.ts:680` `startWaves`). So the Cow tier and the Pandemonium levels get the count too, and Uber Tristram's finale doesn't. `TIER_PLAYED` was fitted on kills a minute; its Act V cap ("its kills are the field's supply") should be re-measured at the new count.
- **C:** the field doubles everywhere the waves run, and those factors were fitted at a field of 150.

### The wiki and the code's own comment

The wiki's Terror page reads `tierMonsters` (`src/wiki/data.ts`) and follows by itself. The comment on `tierMonsters` argues the count climbs slowly because "a steeper count would square" the life's climb. The measurements say it doesn't square for the heroes at the top: they overkill, or deal a share of life, so the count is the one cost they pay. The comment would be rewritten with the change.

## Recommendation: D2, the count ×2 by T700

**The slope:** 9.285 monsters more per tier past T100, on top of today's `tierMonsters`, rounded to whole waves as now: 4,230 at T100 (unchanged), 5,625 at T200, 6,831 at T300, 9,054 at T500, 11,142 at T700. Life, damage and the waves' timing stay as they are.

**Why this one:**

- **It ends the hold at the top for every class.** It's the only option that does so on every seed (the temper2 Barbarian at T700: 0, 0, 0 waves held). The kill rate to ride the hold doubles to 6,190 a minute at T700, beyond any hero played.
- **Gear keeps buying time at every tier:** mid slower than strong slower than temper2 for the Barbarian and the Sorceress, T200-T700.
- **It pays the top, not the middle.** The mid hero's wall stays at T200 (1, 1 and 2 of 3 seeds clear it, as today). The +3 share falls from 69% to 39% (temper2) and from 47% to 17% (strong). The temper2 Sorceress's climb from T300 to T700 goes from 7 h to 28 h.
- **It's what D2 does with depth.** Hell's levels are denser than Normal's (levels.txt's monster density by difficulty), and it asks every build for the same thing, kills. D1's life is shrugged off by overkill and by share-of-life skills, and lands by the act on the Barbarian's physical-immune elites. D3 slows the top most but walls both strong heroes before T700, loses 31% of strong runs, and brings the mid hero down a band.
- **It touches the fewest checks.** Life, damage, `tierLifeScale` and the damage checks are untouched, and the field cap holds the standing load where it is.

**What goes with it, or first:**

1. `KILLS_A_MINUTE` climbs with the count, about tierMonsters(tier) over 99 s, ×1.2, or a fixed 8,000 to T700.
2. CLEAR_GOLD is re-measured at the new counts.
3. The boards past T100 are reset or seasoned.
4. The `tierMonsters` comment is rewritten.
5. **The Corpse Explosion Necromancer.** He is the weakest class at depth already: today his temper2 clears T700 at 9:22 with 48 deaths in 3 runs. Under every D option he walls first, and under D2b at T300-T500 (temper2 5:05 at T300, 1 of 3 at T500). His clears are set by his deaths and his corpse supply, not by the waves. More bodies didn't raise his kill rate (1,642 a minute at T300 against 1,711 today). That is a class fix of its own, and D2b without it pushes Necromancers back 200-300 tiers.
6. If the Necromancer's fix can't come first, **D2a (×1.5)** is the fallback. It halves the strong +3 share (47% to 31%), takes the Barbarian off the hold on one seed of 3, and leaves the Necromancer's temper2 clearing T500 (9:27).

**Not recommended:**

- **C:** it lowers the floor instead of lifting the difficulty. +3 rises to 89% for temper2, it needs both the time floor and the kill-rate check rewritten, and it doubles the standing load.
- **D1b:** quadrupling life decides the Barbarian's clear by the act he lands in, loses 31% of strong runs, and walls the strong Barbarian and the Necromancer at T300-T500.
