# The mercenary's life at every stage, and his damage (HOR-2224), 22 Oct 2026

The user's report on 20261022.1: mercs hit very low and die in one blow from Nightmare through Terror (a level 98 Rogue Scout, Damage 68-118, Defense 2,099, dead). Measured in Node on this Mac with a new probe, `tools/balance/merc-stages.ts` (`MERC_STAGES=1 MERC_DPS=1 npx vitest run tests/mercStagesRun.test.ts --silent=false`), on batch/next `9309131c` and on the branch `claude/hor-2224-merc-power`.

## How it measures

- **His body** at the stage's hero level (Normal Act V 50, Nightmare 74, Hell 86, Terror 1 90, 5 92, 10 94, 20 96, 30 98), bare and in the stage's gear (Tarnhelm and Blinkbat's Form on Normal; Rockstopper or Vampire Gaze and Shaftstop after).
- **One blow** of every kind on every act's roster (`tests/classArena.ts` `roster`), made by `spawnEnemy` in a world of the stage (a continued run on Nightmare and Hell, a tier run on Terror), each rank with the mods a run gives it: a champion pack's flavour, a random unique's D2 mods, a tier's affixes on its elites and, from tier 6, its horde (four rolls a tier; tiers 1-4 the harness arms' fire, and fast and fire). A blow is its biggest attack through his Damage Reduced, its Enchanted element and its aura's through his resistances after the difficulty's penalty.
- **Read as blows to kill him:** the median kind's, and the 90th percentile's for elites. A pack: 4 of the kind swinging, one blow each 1.4 s, his regeneration left out. The hero beside him is the ladder's median build at the stage (`tools/balance/ladder.ts` `heroAt`).
- **His damage:** his own a second alone on a still target (`tests/hordeArena.ts`, the hero beside him casting nothing), against the stage's median monster life as spawnEnemy makes it.

## What was wrong

1. **Half the hero's scale of life against the horde's full hit.** His life was hireling.txt's at LIFE_SCALE × MERC_LIFE 0.5, so 1× D2's, while the horde hits for DAMAGE_PER_D2, 3× D2's. On Normal the hit share (difficulty.ts `hitShare`) leaves him 25 to 45 blows; from Nightmare the horde hits in full, and a Hell unique took him in one or two.
2. **His life follows no Terror tier.** The horde gains monlvl's Hell columns at 85 + the tier and one more /players a tier: by tier 30, 2.9× tier 1's hit (and 6.5× its life). He stops at his level-98 row. The knobs were measured on the ladder only to Terror 4.
3. **The panel's Damage** was hireling.txt's row plus the weapon's D2 dice (68-118), not what he deals: his row at LIFE_PER_HP through his attack power and his type's knob, thousands a blow.

## Before and after, bare

The range over the four types (the Iron Wolf the frailest, the Desert Mercenary the toughest). Blows of the stage's median normal monster; of the 90th percentile's unique; a champion pack's seconds.

| Stage | Life, before → after | Normal blows | Unique, 90th pct | Champion pack | Act boss |
| -- | -- | -- | -- | -- | -- |
| Normal Act V | 484-805 (unchanged) | 25-44 | 9.3-16 | 5.6-9.9 s | 11-18 |
| Nightmare | 916-1,405 → 1,832-2,810 | 6.7-11 → 13-22 | 2.1-3.6 → 4.3-7.2 | 1.5-2.4 → 2.9-4.9 s | 12-19 → 23-39 |
| Hell | 1,195-1,870 → 2,390-3,740 | 4.1-7.2 → 8.2-14 | **1.0-1.7** → 2.0-3.4 | **0.9-1.6** → 1.8-3.2 s | 8-14 → 16-28 |
| Terror 1 | 1,303-2,030 → 2,606-4,060 | 10-18 → 21-37 | 1.6-2.6 → 3.1-5.1 | 1.6-2.7 → 3.2-5.4 s | 7-12 → 14-24 |
| Terror 5 | 1,357-2,110 → 3,316-5,156 | 9.0-16 → 22-39 | **0.8-1.3** → 1.9-3.3 | 1.4-2.4 → 3.4-5.9 s | 6-10 → 15-26 |
| Terror 10 | 1,411-2,190 → 4,287-6,654 | 6.1-10 → 18-32 | 1.2-2.0 → 3.6-6.1 | 1.2-2.0 → 3.6-6.2 s | 5-9 → 15-27 |
| Terror 20 | 1,465-2,270 → 6,442-9,982 | 4.4-7.6 → 19-34 | **0.7-1.2** → 3.0-5.1 | **0.9-1.4** → 3.8-6.3 s | 4-7 → 16-29 |
| Terror 30 | 1,519-2,350 → 9,237-14,291 | 3.8-6.9 → 23-42 | **0.5-0.9** → 3.1-5.7 | **0.8-1.4** → 4.7-8.8 s | 3-5 → 17-31 |

In the stage's gear, a champion pack takes 3.3 s or more from Nightmare on (was 1.7 s in Hell for the Iron Wolf). The ladder's median hero, for scale: in Hell 10 blows of the median monster and 0.9 of the worst unique, at tier 30 7.6 and 0.5 (the ladder's heroes have Terror 4's kit at every tier, and Hell's resistances unanswered).

## His damage: unchanged, and not carried by the tier

Seconds to kill the stage's median monster alone, each type's template (Fire Arrow and Inner Sight, Jab and Prayer, Fire Ball and Inferno, Bash and Stun), the same on the base and the branch:

| Stage | Monster life | Rogue | Desert | Iron Wolf | Barbarian |
| -- | --: | --: | --: | --: | --: |
| Normal Act V | 2,232 | 0.4 | 0.4 | 0.3 | 0.6 |
| Nightmare | 18,666 | 0.7 | 1.8 | 1.4 | 3.0 |
| Hell | 61,780 | 2.0 | 4.5 | 3.9 | 10.8 |
| Terror 1 | 68,401 | 2.0 | 4.9 | 4.2 | 11.7 |
| Terror 10 | 159,287 | 4.5 | 10.3 | 9.3 | 26.7 |
| Terror 30 | 441,760 | 12.0 | 28.0 | 24.0 | 72.4 |

- **Why his damage isn't tier-scaled.** A first cut of this branch carried his damage by the tier's life climb, which held his kill time at tier 1's. The hero's own damage levels off in the tiers (item level 99 by tier 14, the best affixes by tier 8, level 99) while the horde's life climbs, 6.5× tier 1's by tier 30. So a merc whose kill time stayed tier 1's would grow from the shipped +10-20% of her damage at tiers 1-4 to about as much as hers by tier 30, and carry the Terror push. The hero's damage takes nothing from the tier, so his doesn't either: his share of hers stays the shipped one at every tier, and he slows down there as she does.
- Normal Act V to Terror 4 are the shipped knobs', which the ladder's merc columns hold at +11% to +15% on the median build (docs/balance/2026-10-21-mercenaries.md).

## What changed

- **`merc.ts` MERC_LIFE** by difficulty: Normal 0.5 (HOR-1686's, the AFK gate's answer, kept), Nightmare and Hell 1: his life at the hero's LIFE_SCALE, D2's rows at the scale the hero's take.
- **`merc.ts` `tierDamageClimb`**, the horde's own hit climb over tier 1 (/players' damage and monlvl's Hell damage column at 85 + the tier): on a tier his life takes it (`mercLifeShare`). His damage takes nothing of the tier (above).
- **The panel:** Damage is his blow as it lands (`merc.ts` `mercBlow`: his row at LIFE_PER_HP through his attack power and his type's knob, the same at any tier), in thousands from 10,000 with the whole numbers in its hover, and its eight labels print in one font, the largest each fits in (`d2hud.ts` NPC_LABELS), where Lightning Resist and Poison Resist had shrunk alone.

## The ladder's merc columns

His damage is the base's everywhere, so the columns don't move: `npm run balance:ladder -- mercs --stages hell,terror4 --merc rogue:fireArrow,freezingArrow` on the branch read Hell +6% boss damage at the median build (+88% at most) and Terror 4 +6% (+85%), [merc-ladder.md](merc-ladder.md)'s to the point, and the probe's damage a second for every type from Normal Act V to Terror 1 is the base's to the unit. The budget of docs/balance/2026-10-21-mercenaries.md (+11% to +15% on the median build) stands.

## The hard gate, with a merc

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell --merc rotate --runs 2 --workers 2 --max-load 8`, the base (`9309131c`) and the branch (`69f0e2aa`) each from a copy of its tree into a fresh folder, both from the main checkout's act-start checkpoints, played side by side the same morning. Dead within the row's limit, the median time standing, and the runs where the merc fell before the hero:

| Row | Base | Branch |
| -- | -- | -- |
| Normal Act II, 3:00 | 13 of 14, 0:27, merc first in 4 | 13 of 14, 0:33, merc first in 6 |
| Normal Act V, 3:00 | 12 of 14, 0:33, 2 | 12 of 14, 0:27, 4 |
| Continued Nightmare, 1:30 | 9 of 13, 0:38, 3 | 10 of 12, 0:35, 0 |
| Continued Hell, 1:30 | 5 of 6, 1:03, 0 | 4 of 5, 0:29, 0 |

- **No row gets easier beyond the noise.** Normal is the same code (MERC_LIFE 0.5 kept there), and its rows differ by 6 s either way, the arms' noise. On Nightmare he no longer falls before the hero (3 runs to 0) and the standing hero dies as often and as soon; in Hell the few runs that reach it (5 and 6) die sooner on the branch, inside the noise of 2 runs a class.
- The verdicts are the base's: afk-normal WARN, afk-hell FAIL, on both.

## Not done here

- Terror past tier 4 has no ladder stage, so his share of a tier-30 hero's damage is argued, not measured: neither his damage nor hers takes anything from the tier, so the share stays tier 1-4's.
- The Iron Wolf at tier 5 reads 1.9 blows of the worst unique (target 2): tier 5's three affixes on every elite, on the frailest type.

- The panel's Experience and Next Level are the hero's, as the design has them (§4.1) and as her character screen shows them: her experience into her level and what the level asks. At her level 99 the game holds her experience at the level's (experience.ts gainExperience), so the two read the same, as on her own screen.