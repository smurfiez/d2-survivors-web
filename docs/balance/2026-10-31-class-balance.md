# The class balance pass (HOR-4942, step 2), 31 Oct 2026

The night of 30-31 Oct, on the owner's word ("keep working the whole night ... all classes have good dmg and survival ... each class has 2 archetypes viable ... really good harness and measurements"). Terror's flat class multipliers (`terror.ts` `TIER_CLASS_DAMAGE`, up to ×3.2) are gone, and each class's own skills, the harness's bot and its measure were fixed in their place. Nothing is merged into main or shipped: it all stands on `claude/hor-4942-baseline`, live main 20261030.2 merged in. The baseline before it is [the 30 Oct record](2026-10-30-class-baseline.md).

## What changed

**The game** (each ticket has its three lines: D2's rule, the genre's need, the choice):

| Ticket | Change |
| -- | -- |
| HOR-4942 | `TIER_CLASS_DAMAGE`, `tierClassDamage` and the harness's switch are gone: in a tier every class deals what its own skills and gear deal outside one. The wiki's "Damage in Terror tiers, by class" table and each class page's line on it go too. |
| HOR-4932 | Gear's Regenerate Mana, Mana Stolen per Hit and Mana After Each Kill refill Energy Shield's pool, beside Warmth (the owner's call). The 400-a-hit cap stays. |
| HOR-5085 | Cyclone Armor is D2's absorb: it takes all of each fire, cold and lightning hit until its pool is spent, and grows back whole in 10 s. It was resistance. |
| HOR-5086 | The Valkyrie lends the Amazon D2's Valkyrie's resistances; each Strafe arrow also cuts 2% of a monster's life (an elite a third). |
| HOR-5087 | Vengeance and Rusthandle swing into the thickest pack, a boss first, with the weapon's blow under their elements. |
| HOR-5088 | Poison Nova's poison takes 10% of each monster's life, Blade Fury's and Blade Shield's blades 4% (an elite a third, an act boss or super unique none: `combat.ts` `lifeShare`). |
| HOR-5103 | Blessed Hammer cuts 0.5% of each monster's life it strikes. |
| HOR-5117 | Each Lightning Sentry bolt cuts 4% of the life of each monster in its line, each Death Sentry bolt 8%. |
| HOR-5138 | A Resurrect clears the monsters' missiles in flight, as a new act does: Gloam bolts of 5,000-5,900 had killed a hero back at half life as she stood. |
| HOR-5139 | A Resurrect clears the poison, curses, chill and freeze on her, as a D2 death drops them: a third of the Zealot's and Auradin's deaths, and 83-93% of the Sorceress's, were a Resurrect's chain. |

**The harness:**

| Ticket | Change |
| -- | -- |
| HOR-5084 | The depth test's melee weapon builds wade into the pack while their life holds (`driver.ts` `DriverOptions.wade`); its report opens on a scorecard: each build's kills a minute over T10/30/60 and deaths per 1,000 kills over T30/60/100 against the median build, its wall (deaths or the timer), and the builds in band per class. `--arena` sets the arena's exact kills at T10/30/60 beside the bot's. |
| HOR-5104 | The Martial Arts Assassin keeps to her weapon's tip: on a caster's life she died 18.2 times per 1,000 kills wading, 2.8 not. Her D2 layers all work. |
| | `tools/heavy-lock.sh` counts `depth.ts` as heavy: a waiter had cleared a playing depth run's lock as stale three times. |

## How it was measured

- **The depth test** (`node tools/harness/depth.ts --seeds 6 --arena`): every build of the archetype ladder (23) on its class's fixed Terror hero in one kit, level 99, 99 Resurrects, at T10, 30, 60 and 100, 6 seeds (552 runs, none errored), on the Mac (Node, 3 workers), at `7f1ebb4f`. The before is 3 seeds on `7cb852cb` (276 runs): the 30 Oct baseline's play with the melee wading, the multipliers off.
- **The band** (HOR-4942): kills at least 0.75× the median build and deaths per 1,000 kills at most 1.33× the median build's. The median build is 234 kills a minute and 1.5 deaths per 1,000 (194 and 5.4 before; 2.8 before the Resurrect fixes): the deaths band is 2.0.
- **Three reads for the builds the bot reads badly:**
  - The arena's kills (exact, no bot) for the melee builds and the Hammerdin, which the bot underrates: it kites, and they pay a hero who stands. The arena overrates the Necromancer (his corpse blasts chain through a horde that stands) and misses Strafe's cut, so it isn't used for them.
  - 4% Life Stolen (`--variant leech`, 6 seeds, T30/60/100) for the weapon builds: the kit has none, and every live deep Paladin and Barbarian wears it.
  - Seeds scatter widely: with 3 seeds a build's deaths moved ±50% between two runs of the same code. The final after plays 6.
- **The release's balance check** (`npm run balance:check`) against the live build's baseline, for what players will feel.

## The result

Kills a minute (T10/30/60 geometric mean) and deaths per 1,000 kills (T30/60/100), before (3 seeds) → after (6 seeds, `7f1ebb4f`). In band: kills at least 176 and deaths at most 2.0, by the bot's read, else ᴬ the arena's kills or ᴸ with Life Stolen.

| Class | Build | Kills | Deaths/1k | In band |
| -- | -- | --: | --: | -- |
| Amazon | Bowazon | 169 → 223 | 3.7 → 1.0 | yes |
| | Javazon | 235 → 247 | 9.0 → 4.2 (0.6 with Life Stolen) | yesᴸ |
| Assassin | Trapsin | 144 → 188 | 0.9 → 0.6 | yes |
| | Martial Arts | 280 → 234 | 18.2 → 1.4 | yes |
| | Blade Fury | 58 → 224 | 0.3 → 1.5 | yes |
| Barbarian | Throw | 225 → 235 | 0.4 → 0.5 | yes |
| | Frenzy | 153 → 140 (arena 0.90×) | 1.4 → 1.8 | yesᴬ |
| | Whirlwind | 117 → 112 (arena 0.69×) | 2.8 → 2.0 | no, kills |
| Druid | Fire | 194 → 257 | 5.6 → 0.5 | yes |
| | Wind | 199 → 263 | 5.8 → 0.5 | yes |
| | Fury Werewolf | 689 → 663 (2.83×) | 1.0 → 0.8 | yes, on top |
| | Summoner | 237 → 261 | 6.4 → 2.6 | no, deaths 1.7× |
| Necromancer | Bone | 234 → 231 | 0.4 → 0.3 | yes |
| | Poison Nova | 131 → 286 | 0.1 → 0.8 | yes |
| | Summoner | 285 → 270 | 4.3 → 3.5 | no, deaths 2.3× |
| Paladin | Hammerdin | 137 → 192 | 0.3 → 1.6 | yes |
| | Smiter | 135 → 164 (arena 1.01×) | 8.3 → 6.4 (1.6 with Life Stolen) | yesᴬᴸ |
| | Zealot | 115 → 138 (arena 1.17×) | 12.5 → 8.8 (3.7 with Life Stolen) | no, deaths |
| | Auradin | 176 → 176 (arena 1.28×) | 8.3 → 6.0 (4.5 with Life Stolen) | no, deaths |
| | Avenger | 64 → 63 | 12.1 → 11.1 | no |
| Sorceress | Lightning | 466 → 477 (2.04×) | 7.6 → 0.7 | yes, kills on top |
| | Blizzard | 483 → 494 (2.11×) | 5.4 → 0.8 | yes, kills on top |
| | Meteor | 578 → 583 (2.49×) | 19.8 → 2.6 | no, deaths 1.7× |

**Two archetypes in band, every class:**
- the Amazon (Bowazon, Javazon);
- the Assassin (Trapsin, Martial Arts, Blade Fury);
- the Barbarian (Throw, Frenzy);
- the Druid (Fire, Wind, the Werewolf);
- the Necromancer (Bone, Poison Nova);
- the Paladin (Hammerdin, Smiter);
- the Sorceress (Lightning, Blizzard).

The Sorceress's builds and the Werewolf are in band on top: they kill 2.0-2.8× the median build.

**What players will feel** (the balance check, the career's heroes in their own builds and gear, against live 20261030.2 with its multipliers):

- Hell is unchanged: 505 kills a minute against 498.
- Terror is harder. At tier 25 the classes kill 0.78× as fast overall, and 3 of their runs clear against 8.
  - By class: the Barbarian ×0.58, the Druid ×0.58, the Necromancer ×0.62, the Assassin ×0.79, the Sorceress ×0.88, the Paladin ×0.93; the Amazon ×1.30.
  - Tier 1 takes 4.8 minutes to clear against 3.9.
  - The arena at Terror 4: ×0.78-0.92 for the six classes that had a multiplier.
- Tonight's fixes lift the builds that fell behind (Poison Nova, Blade Fury, the Trapsin, the Hammerdin, the Druid's, the Amazon's and every class's survival after a Resurrect). A class's other builds lose their multiplier with nothing in its place: the career's Barbarian and Druid most.

## For the owner

1. **The release resets the Terror boards or not.** It makes six classes weaker in Terror (the balance check above), so by the changelog's rule (`docs/release.md`) its fragment would carry `"balance": true`. None does: it's the owner's call.
2. **Terror's pace without the multipliers:**
   - Accept it as the classes' own: tier 25 at 0.78× the kills, 3 clears against 8.
   - Or a next pass on the builds the fixes didn't reach: the Barbarian's and the Druid's career builds, the Necromancer's Summoner, Whirlwind.
3. **Outliers on top:**
   - The Sorceress kills 2.0-2.5× the median build.
   - The Fury Werewolf kills 2.8×. Live he's at the median class: his reach caps his kills a minute, HOR-3525.
   - No trim was made: the owner's "Trim outliers" asks for each with its numbers first.
4. **A Resurrect's protection** (HOR-5141): a moment of invulnerability, the genre's way, or full life, D2's.
5. **Block for the Paladins** (HOR-5146): AUTO STATS and the depth hero put no point in Dexterity. With 90 moved from Strength, the Auradin's deaths go into the band.
6. **Whirlwind** (HOR-5151): it's the weapon, not the skill. With the Frenzy build's axes it kills as Frenzy does.
7. **The Avenger** stays the Paladin's third build. In the band it would need Vengeance's elements to take his physical damage auras, against D2, or a raw number about 4-5×.
8. **Meteor's one-shots** past Energy Shield's 400-a-hit cap (HOR-4164's call) keep it out of the band, at 2.6 deaths per 1,000 kills against 2.0.

## Rerun

```sh
node tools/harness/depth.ts --tiers 10,30,60,100 --seeds 6 --arena --workers 3   # about 70 minutes on the Mac
node tools/harness/depth.ts --variant leech --builds zealot,smiter,auradin,avenger,frenzy,whirlwind,throw,javazon,bowazon --tiers 30,60,100 --seeds 6 --workers 3
npm run balance:ladder -- --stages hell        # then git checkout -- docs/balance/ladder.md
npm run balance:check
```
