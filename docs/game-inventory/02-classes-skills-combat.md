# D2 Survivors — Classes, Skills & Combat (Content Inventory)

Sources: `wiki/skills/` (index, 8 class pages, Warlock skills), `wiki/{skill-systems,attributes,stats,damage,numbers}/`, `changelog.json`. Build **20261222.1**. "Not stated" = absent from these pages.

## The eight classes

Skills auto-cast on individual recharges. Slots **6**+**6** (Normal), **8**+**8** (Nightmare), **10**+**10** (Hell); past Baal **+2** each. Caps: skill **8**, evolution **1**, passive **5** (Warlock's **Demonic Mastery 10**).

**Shared passives (all classes, lvl 1, max 5):** Vitality (+20 life, +3% max life/lvl), Faster Cast Rate (+10%/lvl), Faster Run/Walk (+10%/lvl), Replenish Life (0.5/s, +0.2% max life/s), Telekinesis (+22%→+174% pickup radius). No +skills except Sorceress's Telekinesis.

1. **Amazon** — *Bow and Crossbow* (6+5 evolutions), *Passive and Magic* (Valkyrie + 9 passives), *Javelin and Spear* (5+5 evolutions). Volleys home; spare shots re-aim. Arrows/javelins crit and pierce (Widowmaker excepted); poison, burning ground and Charged Strike bolts never crit. Valkyrie 1232→4224 life (lvl 1→8), +704/Decoy lvl; Decoy half your life (+10%/D2 lvl).
2. **Assassin** — *Traps* (4+6 evolutions), *Shadow Disciplines* (3 active + 2 evolutions + 5 passives), *Martial Arts* (4+6 evolutions). 5 traps stand (+1 per other kind); FCR places traps, standing ones fire at own pace. Traps/charge releases take Str/Dex/masteries and 100% of weapon Attack Damage past base; traps +50% over D2, more for top and fire traps. Charge-ups hold 3 charges; their 4th blow releases them, finishers release all charges. One shadow (Warrior 50%, Master 100% of your last cast).
3. **Barbarian** — *Combat Skills* (6+5 evolutions), *Masteries* (10 passives), *Warcries* (6+2 evolutions + Find Potion/Find Item passives). Innate +30% physical at lvl 1, +1%/lvl. Dual-wield allowed, each hand its own weapon. Masteries match weapon kind (+28%, +5%/D2 lvl; card level = 4 D2 levels, +skill = 2.5). Double Swing opens lvl 1 (D2: 6).
4. **Druid** — *Summoning* (3+7 evolutions + item-passives Ravenlore/Spirit Keeper), *Shape Shifting* (2+3 evolutions + 5 passives), *Elemental* (4+5 evolutions + Cyclone Armor passive). All held wereform bonuses apply at once; form never expires or blocks casting/summoning; blows use weapon damage and IAS/weapon speed. Summons: ravens, wolves, grizzly, creepers, Oak Sage/Heart of Wolverine/Spirit of Barbs. Twister/Tornado stun, can crit.
5. **Necromancer** — *Curses* (6+3 evolutions + Lower Resist passive), *Poison and Bone* (4+4 evolutions + Bone Armor/Bone Wall passives), *Summoning* (3+4 evolutions + 3 passives). Curses deal no damage, appear 40% as often; different curses stack (Amplify Damage/Decrepify exclusive); mind-control curses last half/quarter on Nightmare/Hell, never taking bosses/Ubers/Diablo Clone. Bone Wall multiplies magic spells; Lower Resist poison +20%/lvl.
6. **Paladin** — *Combat Skills* (9+8 evolutions), *Offensive Auras* (10, drafted as passives), *Defensive Auras* (10, passives). Every drafted aura runs at once. Holy Fire/Freeze/Shock strike every 2 s (merc 1 s), Sanctuary twice a second. Same-kind auras don't stack. No summons; Conversion turns monsters. Blessed Hammer opens lvl 1 (D2: 18).
7. **Sorceress** — *Fire* (3+3 evolutions + Hydra + 3 passives), *Lightning* (5+2 evolutions + 2 passives), *Cold* (4+5 evolutions + Cold Mastery). FCR and Warmth shorten every recharge, including Blizzard/Meteor/Frozen Orb/Hydra. Only summon: Hydra (up to 6; newest sinks oldest). Masteries raise damage and lower enemy resistance (breaks immunity). Freezes last 60%/35%/15% on champ/unique/boss.
8. **Warlock** (D2R files only) — *Demon* (3+5 evolutions + 2 passives), *Eldritch* (2+3 evolutions + 5 passives), *Chaos* (3+6 evolutions + 1 passive). **Bind Demon** (Engorge's evolution, catalyst Demonic Mastery) binds one injured demon in reach: 3× life, +50% damage; options Dominate (2, 60% life/damage), Thrall (5× life, 35% bind chance), Hellbound (half fire); can't bind Uber Prime Evils, Diablo Clone or Tools of the Trade smiths (`changelog`). Demonic Mastery (max 10): demons +8% damage, +6% life/lvl; +1 demon at lvls 5/10. Grimoires (off-hand, 15 bases): uniques Measured Wrath, Ars Dul'Mephistos, Ars Tor'Baalos, Ars Al'Diabolos; set Horazon's Splendor; runewords Authority, Void, Coven, Vigilance, Ritual.

## Cards, slots, evolutions, catalysts, synergies

Hands hold **3** cards; tiers **1/6/12/18/24/30**; skill level ≤ character level − required + 1. **First card:** one lvl-1 per tree (damaging skill, random among two, else non-damaging, else first-tier passive; mastery = starting weapon). Hell avoids fire, granting a second first card if fire is still picked.

**Evolutions** never come on cards: the next chest evolves a maxed skill with its catalyst at both required levels (chest then holds only gold). Takes the base's slot at lvl 1; **32** skills re-evolve. Base returns at lvl 1 separately unless the evolution carries its function (e.g. Shadow Warrior, Raise Skeleton, Shout, Frozen Armor, Werewolf, Summon Goatman). Base beside its evolution can't evolve.

**Catalysts:** one passive can serve several evolutions (FCR: **8**); last free passive slots are reserved for them.

**Synergies:** **50%** of D2's % per learned source level (min **1%**, round down); no +skills. Class passives count each of 5 levels as 4 D2 points; most classes 2.5 D2 points/level, evolution = **20**; Amazon/Barbarian 1 point/level, never own evolutions.

**Banish** until past Baal; +1 to a tree caps **3/tree/run**; full slots can swap an early skill for a same-tree late (18+) one at its levels.

## +skills

Sources: +All Skills (items, shrines, Cain's Scroll, Battle Command), +class, +tree, +Fire/Cold/Lightning, +N to one skill (grants and casts unlearned skills/passives), Cain's **3** Books of Skill (+1 tree each). Damage past max: +1 = **4** D2 levels for Sorceress/Necromancer/Druid/Assassin spells, traps, summons and Paladin spells; **2.5** for Amazon/Barbarian spells; weapon skills 5 Barbarian, 4 Amazon, 6 Druid; evolutions at least +15% per level; item skills use the item's share of 20, capped at max. Damaging skills keep learned level for recharge, projectiles, reach, duration; non-damaging skills cast at raised level except recharge. No +skill shortens recharge except haste passives.

## Horadric Codex skill modifiers

Every skill, evolution and Paladin aura has **2–3** options; one point enables one option on one skill (switching reuses the point, clicking the active one frees it). Unheld-skill points stay spent and return free when a re-draft drops the skill. Each class has up to **10** points, persistent across all runs, movable anytime from the skill tree (T).

**Drops:** Normal onward from champions/uniques/act bosses (never summoned), ≤1/run; in Terror tiers only the act boss (The Siege, Pandemonium, Uber Tristram, Cow excepted); none in Tools of the Trade. Base: champion 0.12%, unique/super unique 0.4%, act boss 1.2%; +12% of base per dry run, to **4×** at 25 runs; Magic Find ×1/×1.71/×2.11/×2.36/×2.67/×3 at 0/100/200/300/500/1000%. Read from inventory; unreadable at 10/10.

**Options:** extra projectiles, wider blast, half damage converted to another element, harder-hitting summons, tradeoffs (e.g. Fire Arrow's Trail/Frostfire/Kindle; Paladin's Rally; `changelog`).

## Summons

Summons fight near you, returning if left behind. Monsters target the nearest of you/mercenary/summons (ordinary walkers, shooters, missile casters; other skill-users and act bosses keep to you). Summon resistances ignore difficulty penalty; Terror life **3.0×** at tier 30, **12.1×** at tier 100. Summons pass immune monsters; Defiance, Prayer, Thorns and Fanaticism auras (not Meditation/Redemption) and an item's Heart of Wolverine buff them. Only Valkyrie and shadows crit. Limits: Valkyrie 1232/4224 life; one shadow; 6 Hydras; Druid beast count unaffected by +skills (except +Raven); Necromancer skeletons/mages **8** at max alone, **18** at +30, **48** at +120.

## Recharge and casting speed

No mana cost (Energy Shield: max **400** mana/hit, less with Telekinesis). No valid target = no cast, no recharge. Right-click/hold a slot to rest a skill. **Attack** swings only if no damaging skill cast in the last **1.5 s**.

Spells use FCR (items, half IAS, mana lines, FCR passive +10%/lvl, Paladin Meditation); weapon attacks use IAS + weapon speed. Diminishing returns, **no FCR breakpoints**; cap **50% shorter** at 200%; soft cap at half value to **60% shorter** (2.5×) for Sorceress/Necromancer/Druid/Assassin and all weapon attacks; others stop at 50%. Hastes (Warmth, Fanaticism, Burst of Speed, Solar Creeper) multiply under the cap. Charsi FCR (+4%/rank, 5 ranks) adds outside the curve, raising the cap: **58%**, casters **67%**.

Chance-to-cast rests **0.35 s**; **5 s** for Static Field, Revive, Corpse Explosion, Iron Maiden, Spirit of Barbs, Iron Golem, which spend charges (max 1/5 s, **40** per skill per run); other charges never run out. Mana Burn sets recharges back.

## Attributes, respec, caps

**Strength** +1% physical/point (weapon-weighted; also summons, physical spells, Assassin traps/releases). **Dexterity** +0.2% crit and +0.6% weapon damage/point (weapon-weighted), sets block, ¼ Dexterity to Defense. **Vitality** life by class (×2 in Terror). **Energy** +1% elemental/magic damage (+1.5% Necromancer), also physical spells and Necromancer/Druid summons. Str/Dex weapon shares: bows/crossbows 0/100; claws/daggers/javelins/throwing 75/75; Amazon spears/javelins 80/50; hammers 110/0; others 100/0. Life 2× D2, mana D2; no stat requirements.

| Class | Start Str/Dex/Vit/En | Life@1 / lvl / Vit | Mana@1 / lvl / En |
|---|---|---|---|
| Amazon | 20/25/20/15 | 100 / 4 / 6 | 15 / 1.5 / 1.5 |
| Assassin | 20/20/20/25 | 100 / 4 / 6 | 25 / 1.5 / 1.75 |
| Necromancer | 15/25/15/25 | 90 / 4 / 6 | 25 / 2 / 2 |
| Barbarian | 30/20/25/10 | 110 / 4 / 8 | 10 / 1 / 1 |
| Paladin | 25/20/25/15 | 110 / 4 / 6 | 15 / 1.5 / 1.5 |
| Sorceress | 10/25/10/35 | 80 / 4 / 6 | 35 / 2 / 2 |
| Druid | 15/20/25/20 | 110 / 3 / 4 | 20 / 2 / 2 |
| Warlock | 15/20/25/20 | 110 / 4 / 6 | 20 / 1.5 / 2 |

**Points:** attribute cards/all-attribute hands give **5**; chests may give 5. Cap 5/level past first + 5 per difficulty with Act III reached = **505** at lvl 99 Hell. Charsi +5/rank, 10 ranks. Lam Esen's Tome +5 chosen attribute permanently (4 quests). **Respec:** Akara's re-draft (skills + stats; free once per difficulty beaten, then 1,000 gold rising 1,000 to 20,000), Token of Absolution (free full re-draft) (`numbers`, `changelog`).

**Caps:** res -100% to 75% (95% with +% Maximum Resist); penalty 0/-40/-100; Terror 87.5%/97.5%. Damage Reduced 50% (75% Terror). Absorb ≤40%. Block 75% (25% moving), needs shield and >15 Dex. Monster hit chance 5–95%. FRW <150% (diminishing); slow floor 25% base speed. FHR at ≥1/12 max life never interrupts; FHR/FBR breakpoints on character screen, FCR none. Blows always land: +1% AR = +0.08% crit; Ignore Target's Defense = +27% weapon damage instead; -% Target Defense gives part. Crit = 2× physical only (not Impale, Smite, Sacrifice, Vengeance, kicks); Deadly Strike rolls if crit misses: 1−(1−crit)(1−deadly).

## Damage, resistances and combat systems

**Six types:** physical, fire, cold, lightning, poison, magic; dual types exist (Fire/Cold Arrow physical shot + element — fire-immune still takes 32% of a lvl 1 Fire Arrow, 4% at lvl 8; Corpse Explosion half physical/fire).

**Resistance reducers:** Necromancer curses (Amplify Damage/Decrepify: physical), Conviction (fire/cold/lightning), Lower Resist (fire/cold/lightning/poison), -% Enemy Resistance (items, Sorceress masteries, Charsi: all types). Full below 100%, **one fifth (rounded down)** against immune monsters (can break immunity); -% Enemy Resistance applies last. Sunder Charm sets its element's immunity to **95%**. Battle Cry/Inner Sight/Cloak amplify but never break immunity.

**Physical riders:** Crushing Blow = **1/4** current life (**1/8** act boss/super unique, half from missiles), reduced past Terror 266 (~1/2 at 600, 1/12 at 1000, 1/55 at 1300). Open Wounds bleeds **8 s**, level-scaled, half on champions/uniques, full on act bosses, unresisted. Life Stolen heals from physical only at **0.5×** percent after resistance and difficulty cuts (half Nightmare, third Hell). Mana Stolen = **+1%** FCR per point and refills Energy Shield.

**Mitigation order:** avoid (Dodge/Avoid/Evade, Weapon Block, armors) or block → Damage Reduced → Magic Damage Reduced (**2** life/point) → resistance → Absorb → Energy Shield / Bone Armor (absorbs all of a physical hit; regrows **30 s**) / Cyclone Armor. Defense = armor + charms + ¼ Dex, boosted by Iron Skin, Shout, Defiance, Holy Shield, Werebear, Armor Shrine. Monster Amplify Damage −100 DR and Decrepify −50 + slow apply before the 50% cap. You hold one curse at a time; Cannot Be Frozen stops chills/freezes (not Holy Freeze).

**Control:** Slows Target max **90%** normal / **50%** elite; Weaken/Decrepify/Taunt floor monster damage at **10%**; blind/flee items hit normal monsters/minions only; Knockback never affects act bosses or frozen monsters.

**Not stated:** per-skill tables (see individual skill pages), exact FHR/FBR frames.
