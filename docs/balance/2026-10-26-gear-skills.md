# Gear's +skills along D2's curve, each gear level 2.5 of D2's (HOR-3526), 26 Oct

An attacker's gear multiplies his damage: each item's Attack Damage multiplies the weapon's, and a live tier-15 Paladin's character screen reads Attack Damage +1,575%, about ×16.75, with Crushing Blow and Deadly Strike on top. A caster's gear doesn't. A staff's, wand's or orb's spell damage is a fixed +5% to +41% by base, a few uniques carry D2's "+% to <element> Skill Damage", and the rest is +skills. Those grew an evolution 15% a gear level (`kit.ts` `evolvedBoost`): Meteor ×3.25 at +15. A base skill grew along its own straight line: Lightning ×2.2 at +15. The owner, 26 Oct: casters' damage should scale with gear as attackers' does. Build it with each gear +skill worth 2.5 D2 levels, for spells and summons only, never below today's growth, measured on the ladder before merging.

## D2's rule

D2 1.14d raises a skills.txt damage column by its first step a level over levels 2-8, then by the next over 9-16, 17-22 and 23-28, and by the fifth from 29 on (`SKILLS_GetValueByLevelBreakpoints`, the same rule as `d2Damage.ts` `d2SkillDamage`). The level counts gear's +skills, and synergies count hard points alone. The steps mostly grow, so a spell gains more per level the higher it goes.

## The mapping

- A card's 8 levels stand for D2's 20 hard points (`gearHooks.ts` `d2Level`), so a card level is 2.5 of D2's. A gear level is a card level here too (`softScale`'s `level + bonus`), so it's worth 2.5 of D2's (`GEAR_D2_LEVELS`).
- A base skill at card level `l` stands at D2's `2.5 × l`, and an evolution at D2's 20, its base maxed. Gear's `b` levels take it `2.5 × b` higher on its own skills.txt columns (`d2GearGrowth`).
- **D2's own, one gear level a D2 level, would change almost nothing.** Our evolutions already grew faster than D2's do from 20 points: Meteor ×4.0 at +20 against D2's ×2.85. Only the Sorceress's base spells and a few others trailed D2.

## The change

- `softScale` takes the greater of the skill's own growth and D2's (`d2GearGrowth`). No skill grows less than before (`tests/gearSkillGrowth.test.ts`, every damage skill of every class from +1 to +20).
- **Which skills.** The 59 spells, traps and summons that have a skills.txt damage row (`D2_DAMAGE_COLUMNS`).
  - Weapon skills are left out: their damage is the weapon's, which their gear multiplies already. These are the Amazon's arrows and javelins, the Barbarian's and Paladin's blows, and the Assassin's martial arts.
  - So are skills with no D2 damage row: the Skeletal Mage, Hammer of Zakarum, Revive, Exile, Vines and Cycle of Life. They keep their own growth.
- **A skill never outgrows the one it evolves into** (HOR-387: evolving never loses to staying, `tests/evolutionGrowth.test.ts`). D2's curve takes a skill at most to what its evolution grows by, its own top first.
  - The first build let each skill take its own curve. Fire Bolt grew ×17.6 at +15 and Fire Blast ×11.7, D2's steepest last steps (110 and 124 a level), past Fire Ball's ×4.3 and Wake of Fire's. Bone Spear's ×5.3 passed Bone Spirit's ×3.25, and Twister's and Tornado's passed Hurricane's. 30 of `evolutionGrowth.test.ts`'s cases failed.
  - An evolution taking its base's curve instead would have given Meteor Fire Bolt's ×17.6, so the cap holds the base back.
  - So Fire Bolt grows as Fire Ball, and Bone Spear and Raise Skeleton as Bone Spirit and Revive: as before.
- **It all goes through one place.** Every cast, a summon's raising included, multiplies its damage by `softScale`, and the character screen reads the same (`skillDamage.ts`).

Growth at +15 gear skills, before and after:

| Class | Skill: before → after |
|---|---|
| Sorceress | Lightning 2.2 → 5.7, Chilling Armor 3.3 → 5.2, Blizzard 3.3 → 5.0, Frost Nova 2.2 → 4.6, Meteor 3.3 → 4.5, Shiver Armor 3.3 → 4.4, Fire Bolt and Fire Ball 2.2 and 3.3 → 4.3, Hydra 2.6 → 4.1, Blaze and Fire Wall 2.7 and 3.3 → 3.9, Ice Blast and Glacial Spike 2.2 and 3.3 → 3.6, Inferno 2.7 → 3.5, Ice Bolt, Charged Bolt and Nova 2.2-2.3 → 3.25 |
| Necromancer | Poison Nova 3.3 → 5.3, Poison Explosion 3.3 → 5.1, Poison Dagger 2.8 → 4.2, Teeth 2.2 → 3.25 |
| Druid | Firestorm and Molten Boulder 2.6 and 3.3 → 5.1, Spirit Wolf, Dire Wolf and Grizzly 3.3 → 4.4, Volcano and Armageddon 3.3 → 4.4, Arctic Blast 2.6 → 3.9, Twister, Tornado and Hurricane 2.5 and 3.3 → 3.7 |
| Paladin | Holy Bolt and Fist of the Heavens 2.6 and 3.3 → 4.3, Blessed Hammer 2.5 → 3.25, Holy Shield 2.6 → 3.25 |
| Assassin | Shock Web 2.6 → 7.1, Lightning and Death Sentry 3.3 → 5.0, Charged Bolt Sentry 2.3 → 4.4, Fire Blast, Wake of Fire and Wake of Inferno 2.2 and 3.3 → 4.2, Psychic Hammer and Mind Blast 2.6 and 3.3 → 4.0, Blade Sentinel 2.6 → 3.25 |
| Barbarian | War Cry 2.6 → 3.4 |
| Unchanged | Frozen Orb, Chain Lightning, Thunder Storm, Bone Spear, Bone Spirit, Raise Skeleton, Blade Fury, Blade Shield (D2's curve or their evolution's grows them less), Fire Golem (2% more), every weapon skill |

## The ladder, before and after

`npm run balance:ladder` and `-- skills`, on main (`f836989c`) and on this branch, the same evening. The ladder's heroes wear the same +all skills for every class (Hell +7, Terror +9) and every tree's +3, so a caster's main skill stands at about +10 to +12.

Each archetype's kills a second and boss damage a second, after over before:

| Build | Kills, Hell / T1 / T4 | Boss, Hell / T1 / T4 | Boss vs the stage's median at T4, before → after |
|---|---|---|---|
| Lightning Sorceress | 1.19 / 1.23 / 1.20 | 1.46 / 1.53 / 1.53 | 0.56 → 0.78 |
| Meteor Sorceress | 1.18 / 1.20 / 1.20 | 1.44 / 1.49 / 1.49 | 0.93 → 1.26 |
| Blizzard Sorceress | 1.16 / 1.20 / 1.19 | 1.23 / 1.28 / 1.27 | 0.84 → 0.98 |
| Poison Necromancer | 1.01 / 1.01 / 1.03 | 1.37 / 1.40 / 1.40 | 0.28 → 0.35 |
| Bone Necromancer | 0.97 / 1.01 / 1.00 | 1.12 / 1.12 / 1.12 | 1.00 → 1.02 |
| Summoner Necromancer | 0.98 / 1.02 / 1.02 | 1.14 / 1.12 / 1.12 | 0.91 → 0.93 |
| Wind Druid | 1.18 / 1.21 / 1.20 | 1.14 / 1.17 / 1.16 | 0.93 → 0.98 |
| Fire Druid | 1.18 / 1.16 / 1.20 | 1.13 / 1.16 / 1.15 | 0.97 → 1.01 |
| Druid Summoner | 1.23 / 1.17 / 1.15 | 1.13 / 1.14 / 1.14 | 1.09 → 1.12 |
| Trap Assassin | 1.10 / 1.12 / 1.22 | 1.51 / 1.55 / 1.55 | 0.24 → 0.33 |
| Blade Fury Assassin | 1.19 / 1.15 / 1.05 | 1.08 / 1.08 / 1.08 | 0.29 → 0.29 |
| Hammerdin | 1.04 / 1.06 / 1.06 | 1.09 / 1.10 / 1.10 | 1.00 → 0.99 |
| The attack builds (Bowazon, Javazon, Martial Arts, Frenzy, Whirlwind, Zealot, Smiter, Avenger, Auradin, Fury) | 0.98-1.05 | 1.00-1.01 (Fury 1.13: his Grizzly) | Smiter 5.32 → 4.87, Zealot 4.87 → 4.47, Auradin 7.02 → 6.39, only as the median rose |

- **Casters:** 15-23% more kills for the Sorceress, the Druid's casters and the Trapsin, and 12-53% more boss damage; the Lightning Sorceress's boss damage goes from 0.56 to 0.78 of the median, the Meteor Sorceress's from 0.93 to 1.26. The Terror 4 median kills rose from 25.1 to 27.9 a second, the median boss damage from 468k to 515k. The attack builds still lead on bosses (Smiter 4.9, Zealot 4.5 times the median).
- **The Necromancer** gains least: Bone Spear and his skeletons stop at what Bone Spirit and Revive grow by, as before, and only his poison grows. The Bone and Summoner builds' boss damage rose 12-14%, the Poison build's 40%.
- **Attack builds:** their own hits are the same. Their kills move 1-5% where a secondary spell in their slots grew (the Paladins' Blessed Hammer and Holy Bolt), or by the arena's trajectory. Their standing against the median fell only as the median rose.
- **The ladder's guard** (`tests/ladder.test.ts`): the Wind, Fire and Summoner Druids' and the Trapsin's kills came into the band against the top 3's, and left OPEN. The Martial Arts Assassin's kills, unchanged, fell from 0.5 to 0.47 of the median: pinned in OPEN, as HOR-3411 left them.
- **Skills alone** at Terror 4 (`docs/balance/skill-ladder.md`): Lightning's boss damage ×2.6 and horde ×1.9, Firestorm's boss ×2.1, Fire Bolt's ×2.0, Poison Nova's ×1.7, Blizzard's ×1.5, Meteor's ×1.4, Fist of the Heavens' ×1.4, Blessed Hammer's ×1.3.

## Next

- Re-pull the live boards after the release that carries it. HOR-3383's Terror class shares were sized before it: the Sorceress's ×1.9 and the Necromancer's ×3.2 now stack on this.
- The Necromancer's bone and summoning lines, and the lines whose top is Frozen Orb, Chain Lightning or Thunder Storm, gain least. Their evolutions' D2 curves are flatter than their bases', so the cap holds the bases. Raising those evolutions to their bases' D2 curve is the lever if the boards say they trail.
