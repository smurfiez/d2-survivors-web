# Mercenaries: D2's four hirelings, with skills the player picks (HOR-179)

**Status:** design for the user's approval. No code yet. The phase tickets (§11) are filed once it's approved.

The user un-deferred mercenaries on 21 Oct. Their five requirements, each kept here:

1. **All four of D2's hirelings:** the Rogue Scout (Act I, Kashya), the Desert Mercenary (Act II, Greiz), the Iron Wolf
   (Act III, Asheara) and the Barbarian (Act V, Qual-Kehk).
2. **The player picks the skills,** instead of hireling.txt's fixed skills per type, difficulty and variant.
3. **All four worth taking.** In D2 the Act II mercenary is by far the best, for his auras.
4. **D2's gear:** each type's weapon kinds, a helm and body armor, and the Iron Wolf's shield, with D2's requirements read
   against the mercenary's own level and stats.
5. **A portrait and a panel:** D2's portrait frame at the top left with its life bar, and **O** opens D2's hireling
   panel: his gear, stats and skills.

D2 1.14 comes first, then the genre ([How we work](../working.md)). D2's numbers come from the player's own files,
read for this doc from a 1.14 install. They are hireling.txt, monstats.txt, monstats2.txt, monsounds.txt,
itemtypes.txt and inventory.txt. Where 1.14 is too thin to pick from, the second source is D2R's patch 2.4 (Feb 2022).
That patch is Blizzard's own rework of the hirelings, and its changes are listed in the sources at the end.

## In short

- **Hiring.** Kashya hires all four types in the camp. Each type opens once the save first reaches its act. A merc costs
  a tenth of hireling.txt's price, once, and the first Rogue is free after Blood Raven falls. One merc at a time per
  class; a dismissed one waits with Kashya, gear and picks on him, and comes back free.
- **Picks.** Each type has a pool (§2): 5, 7, 11 and 6 skills. A merc carries **two picks**, as every 1.14 hireling
  carries two skills.
  - Each pick opens at its D2 required level and levels by hireling.txt's own curve.
  - A merc carries at most one aura.
  - Picks change freely in the camp.
- **Level.** His level is the hero's, never above it (D2's cap). He joins a run at his type's D2 hire level: the Rogue
  at 3, the Desert Mercenary at 9, the Iron Wolf at 15 and the Barbarian at 28.
- **Balance.** The four get four roles: ranged and control, aura support, caster, and melee tank.
  - Each type has one pick that lifts the hero's own damage. That is where D2's Act II dominance came from.
  - A merc adds about +15% to the median build, and never more than +35%. The ladder measures it with a merc column
    for each build.
- **He fights as D2's merc does,** whether the hero moves or not, and **monsters attack him**, as D2's do. The AFK gate
  holds by measurement: every AFK arm plays with each type, and a merc that keeps an AFK hero alive longer is paid back
  on his numbers or the threat side (§3.6).
- **Gear.** He has D2's four slots and D2's weapon kinds, with D2's Level, Strength and Dexterity requirements against
  his own stats. Gear he can't use yet may be worn: it reads red and gives nothing until he meets it.
- **UI.** The portrait sits in D2's top-left corner and its life bar is D2's. O (or a click on the portrait) opens D2's
  hireling panel, `NpcInv.dc6`, beside the inventory. Every piece of that art is in the player's files.
- **Phase 1** is the Rogue Scout alone: hired at Kashya, following, fighting, attacked and dying, with the portrait and the AFK arms played with her.

## 1. Hiring

- **Who hires.** Kashya, alone, in our Rogue Encampment ([camp.md](../reference/camp.md)).
  - Her click opens her menu, in D2's white lines from `npcMenu.ts`: **Hire**, **Resurrect** (only while he's dead,
    with its price) and **Cancel**.
  - Today she says "Mercenaries: Soon™" (`camp.ts` `MERCENARIES_SOON`). That line goes.
  - In D2 each captain hires his own men: Kashya, Greiz, Asheara and Qual-Kehk. Our camp is Act I's town alone, so
    Kashya's list carries the other captains' men too. Its hover names who sent them: "Sent by Greiz".
- **When each type opens.** As in D2, where a captain's men are hired once his town is reached. A type opens for the
  whole save the first time any hero reaches its act:
  - the **Rogue Scout** from the start;
  - the **Desert Mercenary** once Andariel falls;
  - the **Iron Wolf** once Duriel falls;
  - the **Barbarian** once Act V is reached, after Diablo.

  A new player meets the Rogue first and the others over the first runs. Kept in one small field, `Save.hireOpen`, the
  furthest act reached (§4.5).
- **The first Rogue is free** once Blood Raven has fallen. That is D2's own reward for Sisters' Burial Grounds. Blood
  Raven falls in every Act I, so a new player has a merc within a run or two.
- **The list.** Choosing Hire turns her menu into D2's hire list: one line for each open type, with his D2 name, type and
  price.
  - The names come from D2's string tables through hireling.txt's NameFirst and NameLast ranges. There are 41 Rogue
    names, 21 Desert, 20 Iron Wolf and 67 Barbarian.
  - The names roll anew after each of the class's runs, as D2's list does each game.
  - The hover box is D2's hire box: his level (or "Joins at level 28"), life, damage, defense, resistances and his
    pool's skill icons.
  - A click asks with D2's popup and hires.
- **The price.** He's paid once, at a tenth of hireling.txt's Gold for the type on Normal: **10** (Rogue Scout), **35**
  (Desert Mercenary), **100** (Iron Wolf) and **900** (Barbarian).
  - A tenth, as for resurrection (§4.3): gold comes here at about a tenth of D2's pace. D2's own 9,000 for the Barbarian
    was about one and a half Normal runs' gold here, too much (the user, 21 Oct). 900 is about a seventh of one.
  - D2 also raises the price with the merc's level, because a D2 player re-hires as he outgrows a merc.
  - Here his level is always the hero's (§4.1). There's nothing to outgrow, so there's one price.
- **One at a time.** One merc fights for a class at once. Gear here belongs to the class (`Save.equippedByClass`), and
  the class's kept heroes share it, so they share him too (§4).
- **Swapping keeps the old one, with his gear** (the user, 21 Oct). Hiring another type dismisses the one you have, but
  he isn't gone:
  - he waits with Kashya, his gear still on him and his picks and name kept;
  - her list shows him first, marked as yours, and taking him back is free;
  - a class keeps at most one merc of each type, four in all. Hiring a new merc of a type you've dismissed replaces that
    one, and D2's popup warns first that his gear goes with him.
  - D2 keeps only the merc you have and loses the old one's gear. Here nothing a player put on a merc is lost by
    switching.
  - A new merc starts with his type's 1.14 Normal picks (§2.2).

## 2. The four types and their skill pools

Each pool is that type's skills across every hireling.txt variant and difficulty, plus what D2R 2.4 added to the type.
Every skill in the pools is already one of our classes' skills, so a merc's skill casts the same art and numbers (§6.3).

The columns:
- **Opens:** the skill's D2 required level (`classes/reqLevels.ts`), read against his level.
- **Level at 30 / 60 / 90:** the D2 level hireling.txt's curve gives at merc level 30, 60 and 90, then ours (§2.3).

### Rogue Scout (Act I): ranged, an element, crowd control

Her attack is her bow (monstats' RogueMissile).

| Skill | From | Opens | What it does for the hero | Level at 30 / 60 / 90 (D2 → ours) |
|---|---|---|---|---|
| Inner Sight | 1.14, every Rogue | 1 | Monsters near her take more damage (our Amazon's passive) | 9 / 19 / 29 → 2 / 5 / 7 of 5 |
| Fire Arrow | 1.14, Fire Rogue | 1 | Her own fire damage | 9 / 19 / 29 → 4 / 8 / 12 of 8 |
| Cold Arrow | 1.14, Ice Rogue | 6 | Cold damage that slows | 4 / 8 / 12 |
| Exploding Arrow | D2R 2.4, Fire Rogue | 12 | Fire bursts among the pack | 4 / 8 / 12 |
| Freezing Arrow | D2R 2.4, Ice Rogue | 30 | A cold burst that freezes a pack | 4 / 8 / 12 |

### Desert Mercenary (Act II): one aura, and Jab

Jab is his attack skill in every hireling.txt row. Without it he thrusts plainly.

| Skill | From | Opens | What it does for the hero | Level at 30 / 60 / 90 |
|---|---|---|---|---|
| Jab | 1.14, every Desert Mercenary | 1 | His own spear damage | 9 / 19 / 28 → 4 / 8 / 11 of 8 |
| Prayer | 1.14, Combat (Normal, Hell) | 1 | Heals her | 7 / 14 / 18 → 2 / 4 / 5 of 5 |
| Defiance | 1.14, Defensive (Normal, Hell) | 6 | Raises her defense | 2 / 4 / 5 |
| Blessed Aim | 1.14, Offensive (Normal, Hell) | 12 | Her weapon hits crit more (HOR-745) | 2 / 4 / 5 |
| Thorns | 1.14, Combat (Nightmare) | 6 | Monsters that strike her take damage back | 2 / 4 / 5 |
| Holy Freeze | 1.14, Defensive (Nightmare) | 18 | Slows and chills the monsters round him | 2 / 4 / 5 |
| Might | 1.14, Offensive (Nightmare) | 1 | Her physical damage | 2 / 4 / 5 |

D2 1.14 offers three of the six auras on each difficulty. D2R 2.4 offers all six on Nightmare and Hell. Here all six are
picks from the start. A merc carries one aura, as every D2 merc does, so in practice his picks are Jab and an aura. The
aura is the choice.

### Iron Wolf (Act III): a caster in every element

hireling.txt calls him the Eastern Sorceror. His attack is a sword swing. In D2 he blocks nothing with his shield.

| Skill | From | Opens | What it does for the hero | Level at 30 / 60 / 90 |
|---|---|---|---|---|
| Fire Bolt | D2R 2.4, Fire | 1 | His own fire damage | Fire Ball's: 3 / 7 / 11 of 8 |
| Fire Ball | 1.14, Fire | 12 | Fire bursts | 8 / 18 / 28 → 3 / 7 / 11 |
| Inferno | 1.14, Fire (D2R took it out) | 6 | A stream of fire | 10 / 20 / 30 → 4 / 8 / 12 |
| Enchant | D2R 2.4, Fire (on himself, the hero and allies) | 18 | Fire damage on her weapon hits | Fire Ball's: 2 / 5 / 7 of 5 |
| Glacial Spike | 1.14, Cold | 18 | A burst that freezes | 3 / 8 / 13 → 1 / 3 / 5 |
| Ice Blast | 1.14, Cold's third skill, never cast there | 6 | Freezes one monster | Glacial Spike's: 1 / 3 / 5 |
| Frozen Armor | 1.14, Cold | 1 | His defense; chills what strikes him | 6 / 16 / 26 → 2 / 6 / 10 |
| Chilling Armor | D2R 2.4, Cold (in Frozen Armor's place) | 24 | His defense; bolts at missiles | Frozen Armor's: 2 / 6 / 10 |
| Charged Bolt | 1.14, Lightning | 1 | Lightning bolts that wander | 6 / 11 / 16 → 2 / 4 / 6 |
| Lightning | 1.14, Lightning | 12 | A lightning line | 7 / 17 / 27 → 3 / 7 / 11 |
| Static Field | D2R 2.4, Lightning | 6 | Takes a share of what's round him, bosses included | Lightning's: 3 / 7 / 11 |

### Barbarian (Act V): melee, the most life, a tank

There are two looks: monstats' `act5hire2` with one sword (one- or two-handed), and `act5hire1` with two one-handed
swords once Frenzy is picked. These are D2R 2.4's two Barbarians.

| Skill | From | Opens | What it does for the hero | Level at 30 / 60 / 90 |
|---|---|---|---|---|
| Bash | 1.14 | 1 | His own blows, knocking back | 4 / 14 / 21 → 2 / 6 / 8 of 8 |
| Stun | 1.14 | 12 | Stuns what he strikes | 3 / 11 / 17 → 1 / 4 / 7 |
| Battle Cry | D2R 2.4, two-handed | 18 | Monsters round him lose defense and damage | Stun's: 1 / 4 / 7 |
| Frenzy | D2R 2.4, two swords | 24 | Faster blows with both swords | Bash's: 2 / 6 / 8 |
| Taunt | D2R 2.4, two swords | 6 | Draws a monster off her onto him, and weakens it | Stun's: 1 / 4 / 7 |
| Iron Skin | D2R 2.4, two swords | 18 | His defense | Stun's: 1 / 3 / 4 of 5 |

### 2.1 Slots

- **Two picks for every type.** Every 1.14 hireling carries two skills. Two picks keep the choice lean and still make a
  build.
- **Each pick opens at its own D2 required level,** read against his level, as the hero's skills open at theirs
  ([runs.md](../reference/runs.md#level-ups-and-skills)).
  - So the picks carry a timing cost. The Ice Rogue's Freezing Arrow waits for level 30, where Cold Arrow comes at 6.
  - Picked early, the slot shows dimmed with "Opens at level 30".
- **His attack takes no slot.** It's what he does between picks and before they open.
- **At most one aura** (the Desert Mercenary's six), as D2 gives a merc one.

### 2.2 Choosing and changing

- **In the camp, freely.** Picks change in his panel (§7.2) as often as the player likes.
  - In D2, a different template means re-hiring at full price.
  - Here picks stand in for D2's variants, which a D2 player chose freely at hire. A price would only stop players
    trying things.
- **In a run, read-only,** as the skill tree is (T).
- **A new hire's picks** are his type's 1.14 Normal template:
  - Rogue: Fire Arrow and Inner Sight;
  - Desert Mercenary: Jab and Prayer;
  - Iron Wolf: Fire Ball and Inferno;
  - Barbarian: Bash and Stun.
- **Akara's reset** ([camp.md](../reference/camp.md#its-people)) is the hero's and doesn't touch him.

### 2.3 How picks level

- **D2's own curve.** A pick's D2 level is hireling.txt's for that skill: the row at or below his level, its Level, plus
  Lvl/Lvl (in 32nds) for each level past the row. A skill D2R added takes the curve of its type's skill named in the
  pool table.
- **Onto our scale.** That D2 level becomes ours through `gearHooks.ts` `gameLevel`, its share of D2's 20 hard points.
  This is the conversion gear's +skills already use.
  - A Rogue at level 60 has Fire Arrow at D2's 19, which is our 8.
  - A Desert Mercenary at 90 has his aura at D2's 18, which is our 5.
- **His gear's +skills add on top**, as D2's do on a merc:
  - +all skills, and +to one of his own skills;
  - D2R 2.4's class +skills for the two types that take them: +Amazon skills for the Rogue, +Barbarian skills for the
    Barbarian.
  - The hero's +skills never reach him. He isn't her skill, unlike a summon (HOR-1033).
- **Past our max level.** D2's curves reach levels 20 to 30 at the top, so his picks pass our 8 and 5 late, as gear's
  +skills take the hero's past them. The damage knob (§3.3) answers for it, not the curve.

## 3. Balancing the four

### 3.1 Four roles

| Type | Role | Why he's worth taking |
|---|---|---|
| Rogue Scout | Ranged, element, control | Damage from the back line, safely. Fire or cold to cover an immunity gap. Freezes and slows. Or Inner Sight, which lifts everything near her. |
| Desert Mercenary | Aura support | One aura that lifts the hero: Might for physical builds, Blessed Aim for weapon builds, Holy Freeze for anyone's safety, Prayer, Defiance or Thorns to live longer. |
| Iron Wolf | Caster | The most damage of his own, in any of three elements, so a fire Sorceress can bring lightning for fire immunes. Enchant lifts weapon builds. |
| Barbarian | Melee tank | The most life. Body-blocks the horde. Taunt pulls monsters off her and Battle Cry weakens them. Joins last, at 28. |

### 3.2 Why Act II doesn't dominate here

D2's Act II merc wins because an aura multiplies the hero's own power, and a hero out-damages any merc. Five things stop
that here:

1. **Every type has a multiplier pick.**
   - The Rogue's Inner Sight makes monsters near her take more damage, from every element.
   - The Iron Wolf's Enchant adds fire to her weapon hits.
   - The Barbarian's Battle Cry weakens monsters round him.

   A strong build has a reason to take each type, not just Greiz's.
2. **The aura curve is the hireling's, not the Paladin's.** hireling.txt's auras climb at 7/32 of a level a level, and
   1.14 stops them at 18. The aura reaches our level 5 only at merc level 75 or more.
3. **No aura stacks on itself,** D2's rule, already kept for gear's auras (`classes/paladin.ts` `wearAuras`). The higher
   level counts. A Paladin with Might gains nothing from a Might merc.
4. **Only own damage kills an immune.** An aura can't kill a fire-immune monster for a fire Sorceress. A lightning Iron
   Wolf or a cold Rogue can. That is D2's own element design, and it gives the casters' mercs a job no aura does.
5. **The numbers have knobs, one set per type:**
   - `MERC_POWER`, a multiplier on his own damage;
   - an aura-level offset (and one for each multiplier pick);
   - his cast pace.

   The ladder sets them (§3.4).

### 3.3 Numbers anchored to D2

- **His stats** are hireling.txt's Normal rows, D2's own numbers for every level: life, defense, Strength, Dexterity,
  base damage and resistances.
  - Strength, Dexterity and damage grow in 8ths of a point a level; resistances in quarters.
  - D2R 2.4 evened the difficulties' rows, so a Hell hire is no weaker than a Normal one. One row set serves every
    difficulty.
  - His base damage adds to his weapon's, as D2's does. His resistances lose the difficulty's 40 or 100, as the hero's
    do, and stop at D2's 75.

  | Type | Life at 30 / 60 / 90 | Base damage | Str / Dex at 60 | Resist at 60 (before the penalty) |
  |---|---|---|---|---|
  | Rogue Scout | 288 / 774 / 1,590 | 7-9 / 21-23 / 42-44 | 107 / 159 | 108 |
  | Desert Mercenary | 435 / 1,055 / 2,030 | 17-24 / 36-43 / 63-70 | 147 / 116 | 115 |
  | Iron Wolf | 295 / 664 / 1,303 | 8-14 / 23-29 / 38-44 | 106 / 85 | 104 |
  | Barbarian | 324 / 882 / 1,872 | 17-21 / 41-45 / 71-75 | 162 / 104 | 112 |

  D2R 2.4 later gave the Barbarian the most life and the Iron Wolf the most resistance. Here 1.14's numbers stand, and
  the knobs do the rest.
- **His picks** cast the class's own skill at his level (§2.3), with his own power: his weapon for weapon skills, his
  Strength and Dexterity bonus, and his gear.
- **His rhythm** is D2's. His attack speed (his weapon and Increased Attack Speed; Faster Cast Rate for the Iron Wolf)
  sets the beat. Each pick replaces an attack at its hireling.txt Chance:
  - Fire Ball 30%;
  - Jab most of the time (70% at hire, more with levels);
  - Bash 15% at hire, 75% at the top.

  Auras are always on. Buffs (the armors, Enchant, Battle Cry) are recast as they run out. The rolls use the seeded
  random, never the cosmetic one, so the Node harness and co-op stay deterministic.
- **No mana.** D2's Chance stands in for a merc's mana, which D2 rarely lets run dry.

### 3.4 How the ladder measures them

- **The ladder** (`tools/balance/ladder.ts`) gains a merc column for each build. Each of its 20 builds is played on each
  of its five stages (Normal Act V, Nightmare, Hell, Terror 1 and 4) in two ways:
  - alone, as today;
  - with each type, at the stage's level, with his two best loadouts:
    - Rogue: Inner Sight with Exploding Arrow; Fire Arrow with Freezing Arrow.
    - Desert Mercenary: Jab with Might; Jab with Holy Freeze.
    - Iron Wolf: Fire Ball with Enchant; Lightning with Static Field.
    - Barbarian: Frenzy with Battle Cry; Bash with Taunt.

  Each column is the gain over the build alone, in kills a second and boss damage a second. The medians stay the
  merc-less builds', so the bands don't move under them.
- **What the ladder can't see is survival.** Its monsters never strike. So the pacing harness gets merc arms, 2 runs a
  class, with the four types rotating over the classes:
  - `fresh-merc`;
  - `continued-merc`;
  - every AFK arm with a merc.
- **The targets:**
  - **Even:** over the 20 builds, each type's median gain is within 0.8× and 1.25× of the four types' mean.
  - **Each worth taking:** each type is the best of the four for at least 3 of the 20 builds.
  - **The budget:** a merc's gain is +10% to +20% on the median build, and never above +35% for any build (§3.5).
  - **Survival:** with each type, the bot's deaths on fresh and continued runs stay in their bands, and within 10 points
    of each other. A merc dies about once a run at most.
  - **AFK:** with any type, every hard-gate AFK row still passes (§3.6).
- **What it reports:** a few numbers a stage. Each type's median gain and its best builds, in
  `docs/balance/<date>-mercenaries.md`.

### 3.5 The game-wide budget, and the threat side

- **The problem.** Every player will take a merc. It's free power on top of every build, and players already find the
  game too easy.
- **The budget is small on purpose.** About +15% on the median build. The ladder's builds already span 8× in kills a
  second, so the build matters far more than the merc.
- **He comes late in the game that's easiest to break.**
  - On a fresh Normal run he joins at his hire level: a Rogue at 3, a Barbarian at 28, about Act II's fifth minute.
  - Act I's gentle start stays the hero's own (HOR-452).
- **He tanks some of the horde** now that monsters attack him (§6.2), so survival is in the budget as much as damage.
- **The gates play with a merc** once mercs ship, because that's the game as played. Every arm gets a merc, the types
  rotating over the classes. The paired gate's batch and base both play with the same merc.
- **If a band eases, the threat answers.** A death band that falls under its floor, or an AFK arm that gets later, is
  answered by HOR-446's knobs: the field's floor, its batches and the elite packs.
  - Never by monster damage below D2's ([How we work](../working.md)).
  - Never by cutting the merc to nothing.
- **No /players change.** D2's /players counts players, never hirelings, and so does ours.

### 3.6 The AFK gate, with a merc who keeps fighting

**He doesn't go AFK** (the user, 21 Oct). He fights as D2's merc does, whether the hero moves or stands.

**The risk.** The AFK arms stand the hero still while auto-cast goes on (`tools/harness/driver.ts` `standsStill`). He
keeps fighting for her: he kills, slows (Holy Freeze, the cold arrows), heals her (Prayer), and takes some of the
horde's blows himself (§6.2). Each of those keeps a hero who stands still alive longer.

**How the gate holds: by measurement, as for any power.**
- **Every AFK arm plays with each type,** with his two loadouts, from phase 1 on for the types built so far (§3.4). The
  hard gate's rows (`targets.ts` `gate`) must pass with him as they do without.
- **He has a ceiling of his own.** Monsters attack him as D2's do, and a hero who stands still drinks no potions for
  him. In a thick horde he goes down, and then the AFK hero stands alone. How fast is set by D2's life for him and the
  horde's D2 damage.
- **If an arm gets later with him, the answers, in order:**
  1. the pick that does it (Prayer's heal and Holy Freeze's slow are the likely ones) takes a knob of its own, as
     HOR-1319 does for the AFK heals;
  2. then his life and defense knobs;
  3. then the threat side (§3.5).

  Never monster damage under D2's, and never a rule that stops him fighting.
- **The record** (§3.4) gives each type's AFK seconds beside the hero alone, arm by arm.

**What was weighed:** a rule that stood him down while the hero stood still, which would have held the gate by
construction. The user ruled it out (21 Oct): a merc who quits when you stop isn't D2's.

## 4. Progression and persistence

### 4.1 His level

- **His level is the hero's.**
  - D2 never lets a merc pass his hero, and gives him an experience curve of his own (hireling.txt's Exp/Lvl × L² ×
    (L + 1)).
  - A hero here climbs from 1 to about 60 in a 30-minute run. A merc trailing behind on his own curve would be dead
    weight for most of it.
  - So his level is simply hers, up to 98 (D2's cap for a hireling). He gains no experience and takes none of hers.
  - His panel's Experience and Next Level show hers.
- **He joins at his D2 hire level.**
  - hireling.txt starts each type's Normal rows at a level: 3, 9, 15 and 28. D2 has no merc below them.
  - A hero below it plays without him; his portrait shows "Joins at level 28". He walks in at her side as she reaches
    it.
  - On a fresh Normal run that's the first minute for the Rogue and about Act II's fifth minute for the Barbarian. Kept
    heroes (Nightmare, Hell, Terror) start well past every hire level.

### 4.2 Across runs, kept heroes and difficulties

- **He's the class's,** as its gear is (`Save.equippedByClass`).
  - The Normal hero and every kept hero of the class share him: Nightmare's, Hell's and the Terror tiers'.
  - Nothing of him is kept per difficulty. His level is whichever hero is playing.
  - A swap at the bonfire swaps mercs too.
- **Nightmare, Hell and Terror** change his resistances (the difficulty's penalty) and his level, through hers. He
  plays to the same rules on each.
- **A Terror tier's death** costs the hero a tenth of her level's experience (`terror.ts` `TIER_DEATH_XP`). It costs
  him nothing.

### 4.3 Death and resurrection

- **In a run**, he falls at no life: D2's death and his body fading. His portrait goes dark and its bar empty.
  - He stays dead, as D2's merc does, until he's resurrected. His gear stays on him, as D2's has since 1.10.
  - He's healed fully at each act's start, as D2's merc is in town.
  - In between he heals by D2's regeneration (monstats' DamageRegen), his gear's life leech and life after kill, and the
    healing potions the hero drinks. Each heals him by the same share, as D2's Shift-drink feeds him.
- **The price** is D2's, `min(7.5 × L², 50,000)`, at a tenth: a tenth of D2's, at our gold's pace.
  - That's 300 at level 20, 2,700 at 60 and 5,000 from level 82.
  - A full Normal run earns about 6,500 here ([2026-10-15-nightmare-hell.md](../balance/2026-10-15-nightmare-hell.md)),
    and a Hell run about 39,000 ([2026-10-16-endless-ranks.md](../balance/2026-10-16-endless-ranks.md)).
- **Where:**
  - at Kashya in the camp (her menu's Resurrect);
  - at an act's smith by the portal, a line in her window (phase 5, §11);
  - at Charsi's wares after Baal or a Terror tier.

  Each is paid from the bank, the run's gold so far banked first, as at the smiths today. In D2 every act's captain
  resurrects, and Tyrael in Act IV, who hires no one. Our acts have no town, and the smith by the portal stands in for
  it.
- **The Resurrect rank** stays the hero's. Charsi's Resurrect brings her back, not him.
- **The hero's death** ends the run, and he keeps the state he had.

### 4.4 Akara and START OVER

- **Akara's reset** re-drafts the hero's build and leaves him alone: his picks change freely anyway.
- **START OVER** wipes him with the rest of the save, and keeps the old save aside, as it does today
  ([menus-and-controls.md](../reference/menus-and-controls.md#options)).

### 4.5 The save: small, by HOR-1338's lesson

HOR-1338's save bloat was a list that grew with every chest and level until the reader refused it, and a Terror hero was
lost. The lesson: nothing in the save grows per event, and a reader folds or caps, never refuses.

- **`Save.mercs?: Partial<Record<ClassName, Mercs>>`** holds, for each class that hired, which type fights now and one
  fixed-size record for each type it has hired, four at most (§1, swapping):
  - his name, as an index into his type's range;
  - his two picks;
  - `dead`, only while he's dead;
  - his worn items, four at most.

  That's about 3 KB a merc with four uniques, 12 KB for a class that geared all four. The set is bounded by the four
  types; nothing is appended per event.
- **`Save.hireOpen?: 1 | 2 | 3 | 5`** holds the furthest act any hero reached (§1).
- **Not stored:**
  - his level, which is the hero's;
  - his skill levels, which follow;
  - his life, which is full at each act's start;
  - anything in the saved run (`resume.ts` `SavedRun`). CONTINUE starts the act over with him at full life, or dead if
    he died. `dead` is written into `Save.mercs` as he falls, so a closed tab keeps it.
- **No `SAVE_VERSION` bump:** both fields are optional and new. A save code carries them; an older build keeps a newer
  save aside (HOR-1252).
- **The harness's checkpoints** need nothing new. He comes from the save, which the harness writes through a `?merc=`
  parameter (§11).

## 5. Gear

### 5.1 Slots and item kinds

D2's hireling panel has four slots, the hero's paper doll's own rectangles. They come from inventory.txt's `Hireling2`
row: weapon, helm, body armor and the left hand. The kinds are hireling.txt's WType1 and WType2, read through
itemtypes.txt's tree (`items.ts` `isItemType`).

| Type | Weapon | Left hand | Helm and body armor |
|---|---|---|---|
| Rogue Scout | Bows. D2R 2.4 adds the Amazon's bows. No crossbows. | — (bows take both hands) | Any helm (circlets too), any body armor |
| Desert Mercenary | Polearms and spears. Javelins count, as itemtypes.txt files them under spears. | — (two-handed) | The same |
| Iron Wolf | One-handed swords | A shield (not the Paladin's or the Necromancer's) | The same |
| Barbarian | Swords, one- or two-handed | A second one-handed sword (D2R 2.4's Frenzy Barbarian) | The same |

- **No class items,** as D2: no Primal Helms, pelts, Paladin shields or Necromancer heads. The one exception is D2R 2.4's
  Amazon bows on the Rogue.
- **The Barbarian's second sword:** Frenzy uses both hands; his other picks swing the right hand's. A two-hander leaves
  no hand free, so a two-hander and Frenzy don't mix, as in D2R.

### 5.2 Requirements, against him

This is the user's requirement 4. It's an exception to HOR-490 (no requirements on the hero's gear), for him alone.

- **D2's requirements:** the base's Strength and Dexterity (already in `itemstats.json`'s bases, read nowhere today), and
  its Required Level (`items.ts` `requiredLevel`, with its affixes and a unique's). These are read against his level,
  Strength and Dexterity, his gear's +Strength and +Dexterity included.
  - At 75, a Desert Mercenary has 173 Strength and 139 Dexterity: enough for a Thresher (152 and 118), so Reaper's Toll
    is his from its own level 75.
- **Worn red until met.**
  - D2 refuses to equip what a merc can't use, and turns an item red and inactive when he stops meeting it.
  - Here a fresh run starts him low every time, so an item may be worn whatever he meets. Until he meets it, it reads
    red and gives nothing: D2's own state for an unmet item.
  - It wakes as he levels. The player gears him once, not every run.
  - `items.ts` `gearLevelRule`, HOR-451's "worn but gives nothing", is this rule, kept off for the hero. He gets it on,
    with Strength and Dexterity added.
- **His item boxes** add D2's Required Strength and Required Dexterity lines while his panel is open, red where he falls
  short. That is D2's own item text, nothing more.

### 5.3 What gear does on him

D2's rules: whatever an item does for the hero, it does for him, through his own hits and body.
- **Damage:**
  - his weapon's damage and Enhanced Damage;
  - his Strength bonus for melee and Dexterity for bows;
  - elemental damage, Increased Attack Speed (Faster Cast Rate for the Iron Wolf);
  - crits from Attack Rating, as ours makes them;
  - Crushing Blow, Deadly Strike and Open Wounds;
  - his gear's procs on striking.
- **His life and defense:**
  - +life, defense, resistances, Damage Reduced and Magic Damage Reduced;
  - Replenish Life, Cannot Be Frozen and Thorns;
  - **life leech**, D2's staple for a merc, which heals him from what he deals;
  - life after kill, on his own kills.
- **+skills,** as §2.3.
- **Auras when equipped:** the six that gear runs today (`gearHooks.ts` `GEAR_AURAS`), centred on him.
- **Magic Find and Gold Find** on his gear count only for what he kills, as D2's do.
- **Faster Hit Recovery** does nothing here, as on the hero.

### 5.4 Moving it

- **His panel opens beside the hero's inventory** (§7.2), the way the character screen pairs her stats with it.
- **Items move by D2's hand:** pick up from the inventory, put down on his slot; over an item, the two swap. Ctrl-click
  sends an item from his slot to the inventory. The pad's cursor presses.
- **Gear changes in a run too,** as the hero's does. Only his picks wait for the camp.
- **The stash** is reached through the inventory, as today. Nothing goes from the stash to him directly.
- **In code,** the hand and the paper doll learn an owner.
  - Today `Held` is `{item, cls, from}` and `Origin` names only a slot (`itemGrid.ts`). `character.ts` keeps one paper
    doll per render, and `Game.gearActions` closes over the class's gear.
  - Each gains "the hero's or the merc's". `applyGear` and `CharacterView` already take any `Player` and worn set.

## 6. AI and combat

### 6.1 Following, and his targets

He's built on `minions.ts`, the summons' engine. Its rules are tuned for a horde: following with its catch-up and warp
back, spreading round the hero, and `World.ally` while he acts. Unlike the summons, monsters strike him (§6.2).
- **Following:**
  - The melee types (Desert Mercenary, Barbarian) keep near her and step in.
  - The ranged types (Rogue, Iron Wolf) hang back a few subtiles behind her and shoot from there, as D2's ranged mercs
    keep their distance.
  - Left far behind, he runs to catch up. Past the warp distance he's at her side, as D2's merc is after a teleport.
- **Targets:** the nearest monster within his reach and within the leash of her (`minions.ts` `pickTarget`), never one
  immune to his pick's element. Act bosses come first while they stand.
- **Through the act's portal** he comes with her, healed.
- **In the camp** he follows her about, as D2's merc does in town.

### 6.2 Monsters and him

- **Monsters attack him, as D2's do.** In D2 a monster goes for the nearest of the hero, her merc and her summons, which
  is why D2's mercs die. Our summons are the departure (HOR-1158, "monsters always chase the hero", the user's call
  still waiting). He is D2's, whatever HOR-1158 rules for summons.
  - **Who a monster goes for:** the nearer of the hero and him, picked when it picks its path today
    (`enemies.ts`, which aims every monster at the hero now). The melee types stand in front and draw the near ones;
    the ranged types hang back and draw fewer.
  - **What strikes him:** melee blows, missiles that meet him and novas round him, at D2's damage, his defense, Damage
    Reduced and resistances (after the difficulty's penalty) cutting them as the hero's cut hers. Monster auras stay
    on the hero alone, as now.
  - **Act bosses** keep going for the hero, as each boss behaviour aims today. A boss whose blow or nova meets him
    still hurts him.
- **He body-blocks,** shoving monsters as the summons do. D2's mercs block paths too.
- **Taunt** turns a monster onto him even when the hero is nearer, and weakens it (D2's Taunt).
- **The cost** is in the engine's hot path: one more distance a monster weighs when it picks its target, on 450 at
  most. The Node harness measures it with the rest of a frame.

### 6.3 His skills in the engine

- **He casts the classes' own skills:**
  - the Amazon's arrows and Jab, the Paladin's auras, the Sorceress's spells, the Barbarian's combat skills;
  - from him, at his level, with his power.
- **In code** he's a second `Caster` (`combat.ts` `Caster`): a `Player` built from hireling.txt and his gear through
  `applyGear`, and a view of the World with him as its player while he casts.
  - Skills that reach into the hero's own state (mana, cooldowns, synergies, masteries) read his instead.
  - Phase 1 proves the path with Fire Arrow and Inner Sight alone.
- **Auras from him:**
  - Offensive and slowing auras (Holy Freeze) strike monsters round him.
  - The ones that lift the hero apply to her while she's within the aura's D2 radius of him.
  - That needs Might, Blessed Aim, Thorns, Prayer and Defiance to run from a source other than the Paladin's own
    passives. Today only `GEAR_AURAS` do (phase 3).
- **Kills:** `World.ally` is on while he acts (HOR-1196). His kills count, drop their gem, loot and chests, and feed
  corpse skills, as the summons' do. They give the hero no life or mana after kill and roll none of her kill procs.

### 6.4 In a horde of 300

- **D2's look and size:** a hero-sized unit (monstats2's 2×2), in his own colours.
- **His own small light:** monstats2 gives every hireling Light 5, white. He reads in the dark areas.
- **Lit and named under the pointer,** as D2's units are.
- **His life is in the portrait** (§7.1). No bars over him, as D2 draws none.
- **The cost of one unit:** the summons' two grid queries a frame. That's nothing beside a horde of 450.

## 7. UI

### 7.1 The portrait

- **D2's:**
  - his type's portrait, 46×41, from `ui\HIREABLES\rogueicon`, `act2hireableicon`, `act3hireableicon` and
    `barbhirable_icon`;
  - under it D2's life bar, `ui\MENU\partybar.dc6`'s 46×4 frame, filled by his life;
  - his name, level and life in its hover box.
- **Its states:**
  - **Dimmed** before he joins ("Joins at level 28").
  - **Dark,** with an empty bar, while he's dead.
  - **Gone** with no merc hired.
- **A click opens his panel.**
- **Desktop:** D2's very corner of the frame. The build strip, which sits there today at (6, 6), slides right by the
  portrait's width (52 frame pixels). In the camp, where the strip hides, the portrait is alone in the corner.
- **D2's mini panel** has a Party button, greyed today. It lights and opens his panel.

### 7.2 His panel (O)

- **O** opens and closes it, in a run and in the camp. The key is free today.
  - In a run, the run holds as with the character screen. Esc closes it.
  - On the pad, RT opens it. RT is free today and can be rebound in CONTROLLER.
  - A click on the portrait opens it, as does the mini panel's Party button.
- **D2's hireling panel,** `ui\PANEL\NpcInv.dc6`, sits on the left half (320×432, stitched from its four tiles as
  `tools/extract-ui.ts` stitches the stats panel). The inventory is on the right half.
  - **His four slots** at inventory.txt's `Hireling2` rectangles. The left hand is blank for the Rogue and the Desert
    Mercenary.
  - **D2's rows:** his name and type; his level, experience and next level; Strength and Dexterity; Damage and Defense;
    Life; the four resistances after the difficulty's penalty. All in D2's fonts.
  - **The bottom band,** where D2 1.10 shows a hireling's skills, holds his two picks as D2's skill icons with their
    levels.
    - A pick not open yet is dimmed; its hover says when it opens.
    - In the camp, a click on a pick shows his pool's icons in a row over it to choose from, each with the skill
      tree's hover box. In a run, the picks are read-only.
- **Lean:** D2's text and nothing else. No helper boxes, no comparisons.
- **The pad:** a `LAYERS` entry for the panel. His slots and picks take the pad's cursor (`data-pad`), as the hero's
  paper doll's do.

### 7.3 Kashya's lines

Her menu and hire list are `npcMenu.ts`'s, the white lines Akara's menu uses. The popups are D2's, as SAVES and START
OVER use.

### 7.4 Korean

Every new line ships with its Korean in `ko.json`, in D2R's Korean words. These are proposed here; the Korean session
checks each against D2R's own tables:
- 용병 (mercenary), 고용 (hire), 부활 (resurrect);
- 로그 정찰병 (Rogue Scout), 사막 용병 (Desert Mercenary), 강철 늑대 (Iron Wolf), 야만용사 (Barbarian);
- 카샤, 그레이즈, 아셰라, 퀄-케크 (Kashya, Greiz, Asheara, Qual-Kehk).

The 149 merc names from D2's string tables need theirs too. The coverage test holds all of it.

## 8. Art, sound and memory

- **His look** is a D2 monster's, extracted as the field's are (`tools/extract-monsters.ts`'s packing): monstats'
  `roguehire` (RG), `act2hire` (GU), `act3hire` (IW), `act5hire1` and `act5hire2` (0A). All are in the 1.14 MPQs.
  - D2 draws a merc in one fixed look, whatever he wears. hireling.txt's Head, Torso, Weapon and Shield pick the
    components, for example the Rogue's long bow.
  - So there are no gear layers, unlike the hero's 208 MB of them.
- **Modes:** idle, run, attack (and the second attack), cast for the Iron Wolf, and death. The walk and the flinch stay
  out: he runs where D2's merc walks, and a hit tints him as it tints the summons.
- **Sounds:**
  - D2's for his type (monsounds.txt): the Rogue's, the guard's and the Iron Wolf's hits and deaths. The Barbarian
    borrows the guard's, as monsounds gives him.
  - Kashya's voice is in the Town part already. The weapon sounds come with his blows (`blowSounds.ts`).
- **The interface art:** the four portraits, the life bar and `NpcInv.dc6`, with inventory.txt's `Hireling2` slots and
  hireling.txt itself. The names come from the string tables.
  - All of it is one new extraction part, so the desktop app and the website extract only it again (HOR-219).
  - It's never committed (`tests/noGameFiles.test.ts`).
- **His picks' art** loads with him through the classes' existing lending, `skillArt.ts`'s `lent` (HOR-832). For
  example, the Amazon's arrows load for a Sorceress's Rogue. Only his two picks load.

## 9. Multiplayer (HOR-1623)

Online co-op is in design: deterministic lockstep, 2 to 4 friends. Mercs fit it as D2's party does:
- **Each player brings their own merc**, carried in their save's join data: type, name, picks and gear.
- **Deterministic:** each merc's AI, its Chance rolls and its following run in the shared simulation on the seeded
  random. Nothing on the device decides anything. Where his look is still loading, he plays as a stand-in, as monsters
  do.
- **Auras reach the party,** as D2's do: any player within his aura's radius, the higher level where two overlap.
- **Monsters go for the nearest** of every hero and every merc in the party, as D2's do.
- **/players** counts players, never mercs, as D2's does.
- **Loot:** his kills roll each player's own drops, as any kill does under HOR-1623's independent loot.
- **Each player sees their own merc's portrait** in the corner. D2's party portraits of the others are HOR-1623's.

## 10. Decisions for the user

Each is decided D2 first, then the genre. Veto any.

1. **Kashya hires all four.**
   - D2: each act's captain hires his own men, and our camp is Act I's town alone.
   - Genre: one place to hire, no new camp to build.
   - Choice: Kashya's list carries all four, each type opening as the save first reaches its act. The first Rogue is
     free after Blood Raven, D2's reward.
2. **Two picks from a pool.**
   - D2: 1.14 gives every hireling two skills by variant; D2R 2.4 added a third to three types.
   - Genre: a lean choice that still makes a build.
   - Choice: two picks from the type's pool (1.14's skills across difficulties plus D2R 2.4's), at most one aura, each
     opening at its D2 required level. Free to change in the camp, read-only in a run.
3. **Picks level by D2's curves.**
   - D2: hireling.txt's Level and Lvl/Lvl for each skill.
   - Genre: no merc skill points to spend.
   - Choice: those curves, read onto our scale by `gameLevel`, plus his gear's +skills.
4. **His level is hers.**
   - D2: never above the hero's, with his own experience curve.
   - Genre: a 30-minute run from level 1, where a merc trailing behind would be dead weight.
   - Choice: his level is the hero's, with no experience of his own. He joins at his type's D2 hire level (3, 9, 15,
     28). One set of rows (Normal's) serves every difficulty, as D2R 2.4 evened them.
5. **One merc fighting per class.**
   - D2: one per character.
   - Genre: gear belongs to the class here, and kept heroes share it.
   - Choice: `Save.mercs` by class, shared by the class's kept heroes.
6. **He never goes AFK** (your call, 21 Oct).
   - D2: a merc fights while the hero stands.
   - Genre: standing still must lose; the AFK arms are the hard gate.
   - Choice: he fights as D2's does. The gate holds by measurement: every AFK arm with each type, and a pick that keeps
     an AFK hero alive too long takes its own knob, then his life, then the threat side.
7. **Monsters attack him, as in D2** (your question, 21 Oct: they do in D2).
   - D2: a monster goes for the nearest of the hero, her merc and her summons.
   - Genre: our summons are never targeted (HOR-1158, still your call), but a merc is a fighter in his own right.
   - Choice: monsters go for the nearer of the hero and him; their blows, missiles and novas hurt him at D2's damage.
     Act bosses keep going for the hero.
8. **D2's requirements, worn red until met.**
   - D2: a merc can't equip what he can't use, and an item he stops meeting goes inactive.
   - Genre: a fresh run starts him low, and re-gearing him every run would be a chore.
   - Choice: requirements against his level, Strength and Dexterity (your requirement 4; an exception to HOR-490 for
     him alone). Unmet gear may be worn: it reads red and gives nothing until he meets it.
9. **The prices.**
   - D2: hireling.txt's Gold to hire; `min(7.5 × L², 50,000)` to resurrect.
   - Genre: gold comes here at about a tenth of D2's pace (6,500 a Normal run).
   - Choice: both at a tenth of D2's (9,000 for the Barbarian was too much, 21 Oct). Hire once at 10, 35, 100 or 900.
     Resurrect at 2,700 at level 60, 5,000 at most. Paid at Kashya, an act's smith or Charsi's wares.
10. **The budget.**
    - D2: a merc is free power, and the Act II merc is the best.
    - Genre: players find the game too easy.
    - Choice: a merc adds +10% to +20% on the median build, never above +35%. The gates play with a merc once mercs
      ship. A band that eases is answered by HOR-446's threat knobs, never by monster damage under D2's, nor by
      /players (D2: hirelings never count).
11. **The portrait in D2's corner.**
    - D2: the very top left.
    - Genre: our build strip lives there now.
    - Choice: the portrait takes the corner and the strip slides right by its width.
12. **A dismissed merc keeps his gear** (your call, 21 Oct).
    - D2: you have one merc, and a new hire loses the old one's gear.
    - Genre: no surprise losses, and switching should be cheap to try.
    - Choice: a dismissed merc waits with Kashya, gear, picks and name on him, and comes back free. A class keeps one of
      each type, four at most.

## 11. Phases and tickets

Each phase goes on its own branch from origin/batch/next, with:
- its tests and its changelog fragment (`changes/HOR-<n>.json`, with its Korean);
- `npx tsc`, `npx tsc -p desktop`, the full vitest and `node tools/changelog.ts check`;
- its balance numbers: the ladder's merc column, and the pacing arms it touches, at 2 runs a class, the hard gate passing
  with a merc.

The new portrait and panel go to the user's local review before they merge. A living doc,
`docs/reference/mercenaries.md`, comes with phase 1 and grows with each phase.

**Phase 1: the Rogue Scout, hired and fighting.** This is the smallest playable slice.
- **Extraction: the hirelings (M).**
  - Everything for all four types in one new part, so players re-extract once: the five looks, the four portraits, the
    life bar, `NpcInv.dc6`, the `Hireling2` slots, hireling.txt and the names.
  - The sounds: hit and death.
- **The Rogue Scout (L).**
  - Kashya's Hire and Resurrect for the Rogue; the free first Rogue after Blood Raven.
  - `Save.mercs` and `Save.hireOpen`.
  - She follows and fights with her attack, Fire Arrow and Inner Sight (her 1.14 template, until phase 2's picker).
  - Crowd damage, death, healing at each act's start, `World.ally`.
  - Monsters going for the nearer of the hero and her (§6.2).
  - `?merc=rogue` for the tools.
  - The ladder's Rogue column; the AFK arms with her, the hard gate passing.
- **The portrait (S).** D2's corner and the strip's slide; waiting to join, dead and gone. For the user's
  review together with the Rogue.

**Phase 2: his panel (L).**
- O, RT, the portrait's click and the mini panel's Party button open it.
- `NpcInv` with his slots and D2's rows.
- The hand and paper doll learn an owner.
- The gear kinds, and D2's requirements with worn-red.
- The picks: chosen in the camp, read-only in a run.
- The pad's layer.
- For the user's review.

**Phase 3: the other three (three tickets, M each).**
- **The Desert Mercenary:**
  - the six auras from him, onto the hero within their radius, never stacking with her own;
  - Jab;
  - opening after Andariel.
- **The Iron Wolf:**
  - the Sorceress's spells from him, Enchant on the hero, the shield;
  - opening after Duriel.
- **The Barbarian:**
  - Bash, Stun, Battle Cry, Frenzy with the second sword and his second look, Taunt's exception, Iron Skin;
  - opening at Act V.

**Phase 4: balancing the four (M).**
- The ladder's merc columns for all 20 builds and the pacing harness's merc arms (§3.4).
- The gates with a merc, and the knobs set to the targets.
- A record in `docs/balance/`, and the threat's answer if a band eases (§3.5).

**Phase 5: resurrection in a run (S).**
- A line in an act's smith's window.
- The same at Charsi's wares after Baal or a tier.

## Sources

- **D2 1.14's tables,** read for this doc from the owner's install (`/path/to/Diablo II`, read-only):
  - hireling.txt: types, rows, stats per level, skills, Chance, curves, Gold, names, sellers;
  - monstats.txt and monstats2.txt: the hirelings' units, looks, light, regeneration;
  - monsounds.txt and sounds.txt;
  - itemtypes.txt;
  - inventory.txt (`Hireling2`);
  - the UI art in `data\global\ui\HIREABLES`, `MENU` and `PANEL`.
- **D2R patch 2.4's mercenary changes:**
  - [Maxroll, D2R Patch 2.4 final patch notes](https://maxroll.gg/d2/news/d2r-patch-2-4-final-patch-notes)
  - [Blizzard, Patch 2.4](https://news.blizzard.com/en-us/article/23788293/diablo-ii-resurrected-patch-2-4-ladder-now-live)
  - [Icy Veins, Patch 2.4 compendium](https://www.icy-veins.com/d2/patch-2-4-compendium-for-diablo-ii-resurrected)
- **The resurrection price,** `min(7.5 × L², 50,000)`:
  - [Maxroll, Mercenary mechanics](https://maxroll.gg/d2/resources/mercenary-mechanics)
  - [The Phrozen Keep, hireling resurrect cost](https://d2mods.info/forum/viewtopic.php?t=54838)
- **A merc's experience curve,** Exp/Lvl × L² × (L + 1):
  - [The Phrozen Keep, hireling experience and levels](https://d2mods.info/forum/viewtopic.php?t=37484)
- **The code read for it:**
  - `src/game/minions.ts` and `companions.ts`;
  - `combat.ts` (`Caster`, `World.ally`);
  - `classes/paladin.ts` (`wearAuras`) and `gearHooks.ts`;
  - `items.ts`, `itemStats.ts`, `meta.ts` and `resume.ts`;
  - `d2hud.ts`, `character.ts` and `padControl.ts`;
  - `tools/balance/ladder.ts` and `tools/harness/` (`driver.ts`, `targets.ts`).
