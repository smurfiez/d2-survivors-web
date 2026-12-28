# Where a Terror tier's ten minutes go, Assassin and Druid (HOR-3525), 28 Oct 2026

A Terror tier ends as a death at 10:00 (`leaderboard/rules.ts` `TIER_TIME_LIMIT`, `tierClock.ts`). On the boards of 20261027.1, the Assassin's clears at tiers 51-80 ran past 8:00 far more often than any other class's, and the Druid's kill rate didn't move with his damage. A player's report on HOR-3525 says the same of melee: the waves can hardly be cleared within the 10 minutes. This record asks what fills a slow clear: the horde's kill rate, walking to the monsters, the boss or the waves' pace. It ends in one recommendation.

## The live boards

The leaderboard report's per-run features (`feat.json`, the 20261027.1 pull of 28 Oct), softcore, no Cow tier.

| Class | Tiers 26-50: median clear, over 8:00, kills a minute | Tiers 51-80: the same | Runs (players) at 51-80 |
|---|---|---|---|
| Amazon | 3:54, 1%, 1,214 | 5:30, 9%, 982 | 953 (174) |
| Assassin | 6:04, 15%, 808 | 7:29, 35%, 705 | 38 (5) |
| Barbarian | 5:11, 4%, 932 | 5:15, 7%, 1,003 | 608 (66) |
| Druid | 5:34, 6%, 878 | 6:09, 16%, 863 | 175 (18) |
| Necromancer | 5:28, 4%, 888 | 6:10, 12%, 864 | 54 (10) |
| Paladin | 4:11, 0%, 1,095 | 5:09, 2%, 991 | 2,560 (280) |

- **Every class kills about the same count.** A clear takes 1.25-1.36 times the tier's monsters (`terrorWaves.ts` `tierMonsters`, the rest elite packs and the act's own), so a clear's time is its kills a minute, whatever the class.
- **The Assassin's Acts III-V.** For one player at one tier band, a clear in Act IV takes 1.76 times her Act I clear and in Act V 1.44 times; the Druid's 1.11 and 1.11, the Paladin's 1.11 and 1.06, the Barbarian's 1.20 and 1.18. At tiers 26-50, 42% of her clears in Acts III-V ran past 8:00, against 8% in Acts I and II. By tiers 51-80 her players take Acts I and II only (37 of 38 runs).
- **The Druid's kill rate is flat.** His median is 879 a minute at tiers 26-40 and 865 at 71-90, while the tier's monster life triples. The same player's kills a minute fall with the monsters' life to the power 0.04 at tiers 26-50 (the Amazon's 0.49). Nothing else on the run moves them either: across runs, kills a minute correlate 0.04 with Faster Cast Rate, 0.07 with attack speed and −0.03 with run speed. His Shock Wave's modifier does: Tremor (half the reach, 80% more damage) kills 769 a minute, Earthquake (58% farther, 10% less) 922 and Molten Stomp (42% more and a ring of burning ground) 944. What holds him back is how many monsters a stomp reaches, not how hard it hits.
- **The Assassin's moves with damage.** The same player's power is 0.44 at tiers 11-25, 0.25 at 26-50 and 0.13 at 41-90 (113 runs, thin), more than any other melee class's at 11-50. Her kills a minute fall from 885 at tiers 11-25 to 641 at 56-70, where the Barbarian's and the Druid's hold. 519 of her 568 runs at tiers 26-80 lean on Phoenix Strike.

## The harness

Node, on this Mac, 28 Oct, batch/next `125e82f8` with this branch's tally. 24 climbs from tier 1 with `matrix.ts --from-save terror --climb --equip --minutes 150 --seed 1 --pin-math --runs 6`, 6 a class: the 27 Oct balance gate's career heroes (`2972a8ef`; the Paladin's from `c678813b` and `85c1500e`), three a class, each played twice, its Terror record set to tier 1. The harness now tallies each tier's time (`driver.ts` `paceTier`, the record's `tiers[].pace`): the horde before the act boss comes, the ninth wave's wait on elites, the boss, the seconds with no monster within 360 units of her and the seconds the field stood at its cap.

The bot's heroes are far weaker than the live ones: they reach their wall at tiers 1-19. So the tiers aren't the boards', but the clears are as slow: of 130 tiers played, 57 were cleared in 7:00 or more and 20 ran out of time. The shares are of those slow clears; the kills a minute and the overkill are of the clears and the time-outs together:

| Class | Horde | Of it, the elite wait | Boss | No monster near | Horde kills a minute | Overkill |
|---|---|---|---|---|---|---|
| Assassin | 96% | 4% | 4% | 1% | 448 | 21% |
| Druid | 97% | 4% | 3% | 0% | 549 | 68% |
| Barbarian | 96% | 3% | 4% | 0% | 429 | 14% |
| Paladin (one clear, four time-outs) | 98% | 8% | 2% | 0% | 370 | 4% |

- **The horde is the clock.** No boss took longer than 73 s, and most fell in under 30 s. The elite wait is a median 13-22 s, 65 s at most. Seconds with nothing near her are 0-1%.
- **The waves never wait on their own pace.** The field stood at its cap for a sixth to a third of the horde. Otherwise it waited on her kills, never on monsters to come.
- **The acts.** The Assassin's horde takes 345 s in Act II and 537-570 s in Acts IV and V, the Barbarian's 330 s and 527-581 s: the live boards' Act effect, in the horde too, not the boss. Her immunes don't explain it: the Barbarian meets none.
- **The Druid's damage is overkill.** Two thirds of what he deals lands past a monster's life, against a fifth for the Assassin and a seventh for the Barbarian. In the tiers she ran out of time in, the Assassin's overkill falls to 9%: almost all of her damage goes into the horde.

**The same climbs at ×1.5 the class's Terror share** (`TIER_CLASS_DAMAGE`, a throwaway edit, 18 climbs): the Assassin's horde kills a minute rise ×1.21 tier for tier (a power of 0.47) and her clears take ×0.82 the time; the Barbarian's ×1.14 and ×0.90; the Druid's ×1.12 and ×0.88. The Assassin's highest tier cleared, seed by seed, rises from a median of 5.5 to 9.

## What it means

- **No class hits a time wall of its own.** The Terror clock is the horde's kill rate in every class: not the boss, not walking to the monsters, not the waves' pace. A slower spawn rate (the player's ask) would only slow every clear.
- **The Druid is held back by his reach, not his damage.** A bigger Terror share would add to his overkill. He is the slowest melee class but close to the pack (16% of his clears at tiers 51-80 past 8:00, against 7-12%). His lever is Shock Wave's reach, a design question for its own ticket.
- **The Assassin is the one held back by damage, and the furthest behind.** Hers is the only melee class's kill rate that falls with depth, and a bigger share moves it the most.

## Recommendation

**Give the Assassin's Phoenix Strike about half again its damage, in every difficulty.** It needs the owner's word: the owner ruled on 28 Oct (HOR-4165) that the weak classes get lasting buffs (base damage, damage per skill level, cast rate), no Terror-only multipliers, and the caster plan (HOR-4195) doesn't cover a melee skill.

- Why her damage: of the slow classes, hers is the one kill rate that damage moves (above). A bigger Terror share would have been the quick lever, and the owner ruled it out.
- Why Phoenix Strike: it carries 519 of her 568 runs at tiers 26-80. A buff to it reaches the heroes who hit the clock without lifting her trap and Blade builds.
- The size: her kills a minute at tiers 11-25 are 885, against the 1,100 the class shares were sized to (HOR-3383): (1,100 / 885)² = ×1.55 at the square-root rule. Half again is ×1.5. At the live power of 0.25 at tiers 26-50, her kills a minute rise ×1.11, to about the Druid's. The harness's ×1.5 cut her clears to 0.82 of their time.
- Before it ships: play the archetype ladder (`docs/balance/ladder.md`) at Hell and Terror 4 with it. Her Phoenix Strike build shouldn't pass the stage's three best builds there.

No change for the Druid: damage doesn't move his clock. A lever for him would be Shock Wave's reach, a separate design question.
