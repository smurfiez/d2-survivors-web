# The Frost Grump on the ladder (HOR-9101), 4 Dec 2026

The Christmas event's hireling (HOR-9101, [docs/design/2026-12-04-christmas-merc.md](../design/2026-12-04-christmas-merc.md)) measured against the four, as each type was: the design asks that he add about the same share to a build as the others, and that he never becomes the one everyone takes (§4). The owner, 4 Dec: "Yes, run the ladder", then, given the choice below, "Add Heart of Wolverine". On branch `claude/hor-9085-christmas`, not merged, not released.

## In short

- **His own blows alone are far behind on bosses.** With his first picks (Arctic Blast and Maul, Shock Wave and Feral Rage, Hurricane and Cyclone Armor) the median build's boss damage rose +1% to +5%; the four now give +15% to +48%, as each has a pick that multiplies the hero (Inner Sight, Might, Enchant, Battle Cry), D2's whole skill since the owner's 26 Nov direction ([2026-11-26-merc-roles.md](2026-11-26-merc-roles.md)). His own damage is like the Iron Wolf's Lightning and Static Field, which gives +2%. On kills he was level with them.
- **His power knob can't close it.** At 3 and 5 times his blow (FROST_GRUMP_POWER 24 and 40, the Barbarian's 8 before): boss damage +7% and +11% from Hell on, while on kills he became the best pick for 9 to 17 of the 23 builds. So the knob stays 8.
- **Heart of Wolverine took Feral Rage's place** (the owner's choice): the Druid's spirit's boon on the hero while he stands, D2's whole skill (WOLVERINE_SHARE 1). The median build's boss damage +17% to +29% at Normal and Nightmare, the five's mean; +12% to +17% from Hell on, beside the Desert Mercenary's +15%. His kills stay a little ahead (his storm's). He's the best pick for the Summon Necromancer, +100% to +119%: the skeletons take the spirit's damage, as in D2.

## How it was measured

- **The arena** (`npm run balance:ladder -- mercs --merc <type>:<picks>`, `tools/balance/ladder.ts` `mercLadder`): every archetype of the ladder, alone and with each loadout at the stage's level, Normal Act V, Nightmare, Hell, Terror 1 and Terror 4; bare, as the design's targets were set (§3.4). Read as the gain over the same build alone: boss damage a second and kills a second. All five types played in the same session on the same commit, so they compare.
- **Loadouts:** the Rogue Inner Sight and Exploding Arrow; the Desert Mercenary Jab and Might; the Iron Wolf Fire Ball and Enchant, and Lightning and Static Field; the Barbarian Frenzy and Battle Cry, and Battle Cry and Taunt. The Grump: Arctic Blast and Maul (his template), Shock Wave and Feral Rage, Hurricane and Cyclone Armor; then Heart of Wolverine with each of Maul, Shock Wave, Arctic Blast and Hurricane.
- `node tools/balance/merc-targets.ts [--metric kills]` reads the columns against the targets (now all five types): a type's gain on a build is its better loadout's. The generated table is [merc-ladder-frostGrump.md](merc-ladder-frostGrump.md).

## His own blows: the first picks

The median build's boss damage, each type's best loadout:

| Stage | Rogue | Desert | Iron Wolf | Barbarian | Frost Grump |
|---|--:|--:|--:|--:|--:|
| Normal Act V | +33% | +24% | +23% | +15% | +7% |
| Nightmare | +40% | +24% | +16% | +30% | +4% |
| Hell | +48% | +15% | +32% | +37% | +3% |
| Terror 1 | +46% | +15% | +30% | +37% | +4% |
| Terror 4 | +45% | +15% | +30% | +37% | +3% |

He was nobody's best pick on bosses from Nightmare on. On kills (the median build +2% to +3%) he was level with them: the best pick for 9 builds at Normal and 2 to 6 later, mostly on Hurricane's storm.

His power knob, with Shock Wave and Feral Rage, and Hurricane and Cyclone Armor:

| FROST_GRUMP_POWER | Boss, Normal Act V | Boss, Hell / Terror 4 | Kills, best pick for (Normal / Hell / Terror 4) |
|---|--:|--:|--:|
| 8 | +5% | +3% / +3% | 9 / 4 / 2 |
| 24 | +16% | +7% / +6% | 14 / 9 / 9 |
| 40 | +27% | +11% / +11% | 17 / 11 / 9 |

His own blows grow on Normal but barely deep (the horde's life grows, his blow doesn't), while on kills he takes over. The owner chose between giving him a multiplier pick and leaving him a holiday brawler weak on bosses: "Add Heart of Wolverine".

## With Heart of Wolverine

The median build's boss damage, the Grump's best loadout beside the four (whose columns are the same run's):

| Stage | Rogue | Desert | Iron Wolf | Barbarian | Frost Grump | ×mean | Best for |
|---|--:|--:|--:|--:|--:|--:|--:|
| Normal Act V | +33% | +24% | +23% | +15% | +23% | 0.97 | 2 |
| Nightmare | +40% | +24% | +16% | +30% | +29% | 1.04 | 1 |
| Hell | +48% | +15% | +32% | +37% | +19% | 0.63 | 1 |
| Terror 1 | +46% | +15% | +30% | +37% | +14% | 0.48 | 1 |
| Terror 4 | +45% | +15% | +30% | +37% | +14% | 0.49 | 1 |

Each loadout's median, Hell to Terror 4: Arctic Blast +13% to +17%, Hurricane +14% to +16%, Shock Wave +12% to +13%, Maul +11% to +12%; at Normal and Nightmare +17% to +29%. His kills a second: the median build +2% to +5%, the best pick for 6 builds from Hell on (11 at Normal, Hurricane's storm, as before).

- **The Summon Necromancer** takes the most, +98% to +119% at every stage, and the Grump is his best pick: his skeletons' physical hits take the spirit's +damage% (`summonAuras.ts` `summonWolverine`), as D2's Wolverine Aura lifts allied monsters. Next, within the boss band: the Auradin +39% to +44%, the Trapsin and the Whirlwind Barbarian about +34% to +42%, Martial Arts +31%.
- **Spells take none,** as in D2: the casters (Blizzard, Lightning, Meteor, the Fire and Wind Druids, Bone) gain what his own blows give, a few percent.
- **Against the design's targets:** his median gain is the five's mean at Normal and Nightmare and half of it from Hell on, where the Desert Mercenary (bare, without Infinity) stands too; he's the best pick for 1 or 2 builds, under the 3 the design asks; his most is over +35% (the Summon Necromancer's), as the Iron Wolf's (+403% on the Zealot) and the Rogue's are since the roles at depth. WOLVERINE_SHARE stays 1, D2's whole skill, as the others' multiplier picks are: a share over D2's own would be ours, and the owner's direction (26 Nov) is D2's skills whole.

## Left as it is

- **His rows** (life, Defense, damage, resistances) stay the design's starting numbers: the arena reads damage, and his kills and his life (between the Desert Mercenary's and the Barbarian's) gave no reason to move them.
- **Deep in Terror** (Terror 300 and 700, `--merc-gear endgame`) wasn't played: the targets are set from Normal to Terror 4, and a hire that comes for Christmas is measured where most heroes play him.
