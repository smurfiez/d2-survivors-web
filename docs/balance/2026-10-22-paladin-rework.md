# The Paladin rework: three evolutions and Sanctuary (HOR-2287, HOR-2288, HOR-2290, HOR-2291)

2026-10-22, branch `claude/paladin-rework` on main `2824d9c`. The design is
[2026-10-22-paladin-review.md](../design/2026-10-22-paladin-review.md). Measured in Node with the ladder's arena
(`tools/balance/ladder.ts`), one process on one worker, after the Mac's crash that morning.

## Each evolution alone, against its base

Hell, one act, 12 s, on its archetype's hero (the skill ladder's way): horde damage a second / boss damage a second.

| Skill | Horde | Boss |
| -- | --: | --: |
| Vengeance (8) | 43k | 6k |
| **Rusthandle** (blow 50 a part, before the 75 below) | 288k | 12k |
| Smite (8) | 82k | 94k |
| **Alma Negra** (wave 20%, 75 out) | 773k | 196k |
| Sacrifice (8) | 39k | 68k |
| **Bloodrise** (sweep 30%) | 566k | 147k |
| Passion, for scale | 753k | 286k |

The first cut (Alma Negra's wave at 50% within 90, Bloodrise's sweep at 50%) cleared 1.5M and 829k in Hell: twice
Passion, cut to the numbers above. Rusthandle's blow then went from 50 to 75 a part: it raised the Avenger's kills from
0.59× to 0.61× the Hell median (his horde clear is mostly his other skills).

**Boss damage:** with gear's +skills, an evolution grows at least 15% a level (`evolvedBoost`, HOR-387) where Smite
and Sacrifice grow about 4%. Alma Negra and Bloodrise on that rule raised the Smiter's boss damage a fifth in Hell (5.3× to
6.4× the median). Both now take their base's own curve (`almaHit`, `bloodHit`): their blow on a boss is Smite's and
Sacrifice's at any +skills.

## The ladder

Today's main against the branch, all 21 builds (the Avenger is new): kills a second / boss damage a second.

| Build | Stage | main | branch |
| -- | -- | --: | --: |
| Smiter | Nightmare | 24.2 / 863k | 24.1 / 953k |
| Smiter | Hell | 20.7 / 1.87M | 20.0 / 2.05M |
| Zealot | Hell | 21.0 / 1.86M | 21.0 / 1.86M |
| Hammerdin | Hell | 20.7 / 342k | 20.7 / 342k |
| Avenger | Nightmare | (none) | 16.1 / 173k |
| Avenger | Hell | (none) | 11.5 / 488k |

As multiples of the stage's median, kills / boss:

| Build | Normal Act V | Nightmare | Hell | Terror 1 |
| -- | --: | --: | --: | --: |
| Hammerdin | 2.06× / 1.5× | 1.15× / 1.7× | 1.03× / 0.9× | 1.06× / 1.0× |
| Zealot | 0.64× / 6.5× | 0.91× / 5.0× | 1.05× / 5.2× | 1.04× / 5.6× |
| Smiter | 0.70× / 4.5× | 0.90× / 5.5× | 1.00× / 5.7× | 1.00× / 6.1× |
| Avenger | 0.62× / 1.0× | 0.60× / 1.0× | 0.57× / 1.4× | 0.67× / 1.6× |
| Auradin | 0.76× / 6.1× | 0.99× / 7.5× | 1.17× / 6.7× | 0.95× / 8.1× |

- **The Smiter is his own build now**: from Nightmare on he held the Zealot's skills and posted the Zealot's numbers.
  His ladder build holds Alma Negra, Smite again beside it, Bloodrise and Blessed Hammer. His Hell boss damage rose 10%,
  from the two bashes (Smite beside Alma Negra, as the Zealot holds Zeal beside Passion); his kills 4% fewer.
  With Sacrifice again where Blessed Hammer is, his kills fell under half the top 3's in the guard's Terror cut (0.49×):
  Alma Negra's wave at 25% didn't lift them (0.48×), Blessed Hammer did.
- **The Avenger** is in the band on kills and boss damage, and at a third of the top 3's kills: his auras are
  Conviction and the resist auras, not the physical ones the other melee Paladins stack. `tests/ladder.test.ts` pins
  it in OPEN (`avenger:top`).
- **Bloodrise** recharges as maxed Sacrifice (0.96 s), so on one monster it deals no less (`tests/evolutionGrowth.test.ts`,
  HOR-391).
- **Not measured:** the pacing check's AFK arms, and Sanctuary in a run (the arena's monsters are living, so it does
  nothing there now).
