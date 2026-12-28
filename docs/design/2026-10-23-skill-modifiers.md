# Skill modifiers: three options for every skill

2026-10-23, on batch/next `8234b6af`. HOR-2581. A design, approved in its system by the user on 23 Oct; the options
below are first drafts, to be reviewed by the user and then measured.

## The system, as the user agreed it

- **Every active skill has three built-in options** (two where a skill is hard to adapt). Base and evolved skills
  alike. An endgame hero's build is complete (10 skills, 10 passives, maxed and evolved), so the evolved skills matter
  most.
- **Points.** A hero holds up to 10. One point turns on one option of one skill, and a skill takes at most one.
- **Free to move.** A point is taken back and put elsewhere at any time, from the skill window (T), which gets a box
  for them.
- **That skill alone.** Split on Fire Ball never touches another projectile.
- **Every run.** A point on Fire Ball applies whenever a run has Fire Ball, a fresh run too.
- **Kept through Akara's start over** (the user, 23 Oct): her restart to level 1 keeps the class's points and the
  options they're on (`meta.ts restartHero` never touches `Save.skillMods`); only Options' START OVER, which wipes the
  save, takes them.
- **The points come from a rare book** (working name), like the quest Book of Skill but tinted, with its own colour
  on the floor, its own drop sound and an automap mark. Right-click it for a point. It drops from Normal on, mostly
  from elites and bosses, by Magic Find with D2's diminishing returns for uniques, a little easier than a Stone of
  Jordan, with gradual bad-luck protection and never two in a run. It's an item: it can be stashed and handed to
  another hero. Each hero uses at most 10.

## The rules every option follows

1. **No pure upgrades.** Points move freely, so the best option is always taken. An option that only adds something
   (area, pierce, more projectiles or summons) pays for it, and the cost is written on it.
2. **Opposed leans.** Most skills get one option that leans `horde` (packs), one that leans `boss` (a single target)
   and one `even`.
3. **Identity changes** (half the damage as another element, a nova on landing) cost little or nothing: they add no
   raw damage.
4. **Within about ±10%** of the skill without one in a mixed fight, except where an option is designed to lean, and
   then it wins its own case clearly without losing the other badly.
5. **Curated.** A skill never gets what it already does: Ice Bolt, Inferno, Bone Spear, Lightning Bolt and the
   Amazon's arrows (her Pierce passive) get no Pierce.
6. **Rejected:** +% resistance penetration, plain +X% damage.

## What the drafts found

- **Element conversion is everywhere**, and it's the most useful option in the game: Hell's and Terror's immunities
  are the wall most builds hit. It's one engine piece (`combat.ts hitShare`), and its pick rate wants watching: the
  Barbarian's drafts expect it to be near automatic for physical builds, and the Sorceress's that Hellfrost removes
  the cold build's reason to take a second tree.
- **A lone boss already takes every shot of a volley** (`kit.ts volley`). So "fewer, stronger" is no boss option for
  Strafe, Multiple Shot or Fire Bolt: the boss options change who is targeted (the toughest), ramp on one target, or
  stop a spread. Where a skill doesn't volley (Meteor's random targets, Chain Lightning's chain on a lone monster), a
  boss option fixes a real weakness and gains far more than 10%: Comet and Tether need their cost kept or the base
  fixed first.
- **A point on a base skill that evolves** stays on that skill: the evolution has options of its own. It waits for the
  base to come back (a fresh run, or the base learned again beside its evolution), and moving it is free, so nothing is
  lost (built so in phase 3, HOR-2581).
- **Shared engine pieces** (each used by several classes), in the order to build them:
  1. Half the damage as another element: `combat.ts hitShare` (built, `skillMods.ts convert`).
  2. Child projectiles from a hit (Split, Ricochet, Fork): `effects.ts shoot` and `strikes.ts fire` (built). The pieces
     fly on in the shot's place: a piercing shot doesn't split again at each monster it passes.
  3. Area and ground scale (Wider, Focused, Lingering): rings, fires, `damageArea`, `strikeArea` (built).
  4. A projectile that returns to the hero (Return): an `onFly` turn at half its life that clears its hits.
  5. Ground that follows a unit or moves (Mantle, Rolling Wall, Shroud, Brazier, Creeping): `effects.ts spawnZone`'s
     `ZoneGround`, a zone that follows a unit or drifts, and touches each monster that walks in (built).
  6. A pull toward a point (Vortex, Gather, Lure): `combat.ts pull` (built).
  7. Curses: contagion on death, a cursed patch of ground, centred on the hero, a stacking "takes +X%" mark.
  8. Summons and traps: count and strength (Legion, Champion), a death hook (Martyr, Overload), a target picker
     (Stalker, Huntress), more than one ally slot (Valkyrie).
  9. The hero struck (Reactive, Spikes, Horror, Siphon, Bloodbond): `Player.onStruck`, hooks `combat.ts takeHit`
     calls with the monster that struck (`deathCause.ts striker`) (built).
  10. A ramp on one target (Kindle, Overcharge, Fixation, Crush, Crack).
  11. Per-frame stat changes for auras and buffs that vary with the fight (Crowd, Last Stand, Momentum, Bloodrush):
      `apply()` runs only on a level-up, so `upkeep` adds and removes a delta each frame, as `holyShield()` already
      does.
  12. A multiplier by the target's rank (Duel, Executioner, Hunter's Heart).
  13. A kill near the hero (Pyre, Bloodrush, Ascension), from Redemption's scan.
  14. Lifts onto summons and the mercenary (Rally, Benediction, Heartwood).
- **Too costly for one option each, to replace in review:** Mind Blast's Dominate (monsters that fight for her), Cobra
  Strike's Scales (a barrier), Jab's Lunge (a hero dash), Dragon Claw's Rend and Fire Arrow's Ignite (new damage over
  time). Each needs a system of its own.

## How it's measured

`npm run balance:ladder -- mods` (tools/balance/ladder.ts `modLadder`) plays every skill that has options alone, as
the skills ladder does (the 60-monster horde and the act boss, in the ladder's arena), once without a modifier and once
with each option, and reports each option as a multiple of the skill without one: its horde damage, its boss damage,
and their geometric mean. The verdict:

- `even`: the mean within 0.9-1.1×, neither side below 0.75×.
- `horde`: horde at least 1.1×, boss at least 0.6×, the mean within 0.85-1.15×.
- `boss`: boss at least 1.1×, horde at least 0.6×, the mean within 0.85-1.15×.
- An option that measures exactly 1.00× on both is flagged: its hook isn't reached.
- Half the damage as another element is judged on the boss alone (within 0.9-1.1×, the horde above 0.75×): the horde
  gains where it has the skill's element's immunes, which is what the option is for.
- What freezes the horde can't be measured there: the arena's frozen horde reads as no damage (Ice Blast's horde reads
  0 in the skill ladder too). Those options are judged on the boss, and by play.

- The boss stands 20 times the arena's boss's life and the hero wears no Crushing Blow (built with the Druid, 23 Oct):
  a skill that felled him read every gain on him as none (his life a second), and gear's Crushing Blow, a share of his
  life a proc, came to most of a physical skill's damage on him, which no option of the skill moves. The four classes
  built before were measured again under it.

Utility skills (armors, warcries, Teleport, curses that deal nothing) are judged by play, not by this table.

### Tried in the game (23 Oct)

The options the arena can't measure (▷, ∅) were played in the dev build: each class's level-99 Terror hero in tier 1,
the option off and on in turn with the skill alone, its damage, hits, kills and damage taken read off the probe
(several pairs each, as a Terror pack moves the numbers a lot). What it found and what changed:

- **The Valkyrie's options didn't follow a change in the skill window.** She comes out once a run, so Shieldmaidens or
  Huntress turned on mid-run waited for the next run. Now a changed option sends her (or the three) back for new ones.
- **Werebear's Thick Hide took no damage off in Terror.** It raised the bear's guard (physical Damage Reduced) from 25
  to 40 points, which elemental blows never meet. Now it is 40% off all he takes while a bear, on top of the guard.
- **Frost Nova's Deep Freeze** froze 0.6s, a quarter of that on Hell and Terror as every freeze, where the chill it
  replaced held a pack 1s: she took twice the damage. Now it freezes as long as it would chill, at -10% radius.
- **Ice Blast's Ricochet** read ∅ in the arena (no pack to bounce through) but 3 times the hits and twice the damage in a
  pack. Now each bounce is half the last and the bolt -35%: about 1.1× in a pack.
- **Shiver Armor's Reactive** dealt 6.7 times plain Shiver Armor in a pack (its whole blow back to all round her every
  1.5s). Now the nova is a fifth of the blow back: about 1.0×.
- **Blaze's Mantle** dealt 13-17% of the trail's damage walking or circling at -75%. Now it has no cut: about 1×.
- **Holy Shield's Retribution** dealt 10 times Holy Shield's own damage; now the nova is 7% of the smite. **Exile's
  Retribution** dealt 2.2 times plain Exile and was counted as Holy Shield's; now it is Exile's, at 45% of the blast.

Played and as described: Frost Maiden (half cold, chills), Shieldmaidens (three), Frost Barrage (about 1.35×), the
armors' Duel, Berserk's Blood Rage, Sunburst, Long Day and Stillness, Poison Explosion's three, Holy Shield's Ward. Not
reached in these runs, so judged by their code: the Shadows' Martyr (they didn't fall), Death Sentry's Chain Blast (few
corpses near the traps), Revive's options and Bloodbond (a Terror pack kills the golem that takes half her damage).

---

## Sorceress

Built first (phase 5, `skillModTable.ts`, `classes/sorceress.ts`). Changes from the drafts below, made while building:

- **Nova and Frost Nova lose Wider and Focused.** Nova reaches 245 at its maximum, Frost Nova 214: most of the screen
  already, and the arena's horde stands inside either. A wider ring catches no one more, a narrower one loses no one
  (Hell's first measurement: Wider 0.60× on both sides, Focused 1.56× on the horde). A nova hits all round her, the
  boss with the rest, so it has no horde or boss lean to give: both take even options. Nova: Echo, Cold Snap (half
  cold) and Pulse (1.7 times as often, 55% each). Frost Nova: Echo, Deep Freeze and Pulse.
- **Half the damage as another element keeps her own element's cut** (`combat.ts` `convertedShare`): the converted
  half is lowered by her mastery and gear of the skill's element, where it lost both and cost about 40% on a boss.
- **The last ones came with their engine pieces** (moving ground, the pull, the hero struck): Blaze's Mantle,
  Blizzard's Vortex, Static Field's Static Ground, Teleport's Ride the Bolt and the three armors' options. Every
  Sorceress skill has its three.
- **Fire Wall's Rolling Wall became Crossfire**: a second wall across the first, each half. A wall that walks away
  from her leaves the boss it was laid on (0.33× on the boss) and the pack, which follows her, not the wall (under 1×
  on the horde). Crossfire is even: 1.00× and 1.06×.
- **Hydra's Frost Hydra became Tri Hydra** (the user, 23 Oct): its three heads spit fire, cold and lightning in turn.
  Her fire mastery and gear's fire pierce don't reach the cold and lightning heads (0.6 of a fire head, 0.74× in all),
  so those spit 65% harder: 1.00× and 0.98× in Hell, 0.99× and 0.96× in Terror 1.
- **Judged by play** (▷ in the ladder, `ModOption.byPlay`): Blaze's Mantle, -75% a tick, and the armors' options. The
  arena's hero never moves, so the plain Blaze trail is one spot there and Mantle's ring reads 1.7-2.2×; and nothing
  strikes her there, so an armor's option never fires.
- **Measured and tuned** in Hell and Terror 1 (`docs/balance/mod-ladder.md`): every built option keeps to its lean
  in both, but Blaze's Wider at Terror 1 (1.18× where the band ends at 1.15×: a horde-only skill whose worth swings
  with the roster's density). What tuning changed from the drafts:
  - Spark Nova and Frozen Orb's Anchor are gone: a spark nova lost the boss (0.25×), and a stopped orb sprays all
    round as a moving one does, so it pays a boss nothing. Charged Bolt and Frozen Orb take a Split each (their sparks
    and shards split on a hit) for the horde; Frozen Orb's Return leans boss, as it measured.
  - Wider areas don't pay in a packed horde: Glacial Spike's Avalanche throws ice shards from its burst's edge
    instead, and Fire Ball's Cluster throws its bomblets at the monsters round the burst, never back on the one it
    struck. Inferno's Fan is an even option: its flames already pass through everything.
  - Ice Bolt's Shatter sheds shards from everything it hits: Hell's monsters rarely die to one bolt.
  - The boss options that fixed a weakness of the skill (Meteor's Comet, Chain Lightning's Tether, Blizzard's
    Hailstorm at 4.7×) keep a cost that brings them back to about 1.2-1.7× on a boss.

### Fire Bolt (base, projectile, evolves into Fire Ball)
Already: 1-4 bolts (one per nearest monster, all on one if alone), no pierce (sorceress.ts:686-689).
- **Split**: the bolt deals 30% less, and on hit it splits into 3 bolts at 40% each. `horde`
- **Frostfire**: half its damage is cold and chills. `even`
- **Heavy**: its bolts fuse into one slow bolt (0.6× speed) that deals their total +15% and bursts in a 35 radius for 30% around. `boss`

### Ice Bolt (base, projectile, evolves into Frozen Orb)
Already: 1-3 bolts, pierce 1-3, chill (sorceress.ts:716-722).
- **Return**: flies out and comes back to her, hitting on both passes with no pierce limit, each hit 45%. `horde`
- **Frost Lance**: no pierce, freezes 0.6 s instead of chilling, +35% damage. `boss`
- **Shatter**: the bolt deals 15% less, and a monster it kills bursts into 4 shards at 35%. `horde`

### Charged Bolt (base, projectile, evolves into Chain Lightning)
Already: 3-24 sparks in a wandering fan (sorceress.ts:746-753).
- **Lance**: the sparks fly straight in a tight line and don't wander, -25% each. `boss`
- **Spark Nova**: the sparks burst out all round her instead of in a fan at the target. `horde`
- **Orbit**: the sparks circle her (radius 70) for 1.5 s, then drift off, -20% each. `even`

### Nova (base, area, evolves into Thunder Storm)
Already: one ring out to novaRadius (sorceress.ts:773).
- **Wider**: +70% radius, -40% damage. `horde`
- **Focused**: -45% radius, +60% damage. `boss`
- **Echo**: a second ring 0.8 s later at 60%; cooldown 1.5×. `even`

### Blaze (base, ground trail, evolves into Fire Wall)
Already: fires of radius 18 lasting 2 s where she moves (sorceress.ts:793-799).
- **Wider**: flames of radius 30, -40% per tick. `horde`
- **Frost Trail**: half its damage is cold, and the trail chills whatever chases her. `even`
- **Mantle**: no trail; one ring of fire (radius 45) rides on her for the duration, +30% per tick. `boss`

### Static Field (no evolution, % of life)
Already: takes a share of life within a radius, a third of that for elites (sorceress.ts:815-823).
- **Wider**: +60% radius, 2/3 of the share. `horde`
- **Bane**: elites and bosses lose 2/3 of the share instead of 1/3, normal monsters half. `boss`
- **Static Ground**: the field stays 3 s and zaps each monster that walks in once; cooldown 1.5×. `even`

### Inferno (no evolution, jet)
Already: 6 flames that pierce everything and track the target (sorceress.ts:852-865).
- **Fan**: the flames spread over a 50° cone, -35% each. `horde`
- **Napalm**: each flame leaves a 1.5 s burning patch where it ends; flames -30%. `even`
- **Frost Breath**: half its damage is cold and chills. `even`

### Hydra (no evolution, turret)
Already: up to 6 stand, 3 heads spitting in turn (sorceress.ts:295, :1743).
- **Legion**: 2 hydras a cast (cap 10), each spit 50%. `horde`
- **Champion**: cap 3; each spit 2.2× and bursts in a 30 radius, heads aim at elites first. `boss`
- **Frost Hydra**: half of each spit is cold and chills. `even`

### Lightning (no evolution, line)
Already: hits everything along a 420 line (sorceress.ts:1466).
- **Fork**: the line deals 20% less and forks at its target into 2 branches (±35°) at 45%. `horde`
- **Thunderbolt**: drops from the sky onto the target instead: no line, +60%, a 35 burst. `boss`
- **Firebrand**: half its damage is fire. `even`

### Teleport (no evolution, movement)
Already: blinks away from a crowd (sorceress.ts:921-924); no damage.
- **Arrival Nova**: a lightning nova (radius 100, Nova's damage) where she lands; cooldown 1.3×. `horde`
- **Ride the Bolt**: monsters along her path take a Lightning hit; cooldown 1.3×. `horde`
- **Frost Step**: the spot she leaves bursts and freezes everything within 90 for 1 s; cooldown 1.3×. `even`

### Frost Nova (no evolution, area)
Already: a ring that chills (sorceress.ts:945-947).
- **Wider**: +70% radius, -40% damage. `horde`
- **Deep Freeze**: freezes 0.6 s (bosses less) instead of chilling, -35% radius. `even`
- **Echo**: a second ring 1 s later at 60% that chills again; cooldown 1.5×. `even`

### Ice Blast (base, projectile, evolves into Glacial Spike)
Already: 1-2 bolts that freeze, fired with fire() (sorceress.ts:972).
- **Ricochet**: bounces to 2 more, -30% a bounce, freezing each. `horde`
- **Glacier**: its bolts fuse into one slow bolt (0.6×) that deals their total +20% and freezes twice as long. `boss`
- **Hellfrost**: half its damage is fire; the freeze still lands. `even`

### Frozen Armor (base, buff, evolves into Shiver Armor)
Already: freezes melee attackers and gives a miss chance (sorceress.ts:996, :1823).
- **Reactive**: when struck, a frost nova (radius 90, freezes 0.5 s) at most every 3 s; miss chance halved. `horde`
- **Last Stand**: miss chance tripled below 35% life, none above. `even`
- **Brittle**: monsters it freezes take +25% while frozen, frozen half as long. `boss`

### Fire Ball (evolved, projectile and burst, evolves into Meteor)
Already: 3 balls that burst in a 50 radius (sorceress.ts:1026-1033).
- **Cluster**: the burst deals 30% less and throws 3 bomblets that burst in a 30 radius at 30% each. `horde`
- **Great Ball**: one slow ball (0.6×) that deals 3.3× and bursts in a 60 radius. `boss`
- **Frostfire**: half its damage is cold and chills. `even`

### Meteor (evolved, area and ground)
Already: crashes on 3 random monsters, only 1 on a lone boss, and leaves burning ground (sorceress.ts:1055).
- **Shower**: 6 smaller meteors (radius 40) at 45% each, smaller fires. `horde`
- **Comet**: all 3 fall on the toughest monster in reach, 0.2 s apart; crash -30%, ground less. `boss` (fixes the lone-boss weakness: about 2.1×; keep the cost or volley the base first)
- **Cold Meteor**: half its damage is cold; the ground left is a chilling frost patch. `even`

### Frozen Orb (evolved, projectile spawner)
Already: an orb that sprays shards and bursts when it ends (sorceress.ts:1092-1100).
- **Anchor**: stops at the first monster it reaches and spins there; shards -25%. `boss`
- **Return**: at half its life it curves back to her, spraying all the way; shards -25%. `horde`
- **Hellfrost**: half of each shard is fire. `even`

### Chain Lightning (evolved, chain)
Already: 2 bolts of 8 jumps that bounce back and forth; a lone monster takes only the first hit (sorceress.ts:1122-1136).
- **Storm Chain**: 1 bolt, 16 jumps, reach 260, never the same monster twice, 70% a hit. `horde`
- **Tether**: 1 bolt that holds its first monster, striking it 5 times over 0.5 s, each arcing to a neighbour at 50%. `boss` (about 2.5× on a lone boss: keep its cost)
- **Fire Arc**: half its damage is fire. `even`

### Thunder Storm (evolved, strikes)
Already: strikes 2 random monsters every 0.35 s in a 40 radius (sorceress.ts:1152-1156).
- **Wider**: 80 radius, -40% damage. `horde`
- **Wrath**: always the toughest in reach (elites first), 25 radius. `boss`
- **Frost Storm**: half its damage is cold and chills. `even`

### Fire Wall (evolved, ground)
Already: 11 flames across the monsters, burning 4 s (sorceress.ts:1184-1186).
- **Rolling Wall**: the wall walks away from her at 60/s, -35% a tick. `horde`
- **Pyre**: a short wall of 5 flames on the toughest monster near her, +60% a tick. `boss`
- **Frostfire**: half its damage is cold and chills. `even`

### Glacial Spike (evolved, projectile and burst, evolves into Blizzard)
Already: 2 spikes that burst in a 60 radius and freeze 1.5 s (sorceress.ts:1210-1214).
- **Avalanche**: 100 radius, -40% damage, freezes 1 s. `horde`
- **Icicle**: 30 radius, +60% damage. `boss`
- **Hellfrost**: half its damage is fire; the freeze still lands. `even`

### Blizzard (evolved, area over time)
Already: 24 shards over 2.4 s within 110 of where she cast it (sorceress.ts:1236-1253).
- **Vortex**: shards draw what they hit toward the centre, -25% damage. `horde`
- **Hailstorm**: a 55 radius that follows the toughest monster in it, +60% damage. `boss`
- **Mantle**: centred on her and moving with her, 90 radius, -15% damage. `even`

### Shiver Armor (evolved buff, evolves into Chilling Armor)
Already: hits melee attackers back for cold and chills them (sorceress.ts:1277, :1846-1856).
- **Reactive**: when struck, a frost nova (radius 90) at the blow-back's damage, at most every 1.5 s, in place of hitting back one by one. `horde`
- **Duel**: hits back 2.5× against elites and bosses, 0.5× against the rest. `boss`
- **Last Stand**: miss chance tripled below 35% life, none above. `even`

### Chilling Armor (evolved buff)
Already: hits melee attackers back, and fires a bolt at each shooter (sorceress.ts:1870).
- **Frost Barrage**: each bolt it fires back becomes 3 in a fan at 45%. `horde`
- **Duel**: 2.5× against elites and bosses, 0.5× against the rest. `boss`
- **Last Stand**: miss chance tripled below 35% life, none above. `even`

---

## Necromancer

Built sixth (`skillModTable.ts`, `classes/necromancer.ts`), measured and tuned in Hell and Terror 1 with the ladder's
boss that can't fall in its time and no Crushing Blow (`modLadder`): every option the ladder can measure keeps to its
lean in both. Changes from the drafts below, made while building:

- **Curses carry their options in the curse** (`curseWith`): Contagion passes the curse on as a cursed monster dies,
  for what's left of it; Cursed Ground, Fog, Withering Ground and Madding Ground lay it on the ground for whoever walks
  in (`effects.ts spawnZone`'s touch); Hunter's Mark, Judas, Leech and Doom take the toughest alone; Shroud and Bedlam
  are cast round him. Weaken's Siphon, Iron Maiden's Spite, Terror's Horror and Blood Golem's Bloodbond answer a blow
  on him (`Player.onStruck`).
- **Replaced:** Teeth's Ring by Splinter (every tooth finds a monster in the arena's pack whichever way it flies, so a
  ring only lost the boss: 1.00× on the horde, 0.24× on the boss); Fire Golem's Magma by Storm Golem (half its fire as
  physical paid 1.75× on Hell's boss); Bone Spirit's Host by Reaper (one spirit flies at a lone boss, so any focus
  multiplies it); Poison Dagger's Gut is milder (the toughest +15%, the rest -10%).
- **No area grows:** Poison Nova's Plague Wave is a reach option at -5% (the arena's pack stands inside 230), and Venom
  Ring +13%; Clay Golem's Hulk, Blood Golem's Grapple and Iron Golem's Anvil keep their splash (without, the horde read
  0.07-0.10×), their target's share raised.
- **Element options tuned:** Bone Spirit's Spectral Fire carries +33% (magic half turned fire read 0.75×), Burning Dead
  -8%, Charged Iron -10%; the mages' Attuned -8%.
- **Lean changed by measurement:** Raise Skeleton's and Raise Skeletal Mage's Legion, both golems' Twins, Iron Golem's
  Taunt, Bone Spear's Ossuary, Bone Spirit's Restless, Poison Nova's Plague Wave and Fire Golem's Inferno are even.
- **Judged by play:** Corpse Explosion, Bone Prison and the curses (they have no damage the ladder reads), Revive's
  three (no monster is revived in the Node arena) and Poison Explosion's three (no corpse lies there: it reads
  nothing), Blood Golem's Bloodbond. Fire Golem's Inferno swings with the arena's kills: its Holy Fire at 1.44-1.53×
  read 0.91-1.31× on the horde in Hell and 1.10-1.53× in Terror 1; at 1.53× and a blow -45% it reads 1.31× and 1.37×.

### Teeth (base, projectile fan, evolves into Bone Spear)
Already: a fan of up to 21 teeth at the nearest monster, each gone on its first hit (necromancer.ts:356-366).
- **Barbed**: each tooth pierces 2 more, -40% damage. `horde`
- **Clench**: the fan closes into one tight jaw, every tooth on the same monster. `boss`
- **Ring**: the teeth fly out all round him, -30% damage. `horde`

### Corpse Explosion (base, area)
Already: one corpse a cast, half fire and half physical; its own kills can't be blown up (necromancer.ts:389-401).
- **Chain**: its kills can be blown up once more, each link -50% (one link at most: HOR-134's runaway). `horde`
- **Focused**: -50% area, +60% damage. `boss`
- **Grave Chill**: the physical half turns cold and chills. `even`

### Poison Dagger (base, melee, evolves into Poison Explosion)
Already: stabs up to 5 within 110; the poison renews (necromancer.ts:425-436).
- **Venom Puff**: each stab leaves a puff (radius 40) that poisons others for half; -30% poison on the stabbed. `horde`
- **Gut**: stabs only the toughest in reach, with triple poison. `boss`
- **Thrown**: the dagger flies out to 260, -25% damage. `even`

### Bone Prison (base, control)
Already: cages the toughest 1-3 within 350, bosses included (necromancer.ts:455-463).
- **Pen**: one wide ring (radius 70) holds the nearest pack, half as long. `horde`
- **Crushing**: when it crumbles, the walls burst on the caged for a Bone Spear hit; the cage lasts -30%. `boss`
- **Bulwark**: the walls rise round him for 1.5 s and nothing walks in; cooldown 1.5×. `even`

### Amplify Damage (base curse, evolves into Decrepify)
Already: a pack around a target, the boss first (necromancer.ts:479).
- **Contagion**: when a cursed monster dies the curse jumps to those within 80; it lasts -40%. `horde`
- **Hunter's Mark**: the target only, 3× as long. `boss`
- **Cursed Ground**: the curse stays on the ground 4 s and catches whoever walks in, -40% radius. `even`

### Weaken (base curse)
Already: their blows deal 20-41% less (necromancer.ts:492).
- **Contagion**: as Amplify Damage's. `horde`
- **Siphon**: what it takes off their blows heals him, but the cut is halved. `even`
- **Cursed Ground**: as Amplify Damage's. `even`

### Dim Vision (base curse, evolves into Confuse)
Already: archers and casters first (necromancer.ts:506-512).
- **Contagion**: as above. `horde`
- **Shroud**: centred on him; every monster within 120 loses sight of him. `even`
- **Fog**: a patch of blinding dark stays 4 s where it lands. `even`

### Iron Maiden (base curse)
Already: sends back melee blows on him and his summons (necromancer.ts:1337, :1383).
- **Spite**: missiles come back too, each at -40%. `even`
- **Contagion**: as above. `horde`
- **Judas**: only the toughest near, taking back 2.5×. `boss`

### Terror (base curse)
Already: those within 90 of the nearest flee and hold their blows (necromancer.ts:537).
- **Cower**: they freeze where they stand instead, keeping the pack tight; lasts -30%. `horde`
- **Contagion**: as above. `horde`
- **Horror**: casts itself only when he's struck, centred on him, +50% radius, on its own 4 s cooldown. `even`

### Life Tap (base curse)
Already: heals him a share of what anything of his deals the cursed (necromancer.ts:1183).
- **Blood Pact**: heals his summons instead, at double the share. `even`
- **Feast**: nothing while they bleed; each cursed monster that dies heals him 6% of its life. `horde`
- **Leech**: only the toughest near, at triple the share. `boss`

### Raise Skeleton (base summon, evolves into Revive)
Already: up to 8 skeletons, physical (necromancer.ts:564).
- **Legion**: up to 12, each at 60%. `horde`
- **Champion**: up to 3, each 2.4× life and blow. `boss`
- **Burning Dead**: half their blow is fire. `even`

### Raise Skeletal Mage (base summon)
Already: up to 8 mages, each of a random element (necromancer.ts:1632).
- **Legion**: up to 12, each at 60%. `horde`
- **Champion**: up to 3, each 2.4×. `boss`
- **Attuned**: each bolt takes the element its target resists least, -15% damage. `even`

### Clay Golem (base summon, evolves into Blood Golem)
Already: one golem whose blow slows and splashes 60% within 60 (necromancer.ts:1704, :1787).
- **Twins**: two golems, each at 55%. `horde`
- **Mire**: the splash slows too, -20% damage. `even`
- **Hulk**: no splash, +60% on its target, +50% life. `boss`

### Bone Spear (evolved, projectile, evolves into Bone Spirit)
Already: 3 spears that pierce everything (necromancer.ts:626).
- **Boomerang**: each spear flies back to him and hits its line again, each pass -45%. `even`
- **Impaler**: one spear, 3.3× damage, twice as thick. `boss`
- **Ossuary**: its trail of bone stays 1.5 s and cuts what walks through it; spear -30%. `horde`

### Bone Spirit (evolved, homing)
Already: 8 spirits, one at each of the nearest; each hits once and doesn't retarget (necromancer.ts:652-665).
- **Restless**: a spirit whose target falls hunts the next nearest, -25%. `horde`
- **Host**: 3 spirits every 1.2 s, all at the toughest near. `boss`
- **Revenant**: spirits with no target circle him 3 s and strike what touches him. `even`

### Poison Explosion (evolved, corpse cloud, evolves into Poison Nova)
Already: one corpse, radius 100, poisons once (necromancer.ts:686-689).
- **Miasma**: the cloud hangs 3 s and poisons whoever walks in, -40% poison a second. `horde`
- **Vile Burst**: radius 50, +60% poison. `boss`
- **Fester**: with no corpse it bursts from the toughest living monster near, -30% poison. `even`

### Poison Nova (evolved, nova)
Already: a ring out to 230 on him; a second ring would only renew the poison (necromancer.ts:708-722).
- **Plague Wave**: out to 340, -40% poison. `horde`
- **Venom Ring**: out to 140, +60% poison. `boss`
- **Bone Nova**: half its damage lands at once as magic, which answers poison immunes. `even`

### Decrepify (evolved curse)
Already: radius 170 for 7 s, boss first; slows, blunts and takes off 50% physical resistance (necromancer.ts:737-743).
- **Contagion**: on death it jumps to those within 80; lasts -40%. `horde`
- **Withering Ground**: stays on the ground 6 s, radius 100. `even`
- **Doom**: the target only, slow and blunt down to 0.3 and 0.4. `boss`

### Confuse (evolved curse, evolves into Attract)
Already: those within 180 of the nearest fight each other (necromancer.ts:756).
- **Contagion**: as above. `horde`
- **Madding Ground**: a patch that stays 4 s, radius 110. `even`
- **Bedlam**: centred on him, radius 130. `even`

### Attract (evolved curse)
Already: marks the toughest of a pack, the pack turns on it, the mark passes on when it falls (necromancer.ts:1283) — already a contagion.
- **Lure**: the mark is a bone totem on the ground; the pack crowds round it 4 s. `horde`
- **Sacrifice**: the mark doesn't pass on; when it falls it bursts for 25% of its life on those drawn in. `horde`
- **Regicide**: it can mark an act boss, for 40% as long, and his horde turns on him (needs a damage cap). `boss`

### Revive (evolved summon)
Already: 8 skeletons plus up to 20 slain monsters raised for 180 s (necromancer.ts:782-786).
- **Legion**: up to 30 revived, each at 60%. `horde`
- **Champion**: up to 8 revived, each 2.2×, champions first. `boss`
- **Martyr**: the revived burst when they fall for 15% of their life; their blows -20%. `horde`

### Blood Golem (evolved summon, evolves into Iron Golem)
Already: one golem whose blows heal him 10% (necromancer.ts:1726-1728).
- **Twins**: two golems, each at 55%. `horde`
- **Bloodbond**: half the damage he takes goes to the golem; its blows heal nothing. `even`
- **Grapple**: its blow pins its target 1 s, no splash. `boss`

### Iron Golem (evolved summon, evolves into Fire Golem)
Already: Thorns sends back 2× what strikes it (necromancer.ts:1386).
- **Taunt**: monsters within 150 go for it rather than him; its blow -30%. `horde`
- **Charged Iron**: half its blow is lightning. `even`
- **Anvil**: one blow every 1.6 s at +90% that stuns 0.5 s, no splash. `boss`

### Fire Golem (evolved summon)
Already: all fire; its Holy Fire burns within 110 for half a blow a second (necromancer.ts:1793).
- **Inferno**: Holy Fire reaches 200; its blow -40%. `horde`
- **Forge**: no Holy Fire; its blow +80%. `boss`
- **Magma**: half its fire becomes physical. `even`

---

## Amazon

Pierce is offered nowhere: her Pierce passive already gives every arrow and javelin a chance to fly on.

Built second (`skillModTable.ts`, `classes/amazon.ts`), measured and tuned in Hell and Terror 1
(`docs/balance/mod-ladder.md`, `npm run balance:ladder -- mods --classes amazon`). Changes from the drafts below, made
while building:

- **A split or a bounce replaces flying on** (`effects.ts onShotHit`): with her Pierce, a Split or Ricochet arrow went
  on through the pack and split again at every monster it passed (Magic Arrow's Ricochet read 5.6× on the horde).
  Every class's split and bounce now spend the shot; the Sorceress's options measured the same after.
- **Half physical became half cold** (Exploding Arrow's Frag, Power Strike's and Lightning Strike's Iron Edge, Lightning
  Bolt's Iron Javelin, Immolation Arrow's Shrapnel): Hell's bosses resist the elements and not physical damage, so
  turning half to physical paid 1.7-2.1× on a boss, where a conversion should pay nothing. The other way round, her
  physical skills' conversions (Guided Arrow's Venom, Strafe's Frost Volley, Impale's Venom Tip, Widowmaker's Black
  Arrow) carry a gain that makes up the resistance they meet (+8% to +45%). Jab's Frost Edge is Storm Edge: Act III's
  cold immunes cost it a third of the horde.
- **Replaced:** Magic Arrow's Seeking by Volley (two more arrows, each 70%: homing arrows that pierce hunt through the
  whole pack, 2.7× on the horde), Fire Arrow's Ignite by Frostfire and Jab's Lunge by Heavy (neither engine piece was
  built), Impale's Pin by Slayer (+40% to elites and bosses, -30% to the rest: a held boss deals nothing more to the
  arena), Power Strike's Thunderclap and Charged Strike's Static Ring by Arc (the charge leaps to the 1 or 2 nearest:
  an area round a melee skill read 0.7× in Hell and 2.3× in Terror 1), Freezing Arrow's Wider by Frost Field (frost
  left on the ground; a wider chill thins the pack walking in, 0.7× on the horde), Guided Arrow's Split by Flock and
  Strafe's Ricochet by Hail (a split or a bounce spends a piercing arrow, 0.34× and 0.78× on the horde).
- **More arrows, each less, are even options** (Guided Arrow's Flock, Strafe's Hail, Widowmaker's Swarm): on a fixed
  pack they gain 10-120%, but those skills already kill what walks into the arena, and the horde reads 0.75-0.9×.
- **Lean changed by measurement:** Fire Arrow's Trail, Exploding Arrow's Cluster, Poison Javelin's Venom Tip and
  Immolation Arrow's Firestorm are even (their ground or clouds reach the boss as much as the pack); Magic Arrow's
  Lance is even at -10% (one big arrow with her Pierce goes through a line as the volley does); Freezing Arrow's Frost
  Field leans boss.
- **Ramps** (Fire Arrow's Kindle, Power Strike's Overcharge) are +10% a hit to +50%, and burning clouds (Blight, Plague
  Javelin's Pyre) burn at 5-8% of the poison they replace: fire on the ground stacks where poison renews.
- **Judged by play:** the Valkyrie's three (the Node arena has no Valkyrie art, so no Valkyrie). **Off in the arena:**
  Charged Strike's Arc and Grounded. Its horde reading swings far more than its options move it: Grounded, which adds
  hits on its mark alone, reads 0.78× on the horde in Hell and 1.65× in Terror 1. On the boss they read 1.0× and 1.15×.

### Magic Arrow (base, projectile)
Already: 1-4 arrows at the nearest monsters, magic, no pierce of its own (amazon.ts:298-304).
- **Ricochet**: bounces to 2 more, -30% a bounce. `horde`
- **Seeking**: the arrows home as Guided Arrow's, -15%. `even`
- **Lance**: the volley flies as one big arrow at the toughest in range, its sum +20%. `boss`

### Fire Arrow (base, projectile)
Already: 1-3 single-target arrows, partly a physical bow shot (amazon.ts:306-333).
- **Trail**: leaves a short strip of burning ground along its flight; arrow -40%. `horde`
- **Ignite**: half its hit burns over 3 s instead (renews, doesn't stack). `even` (needs a fire damage over time: to replace)
- **Kindle**: each hit on the same monster within 2 s adds +20% to the next, up to +100%; base -20%. `boss`

### Cold Arrow (base, projectile, evolves into Ice Arrow)
Already: 1-4 chilling arrows at the nearest (amazon.ts:345-352).
- **Split**: on hit it shatters into 3 shards at 40% that chill. `horde`
- **Frostbite**: +40% against a chilled monster, -20% against the rest. `boss`
- **Rime Trail**: leaves a 1 s frost trail that chills; -10% damage. `even`

### Exploding Arrow (base, projectile and blast, evolves into Immolation Arrow)
Already: 1-3 arrows that blast in a 56+ radius (amazon.ts:374-389).
- **Cluster**: the blast throws 3 bomblets that burst 0.4 s later at 35%; main blast -30%. `horde`
- **Focused**: half the radius, +60% blast. `boss`
- **Frag**: half the blast is physical. `even`

### Multiple Shot (base, fan, evolves into Strafe)
Already: a fan of 4-11 arrows (amazon.ts:400-412).
- **Ring**: the arrows fly out in a full circle, same count. `horde`
- **Narrow**: the fan closes to 0.3 rad so most arrows hit the target, -35% each. `boss`
- **Return**: the arrows fly back to her, hitting again, each pass at 55%. `even`

### Guided Arrow (base, homing, evolves into Widowmaker)
Already: 1-3 homing arrows at the nearest (amazon.ts:423-430).
- **Split**: on hit, 3 homing arrows at 35%. `horde`
- **Bounty**: hunts the toughest in sight instead of the nearest (it gains only in a mixed fight, so it costs nothing). `boss`
- **Venom**: half its damage becomes poison over 3 s. `even`

### Jab (base, melee, evolves into Fend)
Already: 3 thrusts at the nearest in reach (amazon.ts:443-450).
- **Cleave**: each thrust hits a frontal cone, others at 50%. `horde`
- **Frost Edge**: half of each thrust is cold and chills. `even`
- **Lunge**: with nothing in reach she darts up to 120 to the nearest first; -15%. `even` (needs a hero dash: to replace)

### Power Strike (base, melee, evolves into Charged Strike)
Already: one lightning thrust at the toughest in reach (amazon.ts:469-474).
- **Thunderclap**: the charge bursts in a 60 nova at 40%; thrust -25%. `horde`
- **Iron Edge**: half the thrust is physical. `even`
- **Overcharge**: each strike on the same monster adds +25%, up to +100%; base -20%. `boss`

### Poison Javelin (base, projectile and clouds, evolves into Plague Javelin)
Already: 1-3 javelins trailing clouds (amazon.ts:498-521).
- **Lob**: the javelin lands on its target and leaves one cloud twice the size for 3 s, no trail. `horde`
- **Venom Tip**: no trail; the poison on what it strikes +80%. `boss`
- **Blight**: the clouds burn instead of poisoning. `even`

### Impale (base, melee)
Already: a heavy thrust at the toughest, 2.5× against bosses (amazon.ts:534-541).
- **Skewer**: runs through, hitting a short line behind at 50%; main -15%. `horde`
- **Venom Tip**: half becomes poison over 3 s. `even`
- **Pin**: what it strikes is held 1 s (bosses 0.4 s); cooldown +30%. `boss`

### Lightning Bolt (base, piercing javelin, evolves into Lightning Fury)
Already: pierces everything in line (amazon.ts:565).
- **Fork**: at the end of its flight it forks into 3 bolts at 40%. `horde`
- **Iron Javelin**: half its damage is physical. `even`
- **Thunderbolt**: strikes from the sky on the toughest in range, +60%, no line. `boss`

### Valkyrie (base, summon)
Already: one Valkyrie that never dies, fighting the nearest (amazon.ts:582-591).
- **Shieldmaidens**: three Valkyries, each at 40%. `horde`
- **Huntress**: she hunts the toughest on screen, +30%, ignoring the rest. `boss`
- **Frost Maiden**: half her thrust is cold and chills. `even`

### Ice Arrow (evolved, projectile, evolves into Freezing Arrow)
Already: 4 arrows that freeze 1.2 s (amazon.ts:608-623).
- **Shatter**: a frozen monster that dies bursts into shards at 50% of the arrow; freeze 0.8 s. `horde`
- **Deep Freeze**: the arrows pick the toughest first and freeze twice as long; -20%. `boss`
- **Frostburn**: half its damage is fire, the freeze 60% as long. `even`

### Strafe (evolved, volley)
Already: 12 arrows over the nearest 12; against a lone target all 12 hit it (amazon.ts:635-643, kit.ts volley).
- **Ricochet**: each arrow bounces once at 50%; -20%. `horde`
- **Bullseye**: all 12 at the toughest in range (gains only among adds, so it costs nothing). `boss`
- **Frost Volley**: half of each arrow is cold and chills. `even`

### Fend (evolved, melee multi-target)
Already: a thrust at every monster in reach, up to 12 (amazon.ts:660-678).
- **Spearwind**: each thrust also sends a 100-long line outward at 40%; thrusts -25%. `horde`
- **Onslaught**: 6 thrusts into the toughest in reach at 60% each. `boss`
- **Storm Edge**: half of each thrust is lightning. `even`

### Charged Strike (evolved, melee and bolts, evolves into Lightning Strike)
Already: a thrust plus 7 bolts from the target that fly on (amazon.ts:711-727).
- **Static Ring**: the bolts burst in a full ring around her. `horde`
- **Grounded**: the bolts don't fly on; each strikes the monster twice over 1 s, -25%. `boss`
- **Frost Charge**: the bolts are cold and chill. `even`

### Lightning Strike (evolved, melee and chain)
Already: chains 8 jumps; a lone boss takes only the thrust (amazon.ts:1376-1394).
- **Branching**: each jump splits in 2 (6 deep), each 55%. `horde`
- **Grounding**: no chain; the lightning pulses into the struck monster 3 times. `boss` (a big gain on a lone boss: tune first)
- **Iron Edge**: half the thrust and chain are physical. `even`

### Plague Javelin (evolved, projectile and cloud)
Already: 3 javelins with a trail and a 120 spreading burst (amazon.ts:779-801).
- **Lingering**: the burst cloud stays 4 s where it lands at 60% strength. `horde`
- **Concentrated**: no trail, burst 60, +80% poison. `boss`
- **Pyre**: the burst and trail are fire ground instead. `even`

### Lightning Fury (evolved, javelin and forks)
Already: 3 javelins, each forking to 10 (amazon.ts:827-841).
- **Chain**: the lightning chains monster to monster (reaching 400) instead of forking round the mark, same hits. `even`
- **Thunderstrike**: no forks; the javelin deals 2.5×. `boss` (tune first)
- **Frost Fury**: half its damage is cold and chills. `even`

### Freezing Arrow (evolved, projectile and burst)
Already: 3 arrows, a 110 burst, 3 s chill (amazon.ts:860-875).
- **Wider**: twice the burst area, -40%. `horde`
- **Focused**: half the area, +60%, and it freezes solid 1 s. `boss`
- **Frostfire**: half the burst is fire. `even`

### Immolation Arrow (evolved, projectile, blast and ground)
Already: 3 arrows, a blast and 3 s of burning ground (amazon.ts:895-911).
- **Firestorm**: the ground twice the size, 5 s; blast -40%. `horde`
- **Pyre**: the fire clings to the struck monster 3 s at twice the ground's damage. `boss`
- **Shrapnel**: half the blast is physical. `even`

### Widowmaker (evolved, homing, piercing)
Already: 4 homing arrows, each through 6 (amazon.ts:926-941).
- **Swarm**: 8 arrows through 3 each, 55%. `horde`
- **Fixation**: each arrow circles back to its first mark up to 4 times at 50%. `boss`
- **Black Arrow**: half its damage is magic. `even`

---

## Assassin

The endgame set: Wake of Inferno, Death Sentry, Blade Shield, Phoenix Strike, Blades of Ice, Dragon Flight, Mind
Blast, Shadow Master, Shock Web, Cobra Strike and Cloak of Shadows. A trap Legion fills the 5-trap cap faster
(`trapRoom`): check it doesn't starve the deeper sentries.

Built third (`skillModTable.ts`, `classes/assassin.ts`), measured and tuned in Hell and Terror 1
(`npm run balance:ladder -- mods --classes assassin`). Changes from the drafts below, made while building:

- **Her traps deal as their skill** (`skillMods.ts MOD_SOURCES`): a trap's hits name it '<kind> trap', so a skill's
  option reaches its sentries and Death Sentry's corpses. Her shadows take their option in `shadowDef`. Two engine
  pieces came with them (`minions.ts`): a minion that picks its own fight (`MinionDef.pick`, Stalker) and one that does
  something as it's slain (`onDeath`, Martyr).
- **Spilled hits aren't weapon blows.** What a melee option spills onto the monsters beside its mark (Sweep, Cleave,
  Shockwave, Spit, Arrival) is plain damage, no crit, Crushing Blow or procs: as a strike, Crushing Blow's share of
  each one's life made a few percent of a claw blow an area skill (Dragon Claw's Cleave read 1.74× on the horde at
  4% a spilled hit, 1.48× as plain damage). Each
  reaches a few monsters only (the 2 or 4 nearest), never an area round a single-target blow.
- **Half physical turned to fire or lightning, never cold**, at -22% to -25% (Pounce, Ember Heel, Storm Claw): Hell's
  act boss resists physical damage, so half of it as an element paid 1.36× on him, and the cold immunes in the pack
  cost a cold half its horde. Pounce is lightning too: Terror 1's horde is fire immune.
- **Replaced:** Cobra Strike's Scales by Quick Drain (no barrier was built) and Fang by a drain that bites elites
  harder (poison barely moved the boss); Psychic Hammer's Pull by Echo (a pull deals nothing to measure); Blade
  Sentinel's Seeker by Keen Edge (beside her the plain blade already cuts the boss as often as it can); Blade Fury's
  Fan and Cleaver by Hail and Bullseye (a ring or one blade loses the boss or the pack); Wake of Inferno's Sweep by
  Fan; Blades of Ice's Frost Nova by Shards (its chill thins the pack walking in) and Deep Freeze by Deep Cold (a
  frozen horde reads as no damage); Dragon Claw's Rend by Slayer (no bleed); Dragon Tail's Launch by Searing (a
  monster flung away takes its fire alone); Dragon Flight's Shadow Step by Twin Kick; Mind Blast's Dominate by Echo
  (no converted monsters).
- **Phoenix Strike's Tempest** lets a meteor go on the release: its lightning and ice fly out of the struck monster,
  never into it, so without it a boss took only her claws (0.59×).
- **Blade Shield's Burst** goes off when it's cast again too: her cast speed recasts it before its 7 s run out.
- **Lean changed by measurement:** Charged Bolt Sentry's Lance, Blade Sentinel's Twin, Lightning Sentry's three, Wake
  of Inferno's Fan and Blowtorch, Blade Fury's Hail, Claws of Thunder's Chain and Fists of Fire's Flare are even;
  Blade Sentinel's Orbit leans horde.
- **Judged by play:** Cloak of Shadows' three (it deals nothing), the shadows' Martyr (no shadow falls in the arena) and
  Death Sentry's Chain Blast (no corpse lies near a sentry there). **Off in the arena:** Dragon Claw's Cleave in
  Hell, 1.38× on the horde at 1.5% a spilled hit, as at 1.2%: the swing of a single-target skill's horde reading, not
  the option (1.13× in Terror 1).

### Fire Blast (base, area, evolves into Wake of Fire)
Already: one bomb at the nearest, a 52 burst (assassin.ts:1708).
- **Cluster**: bursts for 70% and scatters 3 bomblets about 40 out at 35% over 30. `horde`
- **Napalm**: bursts for 60% and leaves burning ground 2 s (50% over its life). `even`
- **Sticky**: clings to the toughest in range and bursts 0.8 s later for 200% over 30; cooldown 1.8×. `boss`

### Shock Web (base, webs)
Already: 2-4 webs over the pack, 28 each, ticking 3-5 s (assassin.ts:1737).
- **Wide Net**: +2 webs, spread doubled, each 60%. `horde`
- **Creeping**: the webs crawl toward the nearest monster and last 30% less. `even`
- **Snare**: one web under the toughest, 40, ticking 150%, slowing 30%. `boss`

### Charged Bolt Sentry (base, trap, evolves into Lightning Sentry)
Already: 5 bursts of 5 bolts, 1.2 s apart (assassin.ts:1775).
- **Legion**: two sentries a throw, each bolt 50% (both count to the cap). `horde`
- **Overload**: 4 bursts, then a ring of 16 bolts as it's spent. `even`
- **Lance**: each burst is one straight bolt at 300%. `boss`

### Blade Sentinel (base, trap, evolves into Blade Fury)
Already: one blade shuttles between her and the pack (assassin.ts:1802).
- **Twin**: two blades to different packs, each 55%. `horde`
- **Orbit**: circles her at 80 instead, 75%. `even`
- **Seeker**: hovers on the toughest, cutting every 0.35 s at 40%. `boss`

### Tiger Strike (base, martial art, evolves into Phoenix Strike)
Already: every 4th blow hits again with knockback (assassin.ts:1828).
- **Shockwave**: the release is a 90 ring: target 70%, the ring 50%. `horde`
- **Pounce**: the release is half fire, no knockback. `even`
- **Patience**: holds 6 charges and releases on the 7th. `boss`

### Cobra Strike (base, martial art)
Already: a drain on every 4th blow that heals her (assassin.ts:1845).
- **Spit**: the drain hits everything within 80 at 40%. `horde`
- **Scales**: the stolen life becomes a 4 s barrier at 120%. `even` (needs a barrier: to replace)
- **Fang**: no drain up front; poisons for 150% over 4 s, healing as it ticks. `boss`

### Fists of Fire (base, martial art, evolves into Claws of Thunder)
Already: every 4th blow an 80 fire burst, and burning ground at 3 charges (assassin.ts:1868).
- **Flare**: burst 160 at 60%, no ground. `horde`
- **Embers**: each charging blow lets go a third-size burst; the 4th nothing. `even`
- **Sear**: no burst; ground under the target only, 2×. `boss`

### Dragon Talon (base, martial art, evolves into Dragon Claw)
Already: 1-3 kicks at the toughest in reach (assassin.ts:1885).
- **Sweep**: each kick hits all in reach in a 120° arc, 60%. `horde`
- **Frost Heel**: half cold, chills 2 s. `even`
- **Crack**: each kick makes the target take +8% from her for 4 s, up to 5; kicks 75%. `boss`

### Psychic Hammer (base, spell, evolves into Mind Blast)
Already: 1-3 blows on the nearest, knocking back 30 (assassin.ts:1901).
- **Quake**: each blow splashes 60 at 45%. `horde`
- **Pull**: blows drag monsters 50 toward her. `even`
- **Maul**: one blow at the toughest for 110% of all of them, no knockback. `boss`

### Cloak of Shadows (base, debuff)
Already: blinds and curses everything within 160-230 (assassin.ts:1929).
- **Night**: radius 1.6×, lasting 60%. `horde`
- **Shroud**: the darkness rides on her at half radius, blinding what walks in. `even`
- **Mark**: the toughest only, the curse doubled and twice as long. `boss`

### Shadow Warrior (base, summon, evolves into Shadow Master)
Already: one shadow, a double kick every third blow (assassin.ts:1956).
- **Legion**: two shadows, 55% damage, 60% life. `horde`
- **Martyr**: life 70%; dying it bursts for 4 blows within 90, and the next cast brings it back. `even`
- **Stalker**: hunts the toughest on screen, 125%, never guards her. `boss`

### Wake of Fire (evolved, trap, evolves into Wake of Inferno)
Already: 5 waves of 7 flames in an 80° arc, piercing (assassin.ts:1978).
- **Ring**: a full circle of 14 flames, 60%. `horde`
- **Overload**: 4 waves, then a 150 fire nova worth 2 waves. `even`
- **Tight Wave**: 3 flames in a narrow line that don't share hits, 60% each. `boss`

### Wake of Inferno (evolved, trap)
Already: 10 shots, each a 5-flame stream at the target (assassin.ts:2012).
- **Sweep**: the stream swings across 100°, 65%. `horde`
- **Brazier**: the trap rides at her shoulder, 70%. `even`
- **Blowtorch**: thrown at the toughest's feet, range 130, 170%. `boss`

### Lightning Sentry (evolved, trap, evolves into Death Sentry)
Already: 10 shots, a bolt through a line (assassin.ts:2041).
- **Fork**: 3 lines in a 40° fan, 45% each. `horde`
- **Overload**: 8 shots, then a 150 nova worth 3 bolts. `even`
- **Hunter**: the toughest in range alone, 150%. `boss`

### Death Sentry (evolved, trap)
Already: 5 line bolts, and each shot blows up the best corpse near (assassin.ts:2066).
- **Chain Blast**: 2 corpses a shot at 60%. `horde`
- **Pyre**: 4 shots, then it explodes as a corpse of the toughest slain near. `even`
- **Overcharge**: no corpses; the bolt at the toughest at 220%. `boss`

### Blade Fury (evolved, projectile, evolves into Blade Shield)
Already: 6 blades, each through 3 (assassin.ts:2098).
- **Fan**: 10 blades in a ring, 55%. `horde`
- **Return**: 4 blades that fly out and back, cutting both ways. `even`
- **Cleaver**: one heavy blade at the toughest for 550% of a blade, stopping at its first hit. `boss`

### Blade Shield (evolved)
Already: a 64 spin every 0.3 s and a blade thrown every 0.18 s, for 10.5 s (assassin.ts:2122).
- **Storm**: spin 120, 55%. `horde`
- **Burst**: lasts 7 s, then all its blades fly out in a ring of 24 at 2×. `even`
- **Hunt**: no spin; throws aim at the toughest within 300 at 140%. `boss`

### Phoenix Strike (evolved, martial art)
Already: each charging blow lets go meteor, chain lightning, chaos ice (assassin.ts:2155).
- **Tempest**: no meteor; charges alternate lightning and ice at 90%. `horde`
- **Rebirth**: charging blows let go nothing; the 4th lets all three go at 110%. `even`
- **Ember**: every charge a meteor at 80%. `boss`

### Claws of Thunder (evolved, martial art, evolves into Blades of Ice)
Already: lightning on the target, a 185 nova at 2 charges, 16 bolts at 3 (assassin.ts:2183).
- **Chain**: no nova; the release arcs to 6 at 60%. `horde`
- **Static**: held charges orbit her and zap every second at 20%; the release 70%. `even`
- **Thunderclap**: no nova or bolts; the lightning on the target 250%. `boss`

### Blades of Ice (evolved, martial art)
Already: cold on the target, a 150 shatter at 2 charges, freezing cubes at 3 (assassin.ts:2205).
- **Frost Nova**: shatter 240 at 60%. `horde`
- **Shards**: half the cold becomes physical; no cubes. `even`
- **Deep Freeze**: no shatter or cubes; the target freezes 2 s (less by rank) and takes 200%. `boss`

### Dragon Claw (evolved, martial art, evolves into Dragon Tail)
Already: two blows at the toughest in reach (assassin.ts:2223).
- **Cleave**: both blows hit all in reach in a 120° arc, 55%. `horde`
- **Storm Claw**: half of each blow is lightning. `even`
- **Rend**: blows 75% and a stacking bleed of 50% over 3 s. `boss` (needs a bleed: to replace)

### Dragon Tail (evolved, martial art, evolves into Dragon Flight)
Already: a kick and a 90 fire explosion (assassin.ts:2257).
- **Wide Tail**: explosion 160, fire 60%. `horde`
- **Launch**: the monster flies 140 and the fire bursts where it lands. `even`
- **Focused Tail**: explosion 45, fire 170%. `boss`

### Dragon Flight (evolved, movement)
Already: a blink to the toughest within 280 ahead and a kick (assassin.ts:2280).
- **Arrival**: landing sends a 100 shockwave at 40% of the kick; kick 80%. `horde`
- **Shadow Step**: after the kick she blinks back; kick 85%. `even`
- **Hunter**: only bosses and champions, out to 450, kick 130%. `boss`

### Mind Blast (evolved, area)
Already: a 110 blast at the pack's centre with a 2 s stun (assassin.ts:2294).
- **Wide Mind**: radius 200, 60%, stun 1 s. `horde`
- **Dominate**: stun 1 s, and each normal monster has 15% to fight for her 6 s. `even` (needs converted monsters: to replace)
- **Focus**: 55 on the toughest, 170%, stun 3 s (less by rank). `boss`

### Shadow Master (evolved, summon)
Already: one master, every third blow a fire, lightning or ice burst (assassin.ts:2324).
- **Legion**: two masters, 55% damage, 50% life. `horde`
- **Martyr**: life 70%; dying, all three bursts at once. `even`
- **Stalker**: hunts the toughest on screen, 125%. `boss`

---

## Barbarian

Physical immunes are his wall in Hell and Terror, and only Berserk passes them today: the element options (Frenzy,
Whirlwind, Lacerator, Leap Attack) will be near-automatic there. Watch the pick rates.

Built fourth (`skillModTable.ts`, `classes/barbarian.ts`), measured and tuned in Hell and Terror 1: every option he can
be measured on keeps to its lean in both. Changes from the drafts below, made while building:

- **His element options carry +35% to +40%** (lightning, fire, poison): his masteries and gear raise his physical
  blows only, so half of a blow as an element paid 0.5-0.67× on Hell's boss. Cold is never one: Hell's packs are thick
  with cold immunes. Double Swing's and Leap Attack's Frost became Storm Edge and Storm Landing.
- **Wider areas don't pay round him:** the arena's pack already stands inside his landing and his War Cry. Leap's
  Earthshaker became Rumble (the landing strikes again) and War Cry's Roar rings twice.
- **Replaced:** Double Swing's Twin Fang by Headsman (+35% to elites and bosses, -25% to the rest: two focused blows
  lost the pack); the side hits his options spill onto a few monsters are his blows (Earthsplit, Hurl), unlike the
  Assassin's: his Crushing Blow is his skills' own. Frenzy's Fixation and Concentrate's Crush keep the cleave and
  splash (without, the horde read 0.13-0.18×). Lacerator's Twin Cleavers became Bullseye. Stun's Aftershock strikes
  the monsters round its mark only, at 8%.
- **Lean changed by measurement:** Double Swing's Earthsplit, Bash's Hurl and Pin, Leap's Rumble, War Cry's Roar,
  Whirlwind's Dervish and both throws' Return (boss for Double Throw's: its axes strike a boss twice) are even.
- **Judged by play:** Howl, Taunt, Shout, Battle Cry, Grim Ward, Battle Orders and Battle Command (they deal nothing),
  and Berserk's Blood Rage (the arena's hero is never low). Shout's Spikes strikes back through `Player.onStruck`;
  Battle Cry's Contagion spreads from the dead in his upkeep.

### Double Swing (base, melee, evolves into Frenzy)
Already: two blows, toughest first, each cleaving 50% in a 120° arc (barbarian.ts:600).
- **Earthsplit**: every 3rd swing cracks the ground 220 forward, a full blow along it; blows -20%. `horde`
- **Twin Fang**: both blows on the toughest, no cleave, +35%. `boss`
- **Frost Edge**: half cold, chills 0.5 s. `even`

### Bash (base, blow, evolves into Concentrate)
Already: one blow at the toughest, knockback 45 (barbarian.ts:1196).
- **Hurl**: knockback 4×; the flung monster deals 50% of the blow to each it crashes into; -20%. `horde`
- **Pin**: no knockback; the target takes +20% for 3 s; -10%. `boss`
- **Charged Blow**: half lightning. `even`

### Stun (base)
Already: one blow at the toughest not yet stunned, 1.2-2.6 s (barbarian.ts:1220).
- **Concussion**: the stun also takes everything within 70 for half the time; -30%. `horde`
- **Crack**: the target takes +30% while stunned and 2 s after; stun -40%. `boss`
- **Aftershock**: when the stun ends it bursts for 100% of the blow within 60; stun -25%. `even`

### Leap (base, landing, evolves into Leap Attack)
Already: lands at a pack, hits within 80-115, throws back 60 (barbarian.ts:797).
- **Gather**: the landing pulls monsters within 1.5× the radius in; -30%. `even`
- **Earthshaker**: +100% radius, -40%. `horde`
- **Hammerfall**: -50% radius, +80%, stuns 0.5 s, no knockback. `boss`

### Double Throw (base, thrown, evolves into Lacerator)
Already: 2 axes, each through 1-3 (barbarian.ts:808).
- **Return**: each axe flies back, hitting again; -25%. `horde`
- **Great Axe**: one axe at 240%, no pierce, knockback 40. `boss`
- **Venom**: half becomes poison over 2 s. `even`

### Whirlwind (base)
Already: travels through the horde, hits within 70 every 0.2 s, spins 1.2 s on a boss (barbarian.ts:702).
- **Cyclone**: radius 120, -35%. `horde`
- **Dervish**: spins in place on the toughest for 2 s; cooldown +25%. `boss`
- **Blazing Path**: half fire, and his path burns 1.5 s; -15%. `even`

### Howl (warcry)
Already: when crowded and hurt, monsters within 150-234 flee 3-5.8 s (barbarian.ts:1306). Bosses can't be feared, so no boss option.
- **Cower**: they freeze where they stand, unable to attack; time -50%. `horde`
- **Echo**: a second howl 2 s later at 60%; cooldown +40%. `even`
- **War Howl**: needs only the crowd, not his wounds; fear -50%. `horde`

### Taunt (warcry; two options)
Already: the toughest near charges him with blows 20-41% weaker (barbarian.ts:1327). Single-target control with no damage: a third option would only change a number.
- **Rabble**: the 5 toughest in range, each at half the weakening and time. `horde`
- **Challenge**: champions and bosses only, who also take +20% while taunted; cooldown +30%. `boss`

### Shout (buff, evolves into Battle Orders)
Already: 15-29% less physical damage taken for 8-15 s (barbarian.ts:1346).
- **Last Stand**: the guard doubles below 40% life, halves above. `even`
- **Rally**: the guard scales with the monsters within 150, ×0.5 alone to ×1.5 swarmed. `horde`
- **Spikes**: half the guard; melee blows on him strike back for 100% (capped at about 2 maxed blows). `horde`

### Battle Cry (curse)
Already: everything within 170-240 takes +15-43% for 4-7.5 s (barbarian.ts:1363).
- **Mark**: the toughest only, ×2 the bonus, 1.5× as long. `boss`
- **Rolling Cry**: +80% radius, -40% bonus. `horde`
- **Contagion**: a cursed monster that dies passes the curse to everything within 80; radius -40%. `horde`

### War Cry (warcry nova)
Already: damage within 150-220 and a 1-2 s stun (barbarian.ts:1386).
- **Roar**: +80% radius, -40% damage, -50% stun. `horde`
- **Bellow**: a 90° cone at the toughest, 1.6× as far, +70% damage, +50% stun. `boss`
- **Thunder Cry**: half lightning. `even`

### Grim Ward (totem)
Already: monsters within 110-152 flee for 5-8.5 s (barbarian.ts:1410).
- **Lure**: draws monsters in to mill round it instead; time -30%. `horde`
- **Dread Ward**: no fear; monsters within it take +25%. `even`
- **Martyr Totem**: it bursts as it falls for about 3 maxed blows; stands 40% shorter. `horde`

### Frenzy (evolved)
Already: two blows with the 50% cleave; each hit stacks speed up to 10 (barbarian.ts:1444).
- **Round Swing**: the cleave goes all round him at 40%; blows -15%. `horde`
- **Fixation**: no cleave; each blow on the same monster +6%, up to +60%, lost on a switch. `boss`
- **Flame Edge**: half fire. `even`

### Concentrate (evolved, evolves into Berserk)
Already: a blow at the toughest, splashing 60 within 45 (barbarian.ts:1468).
- **Shatter**: splash 100 at 45; main blow -20%. `horde`
- **Crush**: no splash; each blow cracks the target +8% taken, up to 5, 3 s. `boss`
- **Storm Blow**: half lightning, and the splash arcs to the 3 nearest within 120. `even`

### Berserk (evolved)
Already: a magic blow at the toughest; he takes +30% physical 1 s after (barbarian.ts:1496). Already magic, so no element option.
- **Gore**: a killing blow bursts the body for 50% within 70; blow -15%. `horde`
- **Overhead**: cooldown 0.6 → 1.0 s, +90%, a 0.6 s stun. `boss`
- **Blood Rage**: +50% below 40% life, -15% above. `even`

### Leap Attack (evolved)
Already: leaps every 2 s; the landing hits within 90 and a strike lands on the toughest (barbarian.ts:1524).
- **Quake**: the ground cracks 2 s within 90 for 40% of the landing every 0.5 s; strike -25%. `horde`
- **Hammerfall**: no splash; strike +40% and stuns 1 s. `boss`
- **Frost Landing**: half cold, chilling those around 2 s. `even`

### Lacerator (evolved)
Already: 6 axes, each through 3 (barbarian.ts:1564).
- **Return**: the axes fly back, hitting again; -30% (maybe -40%: 6 axes through 3, twice). `horde`
- **Twin Cleavers**: 2 axes, no pierce, 200% each, knockback. `boss`
- **Storm Axes**: half lightning. `even`

### Battle Orders (evolved, evolves into Battle Command)
Already: 30% guard and +35% life, always up (barbarian.ts:1579).
- **War Banner**: holds only within 220 of where he cast it, but 45% guard and +50% life. `even`
- **Bloodlust**: no added life; his blows leech 4% (3% if Frenzy makes him unkillable). `horde`
- **Second Wind**: each renewal heals 25%; guard and life halved. `even`

### Battle Command (evolved)
Already: Battle Orders and +1 to all skills (barbarian.ts:1596).
- The same three as Battle Orders, written once; none touches the +1 to all skills.

---

## Druid

The chains that keep their base (Raven → Spirit Wolf → Dire Wolf → Grizzly, Creeper → Carrion Vine → Solar Creeper,
Oak Sage → Heart of Wolverine → Spirit of Barbs, Werewolf → Fury, Werebear → Maul → Shock Wave) leave only their last
skill held at the endgame. Fissure, Twister and Firestorm come back after evolving, so Volcano, Armageddon, Tornado and
Hurricane are held together.

Built fifth (`skillModTable.ts`, `classes/druid.ts`), measured and tuned in Hell and Terror 1: every option the ladder
can measure keeps to its lean in both. Changes from the drafts below, made while building:

- **His beasts deal as their skill** (`skillMods.ts MOD_SOURCES`: the raven, creeper and wolf groups), so a summon's
  option reaches its bites; counts read the hero's options as the pack is raised (`Beast.cap`).
- **Counts and sizes hit the pack and the boss alike:** Raven's Murder and Nightwing, the wolves' Legion, Champion and
  Fenris, the Grizzly's Wild Pack, Twister's Dust Devil, Molten Boulder's Avalanche, Arctic Blast's Ice Lance,
  Firestorm's Firewall, Hurricane's Gale Force and Shock Wave's Earthquake are even. Poison Creeper's Thicket reads as
  a boss option and its Strangler as a horde one (more creepers keep the boss poisoned; one held monster frees the rest
  to be bitten), and they're labelled as they measure.
- **Replaced:** Firestorm's ring and Arctic Blast's Frost Ring by wider fans (a ring loses the boss: 0.15-0.27×),
  Fissure's Fault Line by Wide Fissure (a crack through the pack lands its bursts on the boss: 4.2×), Twister's Cyclone
  by Vortex (a twister circling him never reaches the boss), Volcano's Ash Field by Lava Bombs, Poison Creeper's
  Spores to the 3 nearest, Summon Dire Wolf's Corpse Feast by Frenzied, Carrion Vine's Strangle by Nourish and Spirit
  of Barbs' Spiked Pack by Bramble.
- **Werewolf's Jugular and Werebear's Crushing** double Rabies on what they strike: his forms' damage on a boss is
  mostly Rabies, so a harder claw alone moved nothing.
- **Element options:** Werewolf's Rime Claws and Fury's Frost Fangs are Storm Claws and Storm Fangs (lightning: the
  cold immunes in Hell's packs), at +5% and -18%; Frost Wolves +35%, Molten Stomp +42%.
- **Judged by play:** Oak Sage, Heart of Wolverine and Spirit of Barbs (they deal nothing), the vines' six (their
  meals heal and haste, and the arena has no corpses for them), Werebear's Thick Hide and Maul's Retaliate (nothing
  strikes the arena's hero).

### Firestorm (base, ground trail, evolves into Molten Boulder)
Already: 3 trails fanned at the nearest, flames that burn 1.2 s (druid.ts:2025, :1751).
- **Wildfire**: 6 trails in a ring around him, each flame 45%. `horde`
- **Firewall**: one trail straight at the toughest, flames twice as wide, 2.5×. `boss`
- **Frostfire**: half of each flame is cold and chills. `even`

### Arctic Blast (base, cone of shards)
Already: 2 waves of 5 piercing shards in a fan, chilling (druid.ts:2050-2066).
- **Frost Ring**: the shards fly out all round him (10 a wave), 45% each. `horde`
- **Ice Lance**: each wave fuses into one lance twice as far, 4× a shard, a 0.4 s freeze. `boss`
- **Dragon Breath**: half fire, each shard leaving a small flame where it ends. `even`

### Fissure (base, ground bursts, evolves into Volcano)
Already: about 18 bursts at random spots under the thickest pack for 1.6 s (druid.ts:2081-2101).
- **Fault Line**: the bursts spread along a crack twice as long, from him through the pack. `horde`
- **Rift**: half the radius, centred on the toughest. `boss`
- **Quake**: the bursts erupt round him as he moves, for 3 s, 55% each. `even`

### Twister (base, seeking, evolves into Tornado)
Already: 4 piercing twisters that wander toward the toughest and stun 0.5 s (druid.ts:2115-2137).
- **Gale**: twice as many, faster, 45% each, no stun. `horde`
- **Dust Devil**: one great twister at 3.4×, a 1 s stun. `boss`
- **Cyclone**: the twisters circle him 3 s instead of seeking, 70%. `even`

### Raven (base summon, evolves into Spirit Wolf)
Already: up to 5 ravens, 12+ pecks each (druid.ts:2155).
- **Murder**: up to 9, each at 50%. `horde`
- **Nightwing**: one great raven, 3× life, 4× a peck, pecking without end. `boss`
- **Blinding**: pecks blind 2 s (D2's own Raven), -25%. `even`

### Poison Creeper (base summon, evolves into Carrion Vine)
Already: up to 3 creepers that poison what they bite (druid.ts:2169).
- **Thicket**: up to 6, each at 50% poison and life. `horde`
- **Strangler**: one creeper whose bite holds 1 s, 2.5× poison. `boss`
- **Spores**: each bite puffs a 60 poison cloud on all near; the bite's poison 45%. `even`

### Oak Sage (base spirit, evolves into Heart of Wolverine)
Already: +life while it follows him; no damage (druid.ts:2181). Its options change when and on whom, never how much.
- **Deep Roots**: double below 50% life, half above. `even`
- **Sap**: no extra maximum life; 2% of his life regenerated a second instead. `even`
- **Heartwood**: his summons take the boon in full, he half. `even`

### Werewolf (base form, evolves into Fury)
Already: a claw at the toughest in reach, swept at 60% through that side (druid.ts:2200).
- **Rend**: the sweep goes all round him; the claw -20%. `horde`
- **Jugular**: no sweep; the claw +40%. `boss`
- **Rime Claws**: half cold and chills. `even`

### Werebear (base form, evolves into Maul)
Already: a heavy paw splashing 60% within 70, knockback, 25% less damage taken (druid.ts:2215).
- **Wide Swipe**: twice the splash radius; splash 40%, paw -10%. `horde`
- **Crushing**: no splash; paw +40%, stuns 0.3 s. `boss`
- **Thick Hide**: 40% less damage taken, but 25% slower swings. `even`

### Molten Boulder (evolved, rolling)
Already: 2 piercing boulders with knockback, a fire trail and a 60 burst where each stops (druid.ts:2233-2274).
- **Avalanche**: 4 smaller boulders in a fan, 55%, no end burst. `horde`
- **Magma Core**: one huge boulder, half speed, twice the size, 2.4×, a burst twice as wide. `boss`
- **Rebound**: it rolls back to him, hitting again; no burst, -25%. `even`

### Volcano (evolved, evolves into Armageddon)
Already: a volcano under the thickest pack for 5.5 s, throwing rocks 20-130 out (druid.ts:2289).
- **Ash Field**: the rocks over twice the area. `horde`
- **Caldera**: it rises under the toughest, every rock within 50 of it. `boss`
- **Lava Flow**: each rock leaves burning ground 2 s; rocks -40%. `even`

### Armageddon (evolved, rain round him)
Already: 10 s of rocks on monsters near him, a third on the toughest, 30% leaving fire (druid.ts:2321).
- **Scorched Earth**: random monsters only, every rock leaving fire, -20%. `horde`
- **Wrath**: every rock on the toughest near, -30%. `boss` (check first: likely too strong)
- **Hailstorm**: half cold and chills. `even`

### Tornado (evolved, seeking, evolves into Hurricane)
Already: 3 piercing tornadoes that wander and stun 0.6 s (druid.ts:2347-2372).
- **Maelstrom**: they drag what they pass toward their path instead of stunning, -25%. `horde`
- **Eye of the Storm**: one that reaches an elite or boss stops on it and strikes every 0.4 s at 35%. `boss`
- **Firenado**: half fire, leaving short flames behind. `even`

### Hurricane (evolved, storm round him)
Already: a 160 storm round him for 10 s, cold every 0.3 s (druid.ts:2384) — already a mantle.
- **Gale Force**: radius 240, gusts -40%. `horde`
- **Eye Wall**: radius 90, gusts +60%. `boss`
- **Squall**: one big gust every 2 s (the same total) that pushes monsters out. `even`

### Summon Spirit Wolf (evolved summon, evolves into Dire Wolf)
Already: up to 5 spirit wolves whose bites sweep at 60%, plus the ravens (druid.ts:2405).
- **Legion**: up to 9, each 55% bite and life. `horde`
- **Champion**: 2, each 2.5×. `boss`
- **Frost Wolves**: half of each bite cold and chills. `even`

### Summon Dire Wolf (evolved summon, evolves into Grizzly)
Already: up to 3 dire wolves, +life to the pack (druid.ts:2422).
- **Legion**: up to 6, each 45%. `horde`
- **Fenris**: one dire wolf, 3× bite and life, bites stun 0.3 s. `boss`
- **Corpse Feast**: they eat fresh corpses (D2's own), each meal healing them and +40% for 5 s; base bite -25%. `horde`

### Summon Grizzly (evolved summon, the endgame pack)
Already: a grizzly that splashes and lifts the pack's damage, with the wolves and ravens kept (druid.ts:2439).
- **Wild Pack**: no grizzly; +4 spirit wolves and +2 dire wolves, keeping its +damage. `horde`
- **Alpha**: the grizzly and ravens only, the grizzly 2.5× and its swipe stuns 0.5 s. `boss` (check first: likely too strong)
- **Rabid Pack**: every bite and swipe poisons 4 s and spreads as Rabies does; blows -20% physical. `even`

### Carrion Vine (evolved vine, evolves into Solar Creeper)
Already: eats corpses within 280, each meal healing him; 2 creepers stay (druid.ts:2458).
- **Corpse Bloom**: each corpse eaten bursts into a 70 poison cloud; meals heal half. `horde`
- **Strangle**: grabs the toughest living monster, holding 2 s and poisoning, healing only from what it kills. `boss`
- **Hoard**: meals stored, up to 5, all healing at once below 35% life. `even`

### Solar Creeper (evolved vine)
Already: each corpse eaten gives 6% faster recharge for 5 s, up to 5 (druid.ts:2477).
- **Sunburst**: each meal also bursts fire 60 round the corpse; half the haste. `horde`
- **Long Day**: stacks last 15 s, capped at 3, holding through a boss fight. `boss`
- **Stillness**: no corpses; a stack a second standing still, all lost on moving. `even`

### Heart of Wolverine (evolved spirit, evolves into Spirit of Barbs)
Already: +damage to his blows and his summons', and Oak Sage's life (druid.ts:2495).
- **Pack Heart**: scales with monsters within 200, ×0.5 alone to ×1.5 at 15+. `horde`
- **Hunter's Heart**: ×1.6 against elites and bosses, ×0.6 against the rest. `boss`
- **Lone Wolf**: ×1.8 on his own blows, none on his summons. `even`

### Spirit of Barbs (evolved spirit)
Already: thorns on whatever strikes him, and Wolverine's boons (druid.ts:2507).
- **Thorn Nova**: thorns stored and released every 2 s as a 120 nova (watch it in Terror). `horde`
- **Vengeance**: thorns 2.5× below 40% life, 0.5× above. `even`
- **Spiked Pack**: his summons return thorns at 60% of his, he 60%. `even`

### Fury (evolved form)
Already: 5 blows a flurry over those in reach, or all on a boss, each swept at 60% (druid.ts:2522).
- **Rampage**: each kill in a flurry adds a blow (up to +3); blows -20%. `horde`
- **Lacerate**: blows leave a stacking bleed of 50% over 3 s; the hit -25% (Open Wounds' bleed). `boss`
- **Frost Fangs**: half cold and chills. `even`

### Maul (evolved form, evolves into Shock Wave)
Already: each blow adds a charge, up to 13; full charges stun; the paw splashes (druid.ts:2538).
- **Quake Paw**: the splash grows with charges to 2×; base blow -15%. `horde`
- **Grudge**: charges build on one monster only, reset on a switch, +60% each. `boss`
- **Retaliate**: charges come from being struck, not from blows. `even`

### Shock Wave (evolved form)
Already: every 3rd swing a stomp carries the blow within 190 with a 1.5 s stun (druid.ts:2562).
- **Earthquake**: radius 300, every 4th swing, -30%. `horde`
- **Tremor**: radius 95, +60%, a 2.5 s stun. `boss`
- **Molten Stomp**: half fire, leaving a ring of burning ground. `even`

---

## Paladin

Every aura is a passive here (paladin.ts:2015), and all his drafted auras run at once at full strength. So the auras
get options too: each keeps its own, and they all run together. Two rules from the drafts:

- **No option raises what a holy aura adds to his attacks.** That added damage is the stack's real multiplier (+282%
  to +442% of the Zealot's boss damage). A holy aura's options change its pulse only.
- **The buff auras share one pool** (Might, Concentration and Fanaticism all add into `mastery.physical`): a Crowd or
  Duel option scales that aura's own share, never the pool.
- His melee kit is already 4.5-8.3× the boss median: its boss options (Zeal's Focus, Passion's Fervor, Rusthandle's
  Duel, Herald's Lance) and the buff auras' (Might's and Fanaticism's Duel, Concentration's Momentum) are measured
  first, or halved.
- Gear's and the mercenary's auras of the same id take no option.

Built seventh (`skillModTable.ts`, `classes/paladin.ts`), measured and tuned in Hell and Terror 1: every option of his
active skills keeps to its lean in both. The auras' options, Holy Shield's and Conversion's are `byPlay`: the ladder
measures a cast, and they are passives or ride his other skills. Changes from the drafts below, made while building:

- **The ladder's boss can't fall** (`MOD_BOSS_LIVES`, 20 lives) **and gear's Crushing Blow is off there**: his melee
  felled the act boss inside the boss measure, and Crushing Blow came to most of his physical damage on him, so every
  boss option read 1.00. With both, Zeal's Focus reads 1.15 on the boss and Charge's Lance 1.27.
- **Wider doesn't pay** (his auras already hold the pack): both hammers' Wide Spiral became Swarm (2 more hammers,
  70-72% each) and Exile's Wider became Echo (the blast rings again, 52% each).
- **Replaced:** Fist of the Heavens' Halo (orbiting bolts read 3.9× the pack, 0.08× the boss) by Twin Strike;
  Rusthandle's Duel (all four bursts on the toughest read 0.05× the pack) by two 60% bursts on an elite or boss;
  Charge's and Holy Charge's Lance by a 1.6× end blow on an elite or boss (an unhurt dash lost the pack). Charge's
  Arrival keeps its blow and blasts the others (a blast in its place read 0.47× the boss); Vengeance's Focused keeps a
  70% splash (none read 0.17× the pack); Rusthandle's Cascade arcs beyond the splash, not inside it (it reached no one
  new). Holy Edge is magic +10% on Zeal and Smite and lightning -8% on Passion and Alma Negra (Zeal's lightning read
  1.5× the boss through Conviction).
- **Side hits** (Cleave, Rebound, Bloodletting, Burst, Sweep, Whirl, Sundering) are plain damage, no crit or Crushing
  Blow.
- **Lean changed by measurement:** both hammers' Swarm, Blessed Hammer's Tight Orbit, Smite's Pin, Sacrifice's and
  Bloodrise's Martyr, Holy Charge's Crusade and Exile's Echo are even.
- **Simplified:** Might's and Vigor's Rally lift his converted, not the mercenary; Meditation's Contemplation heals
  0.4% of life a second; Blessed Aim's Sundering and Stunning roll on the aura's share of crits; gear's aura of the
  same id takes the option (the levels merge before it applies).

### Blessed Hammer (projectile)
Already: 1-4 hammers spiral out, piercing; a boss is struck again every 0.2 s while one passes (paladin.ts:1232).
- **Wide Spiral**: widens 50% faster, lives 20% longer; -25%. `horde`
- **Tight Orbit**: circles at a fixed 60, twice as fast, re-striking each turn; -45%. `boss`
- **Return**: at the end of its spiral it flies straight back through him; each pass 60%. `even`

### Holy Bolt (projectile)
Already: bolts at the nearest, piercing 1-3, double on the undead (paladin.ts:1294).
- **Fan**: 5 bolts in a 40° fan, -45% each. `horde`
- **Lance**: one slow bolt at the toughest with the volley's damage +15%, no pierce, a small burst. `boss`
- **Ricochet**: bounces to the nearest within 120 as often as it would pierce, -10%. `even`

### Zeal (melee)
Already: 2-6 blows round the monsters in reach, the toughest first; all on a boss (paladin.ts:1540).
- **Cleave**: each blow also strikes within 60° behind its target at 40%; blow -20%. `horde`
- **Focus**: every blow on the toughest in reach until it falls, +10%. `boss`
- **Holy Edge**: half of each blow lightning (Might and Fanaticism raise only the physical half). `even`

### Charge (movement)
Already: a dash through his path, a 1.5× blow at the end, and home again (paladin.ts:1559).
- **Arrival**: the end blow becomes a holy blast within 90; cooldown +40%. `horde`
- **Lance**: those in his path shoved aside unhurt; the end blow 2.5× and it stuns. `boss`
- **Trail**: the path burns 2.5 s; dash hits -30%. `even`

### Holy Shield (buff; two options, Exile replaces it at the endgame)
Already: +block, +defense, smites what it blocks (paladin.ts:1591).
- **Retribution**: each block releases a holy nova (90) at most once a second; a third less block. `horde`
- **Ward**: a blocked missile flies back at its shooter instead of the smite. `even`

### Smite (melee)
Already: a bash on the toughest in reach, knockback 50, a stun (paladin.ts:1626).
- **Rebound**: the monster knocked back strikes those it flies into at 30%; bash -15%. `horde`
- **Pin**: no knockback, twice the stun. `boss`
- **Holy Edge**: half the bash is magic. `even`

### Sacrifice (melee)
Already: a heavy blow for 1% life, held back below 40% (paladin.ts:1640).
- **Bloodletting**: the spurt splashes 40% within 50; blow -20%. `horde`
- **Martyr**: costs 3% life, held back only below 20%; +1% damage per 1% of life missing. `boss`
- **Atonement**: costs no life, never held back; -30%. `even`

### Vengeance (melee, three elements)
Already: fire, cold and lightning on the toughest, half of each within 40 (paladin.ts:1324).
- **Burst**: the splash reaches 90 at 35%. `horde`
- **Focused**: no splash; the struck takes 1.3×. `boss`
- **Attuned**: the whole blow becomes the element the target resists least; -25%. `even`

### Conversion (summon)
Already: turns the strongest ordinary monster within 220 (cap 1-3), then it turns back (paladin.ts:1366).
- **Legion**: twice the cap, each for half as long. `horde`
- **Fealty**: can turn champions (not bosses); cap 1. `boss`
- **Redeemed**: at its end it dies in a holy blast (his experience) instead of turning back; -25% duration. `even`

### Zakarum's Hand (evolved, projectile)
Already: 4 hammers, faster and wider (paladin.ts:1728).
- **Wide Spiral**: +50% growth, +20% life; -25%. `horde`
- **Tight Orbit**: a fixed ring at 70, twice as fast, re-striking; -45%. `boss`
- **Hammerfall**: 3 hammers, each crashing at the end of its spiral in a 60 burst for a full hammer. `even`

### Fist of the Heavens (evolved)
Already: a sky bolt on the toughest and one random target, each bursting into 8 holy bolts (paladin.ts:1747-1773).
- **Storm**: sky bolts on 4 random targets at 55%, 4 holy bolts each. `horde`
- **Judgement**: one on the toughest at 1.8×, 4 holy bolts. `boss`
- **Halo**: the holy bolts orbit the struck spot 1.5 s instead of flying out. `even`

### Passion (evolved, melee)
Already: 6 blows on one target until it falls, a 15% cleave in 60° (paladin.ts:1790-1816).
- **Sweep**: the cleave 40% within 90°; blow -20%. `horde`
- **Fervor**: no cleave; each blow on the same monster +6%, reset on a switch. `boss`
- **Holy Edge**: half lightning. `even`

### Herald of Zakarum (evolved, movement)
Already: 3 chained charges with a holy burst (70) at each stop (paladin.ts:1847).
- **Crusade**: 5 charges, bursts -40%. `horde`
- **Lance**: one charge at the toughest carrying the three's damage +10%, with a stun. `boss`
- **Trail**: no bursts; every dash leaves blessed ground burning 2 s. `even`

### Exile (evolved, shield and blast)
Already: Holy Shield for good, and a holy blast within 150 every 4 s (paladin.ts:1885-1895).
- **Wider**: radius 230, -40%. `horde`
- **Focused**: radius 80, every 2 s. `boss`
- **Retribution**: no timed blast; each block sets it off, at most every 0.8 s. `even` (the arena, unstruck, reads it as 0)

### Rusthandle (evolved, melee)
Already: a Vengeance burst on up to 4 in reach; a lone boss takes one (paladin.ts:1920-1930).
- **Cascade**: each burst arcs to 2 more within 120 at half, instead of the splash. `horde`
- **Duel**: all 4 bursts on the toughest at 35% each. `boss`
- **Attuned**: each burst the element its target resists least; -25%. `even`

### Alma Negra (evolved, melee; no boss option, HOR-2290: a boss takes Smite's bash alone)
Already: Smite's bash and a 20% shockwave within 75, all stunned (paladin.ts:1948-1966).
- **Wide Wave**: radius 130, a 12% wave. `horde`
- **Fault Line**: the wave runs 200 in a line behind the target at 35% instead. `even`
- **Holy Edge**: half the bash and wave magic. `even`

### Bloodrise (evolved, melee)
Already: Sacrifice's blow and a 30% sweep in 60° (paladin.ts:1987-2009).
- **Whirl**: the sweep all round at 22%. `horde`
- **Martyr**: as Sacrifice's. `boss`
- **Hemorrhage**: the sweep opens wounds for 45% of the blow over 3 s instead. `even`

### Might (buff aura)
- **Crowd**: ×0.5 alone, up to ×1.5 with 10+ within 200. `horde`
- **Duel**: ×1.4 on champions and bosses, ×0.6 on the rest. `boss`
- **Rally**: also lifts his converted and his mercenary; his own -30%. `even`

### Holy Fire (damage aura; already pulses)
- **Pyre**: a monster slain in it bursts for a pulse within 60 (no chains); pulse -30%. `horde`
- **Focused**: -50% radius, +70% pulse. `boss`
- **Trail**: the ring at half; where he walks the ground burns 2 s. `even`

### Holy Freeze (damage and slow aura)
- **Wider**: +70% radius, -40% pulse (the slow unchanged). `horde`
- **Glacier**: no constant slow; every 3 s a frost nova holds everything still 0.6 s, with 3 pulses' damage. `even`
- **Deep Freeze**: -50% radius; the slow 70%, the pulse ×1.6. `boss`

### Holy Shock (damage aura)
- **Arc**: no ring; each pulse chains from him through up to 8 monsters 150 apart at ×1.5. `boss`
- **Wider**: +70% radius, -40% pulse. `horde`
- **Thunderhead**: one strike every 3 s at ×3 that stuns 0.3 s. `even`

### Concentration (buff aura)
- **Bloodrush**: starts at half; +5% a kill within 250, up to ×1.5, fading after 3 s without one. `horde`
- **Momentum**: starts at half, ×1.5 over 6 s of fighting, reset 2 s after nothing is in reach. `boss`
- **Steadfast**: half strength, but nothing slows or chills him while it's up. `even`

### Fanaticism (buff aura)
- **Crowd**: its haste ×0.5 alone, up to ×1.5 with 10+ within 200. `horde`
- **Bloodlust**: doubled below 50% life, halved above. `even`
- **Duel**: full while a champion or boss is within 300, half otherwise. `boss`

### Conviction (debuff aura)
- **Wider**: +80% radius, -40% strength. `horde`
- **Brand**: no ring; marks the toughest within 400 at ×1.5. `boss`
- **Lingering**: monsters keep it 3 s after leaving; -25%. `even`

### Thorns (reactive aura)
- **Bramble**: what it sends back also splashes 50% within 60 of the attacker; -20%. `horde`
- **Spite**: missiles that hit him are sent back too, at half. `even`
- **Duel**: ×2 against champions and bosses, ×0.5 against the rest. `boss`

### Blessed Aim (buff aura)
- **Sundering**: a crit splashes 50% within 50; -30% chance. `horde`
- **Executioner**: crits only on champions and bosses, at ×1.6 chance. `boss`
- **Stunning**: crits stun 0.4 s; -25% chance. `even`

### Vigor (defensive aura)
- **Stride**: doubled while no monster is within 120, nothing when one is. `even`
- **Flight**: doubled below 40% life, halved above. `even`
- **Rally**: also hastens his converted and his mercenary; his own -30%. `even`

### Defiance (defensive aura)
- **Last Stand**: ×2 below 40% life, ×0.5 above. `even`
- **Bulwark**: 40% of it, +15% for each monster in melee reach. `even`
- **Rebuke**: half of it; each physical blow he takes knocks its attacker back 30. `even`

### Prayer (defensive aura)
- **Vigil**: ×2.5 below 40% life, ×0.5 above. `even`
- **Reserve**: banks its healing above 60% life (up to 8 s of it) and releases it at once below. `even`
- **Benediction**: also heals his converted and his mercenary; his own -30%. `even`

### Resist Fire, Resist Cold, Resist Lightning (defensive auras; two options each)
- **Absorb**: half the resistance; 10% of that element's damage heals him instead. `even`
- **Retort**: -20 resistance; a hit of that element bursts it on monsters within 100 (2 s cooldown). `even`

### Salvation (defensive aura; two options)
- **Last Stand**: ×1.5 below 40% life, ×0.6 above. `even`
- **Absorb**: as the resist auras, for all three, at 6%. `even`

### Cleansing (defensive aura; two options)
- **Purge**: nothing over time; every 4 s it clears poison, chill and curses on him at once. `even`
- **Shared**: also cleanses his converted and his mercenary; his own -40%. `even`

### Meditation (defensive aura; two options; a dead pick at the Hell cap today, and an option must not quietly fix it)
- **Rapture**: doubled 5 s after a champion or boss falls, half otherwise. `boss`
- **Contemplation**: no haste; each cast heals 0.4% life. `even`

### Redemption (defensive aura; two options)
- **Ascension**: no healing; every 12 souls redeemed release a holy burst within 120. `horde`
- **Sacrament**: only champions and bosses redeem, always, for ×8. `boss`

### Sanctuary (damage aura)
- **Hallowed**: no throw; the undead in it take ×2 and stay in reach. `even`
- **Wider**: +60% radius, -35%. `horde`
- **Consecrate**: hurts every monster, not only the undead, at 35%, no throw (a fourth holy pulse: measure). `horde`
