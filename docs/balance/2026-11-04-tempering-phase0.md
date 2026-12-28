# Tempering, phase 0: what tempered kits do (4 Nov)

HOR-6256's phase 0 ([the design](../design/2026-11-03-tempering.md#the-power-and-the-measures-before-any-code)): the live heroes' wall test with every item tempered, played before any of the Forge's game code. It isn't a gate (the owner, 3 Nov: "its fine to break the game like that"). It tells the owner what tempering does and sets the leaderboard's ceilings.

## How it was played

- **The heroes:** the 12 live heroes of the class balance's picks of 3 Nov (tiers 30 to 200, every class, their own gear and mercenary), each at her tier and at 1.5× it: 24 heroes, 2 seeds each.
- **The tempers:** `tests/liveHeroesRun.test.ts` with `LIVE_HEROES_TEMPER` 0, 10 and 25: N tempers on each item she and her mercenary wear, each on one of its lines at random (seeded by the hero and the slot, the same at both tiers), baked into its lines. 10 tempers an item cost about 21 essences on average, a kit about 250 tier clears; 25 about 100 an item.
- **The code:** batch/next 116540e1 for all three (a frozen worktree, `--root`), `tools/harness/live-heroes.ts --play --seeds 2 --workers 3`, the Node harness. 144 plays, none failed.

## What it did

Kills a minute against the same hero untempered, each class's heroes' geometric mean:

| Class | 10 tempers | 25 tempers |
| -- | --: | --: |
| Amazon | ×1.13 | ×1.27 |
| Assassin | ×1.25 | ×1.22 |
| Barbarian | ×1.27 | ×1.83 |
| Druid | ×1.14 | ×1.17 |
| Necromancer | ×1.39 | ×1.61 |
| Paladin | ×1.31 | ×1.80 |
| Sorceress | ×1.63 | ×1.93 |
| Median class | ×1.27 | ×1.61 |

- **Deeper tiers gain more:** the waves cap kills at low tiers (the Amazon's Strafe at tier 30 kills about 1,900 a minute at every level), and a hero's power counts once monsters outlive her blows. Barbarian Frenzy at tier 200: ×1.36 and ×2.97; Paladin Holy Charge at 225: ×1.62 and ×1.67.
- **Deaths:** 14 at no tempers, 4 at 10, 1 at 25, over the 48 plays each (the Amazon's Explosive Arrow at tier 150: 10, 2, 1).
- **The casters gain most early:** the Sorceress and the Necromancer gain most at 10 tempers, their +skills lines rising a level a temper. The Druid and the Assassin gain least at both.
- **Noise:** two seeds a hero, the bot's own play; single heroes read ×0.77 (Whirling Axes at 90, 10 tempers) and ×0.81 (Shock Wave at 100, 25 tempers) where their class's others gain.

## For the leaderboard

- **Kills a minute:** the most any play reached is 2,302 (the Necromancer at tier 60, 25 tempers), under `KILLS_A_MINUTE`'s 4,000.
- **The gear's ceilings** (`attack`, `find`, `numbers`) count each item's tempers from the service's record of it, not a flat raise: a tempered line is its roll plus a fifth of it a temper, as `leaderboard/forge.ts` `temperedList` makes it. The flat ones (3,000% Magic Find, +100,000% Attack Damage) are read against a kit at 25 tempers an item before the release.
