# A hireling's Lower Resist as an area, and the ladder's arena casting his procs (HOR-9193), 6 Dec 2026

The owner, 6 Dec evening, through the lead: strengthen Krampus's Hide's Lower Resist by making it curse an area, the way D2's does, with the chance (15%) and level (15) kept. The gate: the same mercs ladder as [2026-12-06-krampus-hide.md](2026-12-06-krampus-hide.md), where casters should gain, and the Grump's median boss gain at Terror 700 set against the Desert Mercenary's +282%. On branch `feat/hide-lr-area` (commit fab92bf29), not merged and not released.

## In short

- **Casters don't gain.** At Terror 700, Blizzard's boss gain is +34% with or without the area, Lightning's +47% and Meteor's +39%. Their kills don't move either (+15%, +19%, +21%).
- **The Grump is still behind the Desert on bosses.** Terror 700 median: +216% against +282%. Through Terror 300 he's within 4 points of the earlier record (+38% vs +42% at Terror 1 and 4, +79% vs +117% at Terror 300).
- **On kills he's now ahead deep:** +24% vs +20% at Terror 300, +27% vs +21% at Terror 700. The area itself adds about 2 points to the median at each stage. The boss is a single monster, so the area adds nothing there.
- **A harness gap, found and fixed:** the ladder's arena (`tests/hordeArena.ts`) rolled a hireling's gear procs but never cast them. Every merc ladder record before this one, including today's Lash and Hide records, measured hirelings without their gear procs. With it fixed, the Grump's Lower Resist reaches the bosses: Trapsin +315% to +475% at Terror 700, Blade Fury +392% to +570%, Martial Arts +241% to +334%, Javazon +595% to +632%.
- **The arena still fires only "on striking" procs.** A count on the Windows PC (below) shows the Grump's Lower Resist as the only gear proc either hireling ever casts there. Kill and when-struck procs never fire: the Lash's Frost Nova, the Mask's Blizzard, Infinity's Chain Lightning, Andariel's Visage's Poison Nova. So the Desert's numbers are identical with procs on and off, and both hirelings are measured without them.
- **Not explained:** for the Sorceress builds the curse reaches the boss (10 casts on him for Blizzard, 25 for Lightning, across the stage's ten boss fights). It moves the act bosses' resistances by 40 to 60 points for those builds (cold -43 to -100 at Act 1, -59 to -100 at Acts 4 and 5, for the Terror 700 Blizzard build's 109% cold pierce). Yet their boss damage rises 0.02% to 0.3%. The fire Druid gains 9% from the same curse, and Trapsin 38%. When the curse lands in each fight, and what the Sorceress's hits read, needs its own probe.

## How it was measured

- **The arena:** `npm run balance:ladder -- mercs --merc frostGrump:arcticBlast,heartOfWolverine --merc-gear christmas --stages hell,terror1,terror4,terror300,terror700`, and the same with `--merc desert:jab,might`. The `christmas` kit puts the Grump in Krampus's Lash, Mask and Hide, and leaves the Desert in Infinity, Andariel's Visage and Shaftstop.
- **Four runs on the Mac**, all on this branch (origin/batch/next 2323647fb plus HOR-9193):
  1. The Grump, area curse, procs not cast (before the arena fix)
  2. The Grump, area curse, procs cast
  3. The Desert, procs cast
  4. The Grump, procs cast, the curse on the struck monster alone (a temporary one-line change, put back after)

  The Desert with procs not cast was run too. It matches run 3 to the digit.
- **The Desert moved on this base:** against the morning's run (commit cef21e525), the Desert's casters changed (Blizzard boss +62% to +52%, Lightning +126% to +49% at Terror 700), from what batch/next merged since. The comparisons here are all on the new base.
- **The Windows PC** (the owner's call, the Mac's heavy lock being busy) ran the Terror 700 ladder for both hirelings on fab92bf29 (Node v22.23.2). Its boss gains match the Mac's to the percent; its kills differ by 0 to 2 points. It also ran a counting probe: a local, uncommitted counter in `gearSkills.ts` around `castMercProcs` and `mercPassive`.
- The generated tables (`merc-ladder-frostGrump.md`, `merc-ladder-desert.md`) were left as they were. This record holds the numbers.

## The medians

| Stage | Desert, kills | Grump, one monster cursed, kills | Grump, area, kills | Desert, boss | Grump, procs not cast, boss | Grump, area, boss |
|---|--:|--:|--:|--:|--:|--:|
| Hell | +18% | +13% | +14% | +49% | +46% | +47% |
| Terror 1 | +15% | +12% | +14% | +42% | +38% | +38% |
| Terror 4 | +16% | +14% | +15% | +42% | +38% | +38% |
| Terror 300 | +20% | +22% | +24% | +117% | +75% | +79% |
| Terror 700 | +21% | +25% | +27% | +282% | +216% | +216% |

The Grump with the area does better than the Desert on bosses for 18, 16, 15, 15 and 7 of the 23 builds, and on kills for 11, 13, 12, 15 and 17. The most boss gain any build got with him: +513%, +511%, +512%, +533%, +885%.

## What fires, Terror 700 (the PC's count)

| Build | Grump: Lower Resist casts | Monsters reached | On the boss | Desert: procs cast |
|---|--:|--:|--:|--:|
| Blizzard | 15 | 309 | 10 | 0 |
| Lightning | 27 | 144 | 25 | 0 |
| Fire Druid | 44 | 574 | 35 | 0 |
| Poison Necromancer | 22 | 1,025 | 5 | 0 |
| Trapsin | 35 | 605 | 25 | 0 |

Each cast reached 5 to 47 monsters on average. No other proc was cast by either hireling. The Poison Necromancer gains nothing from it because her own Lower Resist (70%) is stronger, and only the stronger one counts (`combat.ts` `resistance`).

## Terror 700, per build (boss gain, then kills gain)

| Build | Grump, area | Grump, procs not cast | Desert |
|---|--:|--:|--:|
| Javazon | +632%, +111% | +595%, +100% | +1049%, +87% |
| Bowazon | +885%, +29% | +852%, +29% | +928%, +29% |
| Blizzard | +34%, +15% | +34%, +14% | +52%, +15% |
| Lightning | +47%, +19% | +47%, +20% | +49%, +19% |
| Meteor | +39%, +21% | +39%, +21% | +47%, +19% |
| Trapsin | +475%, +88% | +315%, +85% | +356%, +83% |
| Martial Arts | +334%, +87% | +241%, +78% | +282%, +80% |
| Blade Fury | +570%, +105% | +392%, +103% | +426%, +109% |
| Whirlwind | +572%, +27% | +569%, +27% | +483%, +12% |
| Fire Druid | +41%, +61% | +30%, +56% | +14%, +56% |
| Avenger | +259%, +69% | +257%, +70% | +654%, +17% |
| Fury | +176%, -4% | +174%, -8% | +458%, +12% |
| Bone | +216%, +18% | +216%, +18% | +418%, +15% |
| Poison | +543%, +28% | +543%, +28% | +767%, +25% |
