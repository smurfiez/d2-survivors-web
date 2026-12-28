# Casters' damage grows with their gear and skill levels, 28 Oct

HOR-4195, with the five damage bugs folded into it (HOR-4136, HOR-4151, HOR-4044, HOR-4138, HOR-2086) and HOR-3525's Phoenix Strike. The 20261027.1 leaderboard read (report, section 5) found that gear scales attackers far more than casters. An attacker's gear multiplies his blows: Enhanced Damage, Deadly Strike, Crushing Blow and procs, 24-31% of the offensive affixes the attackers wear at tier 20+. A caster's offense from gear is +skills and Faster Cast Rate. At tiers 6-15 the four weak classes kill 736-817 a minute against the Paladin's 911.

The owner, 28 Oct: legit buffs only (base damage, damage per skill level, cast rate), at every difficulty from Normal to Terror. No Terror-only multipliers, no tier-scaled hacks, nothing for the Paladin, the Barbarian or the Amazon. HOR-4165's Terror-only shares are superseded and won't merge. Survival is HOR-4164, cast rate past 200 HOR-4166. The bugs come first and the buffs are sized on top of them, with HOR-4161 (a crit doubles only physical damage, the same balance release) merged in locally.

## The bugs, first

- **HOR-4136, an evolution among a skill's synergy sources counted one level** (`skills.ts` `listSynergies`). Phoenix Strike gave Claws of Thunder and Blades of Ice 4% where D2's 20 points give 80% at the synergies' half, Maul gave Shock Wave 3% for D2's 50%, Poison Explosion gave Poison Nova 5% for 100%. The four classes' skills now count it as D2's 20 points, as the trees' tops with `d2Synergies` did. The Amazon's (Charged Strike, Lightning Fury, Freezing Arrow…) and the Barbarian's (Berserk and Concentrate from Battle Orders) have the same loss and keep it, by the owner's no-buff call; the Paladin's skills have none. Sources a skill keeps from its base aren't D2's synergies and stay a level each.
- **HOR-4151, Dragon Tail and Blade Shield read below their bases.** Dragon Tail's card counted its fire on the kicked monster only: 213 a second against Dragon Claw's 383 at +0, though it deals 4,131 to Dragon Claw's 383 in a pack. It now counts the fire's others around (HOR-1098). Blade Shield already read above Blade Fury (1,737 against 1,454) and deals 1.2-2 times it in the walking horde. The fix shows Dragon Flight, Dragon Tail's evolution, deals a thirteenth of it in a pack: HOR-4210, pinned in `tests/evolutionGrowth.test.ts`'s OPEN.
- **HOR-4044, Death Sentry's corpse blast ignored gear's +skills.** Its flat part is now priced at the cast with the cast's synergies and +skills, as the bolts are; its share of the corpse's life takes neither. With a near-lifeless corpse, +6 grows the blasts ×3.46, as much as the bolts (×1 before).
- **HOR-4138, the Assassin's claws and kicks passed over physical immunes** though the release a blow lets go on them is fire, lightning or cold. A charge-up now aims at what its own release hurts, a finisher at what any charge she holds hurts. Tiger Strike's and Cobra Strike's releases are blows and still pass one by.
- **HOR-2086, Meteor fell on random monsters.** Its three now fall on the thickest pack in reach, then the thickest past that crash (`sorceress.ts` `meteorMarks`, as Fire Wall's `fireWallSpot`), the rest on other monsters if there are fewer packs.

## The choice

- **D2's rule.** A caster's damage grows with her skill's own level (hard points and +skills, skills.txt's five rises) and her synergies' hard points. Her gear carries +skills, -% resistance and a few "+% to <element> Skill Damage". Its tops (Frozen Orb, Bone Spirit, Blizzard, Chain Lightning) are fed by synergies from the skills below them, and Frozen Orb recharges in 25 frames where Blizzard takes 45.
- **The genre.** Auto-cast fires every skill a hero holds, so a build is a lean, and a class's damage is the sum of its skills. The main skills here scale with the monsters' life (Static Field's share of it, Corpse Explosion's corpse, Crushing Blow on Shock Wave and Phoenix Strike) or with the weapon. The spells hit flat and grow only with +skills.
- **The choice.** Two levers, each a D2 mechanism made worth more, for the four classes alone:
  1. **+skills worth more to their spells.** A gear level of +skills is 4 of D2's levels on the skill's own skills.txt curve for the Sorceress's, the Necromancer's, the Druid's and the Assassin's spells, traps and summons (`d2Damage.ts` `CASTER_GEAR_D2_LEVELS`), where it's 2.5 for the Paladin's and the Barbarian's (`GEAR_D2_LEVELS`, HOR-3526). It goes by the caster's class, so an item's Fist of the Heavens, Blessed Hammer or War Cry grows as before.
  2. **The skills that fell behind their class's main skill**, each by D2 where D2 has a rule, else by a pace past D2's like the traps' (HOR-2964), for the four classes alone (`casterPace`: Thunderstroke's Lightning for an Amazon deals as before):
     - **Frozen Orb:** D2's own recharge, 25 frames (1 s), and its synergy from Ice Bolt in D2's points (`d2Synergies`), as Blizzard's and Chain Lightning's are.
     - **Bone Spear and Bone Spirit:** their synergies in D2's points (Bone Spear gave Bone Spirit 3% where D2's 20 points give 60% at the synergies' half).
     - **Lightning** ×1.25 (`LIGHTNING_PACE`), and **Chain Lightning**, a Lightning bolt a hit as in D2, ×1.2 on top (`CHAIN_PACE`, ×1.5 in all).
     - **Fury** ×1.5 (`FURY_PACE`). D2's Fury has no synergies, and its +skills already grow it faster than D2's do.
     - **Blade Fury and Blade Shield** ×1.5 (`BLADE_PACE`), the evolution with its base, so it never deals less (HOR-391). They make up HOR-4161's cut too: the Blade Fury archetype's kills fell 15% with it.
     - **Phoenix Strike** ×1.5 (`PHOENIX_PACE`, HOR-3525), its claw blow and its meteor, lightning and ice, below.
     - **Blizzard and Hurricane:** the gear lever alone, which grows them ×1.43-1.48 at +12, the most of any. A first sizing gave Death Sentry's shots ×1.15 so the Lightning Sentry it evolves from couldn't outgrow it by +6 (HOR-391); with HOR-4044 its blast grows too, and the pace is gone.
     - **The traps:** D2's shots and flames from her other traps' hard points, and ×1.5 on every trap's hit (`TRAP_BOOST`), below.
- **Not taken.** A Terror-only share (the owner's no). The synergies at D2's full rate (`SYNERGY_SCALE`) for the four classes: it would raise Phoenix Strike and Shock Wave as much as the skills behind them.

Gear's growth at +12, before → after (`softScale`): Lightning ×4.7 → ×7.0, Blizzard ×4.1 → ×6.1, Meteor ×3.8 → ×5.5, Poison Nova ×4.4 → ×6.5, the sentries ×4.1 → ×6.1, Armageddon ×3.7 → ×5.4, Hurricane ×3.1 → ×4.5, Frozen Orb, Chain Lightning, Bone Spear, Bone Spirit and Blade Fury ×2.8 → ×3.55-3.75. Fury, Phoenix Strike, Shock Wave, Static Field and Corpse Explosion are unchanged: no D2 columns.

## Phoenix Strike (HOR-3525)

HOR-3525's record (`docs/balance/2026-10-28-clear-times.md` on its branch) found her Terror clears are her kill rate: 885 a minute at tiers 11-25 against the 1,100 the class shares were sized to, (1,100 / 885)² ≈ ×1.55 at the square-root rule. Phoenix Strike carries 519 of her 568 runs at tiers 26-80. The owner asked for about half again its damage at every difficulty, as a base change, sized after the fixes and with HOR-4161 in, trimmed if they close part of the gap.

- The fixes lift her Phoenix Strike build ×1.14-1.15 in the arena's kills from Hell to tier 50 (Claws of Thunder's and Blades of Ice's 80% from it, the physical immunes she now strikes). HOR-4161 takes the crit doubling off her charges' elements, which takes back most of that against the 885 the target was read on, so the pace isn't trimmed. At ×1.3 her build killed ×1.17-1.24 against before, at ×1.5 ×1.19-1.31; the arena's martial build lands its melee less than a player's does.
- **The gate:** on the archetype ladder at Hell and Terror 4 her Martial Arts archetype must not pass the stage's three best. It stays 19th of 22 by kills, at 0.58-0.59 of the median and well under the three best (Blizzard, Poison, Meteor).

## The traps, checked against D2 1.14d (the owner, 28 Oct)

HOR-4161 cut the Trapsin's kills 9% and left her under half the ladder guard's three best. The owner asked for her traps to come back into the band through base or per-level damage, D2's gaps first. Checked against skills.txt and D2 1.14d's code (the sentry AI and the trap skills, read in the owner's reference folder):

- **Damage per level and its brackets, +skills on D2's curve:** every trap's columns are in `D2_DAMAGE_COLUMNS`, priced off Fire Blast at D2's ratio (HOR-204, HOR-209). No gap.
- **Synergies:** each trap's EDmgSymPerCalc sources are its own, at the synergies' half, the trees' tops in D2's points (Lightning Sentry, Death Sentry, Wake of Fire, Wake of Inferno) and the evolutions among the bases' sources at 20 (HOR-4136). A skill's own evolutions stay out, as for every skill here. No gap.
- **How many stand and how fast they fire:** five of a kind (skills.txt petmax), every 30 frames (17 for Wake of Fire, 29 for Wake of Inferno), as before. No gap.
- **Shots a trap: the gap.** D2 gives a sentry its owner's hard points in the skills its row lists (sumskill2-5), and its shots are its skill's calc4, counted down by the sentry's AI. Death Sentry shoots 5 and 1 more a 3 of Fire Blast's points ('mon death sentry'); Charged Bolt Sentry 5 bursts and 1 more a 4 of Lightning Sentry's, each of 5 bolts and 1 more a 3 of Shock Web's ('BoltSentry'); Wake of Inferno's stream lasts 15 frames and 1 more a point of Wake of Fire, each flame flying 20 and 1 more ('mon inferno sentry' calc2, calc1). Here they were the counts at none. With the sources maxed or evolved on: Death Sentry 11 shots, Charged Bolt Sentry 10 bursts of 11 bolts, Wake of Inferno 11 flames a shot flying twice as far (`assassin.ts` `deathSentryShots`, `boltSentryShots`, `boltSentryBolts`, `infernoFlames`, `infernoLife`).

With the shots in, the Trapsin's kills rose 5-11% and her boss damage 24%, but the guard's cut (Terror 1, 8 s an act, where few traps outlive their fifth shot) still read 0.48 of the top 3's. So every trap's hit, Fire Blast's and Shock Web's too, deals ×1.2 past its D2 ratio (`TRAP_BOOST`, the evolutions' ×1.5 `TRAP_PACE` on top), for the four classes alone. At ×1.2 the cut read 0.53, at ×1.3 0.55.

The archetype ladder with HOR-4161 in, the Trapsin before → after both: kills ×1.19, ×1.14, ×1.12 and ×1.09 in Nightmare, Hell, Terror 1 and Terror 4, boss damage ×1.48; against the top 3's kills 0.45-0.53 → 0.53-0.60; 10th to 14th of 22, never among the three best. The Blade Fury Assassin, who holds traps, moved within 4%; every Paladin, Barbarian and Amazon archetype not at all. On this branch alone the guard's `trapsin:top` leaves OPEN.

**Re-sized on the merged batch** (batch/next f24848e0: this branch with HOR-4164, HOR-4166, HOR-4161, HOR-4173, HOR-3581 and HOR-3525). The casters' cast rate past 200 (HOR-4166) lifted the Sorceress's builds at the top of the guard's cut again (Meteor 54.5 kills a second, Blizzard 50.1, Lightning 43.6), and the Trapsin read 0.45 of them at ×1.2. The cut by `TRAP_BOOST`: ×1.4 0.51, ×1.5 0.52, ×1.6 0.55, ×1.8 0.56. At ×1.5, on the archetype ladder against ×1.2: her kills ×1.11, ×1.04, ×1.14 and ×1.08 in Nightmare, Hell, Terror 1 and Terror 4, boss damage ×1.24; 0.52-0.57 of the top 3's kills; 7th to 14th of 22 by kills and 16th-17th by boss damage, never among the three best. Only the Blade Fury Assassin, who holds traps, moved besides her; the Paladin, Barbarian and Amazon archetypes not at all. `trapsin:top` leaves OPEN.

## The harness

Seeded, in Node, on the owner's Mac, 28 Oct. "Before" is 4c54207e (HOR-4164's branch, this branch's base); "after" is this branch. Both are played with HOR-4161 (4e77dacf) merged in locally and not committed, from their own worktrees, so both carry it and main's commits up to 125e82f8.

- **The second builds** (`tools/balance/second-builds.ts`, from HOR-4165's arena): each class's main build and its leans as the live boards hold them, at the ladder's Nightmare and Hell and at tiers 10, 25 and 50 as tier runs (the class's Terror share in, the horde's life by `tierLifeScale`, Terror 1's hero and gear). Blizzard, Frozen Orb, Bone Spear and the traps are too rare on the boards to read, so they hold their own tree first.
- **The archetype ladder** and **the skill ladder** (`npm run balance:ladder`, `-- skills`): the archetypes' standing against the stage's median, and each skill alone.

### The main builds' kills a minute, and against the Paladin's

| Main build | Nightmare | Hell | Tier 10 | Tier 25 | Tier 50 |
|---|---|---|---|---|---|
| Static Field | 4,591 → 5,831 (1.84 → 2.34) | 2,130 → 2,772 (0.93 → 1.21) | 2,499 → 3,284 (1.06 → 1.40) | 1,659 → 2,128 (0.81 → 1.04) | 1,141 → 1,412 (0.67 → 0.83) |
| Corpse Explosion | 2,302 → 2,394 (0.92 → 0.96) | 1,976 → 2,182 (0.86 → 0.95) | 2,818 → 3,017 (1.20 → 1.28) | 2,565 → 2,699 (1.25 → 1.32) | 2,462 → 2,548 (1.45 → 1.50) |
| Shock Wave | 3,730 → 3,903 (1.50 → 1.57) | 2,809 → 3,242 (1.23 → 1.42) | 3,080 → 3,416 (1.31 → 1.45) | 1,909 → 2,442 (0.93 → 1.19) | 1,036 → 1,408 (0.61 → 0.83) |
| Phoenix Strike | 2,619 → 3,194 (1.05 → 1.28) | 1,711 → 2,036 (0.75 → 0.89) | 1,968 → 2,344 (0.84 → 1.00) | 1,300 → 1,615 (0.63 → 0.79) | 760 → 998 (0.45 → 0.59) |
| Fanatic Zeal | 2,494 → 2,494 | 2,290 → 2,290 | 2,353 → 2,353 | 2,051 → 2,051 | 1,702 → 1,702 |
| Whirling Axes | 2,462 → 2,462 | 1,240 → 1,240 | 1,457 → 1,457 | 877 → 877 | 453 → 453 |
| Lightning Fury | 3,043 → 3,043 | 1,154 → 1,154 | 784 → 784 | 466 → 466 | 269 → 269 |

### Each lean's kills against its class's main build

| Build | Nightmare | Hell | Tier 10 | Tier 25 | Tier 50 |
|---|---|---|---|---|---|
| Meteor | 0.98 → 1.02 | 1.00 → 1.02 | 1.00 → 1.03 | 0.97 → 0.98 | 0.91 → 0.94 |
| Chain Lightning | 0.76 → 0.81 | 0.80 → 0.82 | 0.79 → 0.82 | 0.74 → 0.77 | 0.58 → 0.68 |
| Lightning | 0.75 → 0.79 | 0.84 → 0.85 | 0.84 → 0.83 | 0.82 → 0.83 | 0.71 → 0.82 |
| Blizzard | 0.91 → 0.93 | 1.03 → 1.03 | 1.02 → 1.04 | 0.98 → 1.00 | 0.91 → 0.94 |
| Frozen Orb | 0.86 → 0.91 | 0.96 → 1.00 | 0.95 → 1.02 | 0.91 → 0.95 | 0.81 → 0.88 |
| Bone Spirit | 0.42 → 0.67 | 0.30 → 0.46 | 0.48 → 0.62 | 0.18 → 0.40 | 0.08 → 0.13 |
| Bone Spear | 0.99 → 1.12 | 1.05 → 0.99 | 1.02 → 1.00 | 1.04 → 1.02 | 1.03 → 1.01 |
| Fury | 0.47 → 0.52 | 0.43 → 0.44 | 0.41 → 0.44 | 0.44 → 0.45 | 0.62 → 0.49 |
| Hurricane | 0.49 → 0.55 | 0.54 → 0.53 | 0.53 → 0.53 | 0.65 → 0.61 | 0.73 → 0.70 |
| Armageddon | 0.33 → 0.40 | 0.47 → 0.43 | 0.45 → 0.45 | 0.48 → 0.50 | 0.57 → 0.57 |
| Blade Fury | 0.61 → 0.57 | 0.60 → 0.63 | 0.66 → 0.69 | 0.71 → 0.72 | 0.73 → 0.77 |
| Blades of Ice | 0.70 → 0.64 | 0.51 → 0.51 | 0.56 → 0.54 | 0.50 → 0.52 | 0.40 → 0.44 |
| Traps | 0.47 → 0.48 | 0.25 → 0.26 | 0.28 → 0.32 | 0.23 → 0.23 | 0.15 → 0.17 |

No build of any class kills fewer a minute than before at any place.

### Each skill alone (the skill ladder)

| Skill | Hell: horde × median | Hell: boss | Terror 4: horde × median | Terror 4: boss |
|---|---|---|---|---|
| Lightning | 1.34 → 1.72 | 21.9k → 41.4k | 1.54 → 1.88 | 34.1k → 65.2k |
| Chain Lightning | 0.79 → 1.05 | 14.8k → 28.3k | 0.83 → 1.02 | 21.8k → 42.4k |
| Blizzard | 2.97 → 2.67 | 53.2k → 79.5k | 2.70 → 2.21 | 67.8k → 102.1k |
| Frozen Orb | 0.32 → 0.52 | 28.2k → 75.6k | 0.30 → 0.51 | 35.3k → 95.7k |
| Meteor | 5.63 → 7.57 | 57.4k → 83.9k | 6.21 → 7.99 | 76.4k → 112.7k |
| Bone Spear | 1.39 → 2.01 | 14.5k → 24.4k | 1.52 → 2.19 | 18.6k → 31.6k |
| Bone Spirit | 1.00 → 1.75 | 80.6k → 172.5k | 1.03 → 1.96 | 101.3k → 218.7k |
| Poison Nova | 1.58 → 2.90 | 3.8k → 9.4k | 1.63 → 2.81 | 4.7k → 11.8k |
| Shock Wave | 11.59 → 11.83 | 261.3k → 283.5k | 12.01 → 12.21 | 381.8k → 406.2k |
| Fury | 4.85 → 5.75 | 83.0k → 124.4k | 5.19 → 5.99 | 108.8k → 163.0k |
| Hurricane | 2.72 → 3.00 | 8.9k → 11.8k | 2.06 → 2.58 | 9.7k → 13.1k |
| Phoenix Strike | 2.01 → 2.34 | 4.7k → 7.0k | 1.72 → 1.87 | 5.3k → 7.9k |
| Blade Fury | 0.58 → 0.86 | 16.9k → 32.6k | 0.59 → 0.87 | 21.5k → 42.2k |
| Blade Shield | 1.42 → 1.99 | 9.8k → 18.8k | 1.49 → 2.19 | 12.5k → 24.4k |
| Lightning Sentry | 1.73 → 1.84 | 8.9k → 13.1k | 1.42 → 1.66 | 10.5k → 15.7k |
| Death Sentry | 1.46 → 1.56 | 8.0k → 11.9k | 1.44 → 1.53 | 9.5k → 14.2k |
| Blessed Hammer, Fist of the Heavens, Lightning Fury | unchanged; their × median falls as the median rises | | | |

Alone, each skill holds no synergy source, so Shock Wave's Maul and Claws of Thunder's Phoenix Strike don't show here; Meteor's rise in the horde is HOR-2086's aim.

### The archetype ladder

Kills and boss damage after over before, Hell and Terror 4: Meteor 1.30-1.36 and 1.56-1.59, Blizzard 1.31-1.33 and 1.61-1.68, Lightning 1.28-1.30 and 1.83-1.86, the Bone, Poison and Summoner Necromancers 1.03-1.09 and 1.20-1.68, the Wind and Fire Druids 1.34-1.41 and 1.30-1.36 (Shock Wave's synergy from Maul among them), the Fury Druid 1.04-1.08 and 1.40, the Druid Summoner 1.08-1.12 and 1.29-1.31, the Trapsin 1.27-1.31 and 2.04-2.07, the Blade Fury Assassin 1.38-1.47 and 1.84-1.86, the Martial Arts Assassin 1.31-1.35 and 1.31-1.32. Every Paladin, Barbarian and Amazon archetype: bit for bit the same at every stage.

The band, 0.5-2× the stage's median kills and boss damage: Meteor's kills 1.27 → 1.48 in Hell, 1.43 → 1.75 at Terror 4. In **Nightmare** the Sorceress's three builds go past it: Meteor 1.88 → 2.28, Blizzard 1.75 → 2.11, Lightning 1.69 → 2.01 (Normal Act V's were past it before: Meteor 2.44, Lightning 4.48). Measured on that stage alone, with only the gear lever at 3 of D2's levels Meteor still read 2.05: it holds Chain Lightning and Lightning, and any Sorceress buff that matters takes Nightmare over 2×. Kept, as Nightmare is where she was strongest already, and Hell, the wall, and the tiers stay inside. The Blade Fury Assassin's kills stay under the band (0.30-0.35 → 0.40-0.44 in Hell and Terror), as before HOR-4161.

## What it says

- **The class buff acts at every stage.** Against the Paladin's main build from Hell to tier 50: the Sorceress 0.67-1.06 → 0.83-1.40, the Druid 0.61-1.31 → 0.83-1.45, the Necromancer 0.86-1.45 → 0.95-1.50, the Assassin 0.45-0.84 → 0.59-1.00. The Paladin, the Barbarian and the Amazon don't move.
- **The arena doesn't reproduce the live leans' gaps** (as HOR-4165 found): its hero stands still while the horde walks in, so her melee and moving skills land less (Fury deals about a tenth of its own lean's damage there, a third on the boards), and its Bone Spirit lean holds no Corpse Explosion, the class's Terror share is in, and Corpse Explosion carries every Necromancer build that holds it. The leans' ratios move little in it because each main build casts the same skills.
- **On the live boards' leans** (tiers 11-25, each build's damage by skill from HOR-4165's record, a hero at +12, damage linear in each skill, kills as its square root), the projection of HOR-4195's levers alone: the main builds' damage ×1.42 (Sorceress), ×1.24 (Necromancer and Druid), kills about 917 → 1,090, 892 → 990 and 936 → 1,040 against the Paladin's 1,185. The leans' damage over the tier's life against their main build: Meteor 0.85 → 0.92, Chain Lightning 0.76 → 0.84, Lightning 0.78 → 0.86, Bone Spirit 0.68 → 0.90, Fury 0.76 → 0.85, Blade Fury 0.76 → 0.97. HOR-4136's synergies and Phoenix Strike's pace come on top for the Druid's and the Assassin's.
- **Frozen Orb and Blizzard on a boss.** Bare, with no +skills, the orb at D2's recharge outdeals Blizzard on a lone boss (HOR-1095 kept it at Blizzard's recharge for that). With +6 or +12 and Ice Bolt beside each, Blizzard grows faster and leads (3,650 to 3,408 at +6 in the skills audit's arena), and on the ladder's boss the orb deals 0.94-0.97 of Blizzard. `tests/skillsAudit.test.ts` now checks it there.
- **The ladder guard's cut** (`tests/ladder.test.ts`, Terror 1, this branch without HOR-4161): see the OPEN list's HOR-4195 note.

## Meteor in Nightmare

With everything in and HOR-4161 too, the Sorceress's Nightmare ladder builds sit at Meteor 2.17, Blizzard 2.01 and Lightning 1.92 times the median kills (Meteor 1.87 before any of this). Measured on that stage, none committed, Meteor / Blizzard / Lightning:

| Option | Nightmare kills × median |
|---|---|
| As it is | 2.17 / 2.01 / 1.92 |
| +skills worth 3 of D2's levels, not 4 | 2.02 / 1.84 / 1.79 |
| No Lightning or Chain Lightning pace | 2.02 / 2.01 / 1.83 |
| Meteor back to random marks (HOR-2086) | 2.12 / 1.97 / 1.92 |
| 3 levels and no Lightning pace | 1.90 / 1.84 / 1.69 |

Only the last brings all three inside, and the 3 levels also cut the Druid's and the Trapsin's Nightmare kills 4-9%. Left to the owner.

## After the release

Re-pull the boards at the next balance release's tiers 6-25: each class's kills a minute against the Paladin's, each lean's damage over life against its main build, and the Assassin's clear times against HOR-3525's. If Fury's or Chain Lightning's leans are still under 0.85 of their main build's damage, raise their pace; if the Sorceress's Nightmare clear shows on the boards as too easy, the lever is her Nightmare, not her Hell. Dragon Flight (HOR-4210) next.
