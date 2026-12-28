# D2 Survivors — Current Top Metas & D2 Build Mapping

> **Snapshot:** 2026-12-26 03:55 UTC (softcore and hardcore)  
> **Game build:** 20261224.1 (`b9cdbd537`)  
> **Source:** live public D2 Survivors ladder API (`https://api.d2survivors.lol/v1/lb`) — `/top`, `/tiers`, `/boards/tier-<n>`, and per-run detail `/runs/<id>`.  
> **Scope:** what is actually at the top of the D2 Survivors ladder right now, and how it maps to the popular Diablo II build list.

This is a snapshot of self-selected public ladder runs, not a controlled tier list. It uses the top 20 softcore rows per class (and the equivalent hardcore table). Top-20 rows can include repeated players and pending rows. Damage shares come from each run's recorded `pace.sources` damage meter and are averaged over the 20 rows of that class; "item Static Field" means the run log's `gear staticField` source (Static Field triggered from gear), not self-cast Static Field. Tiers are Terror tiers.

## 1. TL;DR

- **There are really only 8 class metas right now, not 10.** In every class, essentially the whole top 20 is one build package.
- The overall **top 10 runs are 8 Druids + 2 Necromancers**. Above T1900 only Druid and Necromancer exist; above T2000 only those two; above T2100 only Druid.
- The top of the ladder is not "D2 classes using their D2 skills". It is **one class-defined core + the shared carry stack**: Static Field (self-cast or item proc), a mercenary, and 1-point evolutions / gear-granted skills.
- The only overlaps with the popular D2 build list are **Mosaic Assassin**, **Echoing Strike Warlock**, a gear-skewed **Hammer Paladin**, and a Static Field/Nova **Sorceress**. Fire/Abyss Warlock, Blizzard, FoH, Smiter, Javazon, Trapsin, Fishymancer, Poison/Bone Necro, Berserk/Whirlwind/War Cry Barb, and Fissure/Wind/Fury Druid are not top ladder builds.
- Hardcore is a different shape: its top 10 runs are **8 Sorceresses + 1 Necromancer + 1 Amazon**, with far lower class ceilings.

## 2. Top 10 Metas (forced list: 8 class metas + 2 secondary branches)

| # | Meta | Class | Ceiling (top-20 median) | Top-20 share | Classification | What actually carries it |
|---:|---|---|---:|---:|---|---|
| 1 | **Shock Wave Werebear** | Druid | **T2123** (1975) | 20/20 | Physical wereform / evolution nuke + item-Static hybrid | Shock Wave (Maul evolution) averages **70%** of damage (54–98%); item Static Field averages **24%** across top 20 (18/20, 0–37%). Maxed Twister is only a Vortex pull/utility skill and contributes ~0% damage. |
| 2 | **Revive** | Necromancer | **T2036** (1723) | 20/20 | Summoner / 1-point evolution carry | Revive averages **84%** (65–99%); merc **12%** (17/20). Curses, Bone Prison, Teeth and Bone Spear are support. |
| 3 | **Hammer + Zakarum's Hand** | Paladin | **T1895** (1136) | 16/20 with maxed Blessed Hammer | Gear-skill magic/melee hybrid | Zakarum's Hand **31%**, Blessed Hammer **20%**, Passion/Fanatic Zeal **17%**, Herald/Holy Charge **9%**, merc **6%**, item Static **4%**, item Werebear **4%**. Top run: merc 39%, Zakarum 33%, Hammer 18%. |
| 4 | **Echoing Strike / Cleave** | Warlock | **T1858** (1590) | 20/20 | Melee-caster toolbox hybrid | No single carry: Cleave **22%**, Mirrored Blades **15%**, Summon Defiler **14%** (13/20), Echoing Strike **14%**, Sigil: Death **12%** (17/20), merc **11%**, item Static **10%** (8/20), Hex: Purge **3%**. |
| 5 | **Static Field Nova / Lightning** | Sorceress | **T1831** (1426) | 20/20 Static Field package | Current-life Static carry + merc carry | Self-cast Static Field **50%** in 11/20 runs; item Static **51%** in 9/20 runs. Lightning **15%** (19/20), merc **10%** (17% when present), Chain Lightning **9%**, Meteor **7%**. |
| 6 | **Mosaic Phoenix / Charge** | Assassin | **T1806** (1734) | 20/20 Mosaic | Martial-arts charge/finisher | Phoenix Strike **42%**, Claws of Thunder **34%**, Blades of Ice **18%**, Fists of Fire **4.5%**; Dragon Talon finisher, Cloak of Shadows. Mosaic 20/20. |
| 7 | **Lacerator Double Throw** | Barbarian | **T1727** (1590) | 20/20 | Item-skill thrower + War Cry control | Lacerator's Whirling Axes **51.5%**, item Static **28.6%** (19/20), Frenzy **10%**, Double Throw **8%**. Grim Ward/Battle Cry/Taunt/Stun lock packs. |
| 8 | **Elemental Bow** | Amazon | **T1653** (1503) | 20/20 | Elemental ranged + merc/Static carry | Merc **26%** (17/20), Freezing Arrow **22%**, Immolation Arrow **21%**, item Static **9%** (16/20), Exploding Arrow **7%**, Ice Arrow **7%**, item Lightning Fury **4%** (17/20). |
| 9 | **Zeal / Holy Shock / Smite** | Paladin branch | **T1320** | 4/20 (no maxed Hammer) | Melee aura hybrid / gear Werebear | Fanatic Zeal + Holy Charge + gear Werebear + Charge. Ranks 7, 9, 13 and 19; 200–600 tiers below the Hammer package. |
| 10 | **Revive + Corpse Explosion** | Necromancer branch | **T1957** | 4/20 use maxed CE | Summoner + CE hybrid | Same Revive core; rank 5 necro is 65% Revive + 20% curses + 15% merc. |

### How the top 10 classifies by ceiling

- **S tier (T1900+/T2000+):** Shock Wave Druid, Revive Necromancer.
- **A tier (T1700–1900):** Hammer Paladin, Echoing Strike Warlock, Static Nova/Lightning Sorceress, Mosaic Assassin, Lacerator Barbarian.
- **B tier / merc-reliant ceiling:** Elemental Bow Amazon (T1653; median 1503).
- **B-tier class branches:** Zeal/Holy Shock/Smite Paladin (T1320), Revive + Corpse Explosion Necromancer (still carried by Revive).
- **Cross-class meta layer, not a build:** Static Field + mercenary + 1-point evolutions/gear-granted skills.

## 3. Softcore top-20 class stats

| Class | Highest tier | Top-20 median | Lowest in top 20 | Top run (time) |
|---|---:|---:|---:|---|
| Amazon | 1653 | 1503 | 1408 | 범이 — 535.8s |
| Assassin | 1806 | 1734 | 1651 | Zero — 543.6s |
| Barbarian | 1727 | 1590 | 1530 | 채원지민 — 557.8s |
| Druid | **2123** | **1975** | 1711 | 초보입니다 — 578.3s |
| Necromancer | **2036** | 1723 | 1606 | MOP — 507.4s |
| Paladin | 1895 | 1136 | 722 | Run — 585.3s |
| Sorceress | 1831 | 1426 | 1260 | 소서리스매뉴얼 — 563.5s |
| Warlock | 1858 | 1590 | 1461 | 큐브 — 479.4s |

Top-20 tier presence from `/tiers`:

- **T1700+:** every class except Amazon.
- **T1800+:** Druid, Necromancer, Paladin, Sorceress, Warlock, Assassin; no Amazon or Barbarian.
- **T1900+ / T2000+:** only Druid and Necromancer.
- **T2100+:** only Druid.

## 4. Softcore class breakdown

### Druid — Shock Wave Werebear (S+)

- Top run: 초보입니다, T2123, 578.3s. Top-20: median 1975, minimum 1711.
- Every top-20 Druid has **Shock Wave** (Maul evolution) and a maxed **Twister** with the Vortex pull modifier.
- Damage: Shock Wave **70%** average, item Static Field **24%** average in 18/20, item-granted Maul **4%** in 12/20, Fury **2%**. Twister, Tornado, Armageddon, Hurricane, Molten Boulder, Heart of Wolverine, Solar Creeper and Summon Grizzly are 1-point utility/support; Twister's own damage is ~0%.
- Passives in the top run include Lycanthropy, Feral Rage, Fire Claws, Cyclone Armor, Ravenlore and Spirit Keeper (all held wereform bonuses).
- Gear signatures: Phoenix 20/20, Steelrend 17/20, Enigma 14/20, Shadow Dancer 8/20; Call to Arms + Spirit swap common.
- Merc: usually Desert Mercenary (Jab/Might, Infinity common).

### Necromancer — Revive (S+)

- Top run: MOP, T2036, 507.4s. Top-20: median 1723, minimum 1606.
- Every top-20 Necro runs **Revive** at 1 point; it averages **84%** of damage (65–99%). Merc adds **12%** average.
- Core maxed slots are utility/amplifiers: Bone Prison 19/20, Teeth 20/20, Amplify Damage 15/20, Raise Skeletal Mage 15/20, Terror 9/20, Weaken 9/20. Corpse Explosion is maxed on only 4/20.
- Skeletons and Bone Spear appear in the logs but contribute ~0.2% and ~2.2% average damage respectively; the army that matters is Revive.
- Gear signatures: Marrowwalk 19/20, Call to Arms 13/20; many slots are rare/crafted. Merc: Frost Grump (Maul/Heart of Wolverine) or Desert Mercenary.

### Paladin — Hammer + Zakarum's Hand (A)

- Top run: Run, T1895, 585.3s. Top-20: median 1136, minimum 722 — dragged down by the four melee-branch rows.
- 16/20 have maxed Blessed Hammer. Top run: merc 39%, Zakarum's Hand 33%, Blessed Hammer 18%, item Static 6%.
- Top-20 average: Zakarum's Hand **31%** (19/20), Blessed Hammer **20%** (16/20), Passion/Fanatic Zeal **17%** (20/20), Herald/Holy Charge **9%** (17/20), merc **6%**, Zeal **5%**, item Static **4%** (8/20), item Werebear **4%** (5/20).
- Every top-20 Paladin holds the item-granted skill package Exile/Passion/Alma Negra/Zakarum's Hand/Herald of Zakarum; maxed core skills are Sacrifice/Conversion/Blessed Hammer/Zeal.
- Gear signatures: Enigma 18/20, Phoenix 8/20, Steelrend 7/20, Arachnid Mesh 6/20, Beast 4/20, Call to Arms 4/20, Delirium 4/20. Merc: Rogue Scout (Inner Sight/Exploding Arrow) or others.
- Secondary branch: 4/20 skip maxed Hammer and play Zeal/Holy Shock/Smite/Charge with Passion + gear Werebear. Best is Walnut_D at T1320 (Fanatic Zeal 17%, Holy Charge 29%, gear Werebear 22%, Charge 19%).

### Warlock — Echoing Strike / Cleave (A)

- Top run: 큐브, T1858, 479.4s. Top-20: median 1590, minimum 1461.
- Every top-20 Warlock maxes **Cleave** and **Echoing Strike**; 15/20 also max Consume, 8/20 max Death Mark, 7/20 max Summon Goatman, 3/20 max Sigil: Lethargy.
- Damage is a flat spread across the kit: Cleave **22%**, Mirrored Blades **15%**, Summon Defiler **14%**, Echoing Strike **14%**, Sigil: Death **12%**, merc **11%**, item Static **10%**, Hex: Purge **3%**. Top run: item Static 23%, Hex Purge 23%, merc 20%, Sigil: Death 17%, Cleave 8%.
- One-point utility: Abyss 20/20, Mirrored Blades 20/20, Blade Warp 18/20, Sigil: Death 17/20, Miasma Chain 13/20, Summon Defiler 13/20, Eldritch Blast 9/20, Blood Boil 8/20, Bind Demon 4/20, Flame Wave 4/20.
- Gear signatures: Phoenix 19/20, Dream 18/20, Wraithstep 16/20, Chains of Honor 12/20, Beast 9/20, Fortitude 7/20. Merc: usually Desert Mercenary Jab/Might.

### Sorceress — Static Field Nova / Lightning (A)

- Top run: 소서리스매뉴얼, T1831, 563.5s. Top-20: median 1426, minimum 1260.
- Every top-20 Sorc uses Static Field: **11/20 self-cast** (50% of their damage) and **9/20 item-proc** (51% of their damage). Lightning is maxed in 19/20 and averages 15%; merc averages 10% (17% when present).
- Top run: self Static Field 50%, merc 44%, Lightning 3%; the "personal DPS" is a minor share of that run.
- Maxed personal skills: Lightning 19/20, Nova 16/20, Frozen Armor 17/20, Charged Bolt 12/20, Fire Bolt 7/20, Inferno 6/20, Blaze 4/20, Hydra 4/20. Meteor/Chain Lightning/Blizzard/Frozen Orb mostly appear as 1-point or item-granted secondary skills.
- Gear signatures: Silkweave 9/20, Marrowwalk 8/20, Magefist 6/20, Wraithstep 3/20. Merc: Rogue Scout (Inner Sight/Exploding Arrow) or Iron Wolf/others.
- There is no dedicated Blizzard, Frozen Orb or Fire Sorceress in the top 20.

### Assassin — Mosaic Phoenix / Charge (A)

- Top run: Zero, T1806, 543.6s. Top-20: median 1734, minimum 1651. The tightest top-20 spread of all classes (155 tiers).
- Every top-20 Assassin has **Mosaic** (20/20), plus Phoenix 20/20, Dream 19/20, Fortitude 19/20.
- Damage: Phoenix Strike **42%**, Claws of Thunder **34%**, Blades of Ice **18%**, Fists of Fire **4.5%**. Top run: Claws of Thunder 44%, Phoenix Strike 35%, Blades of Ice 17%.
- Maxed core: Fists of Fire 20/20, Cloak of Shadows 20/20, Blades of Ice/Claws of Thunder/Phoenix Strike/Dragon Claw/Dragon Flight 20/20; Dragon Talon 18/20, Mind Blast 18/20; Tiger Strike 8 in 6/20.
- Cloak of Shadows, Mind Blast, Dragon Flight and Dragon Tail are 1-point utility/finisher tools. Death Sentry appears in only 1/20; no Trapsin or Blade skills in the top 20.

### Barbarian — Lacerator Double Throw (A)

- Top run: 채원지민, T1727, 557.8s. Top-20: median 1590, minimum 1530.
- **Lacerator** (Whirling Axes) is on 20/20 and averages **51.5%** of damage. Item Static Field averages **28.6%** (19/20), Frenzy **10%**, Double Throw **8%**. Top run: Whirling Axes 53%, item Static 23%, Double Throw 16%, Frenzy 7%.
- Maxed skills: Double Throw 20/20, Grim Ward 20/20, Battle Cry 18/20, Stun 17/20, Taunt 16/20; Double Swing 7/20, Whirlwind 5/20, Bash 6/20. Whirlwind and Berserk are mostly 1-point tools (Whirlwind ~0.4% average, Berserk ~0%).
- Gear signatures: Dream 20/20, Chains of Honor 12/20, Cleglaw's Pincers 12/20, War Traveler 5/20, Marrowwalk 4/20. Merc: Desert Mercenary Jab/Might.

### Amazon — Elemental Bow (B)

- Top run: 범이, T1653, 535.8s. Top-20: median 1503, minimum 1408.
- 20/20 core: Fire Arrow, Cold Arrow, Exploding Arrow, Freezing Arrow, Ice Arrow, Immolation Arrow, Valkyrie; Widowmaker 19/20, Strafe 17/20, Multiple Shot 14/20.
- Damage: merc **26%** (17/20), Freezing Arrow **22%**, Immolation Arrow **21%**, item Static **9%** (16/20), Exploding Arrow **7%**, Ice Arrow **7%**, item Lightning Fury **4%** (17/20). Top run: merc 35%, Freezing 21%, Immolation 20%.
- Physical bow damage, Charged Strike, Lightning Strike and dedicated Javazon damage are absent from the top 20. `gear lightningFury` is an item-proc contribution attached to the elemental bow build.
- Gear signatures: Shadow Dancer 19/20, Krampus's Hide 15/20, Dream 3/20, Fortitude 2/20. Merc: Iron Wolf (Static Field/Enchant) or others.

## 5. The shared carry stack

The builds differ, but almost every top run layers some combination of these three shared engines:

1. **Static Field (self-cast or item proc)** — the current-life striker that scales with the Terror life curve.
   - Sorceress: 50% of damage from self or item Static.
   - Druid: item Static 24% average across top 20 (18/20).
   - Barbarian: item Static 29% average (19/20).
   - Amazon: item Static 9% average (16/20).
   - Warlock: item Static 10% average (8/20; 25% when present).
   - Paladin: item Static 4% average (8/20; 10% when present).
2. **Mercenary package** — observed in top runs: Act 2 Desert Mercenary (Jab/Might, often Infinity), Act 1 Rogue Scout (Inner Sight/Exploding Arrow), Act 3 Iron Wolf (Static Field/Enchant), Act 5 Frost Grump (Maul/Heart of Wolverine).
3. **1-point evolutions and gear-granted skills** — the maxed "main" skill is often not the damage:
   - Druid maxes Twister but Shock Wave does the damage.
   - Necromancer maxes Teeth/Bone Prison/curses while 1-point Revive does 84%.
   - Sorceress maxes Lightning/Nova while Static Field does 50%.
   - Paladin maxes Hammer/Zeal/Conversion but item-granted Zakarum's Hand/Passion/Herald/Exile are major sources.
   - Barbarian maxes Double Throw/warcries while Lacerator (item skill) does 51%.

For reference, these are the item-frequency signatures across top 20s:

| Class | Frequent top-20 items |
|---|---|
| Amazon | Shadow Dancer 19/20, Krampus's Hide 15/20, Dream 3/20, Fortitude 2/20 |
| Assassin | Mosaic 20/20, Phoenix 20/20, Dream 19/20, Fortitude 19/20 |
| Barbarian | Dream 20/20, Chains of Honor 12/20, Cleglaw's Pincers 12/20, War Traveler 5/20 |
| Druid | Phoenix 20/20, Steelrend 17/20, Enigma 14/20, Shadow Dancer 8/20 |
| Necromancer | Marrowwalk 19/20, Call to Arms 13/20 |
| Paladin | Enigma 18/20, Phoenix 8/20, Steelrend 7/20, Arachnid Mesh 6/20, Beast 4/20 |
| Sorceress | Silkweave 9/20, Marrowwalk 8/20, Magefist 6/20, Wraithstep 3/20 |
| Warlock | Phoenix 19/20, Dream 18/20, Wraithstep 16/20, Chains of Honor 12/20, Beast 9/20 |

## 6. Hardcore snapshot

Hardcore top-20 class ceilings are much lower and the meta is narrower:

| Class | Highest tier | Top-20 median | Top run (time) |
|---|---:|---:|---|
| Amazon | 1033 | 308 | MisterFart-HC — 346.8s |
| Assassin | 401 | 236 | kouot — 184.4s |
| Barbarian | 603 | 248 | 패왕색허리돌리기 — 153.1s |
| Druid | 451 | 94 | SaMa — 124.5s |
| Necromancer | 1117 | 202 | Terrowin — 182.4s |
| Paladin | 193 | 73 | JusteVince — 121.6s |
| Sorceress | **1304** | 716 | dopa — 280.6s |
| Warlock | 212 | 26 | MUHAN — 145.5s |

- Top 10 hardcore runs: **8 Sorceresses, 1 Necromancer, 1 Amazon**.
- Hardcore Sorceress: Static Field on 20/20 (47% average), Lightning 19/20, Chain Lightning 29% average — the same Static Field + Lightning package.
- Hardcore Necromancer: Corpse Explosion 17/20 (35% average) and Revive (29% average) — a CE/Revive split rather than pure Revive.
- Hardcore Amazon: mixed elemental/physical arrows (seeker/guided/freezing) — less consolidated than softcore.
- Hardcore Druid: Shock Wave 42% + Fury 41%; Barbarian still Lacerator/Whirling Axes 40% + Frenzy 20%.

## 7. Mapping to the popular D2 build list

Status legend: **TOP** = present in the current top 20 as a main build; **PARTIAL** = the skill is present but not the defining top-ladder package; **ABSENT** = not a top-20 build.

| Class | Popular D2 build (online list) | Status in D2S top meta | Closest D2S reality right now |
|---|---|---|---|
| Warlock | Fire Warlock (Apocalypse / Flame Wave) | **ABSENT** | Flame Wave appears on 4/20 as a 1-point pick; no fire-damage Warlock in top 20. |
| Warlock | Abyss Warlock (rifts + Miasma Chains) | **PARTIAL** | Abyss is on 20/20 and Miasma Chain on 13/20, but only as 1-point utility inside Echoing Strike/Cleave builds. |
| Warlock | Echoing Strike Warlock | **TOP** | Matches the top Warlock package (Echoing Strike + Cleave + Consume/toolbox). |
| Warlock | Blood Boil / Bow Warlock | **ABSENT** | Blood Boil is a 1-point pick on 8/20; no bow Warlock in top 20. |
| Sorceress | Blizzard Sorceress | **ABSENT** | Blizzard appears on 8/20 rows as a 1-point/item secondary, averaging ~1% of damage. |
| Sorceress | Nova Sorceress | **PARTIAL / TOP-ADJACENT** | Top Sorc is Static Field + Lightning/Nova/Charged Bolt + merc, not an Infinity self-wield speed-farmer. Static is ~50% of damage. |
| Sorceress | Frozen Orb / Meteor / Hydra | **ABSENT as main** | Meteor/Fire Ball/Chain Lightning appear as 1-point or item-granted secondary damage; Hydra appears on 4/20. |
| Paladin | Blessed Hammer (Hammerdin) | **TOP (gear-skewed)** | Hammer + Zakarum's Hand + Conversion/Zeal/Sacrifice + item-granted Exile/Passion/Alma Negra/Herald. |
| Paladin | Fist of the Heavens (FoHdin) | **ABSENT** | Fist of the Heavens appears on 6/20 as a 1-point/item skill; negligible damage. |
| Paladin | Smiter | **ABSENT** | Smite appears on 5/20 only inside the melee branch; Ubers are not measured by this ladder snapshot. |
| Amazon | Lightning Fury / Charged Strike Javazon | **ABSENT** | Lightning Fury is a 3/20 1-point skill plus item-proc `gear lightningFury` (~4% average); no dedicated Javazon. |
| Amazon | Lightning Strike Amazon | **ABSENT** | No top-20 presence. |
| Amazon | Strafe / Multiple Shot Bowazon | **ABSENT as physical** | Strafe (17/20) and Multiple Shot (14/20) are 1-point/utility in the Elemental Bow build; physical bow damage is absent. |
| Assassin | Mosaic Assassin (Martial Arts) | **TOP** | Matches: Mosaic 20/20, Phoenix Strike + Claws of Thunder/Blades of Ice/Fists of Fire charges, Dragon Talon finisher, Cloak of Shadows. |
| Assassin | Lightning Sentry / Trapsin | **ABSENT** | Only 1/20 Death Sentry row; no Lightning Sentry in top 20. |
| Assassin | Blade Fury / Blade Sentinel | **ABSENT** | No top-20 presence. |
| Necromancer | Summoner (Fishymancer) | **ABSENT as skeleton army** | Closest is Revive Necromancer: Revive 20/20 and 84% average damage; Raise Skeletal Mage is maxed 15/20 but skeleton damage is ~0.2%. |
| Necromancer | Poison Nova | **ABSENT** | Poison Nova on 2/20 rows, negligible damage. |
| Necromancer | Bone Spear | **ABSENT as main** | Bone Spear appears in 20/20 top runs at an average 2.2% (item-granted/utility); Bone Spirit 18/20 similarly small. |
| Barbarian | Berserk (Pit/Travincal) | **ABSENT** | Berserk is a 1-point pick on 17/20, ~0% damage. |
| Barbarian | Whirlwind | **ABSENT as main** | Whirlwind maxed on 5/20, ~0.4% average damage; 1-point/utility at best. |
| Barbarian | War Cry (Singer) | **ABSENT** | War Cry is not a top-20 core skill; Battle Cry/Grim Ward/Taunt/Stun are the control package. |
| Druid | Fissure / Fire Druid | **ABSENT** | Firestorm appears on 1/20; Fissure is absent. Armageddon is on 20/20 but as near-zero-damage 1-point utility. |
| Druid | Tornado / Hurricane (Wind) | **ABSENT as main** | Tornado/Twister/Hurricane are on 20/20; Twister is maxed only for Vortex pull/utility and Tornado/Hurricane are 1-point. Twister and Tornado are ~0% damage. |
| Druid | Fury Werewolf | **ABSENT as main** | Fury averages 1.9% as a 1-point pick; the wereform slot is occupied by Shock Wave Werebear (Maul evolution). |

## 8. Implications for making D2 builds viable in D2S

- **Current competitive thresholds:** the lowest class ceiling is Amazon at T1653; A-tier ceilings are T1727–T1895; S-tier is T2036–T2123. A D2-style build that only clears T100–T500 would not be "viable" by top-ladder standards.
- **What top builds have in common:**
  - a current-life or exponential-life engine (Revive, Static Field/item proc, or a heavily scaled weapon/evolution), and/or
  - a strong weapon/evolution core (Shock Wave, Mosaic charges, Lacerator, Hammer + gear skills), plus
  - the mercenary/static/1-point-evolution support stack.
- **What top builds do NOT rely on:** pure D2 skill-tree spell damage. Blizzard, FoH, Javazon, Trapsin, Poison Nova, Bone Spear, Fire Warlock, Wind/Fire/Fury Druid and Berserk/Whirlwind Barb exist in the game but are nowhere in the top-20 ladder sample.
- **Design consequence:** making the popular D2 list viable is mostly about giving those archetypes either (a) an exponential-life/current-life rider or (b) weapon/evolution/summon scaling comparable to the above, not merely buffing skill tooltips. Any change should be checked against the buff-only balance rule in `docs/future.md` §11 and validated at 0/+8/+16 skills, low/mid/high gear, and with mercenary/Static disabled in test copies.

## 9. Reproducing this snapshot

The public ladder API requires the game build header for some calls:

```bash
curl -H 'X-D2S-Build: 20261224.1' \
  https://api.d2survivors.lol/v1/lb/top

curl -H 'X-D2S-Build: 20261224.1' \
  https://api.d2survivors.lol/v1/lb/top?mode=hc

curl -H 'X-D2S-Build: 20261224.1' \
  https://api.d2survivors.lol/v1/lb/runs/<runId>

curl -H 'X-D2S-Build: 20261224.1' \
  https://api.d2survivors.lol/v1/lb/tiers
```

`/top` returns up to 20 runs per class plus aggregated skill/passive/item frequency. Each `/runs/<id>` response includes `hero.skills`, `hero.passives`, `hero.gear`, `merc`, and `pace.sources` (the damage-source split used throughout this document). The numbers here are from the 2026-12-26 03:55 UTC snapshot on build 20261224.1 and will drift as the ladder changes.
