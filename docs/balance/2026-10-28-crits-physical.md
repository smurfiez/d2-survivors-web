# Critical strikes double a hit's physical part alone (28 Oct 2026)

HOR-4161. A player said Deadly Strike gave too much on the leaderboard. The 28 Oct leaderboard report found no cheat, but our crits doubled more than D2's do. The owner took D2's rule on 28 Oct, a nerf under the "no nerfs from a D2 comparison" rule, to ship in a balance release.

## D2's rule

D2 1.14d works out an attack's damage in one place. It rolls the weapon mastery's crit, then Critical Strike, then Deadly Strike, and any of them doubles the attack's physical damage. Its fire, cold, lightning and magic are rolled after that and never doubled. A skill's missile doubles its physical damage only when an attack fires it. A spell never crits. A summon is a unit of its own, so it rolls its own stats, never its owner's gear.

## What changed (`strikes.ts`)

- **`strike`:** a crit doubles the hit's physical part alone (`critPart`):
  - A physical hit's physical part leaves out the elements gear adds to a weapon blow (`Player.weaponElements`) and the share a skill modifier converts, such as Flame Edge's and Storm Axes' half.
  - A hit of another element: its noted physical share (Fire Arrow's and Cold Arrow's bow shot).
  - A weapon skill's own blow of another element (Magic Arrow, Power Strike, Berserk) doubles whole. D2's attack skills carry the weapon's physical damage, Berserk turns it to magic only after the crit, and our blow's damage is the weapon's with no part apart. Stripping its crit would take away more than D2's rule does.
  - What spreads from a blow, and a spell of an element, has no physical part and never crits: Ice Blast, Hurricane, the Sentries, Mind Blast, Holy Shield's smite, Exploding Arrow's blast, Lightning Fury's forks.
- **`spellStrike`** (the Druid's fire spells' physical part) never crits.
- **`summonStrike`** (the Valkyrie) crits at the Amazon's Critical Strike alone, at her level of it (`summonCrit`), never the hero's Dexterity, Attack Rating or Deadly Strike. That's the rule its own comment and HOR-1035 already stated.
- **The hover** (`skillDamage.ts`) counts crits on the same part, so a skill's "Per second" matches what lands.

## The harness, before and after

The archetype ladder's Node arena (`tools/balance/ladder.ts`, [cloud.md](../cloud.md#the-balance-harness-in-node)), seed 1, played on the owner's Mac on the same day:

- **Base:** main `125e82f8`.
- **Branch:** that commit with this change.
- **Each arm:** the build's own Hell and Terror 4 gear and passives, a 60-monster horde and the act boss, 5 acts × 20 s.
- **"+50% DS":** half again of Deadly Strike on the hero's own, like the leaders who stack it.

| Build | Stage | Horde kills | Boss damage | With +50% DS: kills | With +50% DS: boss |
|---|---|---|---|---|---|
| Barbarian Frenzy, Flame Edge | Hell | −2% | −13% | −6% | −14% |
| | Terror 4 | −3% | −14% | −3% | −15% |
| Barbarian Whirling Axes, Storm Axes | Hell | −5% | −10% | −6% | −11% |
| | Terror 4 | −7% | −12% | −8% | −13% |
| Paladin Fanatic Zeal | Hell | −6% | −26% | −7% | −36% |
| | Terror 4 | −4% | −26% | −5% | −36% |
| Druid fire | Hell | 0% | +1% | −15% | −8% |
| | Terror 4 | 0% | +2% | −16% | −11% |

- **Horde kills move little** for the Barbarians and the Paladin: their packs die to the blow that lands, crit or not. The boss's damage carries the change.
- **The Paladin loses the most.** His Hell weapon, Azurewrath, makes his blow 87% cold and magic (43% each). With Blessed Aim's crit, every crit doubled all of that. Now it doubles the 13% that's physical, which is D2's rule for Azurewrath too. That's more than the ticket expected, which guessed Fanatic Zeal was mostly physical. That holds for a plain weapon, not for the leaders' elemental ones.
- **Flame Edge and Storm Axes** lose a little under half their crit. Their weapons already carry 66% Deadly Strike (Death Cleaver), so +50% more barely moves them.
- **The fire Druid** with no Deadly Strike doesn't move: his only crit chance was Dexterity's and gear's, on his fire spells' small physical part. The +1-2% is the crit rolls no longer drawn from the seeded random numbers. With +50% Deadly Strike he loses what it gave him, 15% of his kills.

## Every archetype: the ladder's Terror 1 cut

`tests/ladder.test.ts`'s cut: all 22 archetypes, Terror 1, 8 s an act, base and branch. The rule costs more than the four builds above. Horde kills a second:

| Archetype | Before | After | Note |
|---|---|---|---|
| Javazon | 29.4 | 25.3 (−14%) | Lightning Fury's forks and Lightning Strike's chain no longer crit |
| Bowazon | 17.3 | 14.3 (−17%) | the blasts and shards off her arrows no longer crit; boss −18%; already out of the band against the top 3 |
| Blade Fury Assassin | 9.1 | 7.7 (−15%) | her claws' fire isn't doubled, her Sentries and Mind Blast don't crit; the weakest archetype already |
| Trapsin | 18.8 | 17.1 (−9%) | her Sentries' lightning no longer crits; 0.50× → 0.45× the top 3's, out of the band |
| Zealot, Smiter (boss) | 4.60×, 5.02× the median | 3.45×, 3.69× | their elemental weapons; still far over the band |
| The rest | | within ±4% | |

- **Back in the band:** the median kills fell with the Amazons'. That puts the Martial Arts Assassin's kills (13.3 → 13.8) at 0.54× the median and the Fury Druid's boss damage at 1.77×.
- **Collateral:** the Amazons and the two weak Assassin builds lose damage the ticket didn't name. It's still D2's rule: D2's forks, traps and spells never crit. But it's a nerf to builds already low, so it goes back to the owner before the balance release. A buff to those builds could follow, as the no-nerfs rule has it.

## What's left as it was

- **Physical spells that go through `strike()`:** the Druid's Twister and Tornado, the Assassin's blades, the Barbarian's War Cry and Leap. They still crit on their physical part, where D2's spells never do. They were in the no-nerfs rule's kept list ("Tornado's ... crits") and outside this decision.
- **The Assassin's shadows** strike as the hero (`strike()`), with her crit and her gear, as their wiki line says.

## Reproducing it

A vitest file in `tests/` played each build in its own process. For each stage (`hell`, `terror4`) and each Deadly Strike (0, +0.5):

1. `heroAt(a, stage, learned)`, with `skillMods` set to the build's option (`frenzy: flameEdge`, `whirlingAxes: stormAxes`) and `strikeStats(p).deadly += deadly`.
2. `classArena.ts` `terror(cls, learned, hero, { act, difficulty, life, players, count: 60, seconds: 20, seed: 1 })` for each of the stage's acts.

The Storm Axes build is the Frenzy archetype's skills with Whirling Axes at 1 in Frenzy's place and Throwing Mastery at 5.
