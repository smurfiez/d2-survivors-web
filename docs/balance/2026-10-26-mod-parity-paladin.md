# The Paladin's under-picked modifier options, measured and fixed, 26 Oct

HOR-3516, under HOR-3515. 22 Paladin options get under half their fair share of their skill's modifier picks on the leaderboard (26 Oct, 108,850 runs; [the audit](../audits/2026-10-26-skill-modifiers.md#paladin)). For each: why players pass it over, then a fix that makes it a fair choice beside its siblings and no more. 17 changed (15 in their numbers or rule, 2 in their line alone) and 5 are left as they are. Played on the owner's Mac, in Node, on batch/next with the modifier bug fixes (HOR-3481 to HOR-3496).

## How it was measured

- **Share:** the option's share of its skill's modifier picks, from the audit. A fair share is a third (a half on the two-option auras).
- **The modifier ladder** (`npm run balance:ladder -- mods --classes paladin --stages hell,terror4`): each damage option alone at its skill's max level in Act III, against the skill with no option. Below, Hell / Terror 4, overall (the geometric mean of the horde's and the boss's multiples), with horde and boss where they matter.
- **The auras in the same arena:** the ladder plays no aura option. A scratch test played each damage aura's options inside its archetype's whole build (Auradin, Zealot, Hammerdin, Avenger: every skill and aura, Act III, 12 s), against the build with no option. The hero never moves and nothing strikes her, so it measures damage alone: Bloodlust reads at full life, Lingering's hold and Stunning's stun count for nothing. Arena noise is about ±0.03 on the horde.
- **By the code:** the defensive and support options (Defiance, Prayer, Conversion, the resist auras, Holy Shield), from their numbers: break-even life, share of the aura, uptime.

## The rules the fixes keep

- A horde option best on the horde, a boss option best on the boss, an even option within 0.9-1.1 overall, none more than 10% above its best sibling.
- Never cut the option players prefer (`docs/working.md`, no nerfs). One option here comes down: Holy Edge on Passion and Alma Negra, which HOR-3481 (on batch/next, not yet live) took from 1.04 to 1.30, past its siblings. It stays above what it is live.

## The options

| Skill | Option | Share | Why it loses | Change | Before | After |
| -- | -- | --: | -- | -- | -- | -- |
| Prayer | Benediction | 0% | It heals converted monsters Prayer's 25 life a second (level 5), nothing to a monster of thousands, and costs him 30% of Prayer | Heals each converted monster 4% of its life a second; costs him 10% | 0.7 of Prayer; converted +25 life/s | 0.9 of Prayer; converted 4% of life/s (60% of their life over Conversion 8's 15 s) |
| Might | Rally | 1% | 30% of Might for Conversion's 1-3 monsters; his line never said it needs Conversion | His share 0.9; the line names Conversion | arena boss 0.95 / 0.94 | arena boss 0.98 / 0.98 (no Conversion in the build: his cost alone); 11.5 points of physical given up at level 5, not 34.5 |
| Fanaticism | Bloodlust | 1% | Half strength above 50% life: it breaks even only with a third of the fight below half | 0.85 above 50% life, 2 below | arena (full life) 0.88 / 0.92; break-even 33% of the time below half | arena 0.94 / 0.95, against Crowd 0.92 / 0.94 and Duel 1.03 / 1.00; break-even 13% |
| Holy Fire | Trail | 3% | Its line hid that each burning patch deals the aura's full damage, and that standing still they add up | Line only | arena 1.02 / 1.02 | unchanged; Pyre 0.99 / 0.96, Focused 1.02 / 1.00 |
| Concentration | Steadfast | 3% | Half of Concentration (−86% physical at level 5) for no chill | 0.9 of the aura | arena 0.72 / 0.74 | arena 0.96 / 0.98, against Bloodrush 0.86 / 0.84 and Momentum 1.15 / 1.20 |
| Defiance | Rebuke | 4% | Half of Defiance, about 10 of its 19 Damage Reduced at level 5, for a 30-unit shove on each melee blow | 0.75 of the aura | 9.6 Damage Reduced given up | 4.8 given up |
| Herald of Zakarum | Trail | 6% | Its ground burned no more than the stop bursts it gives up | Its ground burns twice as hard (0.3 of a burst a tick, Charge's Trail keeps 0.15) | 1.00 / 1.01 (horde 0.92 / 0.94) | 1.06 / 1.07, against Crusade 1.01 / 1.05 and Lance 1.11 |
| Conviction | Lingering | 6% | A quarter less Conviction, and monsters walk at him, so the 3 s hold rarely counts | 0.9 of the aura | arena 0.89 / 0.89 (Auradin), 0.92 / 0.87 (Avenger) | arena 0.98 / 0.96, 0.97 / 0.94, against Brand 0.91-0.93 and Wider 0.77-0.87 |
| Blessed Aim | Stunning | 8% | A quarter of the chance, up to 4% of his damage, for a 0.4 s stun | Chance 0.9 | arena 0.96 / 1.00 | arena 0.97 / 1.01, against Sundering 0.98 / 1.03 and Executioner 1.02 / 1.07 |
| Passion | Holy Edge | 10% | Live it was 1.04 / 1.01 with a visible 8% cost; with HOR-3481 it measures 1.30 / 1.28, 15% above Fervor | 0.78 of the blow (22% less) | 1.30 / 1.28 (boss 1.25) | 1.12 / 1.10 (boss 1.06) with Conviction, 0.95 / 0.97 without; Fervor 1.13 / 1.14 |
| Bloodrise | Hemorrhage | 12% | Its wounds carry no critical strike and outlive some monsters: 45% over 3 s came to less than the 30% sweep | Wounds 60% of the blow | 0.99 / 0.99 | 1.07 / 1.07 (horde 1.15 / 1.14), against Whirl 1.12 / 1.11 |
| Alma Negra | Holy Edge | 12% | As Passion's: 1.28 / 1.27 with HOR-3481, 17-20% above Wide Wave | 0.78 of the bash (22% less) | 1.28 / 1.27 | 1.10 / 1.08 with Conviction, 0.96 / 0.97 without; Wide Wave 1.09 / 1.06 |
| Alma Negra | Fault Line | 13% | Its line behind the target reaches fewer than the ring: 35% on a line dealt less than 20% around | 50% along the line | 0.91 / 0.93 (horde 0.83 / 0.87) | 1.02 / 1.04 (horde 1.04 / 1.09), against Wide Wave 1.09 / 1.06 |
| Exile | Retribution | 13% | Its line read as a cut (45%), but it blasts at most every 0.8 s instead of every 4: up to 2.25 times as much while he's struck, none while nothing strikes him. Its runs reach tier 10, its siblings' 8-9 | Line only | 0.00 in the arena (nothing strikes her) | unchanged |
| Defiance | Last Stand | 14% | Half strength above 40% life: break-even with a third of the fight below it | 0.85 above 40% life, 2 below | break-even 33% below 40% | break-even 13% |
| Holy Fire | Focused | 16% | Not weak: the boss option, 1.7 times the pulse within half the reach, where a boss in melee stands | Left | arena 1.02 / 1.00, Pyre (81% of picks) 0.99 / 0.96 | — |
| Rusthandle | Attuned | 16% | With Conviction beside it the elements are all near −100, so choosing the least resisted gains little, and the boss took the whole 15% cut | 0.95 of the blow (5% less) | 0.95 / 0.97 (boss 0.85) | 1.06 / 1.03 (boss 0.95), against Cascade 1.14 / 1.10 and Duel 1.10 |
| Conversion | Fealty | 16% | A champion, but one monster at a time where the cap is 2-3: its runs reach tier 7, Legion's 15 | One champion at a time beside the others, up to the cap; 25% longer to recharge | 1 converted at a time | up to 3 at Conversion 6-8, one of them a champion |
| Holy Shock | Wider | 16% | Not weak: 1.7 times the reach at 0.6 is 1.73 times the pulse at even density, the horde option | Left | arena 1.01 / 0.99, Arc 1.02 / 0.98, Thunderhead 1.01 / 1.03 | — |
| Holy Shield | Ward | 19% | Not weak: the same smite, sent to the shooter of a blocked missile instead of a monster beside him. It costs nothing and helps only against ranged packs | Left | — | — |
| Resist Cold | Retort | 22% | Not weak: Absorb's bug (HOR-3484) halved the aura, yet it had 78% of picks. Retort's runs reach tier 14 against Absorb's 10. Both now cost 20 points | Left | — | — |
| Resist Lightning | Retort | 23% | As Resist Cold's: runs at tier 12.5 against Absorb's 9 | Left | — | — |

Before and after are Hell / Terror 4. "arena" is the whole build with the aura option against the build without.

## The three biggest changes

- **Steadfast:** Concentration's cost from half to a tenth. The Hammerdin's damage with it goes from 0.72-0.74 to 0.96-0.98 times none.
- **Holy Edge on Passion and Alma Negra:** 22% less damage where it was 8%, after HOR-3481 raised it by a quarter. From 1.27-1.30 to 1.08-1.12 times none with Conviction, back within 10% of Fervor and Wide Wave.
- **Fealty:** from one converted monster at a time to Conversion's cap, one of them a champion, for 25% longer recharge.

## Left for play to tell

- Bloodlust and Last Stand break even with an eighth of the fight below their life line. How long heroes spend there in Terror is not measured.
- Benediction's and Rally's worth depends on Conversion's monsters, which no arena plays. A Conversion build would tell.
- The shares move only once these ship: compare the next leaderboard's picks with this table.
