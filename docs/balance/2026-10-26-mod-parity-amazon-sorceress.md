# The Amazon's and the Sorceress's under-picked modifier options, 26 Oct

HOR-3517, under HOR-3515. On the leaderboard of 26 Oct (108,850 runs), 21 of these two classes' options take under half their fair share of their skill's modifier picks. This record says why each is passed over, what changed and what each measures before and after. It builds on batch/next with the modifier bug fixes (HOR-3489 to HOR-3491, HOR-3495). HOR-3497, on another branch, rewrites 29 other options' lines, and none of those lines is touched here. Five of the new lines here use the same words as HOR-3497's conversions, with the same Korean.

**Sources:**
- **Pick shares and median tiers:** the audit (`docs/audits/2026-10-26-skill-modifiers.md`) and HOR-3517's list. A share is the option's part of its skill's modifier picks; a fair share is a third. A median tier is of the option's Terror clears, with its siblings' in brackets.
- **The modifier ladder:** `npm run balance:ladder -- mods --classes amazon,sorceress --stages hell,terror4`, in Node, before (batch/next `c3088cee`) and after. Each figure is horde × / boss × / overall × against the skill without an option, at Hell and Terror 4. The regenerated `docs/balance/mod-ladder.md` was put back as it was.
- **Five seeds:** the ladder plays one seed, and on some skills its horde figure swings by 0.1 to 0.3 with any change to the option, because the pack dies on a different frame. For the options changed here, the same arena was also played on seeds 1 to 5 and averaged ("5 seeds"), before and after. The decisions follow those means.
- **The rules (HOR-3515):** a horde option is best on the horde, a boss option best on the boss, an even option sits within 0.9-1.1 overall, and none is more than 10% above its best sibling. The sibling players prefer is never cut.

## The result

- **Changed in numbers or behaviour: 6.** Rime Trail, Frost Maiden, Volley, Firestorm, Crossfire and Static Ground.
- **Changed in their line only: 11.** Ten element conversions that already measure fair or strong and never said what they hurt, and Orbit, whose line never said its sparks strike while they circle.
- **Left as they are: 4.** Fire Arrow's Trail, Magic Arrow's Lance and Thunder Storm's Wider measure fair, and Strafe's Hail needs a new design.

The biggest changes: Rime Trail 0.86 → 0.94-0.98 overall (5 seeds), Crossfire 0.98-1.01 → 1.06-1.09 with its boss 1.00 → 1.10, and Firestorm's boss 0.93 → 0.99-1.00. Static Ground and Frost Maiden can't be played in the arena and are reasoned from their code below.

## Amazon

| Skill → option (lean) | Share | Why it loses | Change | Before, Hell / T4 | After, Hell / T4 |
| -- | --: | -- | -- | -- | -- |
| Cold Arrow → **Rime Trail** (even) | 5% | It cost 15% for frost that chilled a second, a quarter second in Hell and Terror, and dealt nothing. Frostbite (+40% on the chilled, 1.26-1.28 with 5 seeds) takes the picks | The frost chills as long as Cold Arrow's own chill (1.9 s at level 8, before Hell's quarter), and the cost is 5% | 0.92/0.85/0.88 · 1.05/0.85/0.94; 5 seeds 0.86 · 0.86 | 0.92/0.95/0.93 · 1.05/0.95/1.00; 5 seeds 0.98 · 0.94 |
| Valkyrie → **Frost Maiden** (even) | 5% | Half her damage as cold with no gain, the only physical conversion without one. Its cold half meets the monsters' cold resistance with only her physical pierce: Strafe's Frost Volley, the same conversion with +45%, measures 0.98-1.01 on the boss, so without it the half is worth about 0.7 | +45% damage, as Frost Volley carries. Shieldmaidens deal 1.2 in all, Huntress 1.3 on her mark | by play (the arena summons no Valkyrie) | by play: about Frost Volley's 1.04-1.06 overall |
| Magic Arrow → **Volley** (even) | 7% | 6 arrows at 70% against 4 is 1.05 everywhere, while Ricochet takes the horde (1.28-1.37). Its one edge, the boss, was 5% | Each arrow deals 73%: 1.095 on the boss | 1.09/1.05/1.07 · 1.05/1.05/1.05; 5 seeds 1.05 · 1.03 | 1.18/1.10/1.14 · 1.10/1.09/1.10; 5 seeds 1.08 · 1.08 |
| Plague Javelin → **Pyre** (even) | 10% | Fair (1.08-1.09, 5 seeds 1.04-1.05) but its line never said why to take it: fire in place of poison hurts the poison immunes | Line only: "which hurts monsters immune to poison" | 1.12/1.03/1.08 · 1.13/1.04/1.09 | unchanged |
| Immolation Arrow → **Firestorm** (even) | 10% | Its blast at 55% lost 7% on the boss for wider, longer ground, and Frostfire (1.76, the fire immunes) takes the Terror picks | The blast deals 70%: the boss breaks even | 1.22/0.93/1.06 · 0.98/0.93/0.96; 5 seeds 0.95 · 1.01 | 0.96/0.99/0.98 · 1.20/1.00/1.09; 5 seeds 1.00 · 1.04 |
| Fire Arrow → **Trail** (even) | 11% | Fair and in its range: 1.04-1.07 (5 seeds 1.06-1.07), Kindle 1.05-1.14, Frostfire 1.04-1.11. Its runs reach tier 17 against Kindle's 15. Frostfire takes the Terror picks for the fire immunes | None | 1.05/1.03/1.04 · 1.11/1.03/1.07 | unchanged |
| Lightning Strike → **Frost Edge** (even) | 12% | Strong (1.18-1.29, above Branching's 1.08-1.10 and Grounding's 1.04-1.13), but its line never said it hurts the lightning immunes | Line only | 1.40/1.00/1.18 · 1.66/1.00/1.29 | unchanged |
| Strafe → **Hail** (even) | 14% | Bullseye (×1.12 on every arrow) beats it on both sides. On the pack its 6 extra arrows add a fifth of their damage: 18 arrows at full deal 1.08-1.10 on the horde and 1.50 on the boss. Neither spreading them over the 12 nearest, firing them in a 12-arrow volley's time nor re-aiming those whose target died changed that (0.83-0.86 each, 5 seeds). A cheaper arrow can't pay on the pack without passing Bullseye on the boss | None: it needs a new design, left to the owner | 0.86/1.12/0.98 · 0.86/1.12/0.98 | unchanged |
| Freezing Arrow → **Frostfire** (even) | 14% | The strongest option in the table (1.93-2.53, the cold immunes), and its line never said so | Line only: "which hurts monsters immune to cold" | 3.71/1.00/1.93 · 6.42/1.00/2.53 | unchanged |
| Magic Arrow → **Lance** (even) | 16% | Fair: 1.04-1.07. Its big arrow clears the line toward the toughest (horde 1.20-1.27) but gives 10% up on the boss. At 95% or 100% of the volley it measures 1.11-1.25, over an even option's 1.1 | None | 1.27/0.90/1.07 · 1.20/0.90/1.04 | unchanged |
| Strafe → **Frost Volley** (even) | 17% | Fair (1.04-1.06, 5 seeds 1.06-1.09), and its line never said it hurts the physical immunes (wraiths, swarms, Stone Skin) | Line only | 1.10/0.98/1.04 · 1.11/1.01/1.06 | unchanged |

## Sorceress

| Skill → option (lean) | Share | Why it loses | Change | Before, Hell / T4 | After, Hell / T4 |
| -- | --: | -- | -- | -- | -- |
| Glacial Spike → **Hellfrost** (even) | 11% | Strong (1.12-1.16, the best of the three), but its line never said it hurts the cold immunes | Line only | 1.25/1.00/1.12 · 1.35/1.00/1.16 | unchanged |
| Lightning → **Firebrand** (even) | 11% | Fair (1.00-1.02, 5 seeds 1.02-1.07); its line never said it hurts the lightning immunes | Line only | 1.03/1.00/1.02 · 1.00/1.00/1.00 | unchanged |
| Charged Bolt → **Orbit** (even) | 11% (35 runs) | Fair to strong: 1.00-1.01, 5 seeds 1.13-1.16, as its sparks guard her and strike what walks in. Its line never said they strike while circling. Sparks that pass through one or two monsters as they circle measured 2.0-3.5 on the horde with 5 seeds, and through all of them 12-13, far past Split | Line only: "striking monsters that come near" | 0.90/1.11/1.00 · 0.91/1.11/1.01 | unchanged |
| Meteor → **Cold Meteor** (even) | 12% | Strong (1.13-1.24), its line never said it hurts the fire immunes | Line only | 1.53/1.00/1.24 · 1.27/1.00/1.13 | unchanged |
| Thunder Storm → **Wider** (horde) | 13% | Fair and the horde's best by far: 1.29-1.32 on the horde against Wrath's 0.61-0.67 and Frost Storm's 0.87-1.00, the boss at 0.65, within a horde option's rule. Its runs reach tier 7 against Wrath's 5: players pick the boss option that does worse | None | 1.29/0.65/0.91 · 1.29/0.65/0.92 | unchanged |
| Fire Wall → **Crossfire** (even) | 14% | Two walls at half each measured exactly the plain wall (1.00 on both sides): no reason to take it | Each wall deals 55%: 1.10 on a monster where they cross | 1.00/1.00/1.00 · 0.99/1.00/1.00; 5 seeds 1.01 · 0.98 | 0.98/1.10/1.04 · 1.02/1.10/1.06; 5 seeds 1.09 · 1.06 |
| Static Field → **Static Ground** (even) | 14% | The field stayed where she cast it, and she moves on: the monsters walking up to her came in somewhere else. It cost half again the recharge for that. Its runs reach tier 5 against 6-9 | The field stays on her for its 3 seconds, and the recharge costs 30%, not 50% | by play | by play: see below |
| Thunder Storm → **Frost Storm** (even) | 15% | Fair (0.93-0.96, 5 seeds 0.98-1.00); its line never said it hurts the lightning immunes | Line only | 0.87/1.00/0.93 · 0.92/1.00/0.96 | unchanged |
| Fire Wall → **Frostfire** (even) | 15% | Fair to strong (1.03-1.06, 5 seeds 1.12); its line never said it hurts the fire immunes | Line only | 1.07/1.00/1.03 · 1.13/1.00/1.06 | unchanged |
| Fire Ball → **Frostfire** (even) | 16% | Strong (1.13-1.21, 5 seeds 1.22-1.33), its line never said it hurts the fire immunes | Line only | 1.27/1.00/1.13 · 1.46/1.00/1.21 | unchanged |

## The two judged by their code

**Static Ground.** At level 8 Static Field reaches 230, takes 29% of a normal monster's life and recharges every 1.8 s. With Static Ground it recharges every 2.34 s and its field, now on her, lasts 3 s, so a field is always up round her. A normal monster that comes within 230 loses its 29% at once, where plain Static Field takes it at the next cast, 0.9 s later on average. In Hell two cuts reach the 50% floor (29%, then 21%), and the second comes at the next cast either way. An elite or a boss already in reach loses its third of a cut 23% less often (2.34 s against 1.8 s). So it gives the pack its first cut sooner and the boss a little less: an even option, and a choice beside Wider's reach and Bane's elites.

**Frost Maiden.** Strafe's Frost Volley is the same trade on a physical skill: half cold, +45%, 1.10-1.11 on the horde and 0.98-1.01 on the boss. Her thrusts carry the same physical pierce into the cold half, so Frost Maiden at +45% should land at about 1.0 on the boss and above 1 where cold or physical immunes stand, short of Huntress's 1.3 on the boss and Shieldmaidens' 1.2 on the pack.

## Nothing else moved

Every other Amazon and Sorceress option measures the same after as before, to two places.
