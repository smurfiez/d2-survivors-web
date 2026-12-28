# A caster weapon's Enhanced Damage as Attack Damage (HOR-3074), 25 Oct 2026

A Discord player's level-39 Druid found Ribcracker's +296% Enhanced Damage greyed and doing nothing, while a Short Sword's +100% raised his Attack Damage. Staves, wands and orbs are caster weapons here: their own stat is every skill's +% Damage. Their Enhanced Damage was switched off entirely (`itemStats.ts` EFFECTS, `ctx.casterWeapon`). The owner decided on 25 Oct to count it for attacks and not for spells, as D2 does, measured, in the next batch.

**The change.** A caster weapon's Enhanced Damage, and its Enhanced Maximum Damage a level, are Attack Damage like any weapon's (`items.ts` `gearTotals`, 0.4× as much). Its skill Damage bonus stays. Spells, auras and summons read `combat.ts` `power`, and only weapon skills read `attackPower` (the hero's `weaponDamage`), so no spell's damage can move. Assassin blades and Shadow Master's blow read `weaponDamage` too: those are attacks.

**Magic and rare caster weapons.** None can roll Enhanced Damage. Every D2 row of it leaves out `staf`, `wand` and `orb`: magicprefix.txt groups 105 (Jagged to Cruel) and 111 (Sharp to Grandmaster's). So only uniques and set items carry it: Bane Ash (50-60%), Serpent Lord, The Iron Jang Bong (100%), Ribcracker (200-300%), Sander's Superstition and Naj's Puzzler (150%). No magic or rare staff at high ED exists to measure.

## How it was measured

This uses the ladder's Node arena (`tools/balance/ladder.ts` `measure`): each build's hero at each stage, as the ladder makes her, 20 seconds an act, deterministic. Each build was played with its own weapon, and again with Ribcracker in place of its weapon and shield. Ribcracker was rolled at item level 99 with the ladder's seed: 251% Enhanced Damage, so +100% Attack Damage after the change. Before is 8e87ea32 (batch/next's merge of HOR-3060); after is this branch. That is 200 cells, a stage and a group to a process (one process of 38 builds ran out of memory). It ran in a scratch Vitest file that isn't kept.

## Spell builds: unchanged to the digit

Every build holding its own weapon, the eleven caster archetypes and the eight attack builds alike, was identical before and after at all five stages. With Ribcracker in hand, the nine pure spell builds were identical too, kills, horde damage and boss damage to the last digit: Blizzard, Lightning and Meteor Sorceress; Wind, Fire and Summoner Druid; Bone, Summoner and Poison Necromancer. Of the 110 caster-archetype cells, the 9 that moved belong to builds that hold weapon skills: the Hammerdin's Zeal, Charge, Smite and Vengeance (Terror 4 boss +8%), and the trap Assassin's Shadow Master (+0.2%).

## Attack builds: Ribcracker against the build's own weapon

Each cell is Ribcracker's kills a second, then its boss damage a second, as a multiple of the same build with its own weapon. Each pair reads before → after.

| Build (own weapon from Hell) | Normal Act V | Nightmare | Hell | Terror 4 |
|---|---|---|---|---|
| Fury Werewolf (Nord's Tenderizer) | 1.04→1.04 / 0.64→0.87 | 0.94→1.02 / 0.72→0.86 | 0.86→0.95 / 0.93→1.07 | 0.93→0.99 / 0.85→1.02 |
| Werebear Maul (same) | 0.95→0.95 / 0.58→0.79 | 0.99→1.02 / 0.70→0.83 | 0.71→0.81 / 0.90→1.05 | 0.76→0.88 / 0.78→0.96 |
| Whirlwind (The Grandfather) | 0.96→1.03 / 0.50→0.96 | 0.93→0.98 / 0.40→0.67 | 0.96→1.03 / 0.28→0.46 | 0.88→0.97 / 0.28→0.50 |
| Frenzy (two axes) | 0.89→1.03 / 0.47→0.91 | 0.91→0.98 / 0.30→0.50 | 0.84→0.90 / 0.19→0.32 | 0.84→0.93 / 0.19→0.33 |
| Zealot (Azurewrath, shield) | 0.87→1.03 / 0.47→0.85 | 0.89→0.89 / 0.40→0.63 | 0.85→0.89 / 0.16→0.23 | 0.84→0.93 / 0.18→0.27 |
| Smiter (same) | 0.94→1.06 / 0.47→0.91 | 0.84→0.88 / 0.41→0.63 | 0.76→0.81 / 0.15→0.22 | 0.91→0.84 / 0.18→0.26 |
| Javazon (Thunderstroke) | 1.15→1.34 / 0.89→1.69 | 0.54→0.70 / 0.44→0.57 | 0.72→0.94 / 0.78→0.79 | 0.65→0.86 / 0.49→0.51 |
| Martial Arts Assassin (claws) | 1.17→1.13 / 1.58→2.01 | 0.98→1.00 / 0.79→0.98 | 1.53→1.59 / 0.69→0.81 | 1.45→1.61 / 0.75→0.91 |

Ribcracker's own numbers rose by what +100% Attack Damage gives: at Terror 4, the Fury Werewolf's boss damage went from 646k to 776k a second, the Whirlwind Barbarian's from 237k to 418k and the Zealot's from 420k to 621k. The hero's weapon multiplier with Ribcracker went from 1.28 to 2.23. With its own weapon, every build was unchanged to the digit.

## Is a staff now the best weapon for an attack build?

No, not by far, so it merges.

- **The Druid's shapeshifters,** the player's case: Ribcracker now draws level with Nord's Tenderizer, within 0.8-1.07 of it from Nightmare on. Before, it was 0.7-0.93.
- **The Barbarian and the Paladin:** their own weapons stay far ahead on bosses, 2-5 times Ribcracker's damage from Hell on. Horde clears are about level.
- **The Javazon** is the strongest case. At Normal Act V, Ribcracker beats The Impaler by 1.34× in kills and 1.69× on bosses, where it was 1.15× and 0.89× before. From Nightmare on it's below her own javelin (0.51-0.94). At Normal, Ribcracker's 200-300% gives more Attack Damage than any build's Normal weapon in the ladder (2.41 against 1.8-2.2). It's a top Normal-era staff in D2 too.
- **The Martial Arts Assassin's** horde clear with Ribcracker was already 1.5× her claws' before this change. It's 1.6× now, while her boss damage stays below her claws' from Nightmare on.
- **Side finding, not this change:** the trap Assassin holding Ribcracker deals 5-6 times her claws' boss damage from Hell on, unchanged by this ticket: 70k against 430k at Hell. Ribcracker's 50% Crushing Blow is the likely cause; it's for a follow-up to look at.

## Option B: the staff's own damage too (D2's whole rule)

D2 1.14d raises the held weapon's own min and max damage by its Enhanced Damage for any skill whose `SrcDam` takes the weapon, a staff's, wand's or orb's too, and pure spells never read it. Here a caster weapon's base gave no Attack Damage at all: its implicit is the skills' Damage bonus. So after A, a caster weapon's own damage also became Attack Damage, as any weapon's average makes it (`items.ts` `casterAttackDamage`: 6 × √average, ethereal's half again). It keeps its skill Damage bonus, and its box reads "Attack Damage: +N%" under its "Base Damage". That's +10% on a Short Staff, +25% on Ribcracker's Quarterstaff and +57% on an Archon Staff.

It was measured the same way, A against B, adding a plain staff to the arms: a War Staff on Normal, a Rune Staff on Nightmare and an Archon Staff from Hell.

- **Spells:** every pure spell build is identical to the digit with Ribcracker and with the plain staves. Of the 165 caster-archetype cells, the 18 that moved are again the Hammerdin's and the trap Assassin's weapon skills (within ±11% kills, +1-5% boss). Every build holding its own weapon is identical.
- **Ribcracker,** against each build's own weapon at Terror 4, A → B (kills / boss): Fury 0.99→0.98 / 1.02→1.07, Werebear 0.88→0.93 / 0.96→1.01, Whirlwind 0.97→1.00 / 0.50→0.55, Frenzy 0.93→0.95 / 0.33→0.36, Zealot 0.93→0.91 / 0.27→0.30, Smiter 0.84→0.99 / 0.26→0.29, Javazon 0.86→0.92 / 0.51→0.52, Martial Arts 1.61→1.58 / 0.91→0.95. The Javazon at Normal Act V goes from 1.69× to 1.87× The Impaler on bosses.
- **A plain Archon Staff** at Terror 4, A → B: Fury 0.88→0.92 / 0.75→0.85, Werebear 0.65→0.79 / 0.68→0.79, Whirlwind 0.49→0.64 / 0.22→0.34, Frenzy 0.47→0.62 / 0.14→0.22, Zealot 0.69→0.78 / 0.14→0.20, Smiter 0.62→0.72 / 0.14→0.20, Javazon 0.41→0.54 / 0.17→0.27, Martial Arts 1.15→1.22 / 0.74→0.83. A plain staff stays well behind every build's own unique.

**Is a staff now the best weapon?** No. B adds a quarter to Ribcracker's Attack Damage and makes a plain staff a weapon rather than a stick, and both stay below the attack builds' own weapons from Nightmare on. The exceptions are the two cells A already had: the Javazon's Normal Act V and the Martial Arts Assassin's horde clear. B is merged with A.
