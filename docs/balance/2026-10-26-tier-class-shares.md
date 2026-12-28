# Each class's share in the Terror tiers, sized from the live boards, 26 Oct

HOR-3383: every class but the Amazon raised in the Terror tiers toward the Amazon's kills a minute at tiers 6-15 once Widowmaker (HOR-3382) and Crushing Blow's /players divisor (HOR-1006) have cut her, about 1,100, through `TIER_CLASS_DAMAGE` (`src/game/terror.ts`, HOR-3140). Buffs only; Normal, Nightmare and Hell untouched.

## The data

The live Terror boards pulled on 26 Oct (20261026.1, HOR-3140's ×1.4 / ×1.5 / ×1.4 already in): 2,434 tier runs, the top 100 of each tier board by class, each with its kills, clear time and damage a second. Tiers 6-15, all acts and the Cow tier:

| Class | Runs | Median clear | Kills a minute | Under 3:30 | Under 5:00 |
|---|---|---|---|---|---|
| Amazon | 398 | 2:40 | 1,453 | 73% | 92% |
| Sorceress | 35 | 4:18 | 938 | 23% | 71% |
| Paladin | 254 | 4:24 | 868 | 12% | 71% |
| Assassin | 31 | 4:36 | 825 | 3% | 58% |
| Barbarian | 113 | 4:40 | 812 | 4% | 60% |
| Druid | 19 | 5:15 | 773 | 16% | 42% |
| Necromancer | 18 | 5:42 | 723 | 11% | 44% |

A tier at 6-15 takes about 3,900 kills, so 1,100 a minute is a clear of about 3:33.

## How kills a minute follow damage

A share multiplies a class's damage, which for kills is the same as dividing the monsters' life. Three reads of how much a multiplier buys, as the power `e` in kills a minute ∝ damage^e:

- **Across runs at one tier** (log kills a minute on log damage a second, tier by tier): `e` ≈ 0.16 at tiers 6-15, 0 within the Paladin's and the Barbarian's runs. Weak: a run's damage a second counts overkill and the boss, so it is a poor measure of its power.
- **A live hero from one tier to the next** (her kills a minute against her monsters' life, `levelRatio` Hell hp at 85 + tier × /players `(tierPlayersTop + 1) / 2`; the same hero, consecutive clears no more than 20 minutes apart, so her gear barely moves): the Sorceress 0.43 ± 0.11, the Necromancer 0.39 ± 0.15, the Amazon 0.14 ± 0.03, the Barbarian 0.05 ± 0.05, the Druid 0.01 ± 0.11, the Paladin 0.00 ± 0.03, the Assassin −0.04 ± 0.09. The whole climb with each hero's and act's own level gives the same (0.34, 0.23, 0.14, 0.03, 0.06, 0.00, 0.03).
- **The harness, ×1 against ×2** (`matrix.ts --terror 4 --equip`, 4 seeded runs a class each, `TIER_CLASS_DAMAGE` doubled for the second arm): kills a minute ×1.37 for the Amazon, ×1.33 the Barbarian, ×1.39 the Druid, ×1.40 the Sorceress, ×1.49 the Necromancer (`e` 0.41-0.58), ×1.77 and ×1.81 for the Assassin and the Paladin, whose stale heroes mostly ran out of time or died at ×1 (197 and 67 a minute). Its heroes are weaker than the live ones (the Amazon's 858 a minute against 1,650 live at tiers 1-5), so damage holds them back more.

So kills a minute rise at most about as the square root of the damage (`e` = 0.5) for a hero that clears, and much less for the live Paladin, Barbarian, Assassin and Druid, whose kills a minute barely move as their monsters' life doubles: what holds them back is reaching the monsters, not killing them.

## Crushing Blow's divisor (HOR-1006)

HOR-1006 ships in the same release: Crushing Blow takes D2's /players share, at tiers 6-15 a 13th to a 22nd of what it took. HOR-3360's Node climb had the Amazon a third slower with it (1,111 → 753 kills a minute, 55% of its Amazons wearing it), but those heroes are the harness's, held back by damage. On the live boards, at the same tier, the runs whose hero wears Crushing Blow kill only a little faster than the rest, and that is the most the divisor can take off them (their gear is better too):

| Class | Wear it, tiers 6-15 | Their median Crushing Blow | Wearers' kills a minute against the rest, tier by tier |
|---|---|---|---|
| Amazon | 43% | 15% | ×1.04 |
| Paladin | 90% | 48% | ×1.03 |
| Barbarian | 70% | 33% | ×1.09 |
| Assassin | 71% | 20% | ×1.24 (31 runs) |
| Druid | 95% | 33% | ×0.87 (19 runs) |
| Necromancer, Sorceress | 11%, 0% | | |

So HOR-1006 takes at most about 2% off the Amazon's median at tiers 6-15, 3% off the Paladin's (868 → 842) and 6% off the Barbarian's (812 → 763). The Assassin's wearers lead by ×1.24 on only 31 runs, too few to size from, and the Druid's are no faster: both are sized from their medians as they stand. The deep tiers, where /players is far higher, are another matter (HOR-3360's arena: a Stormlash Barbarian at tier 170 from 527 to 70 a minute).

## The target

The Amazon's pace at tiers 6-15 after both cuts, from her 398 runs there: 184 are Widowmaker's (Seeker Arrow 30% or more of the damage), at a median 1,571 a minute; her other builds kill 1,347. HOR-3382 expects Widowmaker Amazons at about 1,200, and calls that its optimistic end. With hers scaled to 1,200, 1,100 or 1,000, and Crushing Blow's wearers 4% slower, the Amazon's median lands at 1,255, 1,163 or 1,100. So the target is about 1,100, a clear of about 3:30, the low end of where she lands.

## The choice

- **D2:** one rule for every class, no per-class multiplier; it has no tiers past Hell to balance.
- **The genre:** in a horde climb every class should clear at about the same pace, or one class fills the boards (the Amazon held 86% of every tier board's top 10).
- **Sized at `e` = 0.5**, each share (1,100 / the class's median)² of what it dealt: where damage is what holds a class back it reaches 1,100, and where it isn't it falls short, never past it. The re-pull after the release decides the next step.

| Class | Was | Now | Sized from | Kills a minute at `e` = 0.5 | At the live hero's `e` |
|---|---|---|---|---|---|
| Sorceress | ×1.4 | ×1.9 | 938 (×1.93) | about 1,090 | about 1,070 |
| Paladin | ×1 | ×1.7 | 842 (×1.71) | about 1,100 | about 840 |
| Assassin | ×1.5 | ×2.7 | 825 (×2.67) | about 1,110 | about 840 |
| Barbarian | ×1 | ×2.1 | 763 (×2.08) | about 1,110 | about 790 |
| Druid | ×1 | ×2 | 773 (×2.03) | about 1,090 | about 780 |
| Necromancer | ×1.4 | ×3.2 | 723 (×3.24) | about 1,090 | about 1,000 |
| Amazon | ×1 | ×1 | | about 1,100 after HOR-3382 and HOR-1006 | |

If the Paladin, Barbarian, Assassin and Druid stay near 800-850 on the re-pull, their next lever is reach or speed (how far their main skills hit, how fast they get to the wave), not more damage: their kills a minute barely move as their monsters' life doubles.

The first sizing (1,150: ×2.1, ×1.75, ×2.9, ×2, ×2.2, ×3.5) and a second held to ×2 (on a misread table, withdrawn) were never merged.

## The fast-clear thresholds

`FAST_CLEARS` (`src/leaderboard/rules.ts`): under 3:30 opens three tiers up, under 5:00 two. At the target pace a median clear is about 3:30, so about half of every class's clears would open three. That is fine: the jumps carry a hero up until her monsters' life slows her past 3:30 and then 5:00, so the thresholds set where a climb settles, not how fast every class goes, and a faster class settles higher. Kept as they are; to look at again on the re-pull if more than about 60% of every class's clears at tiers 6-15 open three tiers, when the +3 line could move to 3:00.
