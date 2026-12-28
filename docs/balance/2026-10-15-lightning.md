# Lightning spikes, at D2's numbers (HOR-203)

2026-10-15, on top of `a554f27` (HOR-208's merge). Follows up the third and twelfth proposed issues of
[2026-10-14](2026-10-14.md) and the Act IV killers left in [2026-10-15-density](2026-10-15-density.md).

Command, run on a copy of `a554f27` (before), on `6759e74` (after the damage fixes) and on `403a742` (after the Megademons'
walk too), each alone on its ports:
`node tools/harness/matrix.ts --builds smart --modes kite,god --runs 3 --minutes 60 --workers 2 --url http://localhost:1785x/ --port-from 17800 --out <scratch>/hor203-{before,after,after2}`.
That's 7 classes × smart × 3 runs, kite and god: 42 runs a side, 15.2-15.9 minutes of wall time each. Lives are damage
taken in an act over the act's average maximum life, medians over the runs that reached the act. The "after" runs use
a monster catalog with the new elemental numbers (see "Extraction" below).

## What D2 does (D2 1.14's tables, D2MOO's D2Game and D2Common)

- **Monster elemental damage is a percentage of monlvl.txt's damage.** `DATATBLS_CalculateMonsterStatsByLevel`
  (D2Common MonsterTbls.cpp) scales El1MinD/El1MaxD by monlvl's L-DM at the monster's level, as it does its swing's
  A1MinD. The extraction read them raw. A Misshapen (level 5, L-DM 4) has 75-110 in monstats and hurls a 3-4 lightning
  orb, as the wikis list it (6-8 for the Afflicted, 43-55 on Nightmare); the game threw 75-110, capped at three times its
  3-4 claw (bestiary.ts ELEMENT_CAP, the band-aid for this).
- **El2 and El3 take El1's numbers.** `MONSTERMODE_SetDamage` (D2Game MonsterMode.cpp) asks for El{i} with the flags
  `0x40 + i`: El1's bit (0x40) plus the HP's or AC's for El2 and El3, never their own 0x80 and 0x100. Their mode, type
  and chance are their own. So a Gloam's bolt (El2: SC, lightning, 5-120) deals El1's mana-burn numbers, 14-64, as
  lightning: 1-8 at its level 21 (the wikis' 1-8, 41-82 and 182-273 on the three difficulties are exactly this). The
  Tainted's El2 bite has no numbers of its own in monstats because it bites with its orb's.
- **A blank El{i}Pct never applies**, and **poison** sets 10 times its numbers a frame (in 256ths) for twice El1Dur
  frames: Radament's 181-272 are 23-34 poison a second for 80 s at his level 19, as d2emu lists them.
- **A shot carries only its mode's own physical damage.** `MONSTERMODE_SetDamage` takes A2's for A2, S1's for S1, SC and
  a block, A1's for the rest. A Misshapen's orb (A2) and a Gloam's bolt (SC) have no column, so they're all lightning;
  bestiary.ts gave them the A1 claw (3-4, 5-21) on top. Bone Spirit and the other SrcDamage 0 skills were already right
  (HOR-158).
- **Zakarum priests** (`AITHINK_Fn049_ZakarumPriest`): a think that doesn't heal (25% when a hurt ally is in aip6) or
  swing casts on cast? (aip4) and then lightning on ltng? (aip3): 12.5% of a Sexton's thinks, 21% of a Heirophant's, a
  bolt every 20 frames at most. Here they shot every 1.8-3.2 s like archers. The bolt itself (ZakarumLightning's
  `monsterlight`, 15-30 lightning, SrcDamage 0, skill level 1) was already D2's.
- **Gloams' cadence** (`AITHINK_Fn025_Willowisp`): cast? (aip1, 40-70%) on a still think, else three thinks of moving
  and a cast after; about one bolt in 2-3 s, as here. Unchanged. The Chain Lightning monstats lists is never cast.
- **Megademons** (Balrogs, Pit Lords, Venom Lords; `AITHINK_Fn089_Megademon`) close in with
  `AITACTICS_WalkToTargetUnitWithFlags`: their WL at Velocity 10. The bestiary averaged that with their Run of 16, so they
  came on at 202 px/s against the hero's 150, not 160. Their Inferno breathes within their skill level in subtiles (8 for
  a Venom Lord) once its 75-frame timer is out, on aip1% of thinks; its flames are the missile's 3-6 fire plus 3-4 a
  level (24-34 at level 8), none of the swing. Here a flame is a quarter of the swing plus 3-6 fire, below D2's, as
  HOR-202 left it.
- **Missiles**: `willowisplightningbolt` (Vel 32, 40 frames) and `monsterlight` (Vel 30, 25 frames) are single bolts, hit
  once and fly straight: 480-512 px/s here, from 220-360 px off, so a hero moving across their line (150 px/s) is clear
  of a 6 px bolt in 0.1-0.2 s. They're dodgeable as D2's are; the kite driver doesn't aim to.

## What changed

- `tools/monster-elements.ts` `elementalOf` (new, used by `tools/extract-monsters.ts` describe): El1-El3 at D2's numbers
  as above. The catalog's `elemental` entries change for 238 of 418 monsters. `src/game/catalog.ts` documents it.
- `src/game/bestiary.ts` `modeDamage` and `fromCatalog`'s shots: D2's mode → damage column; a shot with neither damage nor
  an element still deals 1 (a Flayer's dart, as before).
- `src/game/bestiary.ts` `SHOT_CHANCES`: Zakarum priests' shot odds, cast? × ltng?, rolled on the game's think (the shot
  rest after a bolt stays).
- `src/game/bestiary.ts` `WALKERS`: Megademons walk at their Velocity.
- `src/game/enemies.ts` `breathe`: keeps HOR-202's quarter of the swing, now named as such (its S1 carries none).
- Tests: `tests/lightning.test.ts`.

Per hit, before → after (survivor-scaled, at Normal's hit share, before resistances):

| Source | Before | After | D2 (Normal) |
|---|---|---|---|
| Misshapen orb (`bighead3`, level 5) | 10.5 physical + 31.5 lightning | 10.5 lightning | 3-4 lightning |
| Gloam bolt (`willowisplightningbolt`, level 21) | 24 physical + 73 lightning | 8.4 lightning | 1-8 lightning |
| Burning Soul bolt (level 26) | 26 physical + 77 lightning | 10.4 lightning | 2-11 lightning |
| Damned orb (`bighead5`, level 27) | 23 physical + 70 lightning | 23 lightning | 12-18 lightning |
| Zakarum priest bolt (`monsterlight`) | 40 lightning, every 1.8-3.2 s | 40 lightning, on 12.5-21% of thinks | 15-30 lightning |

## Before / after

`after` is `403a742` (both commits); `after (damage only)` is `6759e74`.

| | Before | After (damage only) | After |
|---|---|---|---|
| God: lives in Acts I / II / III / IV / V | 1.3 / 1.1 / **2.0** / 6.1 / 3.3 | 1.1 / 1.1 / **1.1** / 6.4 / 2.6 | 1.4 / 0.8 / **1.4** / 7.1 / 2.6 |
| God, Act I: Misshapen orbs' share, a hit | 7%, 20 (two parts) | 2%, 10 | 1%, 10 |
| God, Act III: priests' bolts (hits), share | 147, 33% | 54, 19% | 71, 22% |
| God, Act III: Gloam bolts' share, a hit | 14%, 44 (two parts) | 2%, 7 | 2%, 6.5 |
| God, Act IV: Burning Soul bolts / Inferno / Bone Spirit share | 14% / 17% / 39% | 1% / 22% / 43% | 1% / 28% / 36% |
| Kite: runs reaching Acts I-V, victories | 21 / 18 / 18 / 14 / 8, 5 | 21 / 19 / 17 / 14 / 6, 5 | 21 / 17 / 15 / 14 / 8, 7 |
| Kite: lives in Acts I-V | 1.5 / 1.3 / 1.6 / 4.4 / 3.7 | 1.0 / 1.1 / 1.7 / 2.9 / 2.0 | 1.6 / 1.4 / 1.1 / 3.2 / 2.6 |
| Kite: deaths in Acts I-V | 3 / 0 / 4 / 6 / 3 | 2 / 2 / 3 / 8 / 1 | 4 / 2 / 1 / 6 / 1 |
| Kite: deaths to the four lightning sources | Act III 4 (Council 2, priest 1, Gloam 1), Act IV 1 (Burning Soul) | Act III 1 (Council) | Act I 1 (Misshapen, 204 s) |
| Kite: Act IV killers | Bone Spirit 2, Storm Caster 2, Burning Soul 1, Venom Lord 1 | Inferno 3, Bone Spirit 2, other 3 | Bone Spirit 4, Inferno 2 |

- **Act III** god damage is about halved (2.0 → 1.1-1.4 lives) and its lightning share falls from 56% (priests, Gloams,
  Council) to 36-37%. Kiting deaths there go from 4, all lightning, to 1-3, none to Gloams or priests. Gloams now hurt
  as D2's do in Normal: their danger is the mana they burn, which the game doesn't model.
- **Act I**: a Misshapen's orb is a third of what it was, and the Misshapen's share of Act I damage falls from 7% to 1-2%.
  Act I deaths stay at 2-4 of 21 kiting runs (archers, Andariel, a Ghoul, one Misshapen): within the noise.
- **Act IV**: Burning Souls no longer kill (14% → 1% of the act's damage). Walking Venom Lords don't measurably change it
  (6-8 of 14 kiting runs die there either way); the Sanctuary's Bone Spirit and Inferno remain, at or below D2's numbers.
- **Other acts**: the elemental fix reaches every monster with El columns (Claw Vipers' lightning, Salamanders' fire,
  Burning Dead, imps' fire, cold archers and mages…). Acts II and V move within the noise: god Act V lives 3.3 → 2.6.

## Extraction

The game reads the catalog's `elemental` as extracted. Deploys need `node tools/extract-one.ts monsters "<Diablo II>"`
(the measured catalog was rewritten with the same `elementalOf` and level choice, without redrawing sprites). With an
older extraction the raw numbers stay, capped at three times the swing as before, and the shot and priest fixes still
apply.

## What's left (faithful, still a wall: the field's density)

- **The Chaos Sanctuary's seal bosses.** Kiting runs die at 250-330 s into Act IV to Bone Spirit and the Inferno, when
  the Infector of Souls brings his nine Venom Lords (superuniques.txt MinGrp/MaxGrp 9, as D2) and Lord De Seis his five
  Oblivion Knights onto a field at its 90-monster floor. Both are at D2's numbers or below, so a nerf would be arbitrary.
  A D2-feeling option: treat a seal boss's arrival like an act boss's lair (HOR-170's `lair`): while a seal boss
  stands, top the field up only to the act's opening 25 and send no batches. D2's seal bosses wait in seal rooms the
  hero has cleared on her way, never with a full Sanctuary at her back.
- **Monster pace.** bestiary.ts averages Velocity and Run for every monster but chargers; D2's AIs mostly walk, and run
  only in some states (fleeing, Storm Casters by their Run/Velocity ratio). The Megademons are fixed here; the rest
  deserve the same check against their AI.
- **The High Council's lightning** (`highpriestlightning`, 8-30 at skill level 1) is now Act III's second source (13-15%):
  its numbers are D2's and it casts less often than D2's HighPriest AI (ltng at range? 70-80% of thinks).

## `npm run balance:quick`

On `403a742`, with `-- --url http://localhost:17852/ --port-from 17800`: 21 runs in 3.3 minutes, 0 errored, **check
passed**. Act I deaths: 2 of 21, both to Andariel (379-394 s), none early; Act II 2. Flags (warnings only): the Amazon's
Act I kills a minute (0.44×, HOR-193's fourth issue), the Paladin's Act I and the Barbarian's Act II lives a minute
(2.1-2.2×).
