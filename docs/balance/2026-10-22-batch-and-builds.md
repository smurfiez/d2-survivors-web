# The new gate at 4 runs a class, the batch on it, and the builds (22 Oct, the user's PC)

HOR-2215's next steps: more runs a class, then builds, immunities and gear; and the batch (`batch/next`) on the new gate, against live's two baselines ([2026-10-22-new-gate.md](2026-10-22-new-gate.md)). No game balance was changed. The 1:30 standing-still limit is the user's, as it was.

- **Where:** the user's PC, a Ryzen 7 5800X3D (8 cores, 16 threads), 32 GB, Windows 11, Node 22.23; `public/d2` mirrored from the site (`npm run fetch-d2`), not extracted from D2R, whose hireling Nightmare and Hell rows aren't live's.
- **Live:** `claude/hor-2215-gate` (main `9309131`, build 20261022.1's game, plus the harness), as the baselines were. Live itself is 20261022.2 now (see [what this can't split](#what-this-cant-split)).
- **The batch:** `claude/hor-2215-batch-gate`, `origin/batch/next` merged into the gate branch, with the career's save fields for HOR-2240's version 10 (`career.ts` `CAREER_SAVE`).
- **Both:** `npm run balance:gate -- --base HEAD --runs 4 --careers 4`: 4 careers, 4 push runs and 4 runs of each standing arm a class, where the baselines had 3 and 2.

## The harness, fixed on the way

- **NEXT TIER started each tier twice in Node** (`driver.ts`). `Game.nextTier` goes back to the campfire's tiers, and with no frontend (Node, the gate's default) that starts offer 0 itself; the driver then started its own pick, which found a tier playing and lost it. On live a lost tier cost the kept hero a tier death's XP (10% of a level) and reset Cain's Three in a Row, at every NEXT TIER: **live's two baselines' push carries it**, so their tiers read low. On the batch (HOR-2276: a lost tier drops one) every climb stayed on tier 1, 28 runs of 28. Chrome went through the camp, so `--browser` and `balance:parity` never saw it. Both pushes here were played again with the fix.
- **The wait for the harness's hand** (`job.ts` `startSaved`): its module is a dynamic import, and on a Node worker's first run 200 virtual sleeps raced past it in real time: 4 of the batch's 56 standing runs errored. The wait now has a real pause beside each sleep.
- **Windows:** the Node harness's `import()` of Pixi's init took no Windows path (`headless/boot.ts`), and `npm run balance:ladder` spawned `npx` without a shell (`ladder-cli.ts`). Both run here now.
- **Real-time limits:** with the harness held to half the CPU for a while, 5 long Terror climbs passed the push's 60 real minutes and were played again with a longer limit.

## Live at 4 runs a class

| | Baseline 1 (cloud) | Baseline 2 (cloud) | This PC, 4 a class |
|---|---|---|---|
| Careers to Hell's Baal | 10 of 21 | 12 of 21 | 12 of 28 |
| Hell's Act I, dead within 1:30 | **FAIL** 71% | **FAIL** 57% | **FAIL** 82% (23 of 28, median 0:38) |
| Terror tier 1, dead within 1:30 | **FAIL** 50% | **FAIL** 43% | **FAIL** 46% (13 of 28, 9 stood the 10 minutes) |
| Push, median tier | 4 (double start) | 6 (double start) | 6 |
| Kills a minute | 314 | 256 | 228 |
| God-mode heroes | Sorceress, Paladin, Amazon | Sorceress, Paladin | Sorceress, Paladin, Amazon |

- **Live fails its own spreads** (`targets.ts` `PUSH_SPREAD`): the Paladin (1, its god-mode hero, against 2-6) and the Assassin (11 against 1-6). The spreads are 4 runs of a climb with the double start, a tier either side: too narrow to judge a batch by. They want setting again from fixed-climb runs of live at 4 a class.
- **Per class, the push's 4 runs:** Sorceress 2, 1, 1, 3 (g); Necromancer 11, 17, 17, 6; Paladin 1, 1, 6, 1 (g); Barbarian 16, 8, 3, 18; Amazon 2, 3, 4, 4 (g); Assassin 9, 14, 5, 13; Druid 16, 8, 11, 17. Even at 4 runs a class a climb's tier spreads wide: a class's median moves a tier or two on noise alone.
- **Time:** about 3 hours a side here at 7 workers each with two sides at once (169 and 212 minutes), and the career's long tail and the push's long climbs follow one another, as on the cloud.

## The batch against live

Both on this PC, 4 a class, the push with the fixed climb.

| | Live (20261022.1) | The batch |
|---|---|---|
| Careers to Normal's, Nightmare's, Hell's Baal | 26, 18, 12 of 28 | 27, 20, 14 of 28 |
| World minutes to each Baal (median) | 36:40, 43:17, 41:07 | 37:02, 46:37, 45:04 |
| Deaths a run: Normal, Nightmare, Hell | 0.57, 1.08, 1.17 | 0.57, 1.19, 1.20 |
| Hell's Act I, dead within 1:30 | 82% (median 0:38) | 61% (median 0:47) |
| Terror tier 1, dead within 1:30 | 46% (9 stood) | 43% (11 stood) |
| Push, median tier | 6 | 12 (out of its band, 4-10) |
| Kills a minute on the push | 228 | 318 |

**Easier at the top and standing in Hell, about the same through the career, slower in Nightmare and Hell.** By class (each class's 4 runs):

| Class | The batch changes | Career (Hell's Baal; deaths N/NM/H) | Push tiers (median) | Standing, Hell's Act I s | Standing, Terror 1 s | Verdict |
|---|---|---|---|---|---|---|
| Sorceress | Energy Shield from mana (HOR-2255), Frozen Armor freezes (HOR-2281) | 0 → 0; 1/10/3 → **5/10/6** | 1.5 → 1.5 (g) | 14-40 → 19-40 | 17-32 → 22-57 | **harder early**: her Normal and Hell deaths, and blows of 800-2,500 on her ~1,200 life in Hell where live's were under 300 |
| Paladin | three evolutions (HOR-2288), Sanctuary the undead's (HOR-2287), +1 auras | 0 → 0; 2/8/6 → 2/9/3 | 1 → 4 (g) | 6-37 → 2-32 | 6-25 → 24-89 | easier at the top; the career unchanged |
| Druid | Heart of Wolverine adds, no +skills on his pelts, Vitality's life (HOR-2253) | 4 → 3; 1/0/0 → 0/0/4 | 13.5 → 16 | 27-118 → 12-187 | 32-∞ → 43-∞ | the career a little harder, the push easier |
| Barbarian | Battle Orders without Vitality's life (HOR-2253) | 3 → 4; 1/0/4 → 1/4/0 | 12 → 18.5 | 5-85 → 66-160 | 5-∞ → 25-∞ (3 stood) | **easier** everywhere |
| Necromancer | none of its own | 2 → 2; 8/0/2 → 5/5/3 | 14 → 16.5 | 57-186 → 19-219 | 250-∞ → all 4 stood | easier at the top |
| Amazon | none of its own | 0 → 1; 3/10/3 → 3/4/7 | 3.5 (g) → 7.5 | 66-203 → 45-211 | all stood → 3 of 4 stood | not comparable: the batch's push is a kiting hero's, live's a god-mode one's |
| Assassin | none of its own | 3 → 4; 0/0/3 → 0/0/1 | 11 → 9.5 | 15-60 → 38-174 | 41-199 → 9-291 | about the same; longer in Hell |

### What this can't split

Live is **20261022.2** now, released after the baselines, and the batch carries it. Its mercenary fix (mercs hold out from Nightmare on; on a Terror tier his life climbs with the tier) has a merc fighting in every arm of the gate, so much of "easier at the top and standing" may be 20261022.2's, already live. A gate on 20261022.2 (its build tag, `2824d9c`, with the harness fixes) splits it.

## 20261023.1, the release of 23 Oct

The next morning `batch/next` went out as **20261023.1** (main `c697cd3`; the gate played `127d0c9`, the same game but the Discord link's wording): HOR-1267's Necromancer army at D2's counts, HOR-2408's masteries breaking immunities, HOR-1269's Charsi wares, HOR-2273's Druid beasts, HOR-2383's AUTO STATS for summoners. On `claude/hor-2215-next-gate` (its tip with this night's harness), `--base HEAD --runs 4 --careers 4 --workers 8`, 94 minutes, no errored run:

| | 22.1 | 22.3 | 23.1 |
|---|---|---|---|
| Careers to Hell's Baal | 12 of 28 | 14 of 28 | 14 of 28 |
| Deaths a run, Nightmare | 1.08 | 1.19 | 0.89 |
| Push, median tier | 6 | 11.5 | 9 |
| Kills a minute on the push | 228 | 318 | 388 |
| Hell's Act I, dead within 1:30 | 82% | 61% | **FAIL** 50% |
| Terror tier 1, dead within 1:30 | 46% | 43% | **FAIL** 39% (7 stood) |

- **Easier again standing in Hell** (half dead within 1:30) and **the most kills a minute**, its push a little below 22.3's (9 against 11.5, within the push's noise).
- **The Necromancer is weaker on the top end:** push 16.5 → 11, and in Terror tier 1 he stood the 10 minutes in all 4 runs of 22.3 and dies in 22-182 s now: HOR-1267's army, each minion weaker.
- **The Druid gets through cleanly:** 4 of 4 careers to Hell's Baal, no deaths, tier 16.5.
- **The Barbarian's careers are rougher** (2 of 4 to Hell's Baal against 4, 5 Hell deaths against 0) though he still climbs to 18: 4 careers' noise or the batch, not told apart here.
- **The Sorceress and the Paladin still need god-mode heroes**, and the Paladin's dies on tier 1 in all 4 pushes (22.3's reached 4): one god-mode hero a gate, so a swing of one hero's.
- The gate FAILs the two standing rows (the 1:30 limit, unchanged) and the push spreads (Paladin, Barbarian, Assassin), as live did: the spreads want setting again.

## The builds axis: which builds underperform (live's code)

The point of the axes (the user, 22 Oct): to tell which classes and builds underperform. `node tools/harness/axis.ts builds` plays the gate's arms for each of the ladder's 20 archetypes (`tools/balance/ladder.ts` `ARCHETYPES`) as its own bot plan (`builds.ts`, the three it had none for written for it: Auradin, Blade Fury, the Fire Druid; the Fury Werewolf plays the Shapeshifter's): 2 careers a build, a god-mode career where neither killed Hell's Baal (9 of 20), then 3 push runs and 3 runs of each standing arm. 40 careers, 9 god-mode careers, 180 runs from the heroes; no errors. On `claude/hor-2215-gate`, live's 20261022.1 game.

A bot that dies isn't a build that's weak: the bot kites by one rule and wears what it finds. So the report's **scorecard** sets each build's three bot reads beside one with no bot, the arena ladder's damage (`npm run balance:ladder`: each build against a stage's horde and act boss in a Node arena, as a multiple of the median build's), each ranked among the 20, a bottom-quarter read low. Low on two or more: **underperforming**.

| Build | Class | Hell's Baal | Push tier | Arena kills ×median | Arena boss ×median | Terror 1 stood s | Low on | Verdict |
|---|---|---|---|---|---|---|---|---|
| Javazon | amazon | 1 of 2 | 5 | 1.40 | 1.13 | never | – | – |
| Strafe Bowazon (g) | amazon | 0 of 2 | 9 | 0.90 | 1.19 | never | progress | the bot or its gear? |
| Blizzard (g) | sorceress | 0 of 2 | 2 | 1.09 | 0.61 | 23 | progress, push | **underperforming** |
| Lightning | sorceress | 1 of 2 | 5 | 0.97 | 0.48 | 106 | – | – |
| Meteor (g) | sorceress | 0 of 2 | 2 | 1.05 | 0.78 | 17 | progress, push, survival | **underperforming** |
| Hammerdin (g) | paladin | 0 of 2 | 3 | 1.01 | 0.97 | 10 | progress, push, survival | **underperforming** |
| Zealot (g) | paladin | 0 of 2 | 2 | 0.99 | 5.71 | 11 | progress, push, survival | **underperforming** |
| Smiter (g) | paladin | 0 of 2 | 2 | 1.01 | 5.71 | 17 | progress, push, survival | **underperforming** |
| Auradin (g) | paladin | 0 of 2 | 4 | 0.93 | 8.26 | 28 | progress | the bot or its gear? |
| Trapsin | assassin | 2 of 2 | 7 | 0.38 | 0.14 | 57 | damage | low damage, lives on the rest |
| Martial Arts | assassin | 2 of 2 | 17 | 0.85 | 1.24 | never | damage | low damage, lives on the rest |
| Blade Fury | assassin | 2 of 2 | 6 | 0.25 | 0.23 | 76 | damage | low damage, lives on the rest |
| Whirlwind | barbarian | 1 of 2 | 16 | 0.96 | 2.11 | never | – | – |
| Frenzy (g) | barbarian | 0 of 2 | 12 | 1.04 | 3.22 | 95 | progress | the bot or its gear? |
| Wind | druid | 2 of 2 | 17 | 0.68 | 1.02 | 249 | damage | low damage, lives on the rest |
| Fire Druid | druid | 2 of 2 | 14 | 0.68 | 0.98 | 249 | damage | low damage, lives on the rest |
| Fury Werewolf | druid | 2 of 2 | 19 | 1.08 | 11.40 | never | – | – |
| Bone | necromancer | 1 of 2 | 3 | 1.77 | 0.83 | 9 | push, survival | **underperforming** |
| Summoner | necromancer | 2 of 2 | 11 | 1.45 | 0.52 | 120 | – | – |
| Poison Nova (g) | necromancer | 0 of 2 | 3 | 1.83 | 0.33 | 186 | progress, push | **underperforming** |

**What it says:**

- **The Paladin's melee builds and the Sorceress's Blizzard and Meteor underperform**, and not for want of damage: their arena damage is at or above the median (the Paladins' boss damage 5.7-8.3×). They die: none of the 8 Paladin and 4 Blizzard/Meteor careers killed Hell's Baal, their pushes stop at tiers 2-4, and in Terror tier 1 they stand 5-28 s. The **Lightning Sorceress** is the one Sorceress build that gets through (1 of 2 to Hell's Baal, tier 5).
- **The Necromancer's Bone and Poison Nova** underperform on the push (tier 3) with the arena's highest horde damage (1.8×): Bone dies standing (8-13 s in Terror tier 1), Poison Nova's boss damage is the ladder's lowest but one (0.33×).
- **The Assassins and Druids are the other way round**: the arena's lowest damage (Blade Fury 0.25×, the Trapsin 0.38×, Wind and Fire 0.68×) and every one of their 12 careers killed Hell's Baal. They live; the Trapsin and Blade Fury kill 29-43 monsters a minute on the push where the Javazon kills 1,119. They're slow, not failing: worth a look as builds that are no fun rather than builds that lose.
- **The Fury Werewolf is the strongest build here**: tier 19 on every push run, 0 deaths, and 11.4× the median boss damage in the arena. The batch takes that to 1.8× (HOR-2253's Heart of Wolverine), see below.
- **Low on progress alone** (Strafe Bowazon, Auradin, Frenzy): two careers fell short of Hell's Baal but the push and standing are mid-table: the bot or its gear more than the build. More careers would settle it.

**Why they die** (every death of the careers and the push, by its killing blow as the death screen tells it): the builds that die die to **elites** (65-96% of their deaths: champions, uniques, their minions, act bosses) and mostly to **lightning** (46-79% for the Sorceress's Blizzard and Meteor, the Paladins, Poison Nova and the Bowazon: Burning Souls, Gloams and Lightning Enchanted packs). Some are one-shots: 58% of the Smiter's, 57% of Poison Nova's and the Bowazon's, 80% of the Summoner's. Wind, Martial Arts and the Fury Werewolf barely died at all (0-4 deaths in 5 runs each).

**Immunities** (the share of her own damage, her summons' in and her merc's out, an immunity stopped or a resistance took off, on the push): the single-element casters lose most to immunes: the Sorceress's Meteor 28%, Blizzard 27%, Lightning 24%, the Trapsin 24%, Blade Fury 19%; Wind, Fire and the Fury Werewolf 10-13%. Physical builds lose under 2% to immunes but 34-43% to resistances (Zealot, Frenzy, Whirlwind, Javazon). The Auradin gains 23% (Conviction takes resistances below zero). Elites immune to her live longer than the rest for most builds (the Sorceress's Meteor 51 s against 35, Frenzy 80 against 29). Report-only: no band yet.

**How sure:** 2 careers and 3 push and standing runs a build. The class patterns (8 of 8 Paladin careers short of Hell's Baal, 12 of 12 Assassin and Druid careers through, the Paladins and Sorceresses standing seconds) are wide enough to trust; one build's place against its neighbour's isn't. The arena reads 20 seconds a stage, which may undercount traps and summons that build up.

## The arena ladder on the batch

`npm run balance:ladder` on the batch's code (21 archetypes: HOR-2288's Avenger is new) against the gate branch's (20261022.1): the same within a few percent, but one build:

- **The Fury Werewolf's boss damage, 11.40× → 1.78× the median** in Terror tier 1 (Hell 8.25× → 1.51×, Nightmare 20.75× → 4.35×). HOR-2253 puts Heart of Wolverine's damage in his blow's pool instead of multiplying it. His horde kills move less (1.08× → 0.92×). The live build that tops every read takes the batch's one large damage change.
- **The Avenger** (Vengeance → Rusthandle, new in the batch): 0.67× kills, 1.56× boss damage, below the Paladin's other melee builds on kills.

## The builds axis on the batch

The classes the batch changes, on `claude/hor-2215-batch-gate`: the Sorceress's three builds, the Paladin's five (HOR-2288's Avenger new, its bot plan written for it), the Druid's three. 2-3 careers a build (the third of a wider start that was cut to these classes), god-mode careers where none killed Hell's Baal, 3 push and 3 standing runs each. `axis.ts builds --against` sets each against live's axis above:

| Build | Hell's Baal | Push tier | Kills/min | Terror 1 stood s | Deaths a career |
|---|---|---|---|---|---|
| Blizzard | 0 of 2 → 0 of 3 | 2 (g) → 1 (g) | 413 → 457 | 23 → 12 | 5.0 → 5.0 |
| Lightning | 1 of 2 → 0 of 3 | 5 → 12 (g) | 374 → 318 | 106 → 37 | 3.5 → 6.0 |
| Meteor | 0 of 2 → 1 of 3 | 2 (g) → 2 | 298 → 446 | 17 → 32 | 4.5 → 4.0 |
| Hammerdin | 0 of 2 → 0 of 3 | 3 (g) → 1 (g) | 296 → 128 | 10 → 14 | 4.0 → 3.7 |
| Zealot | 0 of 2 → 0 of 3 | 2 (g) → 4 (g) | 155 → 274 | 11 → 31 | 4.5 → 4.0 |
| Smiter | 0 of 2 → 0 of 3 | 2 (g) → 2 (g) | 251 → 449 | 17 → 81 | 3.5 → 3.3 |
| Auradin | 0 of 2 → 2 of 3 | 4 (g) → 10 | 206 → 550 | 28 → never | 3.5 → 1.7 |
| Avenger (new) | – → 0 of 2 | – → 3 (g) | – | – → 25 | – |
| Wind | 2 of 2 → 2 of 2 | 17 → 17 | 283 → 222 | 249 → 199 | 0.0 → 0.5 |
| Fire Druid | 2 of 2 → 2 of 2 | 14 → 16 | 322 → 215 | 249 → 53 | 0.5 → 0.0 |
| Fury Werewolf | 2 of 2 → 2 of 2 | 19 → 19 | 573 → 446 | never → never | 0.0 → 0.0 |

- **The Auradin is the batch's winner**: 2 of 3 careers to Hell's Baal where none of live's got there, tier 10 on his own hero, stands the 10 minutes in Terror tier 1, half the deaths. The Zealot and the Smiter stand longer and kill faster (the batch's Paladin: three evolutions, +1 to his auras on a full build, Sanctuary on the undead alone) but still don't reach Hell's Baal.
- **Still underperforming on the batch:** the Hammerdin (tier 1, 0 of 3), the Sorceress's Blizzard (tier 1, 12 s in Terror tier 1) and the new **Avenger** (0 of 2, tier 3, the arena's 0.67× kills).
- **The Lightning Sorceress's career is harder** (6 deaths a career against 3.5, none to Hell's Baal): HOR-2255's Energy Shield from mana, as in the gate's careers. Her push here is a god-mode hero's, not comparable.
- **The Druids get through as before** (every career to Hell's Baal) but kill 20-35% less on the push: HOR-2253's Heart of Wolverine, pelts and Vitality. The Fury Werewolf still climbs to tier 19 though the arena sets his boss damage at 1.8× the median, down from 11.4×: his horde kills carry the push.
- **How sure:** 2-3 careers and 3 runs a build; a class's direction (the Auradin's, the Druids' kill rates) more than a build's exact place.

## The gear axis

`node tools/harness/axis.ts gear` on the batch: each class's Terror hero (the batch gate's careers, the Sorceress's and Paladin's god-mode ones) pushed in four fixed kits, never swapped for what she finds, 2 runs each, 56 climbs:

| Kit | Median tier | Kills/min | Sor | Nec | Pal | Bar | Ama | Ass | Dru |
|---|---|---|---|---|---|---|---|---|---|
| her own, as her career left her | 8 | 312 | 2, 1 | 17, 8 | 2, 2 | 16, 18 | 6, 8 | 14, 6 | 8, 17 |
| poor: a typical player's Normal magic | 2 | 232 | 1, 1 | 2, 1 | 1, 2 | 5, 2 | 2, 2 | 1, 2 | 5, 5 |
| typical: the same slots of Hell's magic | 1.5 | 244 | 1, 1 | 5, 5 | 1, 1 | 8, 6 | 1, 1 | 2, 1 | 4, 4 |
| best: Hell's rares in every slot (ENDGAME's) | 3.5 | 235 | 4, 1 | 3, 11 | 2, 1 | 16, 16 | 3, 2 | 7, 11 | 11, 3 |

- **Gear is most of the push.** The same heroes fall from tier 8 to 2 in a poor kit; the Necromancer from 17 to 2, the Barbarian from 16-18 to 2-5. A build's tier on the push is as much its gear as the build.
- **The "best" kit isn't.** The gear a career collects with `--equip` (its +skills, resistances, uniques) beats a set of random Hell rares by 4-5 tiers: only the Barbarian, the Assassin and the Druid come near their own. So the kits as drawn can't price gear tier by tier past "poor"; a best kit would want the uniques and +skills a player chases, by build.
- **The batch's bot is well geared:** its careers end in gear far above "typical Hell magic". Its pushes are a geared hero's, which is worth keeping in mind against what a player reaches.

## The harness, overnight

What it gained (all on `claude/hor-2215-gate`, through `claude/hor-2215-harness`):

- **A run is stuck when nothing moves, not when it's slow** (`job.ts`): its world clock, state, tiers, camps, career runs and picks standing still for `--timeout` real minutes; past 4 × `--timeout` all the same. Each worker beats on the real clock and `matrix.ts` kills only one that stops beating. Six healthy climbs had been killed at 60 real minutes on a busy PC.
- **A climb that goes back a tier errors** (`driver.ts`), where 28 of 28 had been counted on tier 1.
- **A matrix starts no more runs once its checkout changes under it** (an edit, a merge), and says so: one merge into the batch's worktree mid-axis hung six workers' Vite ("transport invoke timed out") and errored six careers.
- **The axes' reads in a pure module with tests** (`axisRows.ts`, `tests/axisRows.test.ts`), one of which fails when the ladder gains an archetype with no bot plan: the batch's Avenger stopped its axis at the start, and has a plan now (on the batch branch).
- **Keys on the page's clock** (`headless/env.ts`): no more runs stuck on the level-up screen (below).
- **Vite's module requests time out on the real clock** (`headless/boot.ts`): its runner armed its 60 s with the page's virtual `setTimeout`, so a first fetch of a lazily imported module timed out under load and, rejected unhandled, took its worker (7 careers on the batch's axis).
- **A career's save is looked for in this checkout alone** (`matrix.ts`), not the main checkout's too: the batch's Lightning Sorceress had started as live's version-9 save and never started.
- **`axis.ts builds --against`** sets another axis's folder against this one, build by build (the batch section above).
- **`--gear-resists`**: the bot can weigh resistances by the life they're worth on the difficulty (off by default; see below).
- **Why each build dies** in the axis report, and the **immunity tally without the act boss's doom**, whose killing share is dealt as Infinity (`stage.ts` `doomBoss`) and had left a run's tally Infinity from then on.

**Throughput on this PC peaks at 8 workers**, its physical cores: 6-minute runs at 4, 8 and 12 workers did 0.16, 0.21 and 0.20 runs a second, and a run that takes 29 s alone took 160 s beside 14 busy workers. `matrix.ts` defaults to the logical cores (16, memory caps it at 15), so the night's 14-worker runs did no more than 8 would have, each run twice as slow. Pass `--workers 8` here; the Mac (no SMT) and the cloud VM weren't measured.

**Runs stuck on the level-up screen, explained and fixed** (11 in all: 9 careers on the batch's axis, 2 climbs of the gear axis, all under load). The HUD takes only keys pressed after its screen opened (`keyRoute.ts`), by `performance.now()`, which in the Node harness is the page's virtual clock; the harness's synthetic keys were Node Events, stamped with the process's real uptime. Waits that sleep on the virtual clock while waiting on something real (the career's and `job.ts`'s for the harness's hand, slow under load) ran the page's clock past the process's uptime, and from then on every key was pressed "before" each screen opened: the screen kept its cards through 5,000 presses (clicks would have taken). `headless/env.ts` stamps its keys on the page's clock now, as a browser stamps its own; `tests/headlessKeys.test.ts` fails without it. A player's browser never saw it.

**Tests:** `npx tsc` and `npx tsc -p desktop` are green. `npx vitest run` on the gate branch, the PC otherwise idle: 4,003 pass, 7 fail, none from this work. The same four files on a clean `origin/main` (690fe01) and on the gate branch fail the same three: `docs.test.ts`'s hook test (a Windows path's slashes) and two budget tests (60 s). The other four (two item tests, two Druid tests) pass there and fail only under the whole suite's load, 5-7 s against a 5 s limit; the loot ladder passed this time.

## What wants deciding

1. **The 1:30 standing-still limit** (unchanged): live fails it in Hell's Act I (82%) and Terror tier 1 (46%); the batch less in Hell (61%).
2. **The push's band and spreads**, set with the double start: live's fixed-climb tiers read 6 (band 4-10) and its class spreads from 4 runs, a tier either side, would be Sorceress 1-4, Necromancer 5-18, Paladin 1-7, Barbarian 2-19, Amazon 1-5, Assassin 4-15, Druid 7-18: so wide they judge little. Either more runs a class or the paired step's sign test in their place.
3. **A gate on 20261022.2** (live now), to tell its merc fix from the batch's changes.
4. **The bot's Sorceress** (HOR-2255's note on HOR-2215): the smart build takes Energy Shield late and Telekinesis rarely; with D2's mana-paid shield in the batch she dies more in Normal (5 deaths in 4 careers against 1).
5. **Lightning kills the bot's heroes** (46-80% of the dying builds' deaths). The bot weighs a resistance point as a point of life (the loot ladder's 0.5) on every difficulty. Weighed by the life it's worth against a quarter of her damage (`gear.ts` `resistWorth`, the new `matrix.ts --gear-resists`, off by default), a point is worth 1-5 on Normal, about 0.6 on Nightmare and about 0.3 on Hell's -100 at the bot's low totals, more near the cap. So the bot underdresses against the elements early, but in Hell and Terror, where the lightning deaths are, its weights are about right: those deaths are mostly the monsters' (Burning Souls, Gloams, Lightning Enchanted packs), not its gear's. Whether to play the gate with `--gear-resists`, and set its baselines again, is yours.
6. **The gear axis's kits:** "best" (random Hell rares) falls 4-5 tiers short of the gear a career collects, so it can't price gear past "poor". A best kit by build (its uniques and +skills) would let it.
