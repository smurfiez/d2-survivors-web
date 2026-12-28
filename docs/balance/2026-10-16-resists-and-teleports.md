# Resistances and teleporting minions (HOR-412)

2026-10-16. Two claims from Reddit: that resistances do nothing, and that ordinary monsters teleport and slow when they
shouldn't.

| Claim | Verdict | In short |
|---|---|---|
| Resistances are useless | **Partly true** | Resists do work: in Hell, going from no resistance on gear to the 75% cap cuts the damage the hero takes by 40%, and by 39% on Nightmare. But Nightmare's and Hell's monster hits carried less fire, cold and lightning than D2's: 68 monsters lost the element D2 gives them only there, the rest had theirs squeezed toward Normal's share, and uniques' Enchanted mods added half D2's element. Fixed. Separately, the hero takes little damage at all on these runs (about 0.1 lives a minute in Hell), so no defence feels needed. That is not about elements. |
| Random mobs teleport and slow | **True for teleports, mostly false for slows** | A unique's minions inherited all of its mods. In Hell 43% of all teleports were minions blinking to the hero, which D2's minions never do. Slows are D2's: Oblivion Knights' Decrepify, Duriel's Holy Freeze, spider webs, Cold Enchanted. Minions' only extra slow was Cold Enchanted minions' death novas, which D2's minions don't cast. Fixed. |

## How it was measured

The balance probe (`src/game/balanceProbe.ts`) already counted damage taken by source. It now also counts:

- **By element** (`ProbeAct.elements`): `raw` before her resistance and the difficulty's ResistPenalty, `dealt` after
  them and Absorb (combat.ts `takeHit`, and Game.ts's poison tick).
- **Slowed seconds by source** (`ProbeAct.slowed`): chill, freeze or Decrepify, charged to the attacker named as the slow
  came or grew. Holy Freeze, webs and Decrepify name themselves (`slowedBy`). A unique's minion gets " (minion)".
- **Teleports to her side by monster** (`ProbeAct.blinks`): the Teleportation mod's `blink` and the imps' Imp Teleport.

Matrices, each with `--classes sorceress,paladin,amazon --builds smart --difficulties normal,nightmare,hell --equip
--carry modest --workers 3 --max-load 16 --port-from 24600 --url http://localhost:24690/`:

- `hor412-before`: `--modes kite,god --runs 1`, 18 runs, the element tallies.
- `hor412-slow-before`: `--modes kite --runs 2`, 18 runs, with the slow and teleport tallies.
- `hor412-after`: `--modes kite,god --runs 2`, 36 runs, after the fixes.

All 72 runs finished with 0 errors. Every Hell run killed Baal. Six kiting runs died: one Nightmare Paladin in Act IV
(slow-before), and five on Normal, in Act I (gearless at the start) or Act IV.

"Taken at 0 → 75%" below is what the hero would take with no resistance on gear (only the ResistPenalty: ×1.4 on
Nightmare, ×2 in Hell) against the cap (×0.25). The rest of her damage is held at what it was.

## 1. Resistances

### What D2 does

- **Penalty and cap.** difficultylevels.txt's ResistPenalty is 0, −40 and −100. A resistance's sources are summed,
  the penalty is added, and the total is capped at 75% (95% with +max). combat.ts `resisted` already does this
  (HOR-178). A hit's elemental share `s` costs (1 + s) of what it would on Normal at no resistance in Hell, and
  (1 − 0.75 s) at the cap. Going from none to the cap saves 1.75 s / (1 + s) of all damage taken: 29% at s = 0.2 and
  40% at s = 0.3.
- **Plain monsters' hits.** On each difficulty, monstats' El1-El3 and A1/A2/S1 damage are both percentages of monlvl's
  L-DM at the monster's level, so an element's share of a hit is that difficulty's columns' ratio. LoD gives
  **68 monster rows an element only on Nightmare and Hell**. For example, a Fallen has no fire on Normal. On Hell it
  has 15-22 fire on a fifth of its 34-68 swings (El1Pct(H) 20).
- **Enchanted uniques.** MONSTERUNIQUE_UMod9/17/18 (D2MOO MonsterUnique.cpp) add monumod.txt's constants' share of L-DM
  as the element: a unique 66-100%, its minions 0-50% on Normal and 33-50% on Nightmare and Hell. monstats' median swing
  is 85% of L-DM (440 monsters). So a unique's fire is about its swing again (0.98), and a minion's is 0.29 or 0.49 of
  its swing.
- Casters' missiles (Gloams, Venom Lords, Frozen Horrors, Council members, Oblivion Knights) carry their skill's or
  their own element. They are a whole hit, not a share.

Plain monsters' fire, cold and lightning share of a hit, averaged over each act's monster rows (monster-catalog.json
`acts`). This is D2's tables against the game's `bestiary.ts` before and after:

| Act | Normal D2 / game | Nightmare D2 / before / after | Hell D2 / before / after |
|---|---|---|---|
| I | 12% / 12% | 15% / 13% / 15% | 17% / 13% / 16% |
| II | 17% / 17% | 21% / 18% / 22% | 24% / 18% / 24% |
| III | 12% / 11% | 16% / 12% / 15% | 17% / 12% / 16% |
| IV | 7% / 7% | 10% / 8% / 9% | 11% / 8% / 10% |
| V | 21% / 21% | 23% / 21% / 23% | 24% / 21% / 24% |

### What the game did

- bestiary.ts `effectOf` built an attack's element from **Normal's** El columns alone. On Nightmare and Hell it then grew
  them by their own D2 ratio raised to TAKEN.damage (0.25), and the swing by its own ratio raised to 0.25. This had two
  effects:
  - **An element D2 adds only on Nightmare and Hell never came.** Hell's Fallen, Quill Rats, Sand Leapers, Fetishes,
    Slingers and the rest of the 68 rows hit with no element.
  - **Shares drifted toward Normal's.** The element's share went up by (element ratio / swing ratio)^0.25 where D2's
    goes up by the full ratio. A Burning Dead Archer's fire grows 4.5× in Hell and its arrow 25×. D2's fire is a fifth
    of its Normal share against the arrow, but the game's stayed at two thirds of it.
- enemies.ts `strike` added half the hit as each Enchanted mod's element, for a unique and its minions alike.

### Measured

Each row is the whole run, all acts, kite and god together. "Elemental" is fire, cold, lightning and poison. "Of
taken" is after her resistances:

| | Elemental of raw, before → after | Of taken, before → after | Taken at 0 → 75% resist, before → after |
|---|---|---|---|
| Normal | 25% → 33% | 19% → 28% | −19% → −26% |
| Nightmare | 39% → 41% | 41% → 35% | −39% → −41% |
| Hell | 29% → 37% | 33% → 44% | −40% → −48% |

By act in Hell, after: Act I 33% elemental (−43% at the cap), II 34% (−45%), III 76% (−75%: lightning from the Council,
Zakarum priests and Lightning Enchanted), IV 39% (−49%), V 15% (−23%). On these runs the hero's gear gives her about
−10% fire after Hell's penalty, and −60% lightning and poison.

Damage stays where it was: Hell kiting runs lost 0.099 → 0.092 lives a minute (god runs 0.095 → 0.090), and 0.040 →
0.055 of that was elemental. Nightmare went 0.06-0.09 → 0.06. The probe doesn't say why resistances *feel* useless:
at a tenth of a life a minute, nothing on these runs threatens a hero who kites. That is the difficulty curve
(HOR-394's ground), not elements.

### Fixes

- **bestiary.ts `effectOf`:** on Nightmare and Hell, an element that rides on a blow with damage of its own (a swing or
  an arrow) comes at **D2's share of that blow there**: the (N)/(H) El over the (N)/(H) damage, on the game's blow.
  This covers elements D2 gives a monster only there (a Hell Fallen's fire on 20% of its swings, El1Dur(H) and El1Pct(H)
  included). An element that is the whole hit (a Misshapen's orb, a Gloam's bolt) keeps HOR-178's rule: its own D2
  ratio, raised to TAKEN. Normal is unchanged. Tests: `tests/difficulty.test.ts`.
- **enemies.ts `ENCHANT_SHARE`:** each Enchanted mod adds D2's share of the hit: a unique's 0.98, a minion's 0.29 on
  Normal and 0.49 on Nightmare and Hell (was 0.5 for all). Tests: `tests/minionMods.test.ts`.

## 2. Teleports and slows

### What D2 does

monumod.txt marks Extra Strong, Extra Fast, Cursed, Magic Resistant, the three Enchanteds, Mana Burn, Teleportation,
Spectral Hit, Stone Skin and Multiple Shots `xfer` 1, and Aura Enchanted 0. `D2GAME_SpawnMinions_6FC6F440` copies the
`xfer` mods to each minion but applies them with `bUnique` false (D2MOO MonsterUnique.cpp), and most of them then
do nothing:

- **Do nothing on a minion:** Teleportation (`MONSTERUNIQUE_UMod26_Teleport` grants SKILL_MONTELEPORT only `&& bUnique`),
  Cursed (`CastAmplifyDamage` returns on `!bUnique`), Magic Resistant, Spectral Hit (`ApplyElementalDamage` returns),
  Stone Skin, Multiple Shots, Lightning Enchanted's charged bolts (`CastLightUniqueMissile`), and Fire's and Cold's
  death bursts (`FireEnchantedModeChange`, `ColdEnchantedModeChange` skip a non-unique's).
- **Work on a minion:** Extra Strong and Extra Fast, the Enchanteds' element on its hits at the minion share, Cold
  Enchanted's cold length (so a minion's cold hit chills), and Mana Burn.

The other slows are D2's own. Oblivion Knights cast Decrepify. Duriel has Holy Freeze. Arachs and Flame Spiders cast
SpiderLay (skills.txt: aura state `slowed`, velocity −100%). Cold damage chills, divided by MonsterColdDivisor 1/2/4.
Imps teleport with their own skill (Imp Teleport), as do Nihlathak and Baal. A unique with Teleportation teleports.

### What the game did

stage.ts `minions` gave every minion **all** of its unique's mods (`mods: boss.mods`). enemies.ts `blink` teleports
anything with `teleport`, so a Teleportation unique's 3-6 minions blinked to the hero every 3.5-6 s once 160 units away.
A Cursed unique's minions cast Amplify Damage with every hit. Spectral Hit minions chilled on a third of their hits.
Cold, Fire and Lightning Enchanted minions burst on death or when struck. Monster bars show only elites, so those
minions looked like random monsters. Hell's extra packs are random uniques four times in five (HOR-358). With 3 of 11
mods each, about a quarter of them have Teleportation.

### Measured (kiting, per minute of run)

| | Hell, before (194 min) | Hell, after (389 min) | Nightmare, before → after |
|---|---|---|---|
| Teleports | 5.9 a minute: minions 2.5, imps 2.0, uniques 1.3 | 3.9: imps 2.5, uniques 1.4, minions 0.03 (imps) | 2.8 → 2.5 (minions 0.65 → 0.03) |
| Slowed | 3.1% of the time | 3.0% of the time | 3.9% → 3.3% |
| Slowed by Cold Enchanted's novas | 0.51 s a minute | 0.20 s a minute | 0.53 → 0.29 |

Hell's minions that blinked before included Zombies (68 in six runs), Plague Bearers (28), Minions of Destruction,
Doom Knights, the Decayed and Dark Archers. Slows come mostly from Oblivion Knights' Decrepify, Holy Freeze, webs and
Cold Enchanted uniques. All of these are D2's. Hell's slows are also short: MonsterColdDivisor 4 quarters a chill.

### Fixes

- **randomUniques.ts `minionMods`, stage.ts `minions`:** a minion gets only the mods D2 makes work on one: Extra Strong,
  Extra Fast, the three Enchanteds (their element on its hits) and Mana Burn. Aura Enchanted's Might is kept as the aura
  reaching the pack. Teleportation, Cursed, Magic Resistant, Spectral Hit, Stone Skin and Multiple Shots are no longer
  passed on.
- **combat.ts `enchantedBursts`:** Lightning Enchanted's charged bolts and Fire's and Cold's death bursts are a unique's
  (any rank but normal) alone.

Tests: `tests/minionMods.test.ts`.

## balance:quick

`npm run balance:quick -- --out tools/harness/reports/hor412-quick`: 7 classes × 3 Normal kiting runs of 12 minutes.
All 21 runs reached Act II at level 39-44 (one Paladin at 30), with 0 deaths, 0 errors and 0 flags. The check passed.

## Left as they are

- Extra Strong on a minion is +75% damage in D2 against a unique's +150% (monumod constants). Here it is ×2 for both.
  This is not an element, so it was left alone.
- Ghostly champions in D2 add cold damage from the level table and a 150-frame cold length. Here a hit chills for 2 s
  with no cold damage.
- D2 adds an Enchanted element to all of a unique's attacks, missiles carrying its damage included. Here it is added
  only to melee blows (`strike`).
- Magic Resistant has no upick on Normal (monumod.txt `upick` blank), so D2's Normal random uniques never roll it.
  randomUniques.ts `RANDOM_MODS` offers it on every difficulty, and has no Mana Burn or Multiple Shots. A unique has 3 in
  11 odds of Teleportation in Hell against D2's 3 in 13.
