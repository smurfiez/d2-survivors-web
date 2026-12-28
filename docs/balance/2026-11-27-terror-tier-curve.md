# The Terror tier curve: a tier that means something (HOR-8337), 27 Nov 2026

What the owner asked, 27 Nov, in order:

- "i want larger hordes as the tier escales but also more threatening".
- On monster health: "perhaps the mob health progression is not high enough? i dont want to change the damage they do. not sure if health is the answer."
- "this study and output its very important because the way TZ tiers scale affect the balance of all 3 endgame modes, as TZ is the base and escaling difficulty. we need to make it right with a curve that feels a real progression system. reaching numbers as we have now in online live feels dumb as players are already way past tier 2000+".
- On the first draft: "maybe the new curve is too harsh? i'd like a virtual limit of T1000".
- "it would be interesting to replicate best players per class runs on live vs the proposed changes".

The rule stays: nothing of the hero's damage or defense moves with the tier. This follows [the tier field record](2026-11-26-terror-tier-field.md) (the crowd grown with the tier), on the same branch, `claude/hor-8337-tier-field`.

## In short

- **Why players are past T2,000:** a tier's monster life is D2's tables (a level's Hell life × /players), and both climb by a fixed amount a tier. So each tier adds a smaller share than the last: +1.6% at T100, +0.6% at T300, +0.2% at T1,000, +0.09% at T2,179. Deep down a +3 jump is +0.3% life. Live tops clear T1,000 in about 3:00 and climb three tiers a clear: online opened on 21 Nov, and the best stood at T2,179 six days later.
- **The curve:**
  - **Up to T266:** D2's tables, exactly as today.
  - **Past T266:** every tier's monsters have **0.68% more life than the tier before's**, held (`rules.ts` `TIER_LIFE_STEP` 1.0068, `TIER_LIFE_FROM` 266). T266 is where the tables' own step falls to 0.68%, so the curve is never easier than today at any tier and its step doesn't jump. Against the tables: ×1.17 at T400, ×3.1 at T700, ×11.9 at T1,000.
  - **Monster damage:** stays the tables' (the owner: "i dont want to change the damage they do").
  - **The crowd:** grows to its ×3 by T1,000 (`FIELD_FULL_TIER`).
  - **The jumps:** stay. Near a hero's wall her clears pass 5:00 and she climbs one tier a clear.
- **Where the best live heroes land:** each class's #1 and #2 on the online boards, with their real gear. Their walls as worn under the curve:

  | #1 hero | Wall | Live tier today |
  | --- | --: | --: |
  | Amazon | T1,000 | T1,036 |
  | Sorceress | T1,000 | T1,001 |
  | Necromancer | T1,200 | T612 |
  | Assassin | T1,300 | T1,129 |
  | Druid | T800 | T353 |

  With every temper doubled they go about 300 tiers further: Amazon T1,300, Sorceress T1,250-1,300, Druid past T1,100. That's the owner's virtual limit at T1,000 for today's best as worn, with better gear past it. The harness can't play the throw Barbarian or the zealot Paladin at depth on either curve. Their players' proven clears land at the equal-life tier: today's T2,179 Barbarian at T859, at least.
- **The median player** (T28), **the top quarter** (T100) and **the weaker builds** play exactly as today: the curve starts at T266.
- **Threat** comes at each hero's edge. Up to a few hundred tiers short of her wall she cruises. At it she loses several life bars a minute and dies, in a crowd of 100-250.
- **Recommendation:** ship it. In the same release:
  - **The server's damage limits:** they follow the curve on this branch.
  - **The board reset:** each hero into a box by her tier today, each box starting at or under its lowest member's equal-life tier (section 6; T2,000+ starts at T800, nothing under T250 moves).
  - **The Siege:** its anchors remapped by the same rule.
- **The owner's calls (27 Nov):** the curve approved ("A. Approve the new curve? — yes"), monster damage unchanged ("C. no changes"): the tops meet softer hits at T859 than at today's T2,179 (×39 of T100's against ×237), and the threat is life and the crowd. The board reset by boxes (section 6).

## The live boards (27 Nov, 06:48, online Softcore)

Read from the boards' public API (`api.d2survivors.example/v1/lb`: `tiers`, `stats`, and a few `boards/tier-N` reads), as the website reads them. The Siege session's fuller cut is in the shared notes (`siege-eval-boards.md`).

- **Players by deepest tier:** 2,677 with a tier clear.

  | Share of players | Deepest tier |
  | --- | --: |
  | median | T28 |
  | top quarter | T100 |
  | top tenth | T200 |
  | top 1% | T1,000 |

  Past T1,000 there are 29 players, past T1,500 nine, past T2,000 three. Past T1,000 they are nearly all Barbarians (23 of 24 at T1,000).
- **Each class's top 10 reach:**

  | Class | Top 10 reach |
  | --- | --: |
  | Barbarian | T1,349 |
  | Amazon | T428 |
  | Assassin | T337 |
  | Sorceress | T289 |
  | Paladin | T187 |
  | Necromancer | T172 |
  | Druid | T150 |

  The median player of every class sits at T7-15.
- **The climb:** the deepest tier by day, Barbarian 271 → 763 → 1,287 → 1,829 → 1,916 → 2,176 → 2,179 (21-27 Nov), about 500 tiers a day at first.
- **Clear times at depth (the first 100 of each board, three tiers each):**

  | Tier | Median clear | Under 3:30 |
  | --: | --: | --: |
  | T100 | 2:14 | 100% |
  | T300 | 2:44 | 94% |
  | T500 | 3:10 | 62% |
  | T1,000 | 3:02 | 82% |
  | T1,500 | 3:43 | 22% |

  The fastest clears: T1,000 in 2:29, T2,000 in 4:06, T2,179 in 4:35.

## Why the curve went flat

A tier's monster life over tier 1's (`rules.ts` `tierLifeD2`) is monlvl.txt's Hell life at 85 + the tier (6,182 + 115 a level past 85) times /players' (n + 1)/2, at 7 + the tier players. Both climb by a fixed amount a tier, so their product is a quadratic and its step shrinks as 2/tier. Monster damage (monlvl.txt's damage × D2's players bonus) is the same shape.

| Tier | Life vs T100 | Damage vs T100 | Life added a tier |
| --: | --: | --: | --: |
| 1 | 0.03 | 0.08 | 13.1% |
| 30 | 0.19 | 0.25 | 3.9% |
| 100 | 1 | 1 | 1.58% |
| 300 | 6.6 | 5.7 | 0.61% |
| 1,000 | 64 | 52 | 0.19% |
| 2,179 | 294 | 237 | 0.09% |

From T100 to T2,179 a monster's life grows ×294, while a deep hero's damage grows by far more: tempering buys 5-20×, and her area skills overkill. What held the tops back was waiting for monsters, not their life, so their clear times stayed near the waves' floor: 2:14 at T100, 3:02 at T1,000. The jumps then add three tiers a clear at no cost.

## The curve

- **Life:** `tierLifeScale(t)` is D2's tables up to T266, then T266's × `TIER_LIFE_STEP`^(t − 266). A monster's life takes the curve over the tables (`tierLifeCurve`, in `enemies.ts` `lifeScale`), its act boss's too:

  | Tier | ×D2's tables | Life vs T100 | Today's tier of equal life |
  | --: | --: | --: | --: |
  | 266 | 1 | 5.3 | 266 |
  | 400 | 1.17 | 13 | 436 |
  | 500 | 1.52 | 26 | 624 |
  | 700 | 3.1 | 100 | 1,258 |
  | 859 | 6.8 | 294 | 2,179 |
  | 1,000 | 11.9 | 763 | 3,530 |
  | 1,200 | 32 | 2,960 | 6,980 |
- **Why this shape:** it is the tables wherever they climb faster than the step, and the step from where they fall below it. It is never easier than today, its step never jumps, and below T266 nothing moves: the ladder, the median, Tools of the Trade's waves (T100-T250). A plain exponential from T100 to the same T1,000 would be softer than today around T300 (×3.5 of T100 where the tables give ×6.6).
- **Why 0.68%:** the step that puts the best live heroes as worn at a wall about T1,000 (measured below), the owner's "virtual limit". At it, twice the damage climbs about 102 tiers, so gear moves a hero's wall, and a tier number means the same toughening at every depth.
- **Damage:** unchanged at every tier. It is not part of the curve: the owner on monster health, "i dont want to change the damage they do".
- **The crowd:** past T100 the field grows evenly with the wave's size to `FIELD_MOST` (×3) at `FIELD_FULL_TIER` (T1,000): ×1.32 at T200, ×1.58 at T300, ×2.02 at T500, ×2.43 at T700. The pace's growth multiplies on top, to ×3 at most. The crowd is a large part of what deep heroes kill with (their area skills meet three times the targets), so it is measured with the curve, not apart.
- **The jumps:** unchanged. A +3 jump is +2% life on the curve, so it pays only well short of a hero's wall: near it her clears pass 5:00 and she climbs a tier a clear.
- **Modes:** every mode a tier plays takes it (the Pit, The Siege, Tools of the Trade, the training ground's dummies). A Pandemonium level and Uber Tristram are sized on their own (`terrorBalance.ts` `LEVELS_PLAYED`).
- **The server:** `legit.ts` `damageASecondMost` and `damageAKillFloor` read `tierLifeScale`, so they follow the curve: 19.8 billion a second at T400, unchanged up to T266. They follow the monsters' life and never loosen against it. The kill limits read the count, which doesn't change.

## How measured

- **The best live heroes:** each class's #1 and #2 on the online boards (27 Nov, 08:03), with their saved gear and builds (`tools/harness/live-heroes.ts --saves`, the Siege session's picks). Each played as worn and, for the #1s, with every temper doubled (temper2).
- **The runs:** `tools/harness/siege-pay.ts --pit --seeds 2 --workers 2`, in Node, seeded, 99 Resurrects so a death goes on and counts, a tier lost in its 10 minutes counted as not cleared. Today's curve on batch/next 8542a5e35; the curve on this branch.
- **The harness bot plays these heroes weaker than their players do.** At their own live tier today the bot clears the Amazon in 9:23 (1 of 2 seeds) and the Assassin in 8:39, where the players clear in 3-5 minutes. It can't play the throw Barbarian or the zealot Paladin at depth at all (both lost at their live tiers today). So the harness walls are where the bot tops out. A player with the same hero goes somewhat further, and the equal-life tier (her proven clear under the curve) is the floor for where she lands.
- **The earlier arms** (the deep heroes of 26 Nov, T300-T1,000, 150 runs an arm): today, the tier field, and the tier field with monster life ×2 by T700.
- **The Mac:** one heavy job at a time (`tools/heavy-lock.sh`), alternating with the Siege session's.

## 1. The best live heroes, today against the curve

Each class's #1 on the online boards, as worn and with doubled tempers. Each cell is the median clear of 2 seeds, the seeds cleared if not both, and deaths. "Tops out" is the deepest tier a seed cleared, with the deepest both cleared where it differs; the next tier played was lost.

| Class | Hero | Live tier | Today: ×0.85 / live / ×1.15 | The curve at the live tier | Tops out on the curve | Temper2 tops out |
| --- | --- | --: | --- | --- | --- | --- |
| Amazon | #1 javazon | 1,036 | 8:14 (1/2) / 9:23 (1/2) / lost (0/2) | 8:41 (1/2) | T1,000 (8:05, 1d) | T1,300 (9:16) |
| Assassin | #1 martial | 1,129 | 7:57, 2d / 8:39, 1d / 9:26, 2d | 4:00 | T1,300 (7:23, 1d) | not played |
| Barbarian | #1 throw | 2,179 | lost / lost / lost | lost | none (the bot) | not played |
| Druid | #1 fury | 353 | 6:40 / 7:07 / 7:44 | 3:56 | T800 (8:06) | past T1,100 (9:05, 7d) |
| Necromancer | #1 summon | 612 | 3:20, 1d / 3:32, 4d / 3:57, 5d | 2:50, 3d | T1,200 (9:42, 1/2); both seeds T1,100 | not played |
| Paladin | #1 zealot | 640 | lost, 8d / lost, 11d / lost, 19d | lost, 18d | none (the bot) | not played |
| Sorceress | #1 meteor | 1,001 | 4:54 / 5:41 / 7:02 | 7:51, 6d | T1,000 (8:28, 5d) | T1,300 (9:59, 1/2); both seeds T1,200 |

- **At their own live tier the curve is no harder for most of them, and often faster.** At the Druid's T353 (×1.1 the tables' life) and the Necromancer's T612 (×2.2) the crowd is bigger and they clear faster. At the Assassin's T1,129 it has 22.6 times the tables' life but three times the crowd, and he clears in 4:00 where today's 8:39. The Amazon and the Sorceress at T1,000 are at their walls on it.
- **Threat at the wall:** the Sorceress dies 5-6 times in a T1,000 clear, the Necromancer 9 at T1,200, the temper2 Druid 7 at T1,100, each in a crowd of 100-250. Short of the wall they cruise.
- **The #2s**, as worn ("at least" where they cleared the deepest tier played):

  | Class | Hero | Live tier | Today: ×0.85 / live / ×1.15 | The curve at the live tier | Tops out on the curve |
  | --- | --- | --: | --- | --- | --- |
  | Amazon | #2 bowazon | 981 | 8:24, 1d / 9:21, 1d / lost | 6:12, 1d | T1,100 (9:19, 1/2); both seeds T1,000 |
  | Assassin | #2 martial | 617 | 4:02 / 4:13 / 4:35 | 2:06 | at least T1,000 (3:28, 1d) |
  | Barbarian | #2 throw | 2,134 | lost / lost / lost | lost | T800 (8:02, 1/2), the bot |
  | Druid | #2 fury | 340 | 4:35 / 4:53 / 5:07 | 2:33 | at least T800 (3:34, 2d) |
  | Necromancer | #2 summon | 547 | 2:56, 2d / 2:50, 1d / 3:28, 1d | 2:24, 1d | at least T1,100 (6:32, 6d) |
  | Paladin | #2 zealot | 400 | 4:25 / 4:54 / 5:26, 1d | 2:23 | at least T600 (3:47) |
  | Sorceress | #2 meteor | 963 | lost, 4-11d each | lost | none: the bot dies with this build on both curves |

  The same picture as the #1s: no harder at their own tier, faster where the crowd feeds them, and walls around T1,000 for the strongest. The #2 Assassin and Necromancer still clear T1,000-T1,100 at the deepest tier played, so their walls are deeper.

## 2. How the step was found

- **First draft, 1.58% a tier from T100** (T100's own step, held): measured on the deep heroes of 26 Nov, the as-worn walls came at T400-T475 and temper2 just past T500. The owner: "maybe the new curve is too harsh? i'd like a virtual limit of T1000".
- **Second, 0.57% from T322**, set from the first draft's walls: the best live #1s cleared T1,100-T1,500 on it as worn. With the crowd at ×3 their area skills met three times the targets, and their damage still overkilled monsters with five times the tables' life. Walls as worn: Druid T850, Amazon and Sorceress T1,150, Necromancer T1,375, Assassin T1,550. Temper2: Amazon about T1,450, Sorceress past T1,500, Druid past T1,100.
- **Final, 0.68% from T266:** the step that moves those walls' monster life to put their median at T1,000. Projected walls: Druid T760, Amazon and Sorceress T1,010, Necromancer T1,200, Assassin T1,350. Temper2: T1,010-T1,350. Confirmed in section 1.

## 3. Threat without the curve (the two arms asked first)

On the tier field (×3 by T1,500), at today's life curve, T300-T1,000, the same 150 runs an arm:

| | Today | Tier field | + life ×2 by T700 |
| --- | --: | --: | --: |
| Life bars a minute (median) | 0.69 | 0.72 | 0.81 |
| Deaths | 99 | 73 | 88 |
| Cleared | 113 | 135 | 127 |
| Median clear | 6:54 | 3:10 | 3:37 |

- **Life ×2 by T700** (17 Nov's D1a): a little more threat. It is still 34-52% faster than today, as on 17 Nov: ×2 is small beside what a hero's gear buys.
- **Elite packs growing with the tier:** built but not played. The curve answered the question first: threat comes from monsters living long enough to swarm, and elites would also change the loot.

## 4. Weaker heroes

- **T1, T30, T100:** the curve changes nothing below T266. The 23 ladder builds played as on the tier field: no tier lost at T1 or T30. At T100 one run of 46 was lost: the summoner Necromancer, 9:52 today, at the pace field's edge ([the tier field record](2026-11-26-terror-tier-field.md#2-weaker-heroes)).
- **T200 and T300:** the 23 builds, 2 seeds each, cleared none of their 92 runs on today's curve, and none on the first draft's (harsher than this one there). They wall below T200 today. The final curve is the tables there, so they lose nothing.

## 5. The other modes

- **The Siege** (`siege/pace.ts` `SIEGE_PACE`): its tier at a minute is a curve of anchors in today's tiers (T150 at 12:00, T300 at 16:00, T500 at 20:00, T800 at 24:00, T1,300 at 28:00, T2,000 at 32:00). Its tiers take the life curve. Left as they are, the anchors past T266 would wall everyone early: on the first draft every deep hero walled at 15-23 minutes and none opened The Infernal Siege. Remapped to equal life (the floor of `TIER_LIFE_FROM` + ln(tierLifeD2(t) / tierLifeD2(266)) / ln(`TIER_LIFE_STEP`)), the anchors keep the monsters' life by minute where the Siege's fit put it:

  | Today's anchor | Under the curve |
  | --: | --: |
  | 150 | 150 |
  | 300 | 298 |
  | 500 | 438 |
  | 800 | 570 |
  | 1,300 | 709 |
  | 2,000 | 834 |

  Its crowd is the waves' (no pace in The Siege), and its hits at a minute softer late (T2,000's become T834's). The Siege session mapped its anchors to these tiers on this curve (`claude/siege-eval-27nov` 08febb941, docs/balance/2026-11-27-siege-against-the-boards.md): the deep heroes' Siege runs last 18-44 minutes (31.6 in the middle) and end at T424-T1,338, close to their Pit walls. Both ship in the same release.
- **The Infernal Siege:** the curve doesn't change T100. The same commit moves its start to T300 (and the replay box's `tools/replay/start.ts` INFERNAL_TIER with it): from T300 its runs last as long as from T100 and go deeper.
- **Tools of the Trade** (`craftRun.ts`): seven waves from T100, 25 tiers apart, to T250, all under T266. Unchanged.

## 6. The board reset

The owner decided on 26 Nov to reset the Terror boards with heroes keeping their tiers. Under the curve a hero kept at T2,179 would face e^14.6 times T100's life and never clear again. **Recommendation: move each hero's tier to the tier of equal monster life**, so she meets on her next run what she last cleared:

| Today's tier | Under the curve |
| --: | --: |
| 266 or under | the same |
| 300 | 298 |
| 500 | 438 |
| 700 | 532 |
| 1,000 | 634 |
| 1,349 | 720 |
| 1,500 | 750 |
| 2,000 | 834 |
| 2,179 | 859 |

The rule is the floor of 266 + ln(tierLifeD2(t) / tierLifeD2(266)) / ln(1.0068), and the tier itself up to 266. It keeps every hero's order, moves no one under T266, and gives each the same monster life she proved she clears. From there she climbs to her own wall (section 1), so the deep heroes still have the hundred-odd tiers to their limit ahead of them. Keeping the tiers as they are drops the deep heroes where they can't survive. Resetting them all to T1 throws away the six days the curve can carry over.

**The owner chose boxes** (27 Nov: "let's do ranges. and put people back to boxes depending on their current. someone that did t2000 can't start a 1. so need to plan boxes that make sense."). Each box starts at or just under the equal-life tier of its lowest member, so nobody starts deeper than the life she proved:

| Today's tier | Starts at | Equal life of the box's lowest / highest | The lowest starts | The highest starts |
| --- | --: | --- | --- | --- |
| T1-249 | the same | | | |
| T250-499 | T250 | T250 / T437 | at her life | 187 tiers under (×0.28 the life) |
| T500-799 | T400 | T438 / T570 | 38 under (×0.77) | 170 under (×0.32) |
| T800-1,299 | T550 | T570 / T709 | 20 under (×0.87) | 159 under (×0.34) |
| T1,300-1,999 | T700 | T709 / T834 | 9 under (×0.94) | 134 under (×0.40) |
| T2,000+ | T800 | T834 / T859 | 34 under (×0.79) | 59 under (×0.67) |

- **Every start is at or under its box's lowest equal-life tier**, so no one is dropped where she can't survive.
- **The first box starts at T250, not T266:** a box of T266-499 starting at T250 would put a T300 hero under a T260 hero who stays unchanged. From T250 the order holds.
- **The top of each box goes back 130-190 tiers** (59 for the T2,000+ box), far short of its wall. There she clears in under 3:30 and jumps +3, so the way back is about 45-65 clears, an evening or two of play.

## Recommendation

**Ship the curve:** `TIER_LIFE_STEP` 1.0068 from `TIER_LIFE_FROM` 266, the field whole at T1,000, the jumps as they are. In the same release:

1. **The server first:** its damage limits read `tierLifeScale`, so it follows the curve. A game on the curve with an older server would be refused at depth.
2. **The board reset** puts each hero in her box (section 6).
3. **The Siege's anchors** remapped to equal life (above), re-measured by its session.
4. **Monster damage** stays the tables' at each tier (the owner, 27 Nov: "no changes"). The tops meet softer blows than today's (T859 hits ×39 of T100's, not ×237); the threat is life and the crowd at each hero's wall.

Not set: `"balance": true` (the owner's), a deploy, a merge.

## What's left

- The harness bot's throw Barbarian and zealot Paladin: it can't show where those players wall. The equal-life tier is their floor.
- The elite packs arm, if the owner wants more threat than life and the crowd give.
