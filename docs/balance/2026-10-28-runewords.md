# Runewords: how often, which one, and what could break (28 Oct 2026)

HOR-180. The owner's design: D2 1.14d's 78 runewords drop finished, as uniques do, with no runes, sockets or white bases as items; rarer than uniques, so they don't make the uniques obsolete (HOR-3173); the top runes' only in Terror. Played on the owner's Mac, in Node, on the owner's 1.14d extraction.

## The rate and the pick

- **The roll** (`items.ts` `RUNEWORD_SHARE`, 0.25): a drop rolls a runeword after the unique, by the Unique column at a quarter of the unique boost. 20,000 Hell drops at item level 85, 200% Magic Find and a boost of 4 gave 532 uniques, 118 runewords and 331 set items: about one runeword for every 4.5 uniques. At Hell's 5 or so uniques a run (the [set record](2026-10-25-set-pick.md)), about one runeword a Hell run.
- **Which one** (`RUNE_STEP`, 1.04): by its rarest rune, each rune 1.04 times rarer than the one before, as HOR-866 softened the uniques' rarity. D2's own rune steps put a Jah runeword thousands of drops away. At 1.25 Enigma was 0.03% of a Terror drop's runewords; at 1.06, 0.66%; at 1.04, 0.84%. Picked at item level 85 (Hell, 54 runewords in reach) and 99 (Terror, all 78), for a Barbarian:

| Runeword | Hell (85) | Terror (99) | Runs to find it |
|---|---|---|---|
| Steel (Tir) | 3.2% | 2.5% | about 30 Hell runs |
| Insight (Sol) | 2.2% | 1.8% | about 40 Hell runs |
| Grief (Lo) | none | 0.94% | about 100 Terror runs |
| Enigma (Jah) | none | 0.84% | about 110 Terror runs |

- **The chase it gives:** a mid runeword about as long as an elite unique (about 50 Hell runs, the set record), the top ones about as long as the Stone of Jordan's 44-97 runs (HOR-866).

## The risk audit

The Stormlash lesson (HOR-3360, HOR-3552, HOR-3711): gear power that doesn't come from the hero's own damage lets a tank with little damage push Terror without end. HOR-3711's Node Terror arena on main `db1485be`: the Terror 4 ladder Whirlwind Barbarian (Grandfather) in a 60-monster horde, 5 acts × 20 s × seeds 7, 8, 9 (about ±3%), monsters swinging at her and her life topped up, so it measures kills and life lost a minute, not deaths. Each runeword's risky parts added to her gear as the game reads them, its other stats left out. Kills a minute:

| Arm | Tier 10 | 50 | 100 | 170 |
|---|---|---|---|---|
| No runewords | 1,064 | 372 | 131 | 18 |
| Stormlash + Spirit Ward (the pusher, for scale) | 725 | 299 | 125 | 40 |
| Bramble: Thorns 21 + Spirit of Barbs | 1,136 | 438 | 163 | 36 |
| Crushing Blow +90% (Last Wish + Death) | 1,132 | 446 | 191 | 64 |
| Holy Fire 16 + Holy Shock 15 | 1,278 | 596 | 237 | 77 |
| Might 17, Fanaticism 9, Conviction 12, Holy Shock 15 | 1,400 | 749 | 338 | 135 |
| Poison Nova and Chain Lightning on kill, 50% each | 1,069 | 379 | 131 | 19 |
| Fade ×2, Life Tap, Chilling and Cyclone Armor | 1,077 | 377 | 132 | 20 |
| Eternity's 88 Revive charges | 998 | 351 | 121 | 16 |
| All of them at once | 1,435 | 807 | 407 | 183 |

- **The Stormlash test, the hero's damage cut to a sixth** (tiers 50 / 170): no runewords 25 / 0, Stormlash 77 / 1, Bramble 53 / 0, Crushing Blow 139 / 1, the holy auras 90 / 0, the aura stack 149 / 0, everything 286 / 31 (2.4 hours a tier at 170). No runeword lets a weak hero climb the deep tiers: the risk is power at full damage.
- **One aura alone** (tiers 50 / 170): Conviction 397 / 21, Holy Fire 460 / 29, Holy Freeze 489 / 45; Might and Fanaticism 372 / 18, exactly none. That was the arena's, not the game's: it synced the hero's passives only beside a mercenary and never ran the gear skills, so a lifting aura (Might, Concentration, Fanaticism) took no hold there. In the game every class's gear auras work. HOR-180 fixed the arena (`tests/hordeArena.ts`): a Whirlwind Barbarian's 2.9 kills a second bare are 4.8 with gear Might and 6.3 with Fanaticism. The aura stack's numbers above are short of what it does.
- **Kill chains** deal 0.1-0.3% of the damage, on the Barbarian and on two casters (Blizzard Sorceress, Bone Necromancer): gear spells hit with the hero's spell power. **The tank stack** takes 13-16% less life a minute and kills no more. **Eternity's Revives** cost 6-11% of the kills.
- **Crushing Blow** keeps HOR-1006's divisor: a share of the monster's base life, whatever the tier's /players.

## Realistic runeword gear, on the fixed arena

The same arena after HOR-180's fix (passives and gear skills every frame), its stand-in monsters given D2's Drain (100, `bestiary.ts` `DRAIN`, which every real monster has; without it a hero's life leech healed her by nothing a number). The ladder's Terror Whirlwind Barbarian (Shako, Mara's, two Stones of Jordan, Arkaine's Valor, Arachnid Mesh, the Grandfather), runewords rolled whole at item level 99 in place of his gear. Kills a minute, and at a sixth of his damage:

| Gear | Tier 10 | 50 | 100 | 170 | Sixth: 50 / 170 |
|---|---|---|---|---|---|
| No runewords | 1,064 | 383 | 132 | 19 | 27 / 0 |
| Stormlash + Spirit Ward (the pusher) | 723 | 305 | 128 | 41 | 81 / 1 |
| Grief | 1,119 | 444 | 166 | 38 | 47 / 0 |
| Chains of Honor (for Arkaine's) | 1,115 | 422 | 153 | 31 | 42 / 0 |
| Bramble (for Arkaine's) | 1,065 | 393 | 146 | 29 | 40 / 0 |
| Grief + Fortitude | 1,246 | 545 | 227 | 73 | 86 / 0 |
| Infinity + Enigma | 929 | 314 | 110 | 14 | 60 / 0 |
| Last Wish + Chains of Honor + Dream | 1,328 | 671 | 309 | 130 | 184 / 4 |
| Grief and Last Wish in two hands, Chains of Honor, Dream | 1,349 | 698 | 310 | 120 | 186 / 4 |

- **No damage-free push:** at a sixth of his damage the best gear clears tier 170 at 4 a minute, against Stormlash's 1. Its depth is his own damage, raised.
- **A big jump at full damage:** the best runeword set kills about 7 times the ladder hero's at tier 170, and 3 times the Stormlash pusher's; one runeword in a slot about doubles it. Most of the best set's is Last Wish's Might and Dream's Holy Shock. Infinity and Enigma do less for a Whirlwind Barbarian (a Thresher's speed, Arkaine's given up): theirs are the mercenary's and the caster's.
- **Its price is the chase:** each piece of the best set is a top rune's, Terror's alone, about 100 Terror runs each.

**The owner's call (28 Oct):** no caps. Crushing Blow stays uncapped, as D2's (a cap would break "no nerfs from a D2 comparison"), and auras stack as D2's: different auras from different items together, the same aura once at its highest. D2's own limits hold them: the slots, and the rarity above, nearly every aura runeword needing a top rune. Before release, the arena runs again with realistic runeword loadouts; an outlier goes back to the owner with numbers.

**The owner's call on the top runewords' odds (28 Oct): flat, kept.** The 24 with a top rune are 20.6% of a Terror drop's runewords, each 0.78% (Breath of the Dying, Zod) to 0.94% (Grief and Fortitude, Lo), the same for every class: about 105-130 Terror runs for a given one. Their rarity goes by their runes, not their power, at `RUNE_STEP`'s 1.04 a rune.

## Oskills take +all skills (the owner's call, 28 Oct)

As D2's (D2MOO D2Skills.cpp `SKILLS_GetBonusSkillLevel`: +all skills on every skill, the class's and tree's only on her own class's), another class's skill or passive from gear takes the hero's +all skills. Measuring it found that the gear never handed another class's oskill to the gear skills at all (`items.ts` `applyGear` kept procs, charges and auras only), so Enigma's Teleport, Call to Arms' warcries, Chaos's Whirlwind and Insight's Critical Strike did nothing for another class; fixed with it. The same arena, the ladder's Terror Blizzard Sorceress and Trap Assassin, kills a minute, both with the fix, without and with +all skills:

| Gear | Tier 50 | 170 | +all skills: 50 | 170 |
|---|---|---|---|---|
| Sorceress, her Death's Fathom | 655 | 76 | 655 | 76 |
| Call to Arms in its place | 525 | 51 | 706 | 96 |
| Trap Assassin, Bartuc's | 116 | 0 | 116 | 0 |
| Chaos in its place | 140 | 0 | 161 | 0 |

- Call to Arms on a Sorceress, its warcries at her +all skills, does about a quarter more than her own unique weapon at tier 170; Chaos's Whirlwind about a seventh more for the Assassin at tier 50. Both are her own power raised: none of it hits without her damage.
- Enigma (Archon Plate) and The Beast (Ettin Axe) stood as her base gear: the Sorceress lacked the Strength to wear them in this arena, so they're not measured here.
