# The elemental Druid in early Normal (HOR-2227), 2026-10-22

A player's report on live (20261021.2): Druids are too strong. Its screenshot: a level-31 elemental Druid in
fresh Normal's Act II at 10:45, the screen covered in fire and the ground in drops. His build: Molten Boulder, Solar
Creeper and Volcano (all three evolved), Arctic Blast 3, Firestorm 2, Twister 4; Replenish Life 4, Faster Cast Rate 4,
Spirit Keeper 4, Cyclone Armor 2; low-level rare and magic gear. HOR-2253's ladder measures Normal only at Act V, and
its Fire Druid as one main skill, so this build, several ground fires at once early in Normal, wasn't measured.

Measured in Node on this Mac on `7c7799a5` (batch/next with HOR-2253's Druid fixes and its Summon Grizzly fix), the
same day. Scratch tools, not kept: the build as a bot plan injected into the harness's builds at runtime and played
through `job.ts` `playJob` (the matrix's Node engine; `tools/harness` untouched), and the ladder's arena
(`tests/classArena.ts` `terror`: 60 monsters of the act's roster for 20 s, and its boss) on act-start checkpoints.

**Verdict: reproduced, and in the band.** The bot playing his plan reaches his build, level and clock (one run held
exactly his skills and passives at 11:00, level 31, Act II), and the screen of fire is what four ground-fire skills
look like when every pick stays active, as the game's rule has it. But it isn't over: his build at Act II clears 1.26
times the other classes' median build there and 1.23 times their top three's, inside the ladder's 0.5-2× band; at the
end of each act the bot's elemental Druids sit at 0.64-1.81× the median, beside the Amazon's and the trap Assassin's
builds. No skill of his is off D2's shape by a bug; nothing changed.

## His pace is everyone's

Level 31 at 10:45 in Act II is the game's pace, not the Druid's: fresh Normal's smart bots of every class reach level
31 at 7-14 minutes in Act II (the batch gate's fresh arm on `29681509`, 2 runs a class). Kills a minute are the field's,
not the build's: every class's runs kill 240-600 a minute in Act II and 270-1,040 in Act III, as many as arrive
(damage over the field's arriving life 0.8-1.4 for all of them); his four runs killed 340-480 and 460-790. The drops
on the floor are those kills'.

## Against the other classes, Acts I-V

Each run's checkpoint as an act ended (its build, level and gear), in that act's arena; the other classes' are the
fresh arm's on `29681509` (their classes are unchanged since). Kills a second:

| End of | Other classes: median, top three's | His build as reported (level 31, no gear) | The elemental bot's four runs | ×median |
|---|--:|--:|--:|--:|
| Act I | 24.8, 41.4 | (62.3 at level 31, ten levels past the act) | 28.3, 29.3, 31.9, 39.3 | 1.14-1.59 |
| Act II | 28.9, 29.6 | 36.4 (1.26×) | 22.6, 24.2, 30.7, 33.1 | 0.78-1.15 |
| Act III | 29.1, 30.6 | 25.1 (0.86×) | 18.7, 20.0, 35.9, 52.7 | 0.64-1.81 |
| Act IV | 27.8, 30.9 | | 22.8, 43.2, 44.3, 45.5 | 0.82-1.64 |

The top of each act: the trap Assassin (44.5) and the Hammerdin (41.4) at Act I's end, the Amazon (45.3, 42.9, 40.2)
after. The elemental runs over 1.5× by Act III are the ones that took Hurricane (56-66% of their damage), the Wind
Druid's evolution, which the ladder already measures. His boss damage is low: 0.61× the median at Act II, 0.13-0.84×
for the runs.

Later stages, from the ladder (`docs/balance/ladder.md`): the Fire Druid is 1.35× the median at Normal Act V, 0.95× on
Nightmare and 0.64-0.69× from Hell, and under half the top three's at every stage, on the ladder's OPEN list.

**Deaths.** His four runs on `7c7799a5` all beat Baal at 33-37 minutes; one of five played before them on `29681509`
died, to Sszark the Burning's one-shot in Act III. The fresh arm's smart builds: 8 of 14 died (the Sorceress twice in
Act I's first four minutes, both Necromancers). He has no spirit, so no lent life: his safety is his kills and Cyclone
Armor's resistances while the bot kites.

**Standing still** he is no harder to kill than anyone (the AFK gate: dead within 3:00 from Normal's Acts II and V): from
Act I's start he fell at 65-89 s (4 of 4, on `29681509`; the afk-1 arm's median is 67 s), from his runs' Act II
checkpoints at 0.2-0.9 minutes and from their Act V ones at 0.1-1.8 (4 of 4 each).

## Which skills carry it

His build in Act II's arena (36.4 kills a second), each skill's share of the damage, the build without it, and the
skill alone with his passives:

| Skill | Share | Build without it | Alone |
|---|--:|--:|--:|
| Molten Boulder | 40% | 26.9 | 17.1 |
| Volcano | 27% | 26.0 | 22.1 |
| Arctic Blast | 13% | 34.4 | 11.3 |
| Firestorm | 13% | 34.7 | 5.7 |
| Twister | 7% | 35.7 | 3.4 |
| Solar Creeper (its haste) | 0% (its creepers) | 33.8 | 0.4 |

No one skill runs away: the two evolutions do two-thirds of it, and each alone is at or below the median build. The
skill ladder (`docs/balance/skill-ladder.md`, Normal Act V) has them at 1.03× (Molten Boulder) and 1.56× (Volcano) the
median skill.

## Each against D2 1.14

skills.txt and missiles.txt, and D2MOO's `MISSMODE_SrvDo28_Volcano`:

- **Synergies.** Molten Boulder's (Firestorm 8%, Volcano 10%), Volcano's (Fissure and Armageddon 12%, Molten Boulder
  12%), Firestorm's (Molten Boulder and Fissure 23%) and Arctic Blast's (Cyclone Armor 15%) are skills.txt's, at the
  game's half (SYNERGY_SCALE) and its points (a base that evolved counts as maxed, HOR-1073; a passive's level as 4).
  Volcano also takes Firestorm's 12% through Fissure, as every evolution keeps its base's synergies here (D2's
  Volcano has none from Firestorm): the game's rule for every class, not this skill's. His synergies: Molten Boulder
  +69%, Volcano +102%, Firestorm +108%.
- **Molten Boulder:** D2's one boulder a cast with a 2 s casting delay (delay 50 frames), 285 a hit at 20 points
  (physical and fire, 130-155 each), knockback, a fire trail. Here two boulders every 1.3 s, 95 a hit, against
  Tornado's 85 here, where D2's Tornado is 284: the hit is D2's ratio. The trail here burns 8 a tick for 2 s (64 a patch
  against the boulder's 95); D2's (moltenboulderfirepath, 37 frames) is about 82 against 285. Taking the trail off
  entirely moves his build from 36.4 to 33.3 kills a second.
- **Volcano:** D2's lasts 150 frames (6 s) and throws a rock every 2 frames (calc4) between its 2nd and 128th, with a
  4 s delay, so two stand at once at most. Here 5.5 s, a rock every 0.2 s, at most two at once, recharging in 3 s.
  D2's delay of 4 s changes nothing here (36.45): the two-at-once cap already binds.
- **Firestorm, Arctic Blast, Twister:** their trails, fans and counts are D2's (3 trails; 3 twisters, here 2 plus one
  every 3 levels); their damage is the game's own, and each is under the median skill alone.
- **Solar Creeper:** D2's restores mana; here mana is overdrive, so each corpse speeds his recharges (6% a meal, up to
  50%), under the 2× cast-rate cap every haste shares (`fcr.ts`, HOR-1272). It adds 8% to his build.

Nothing here is a bug against D2: the multi-cast recharges (two boulders, Meteor's three) are the game's survivors
pacing for every class, and only the Sorceress has her recharges set to D2's delays.

## For the user

Nothing is changed, so the pacing arms aren't rerun: the build's damage is in the band at every act measured, its
fire skills match D2's shape, and the Fire Druid is on the ladder's weak end from Nightmare on, where cutting it would
go against "raise the weak, never cut the strong" (19 Oct). The one Druid change D2 would allow, Molten Boulder at D2's
2 s delay, moves his Act II build from 36.4 to 33.2 kills a second and the ladder's Fire Druid from 57.1 to 56.0 at
Normal Act V and from 13.61 to 13.50 in Hell: the strong early build barely, the weak late one too. Not taken.

What's left of the report is fresh Normal being easy for every class (the bot reaches Act V by 33 minutes with most
builds, and kills as fast as monsters arrive), which is the per-class difficulty gate's (HOR-2215), not the Druid's.
