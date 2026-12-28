# The mercenaries' roles deep in Terror (HOR-8680), 26 Nov 2026

The live boards on 26 Nov: 166 of 172 sampled heroes at tiers 50-1000 bring the Desert Mercenary, 158 of them with Infinity; the Rogue 2, the Barbarian 1, the Iron Wolf none. A mercenary's own damage takes nothing of the Terror tier, as the hero's takes none, while monster life climbs, so deep in Terror a merc is worth what he multiplies. The owner, 26 Nov: "measure the impact of your changes, yes." This record is the measure; the change is on branch `claude/merc-roles`, not merged, not released, with no balance tag. Its first part is the morning's prototype, the knobs held at the design's budget; the owner then chose D2's whole skills ([below](#the-owners-direction-d2s-whole-skills)), which is what the branch now holds.

## In short

- **The Desert Mercenary with Infinity is far ahead, and stays as he is** (no nerfs): in the arena, the median build's boss damage +87% at T300 and +254% at T700 over no merc, the best pick for 20-22 of 23 builds on boss damage. Most of it is Conviction breaking an immune boss's immunity; the design's budget (+35%, §3.4) was set at Normal to Terror 4, where a merc's own damage still counted.
- **The Rogue's Inner Sight at half the Amazon's** (`SIGHT_SHARE` 0.3 to 0.5): the median build +34% boss damage at both tiers; the best pick on boss damage for the Zealot and the Smiter at T300 and the Wind and Fire Druids at T700, and on kills for 4-5 builds (the Zealot, Smiter, Avenger, Throw Barbarian).
- **The Barbarian's Battle Cry at 0.6 of the hero's** (`BATTLE_CRY_SHARE` 0.4 to 0.6): the median build +26-32% boss damage; the best pick on boss damage for the Hammerdin, which Conviction can't help (magic damage), and on kills for the Fury Druid and the Poison Necromancer at T700. On the deep live heroes he cuts deaths as much as her own Desert Mercenary does.
- **The Iron Wolf's Static Field takes D2's whole share of elites and bosses** (`STATIC_ELITE_SHARE` 1, where the Sorceress's takes a third): the median build's boss damage +28% to +34% at T300, +74% to +115% at T700; still nobody's best pick on bosses but marginally on kills. Static Field stops at half a monster's life (D2's floor in Hell), while Conviction lifts the whole fight, so he's second to the Desert Mercenary on bosses nearly everywhere. Making him a real pick needs a rework, not a number.
- **Full strength measured too:** Inner Sight whole gave +58% at both tiers (the best on boss for 10 builds at T300), Battle Cry whole +43-52%: both over the budget, so the commit holds them at its ceiling. Which way to go is the owner's call.

## How it was measured

- **The arena** (`npm run balance:ladder -- mercs`, the ladder's merc column: exact, no bot): every archetype on the ladder's kit, alone and with each loadout, at two new stages, Terror 300 and 700, their horde life monlvl.txt's line past 99 (521k and 1.11M a monster, `ladder.ts` STAGES). Each merc in the Terror tiers' uniques (`--merc-gear endgame`: mercKit.ts's, and Infinity on an ethereal Thresher for the Desert Mercenary, `classArena.ts` `mercEndgame`). Read as the gain over the same build alone: kills a second, boss damage a second (15 s on the act boss). Loadouts: Desert Jab and Might; Rogue Inner Sight and Exploding Arrow; Iron Wolf Lightning and Static Field, and Fire Ball and Enchant; Barbarian Frenzy and Battle Cry, and Battle Cry and Taunt.
- **The live heroes** (`live-heroes.ts --pick --deep 4 --api`, then `--play`): 7 real deep heroes off the public boards, each with her own Desert Mercenary in Infinity: an Assassin at T374, Druids at T345 and T694, a Necromancer at T380, a Zealot at T429, a Sorceress at T617 and an Amazon at T847. Each at her best tier, 2 seeds, 99 Resurrects, the bot by her archetype; with no merc (`--merc none`), her own, and each other type in the endgame kit (`--merc <spec> --merc-gear endgame`): her own wears her tempered gear, the others mercKit's untempered uniques. Read by clear time and deaths: these heroes clear near the waves' pace, where kills a minute barely moves.
- **Not the depth test:** its kit dies every few seconds at T300 (88 deaths in 10 minutes, 5 kills a minute), no honest read of survival.
- Same day, same base: batch/next 7a30cb8f9 with the harness's changes, each arm's source stamped; the baseline before any game change, then the full-strength prototype, then the knobs at the budget's ceiling. Played in Node on the Mac, 2 workers, one run at a time under the heavy lock.

## The arena, median build's gain over no merc

Kills a second, boss damage a second; in brackets the most any build gains on boss damage.

| Merc | T300 before | T300 after | T700 before | T700 after |
| -- | -- | -- | -- | -- |
| Desert, Jab + Might, Infinity | +19%, +87% (+446%) | the same | +23%, +254% (+1032%) | the same |
| Rogue, Inner Sight + Exploding Arrow | +5%, +24% (+55%) | +6%, +34% (+74%) | +10%, +24% (+55%) | +10%, +34% (+74%) |
| Iron Wolf, Lightning + Static Field | +4%, +28% (+193%) | +4%, +34% (+227%) | +12%, +74% (+459%) | +12%, +115% (+504%) |
| Iron Wolf, Fire Ball + Enchant | +3%, +18% | the same | +2%, +17% | the same |
| Barbarian, Frenzy + Battle Cry | −1%, +23% (+44%) | +1%, +32% (+55%) | +3%, +23% (+44%) | +7%, +32% (+55%) |
| Barbarian, Battle Cry + Taunt | +2%, +18% | +3%, +26% | +6%, +18% | +10%, +26% |

Full strength (Inner Sight 1, Battle Cry 1): the Rogue +58% boss damage at both tiers, the Barbarian +43% to +52%.

The best type for each build (its best loadout), before and after:

| | T300 before | T300 after | T700 before | T700 after |
| -- | -- | -- | -- | -- |
| Kills | Desert 17, Rogue 3, Iron Wolf 2, Barbarian 1 | Desert 17, Rogue 5, Iron Wolf 1 | Desert 16, Rogue 3, Iron Wolf 3, Barbarian 1 | Desert 16, Rogue 4, Barbarian 2, Iron Wolf 1 |
| Boss damage | Desert 22, Barbarian 1 | Desert 20, Rogue 2, Barbarian 1 | Desert 20, Rogue 2, Barbarian 1 | Desert 20, Rogue 2, Barbarian 1 |

Where the Desert Mercenary does least: the Hammerdin (−4% and −15% boss damage: magic, which Conviction and Might don't touch), the Paladins' weapon builds' kills (they bear their own auras, and his doesn't stack), the Wind and Fire Druids' bosses (+14% at T700). Those are the Rogue's and the Barbarian's builds.

## The live heroes

Clear time in seconds (600 is the tier's timer: not cleared), deaths over both seeds:

| Hero | No merc | Her Desert, Infinity | Rogue after | Iron Wolf after | Barbarian after |
| -- | -- | -- | -- | -- | -- |
| Assassin T374 | 466 (0) | 400 (0) | 469 (0) | 465 (0) | 476 (0) |
| Druid T345 | 600 (13) | 540 (5) | 600 (6) | 594 (11) | 593 (3) |
| Necromancer T380 | 553 (0) | 556 (0) | 537 (0) | 546 (0) | 556 (0) |
| Zealot T429 | 600 (17) | 600 (3) | 600 (10) | 600 (15) | 600 (12) |
| Sorceress T617 | 425 (0) | 409 (0) | 420 (0) | 428 (0) | 451 (0) |
| Druid T694 | 418 (5) | 373 (12) | 420 (8) | 422 (9) | 419 (0) |
| Amazon T847 | 600 (1) | 600 (0) | 600 (4) | 600 (0) | 600 (4) |
| Deaths in all | 36 | 20 | 28 | 35 | 19 |

Before the change the Rogue's deaths were 26, the Iron Wolf's 32, the Barbarian's 21. Her own Desert Mercenary clears ×1.06 faster than none (up to ×1.17); the other three, before and after, ×0.98-1.01: deep heroes kill at the waves' pace, and what moves is the time a boss or an elite takes, which their tempered Infinity speeds most. The Barbarian's Battle Cry and Taunt cut deaths as much as Infinity's Desert Mercenary does (19 against 20): the tank the design meant.

## What it means

- Two of the three reach the target in the arena: each is the best pick for some builds at T300 and T700, at the budget's ceiling on the median build, the Desert Mercenary untouched. The Iron Wolf doesn't.
- The budget's +35% doesn't bind deep in Terror: the Desert Mercenary with Infinity is at +87% to +254%, and the Iron Wolf's Static Field already passed it at T700 before the change. Holding the others to it keeps them niche picks; at full strength the Rogue is the best pick for ten builds on bosses at T300. That trade is the owner's.
- The live heroes barely feel any merc's damage: they're at the waves' pace. Survival is where the Barbarian shows.

## The owner's direction: D2's whole skills

The owner, 26 Nov, on the numbers above: "ok then measure to make them relevant and interesting/alternative choices". Full strength means the skills as D2's, without our own cut, each on the hireling's own level: Inner Sight and Battle Cry whole (`SIGHT_SHARE` 1, `BATTLE_CRY_SHARE` 1), and for the Iron Wolf, who wasn't a choice yet, his Enchant whole too (`ENCHANT_SHARE` 0.3 to 1), beside Static Field's whole share on elites and bosses. The Rogue's and the Barbarian's runs at the whole of it are the morning's full-strength arm (the same code for them, the same base, arms and seeds); the Iron Wolf's and the Desert Mercenary's other picks were played the same afternoon.

Each type's gain over no merc in the arena, its best loadout, and how many of the 23 builds pick it first (its best loadout against the others' best), every merc in the endgame uniques and the Desert Mercenary in Infinity. Deaths are the live heroes' over their 14 runs (36 with no merc).

**Terror 300**

| Merc | Loadout | Boss damage, median | Kills, median | First pick, boss / kills | Live deaths |
| -- | -- | --: | --: | --: | --: |
| Desert Mercenary, Infinity | Jab + Might | +87% | +19% | 12 / 16 | 20 |
| Rogue | Inner Sight + Exploding Arrow | +58% | +6% | 8 / 2 | 25 |
| Iron Wolf | Fire Ball + Enchant; Lightning + Static Field | +22%; +34% | +6%; +4% | 2 / 5 | 25; 35 |
| Barbarian | Frenzy + Battle Cry; Battle Cry + Taunt | +52%; +43% | +0%; +4% | 1 / 0 | 11 (with Taunt) |

**Terror 700**

| Merc | Loadout | Boss damage, median | Kills, median | First pick, boss / kills | Live deaths |
| -- | -- | --: | --: | --: | --: |
| Desert Mercenary, Infinity | Jab + Might | +254% | +23% | 15 / 15 | 20 |
| Rogue | Inner Sight + Exploding Arrow | +58% | +12% | 5 / 3 | 25 |
| Iron Wolf | Fire Ball + Enchant; Lightning + Static Field | +22%; +115% | +8%; +12% | 2 / 3 | 25; 35 |
| Barbarian | Frenzy + Battle Cry; Battle Cry + Taunt | +52%; +43% | +10%; +11% | 1 / 2 | 11 (with Taunt) |

- **The Rogue** is the bosses' pick for the casters and summoners Conviction does least for: the three Sorceresses, the Auradin, the Wind and Fire Druids, the Summoner Druid and the Bone Necromancer at T300.
- **The Iron Wolf** with Enchant is the weapon builds' merc: the best pick on kills for the Zealot, Smiter, Frenzy Barbarian, Throw Barbarian and Fury Druid at T300, and on bosses for the Zealot and Smiter. Glacial Spike's freeze with Static Field kept a little more alive (22 deaths) but led nowhere in damage. Static Field alone still makes him second on bosses nearly everywhere.
- **The Barbarian** with Battle Cry and Taunt is the survival pick: 11 deaths against her own Desert Mercenary's 20 and none's 36, the Zealot down from 17 to 5 and the T345 Druid from 13 to 5. In damage he's the Hammerdin's pick (magic, which Conviction can't touch) and second or third elsewhere.
- **The Desert Mercenary's other picks** (optional, unchanged): with Infinity, Holy Freeze, Thorns and Blessed Aim give the same boss damage as Might (Infinity carries it) and 3-7 points fewer kills; on the live heroes Holy Freeze died as often as Might (20) and cleared slower (the Sorceress 508 s against 409). None is a pick of its own beside Might.

**Gear decides it too.** Infinity is what makes the Desert Mercenary; the others wore uniques above. Given the aura runewords D2's players give them in that slot (`--merc-gear runeword`: Last Wish's Might on the Iron Wolf's sword, Faith's Fanaticism on the Rogue's bow, both already wearable here), they move a lot:

| | Rogue with Faith | Iron Wolf with Last Wish |
| -- | -- | -- |
| T300, boss / kills median | +116% / +24% | +47% / +10% |
| T300, first pick boss / kills | 13 / 11 | 4 / 2 |
| T700, boss / kills median | +114% / +31% | +105% / +19% |
| T700, first pick boss / kills | 4 / 12 | 6 / 1 |

With them the Desert Mercenary is the first pick on bosses for 6 builds at T300 and 11 at T700. Our Fanaticism is this game's own (every skill recharges faster, and physical damage), and it reaches the hero from the Rogue's Faith whole: a gear question beside this one, not part of the change.

**Where each stands:** the Rogue and the Iron Wolf are real alternatives for sets of builds (casters on bosses; weapon builds on kills); the Barbarian is the survival alternative, with one damage niche. No number makes any of them the bosses' pick for the elemental builds, where Conviction breaks immunities: that's Infinity's, and it stays.
