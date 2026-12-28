# Normal Acts IV–V with the new loot (HOR-220, decision 1)

2026-10-15. HOR-220's decision 1 keeps Normal's weaker endgame loot: no elite bases on Normal, and Act V magic and rare
worth down from 33 to 29 and from 54 to 49. Its follow-up was to run a Normal harness of Acts IV–V with the new loot
against the old. If Act V got deadlier, the fix would be to retune Act V's monsters, not to bring elite bases back.

**Verdict: Acts IV and V are not deadlier. For four of the five classes nothing changed beyond the noise. The Sorceress
is slower, not deadlier:** she clears Act IV 19 s later and Act V 34 s later (5% and 9%), kills 17–20% fewer monsters a
minute, and takes more damage, though that last part is within the noise. The cause is her loot: in B a Sorceress drop
carries +skills about half as often as in A (below). This is no reason to retune Act V's monsters.

## A and B

- **A (before): `92ae34c`.** This is `29b5687`, main before the cloud batch, plus HOR-228's kiting driver
  (`origin/claude/hor-228-act1-kiting-deaths`).
  - The brief said "origin/main plus HOR-228", but origin/main already has HOR-220. It went in with the cloud batch's
    merge, `9d6e6e8`.
  - So the baseline is the main that `claude/hor-batch-integration` branched from.
- **B (after): `821ace4`, `claude/hor-batch-integration`.** This is A plus HOR-227, 230, 235, 220, 229, 233, 226,
  236, 215, 260, 262, 261 and 234.
  - On the loot side: D2's weapon affixes and more D2 affix rows (HOR-227, 230); item level by area, and bases capped by
    treasure class (HOR-220); elite drops at +2 and +3 monster levels (HOR-262); no Required Level (HOR-260).
  - On the combat side: monsters' Drain (HOR-229), Life Stolen capped at the monster's remaining life (HOR-234) and the
    poison stat (HOR-235). The gearless control below checks these.

## The harness hero wears nothing

`matrix.ts` and `kite.ts` play each run in a new Chrome profile ("no Charsi upgrades, no gear"). The driver picks gear
up into the inventory but never puts it on. So the harness that tuned Normal Acts IV–V never played with elite bases
or any other gear, and on its own it can't see a loot change.

Two sets of runs were played, with one and the same driver on both sides:

1. **Gear on (the main comparison).** A measurement patch to `driver.ts` and `matrix.ts`, kept in a scratch copy and
   not committed.
   - Every 5 s of world time, the hero puts on the carried item that raises her gear's worth most, using the game's own
     equip action (`gearActions().equip`). On A that action still enforces HOR-175's Required Level.
   - Worth is `tools/loot-ladder.ts itemScore`'s weights, applied to the whole worn set (`gearTotals`). For the
     Sorceress and the Necromancer, the attack-only stats count nothing.
   - The run records her worn gear at each act's start.
2. **Gearless (the control).** The stock driver. The hero wears nothing in either arm, so any difference here comes
   from the batch's combat changes, not from loot.

**Runs.** Five classes, smart build, kite mode, Normal. Each is a full run from Act I to Baal (`--minutes 60`), with
the balance probe on.

**Command.** `HARNESS_EQUIP=1 node tools/harness/matrix.ts --classes sorceress,barbarian,paladin,amazon,necromancer
--builds smart --modes kite --runs 10 --workers 1 …`

**Machine.** A and B ran side by side, one browser each on its own Vite (ports 5420–5425), on a 4-CPU VM. A run took
about 95 s of wall time. In total there were 50 gear-on runs a side and 30 gearless runs a side; one gearless run on
A errored ("the run never started").

**Measures** (one value per run that entered the act):

- **Died:** a death in the act.
- **Clear:** seconds from the act's start to its boss's death.
- **Kills/min.**
- **Taken/min:** damage taken a minute.
- **Lives/min:** damage taken a minute over the hero's average maximum life.
- **Noise:** each cell is a mean ± its standard error, and *p* is a two-sided permutation test of A against B.
  - Between runs of one class, clear time varies by 10–25 s and kills a minute by about 25%. Damage taken varies by
    60–80%.
  - Five classes × two acts × four measures make 40 tests, so about two of them should come out under p = 0.05 by
    chance alone. A finding needs to hold across measures and acts, and to be absent from the control.

## Gear on: Acts IV and V

| Class | Act | Died A / B | Clear s A / B (p) | Kills/min A / B (p) | Taken/min A / B (p) | Lives/min A / B (p) |
|---|---|---|---|---|---|---|
| **Sorceress** | IV | 1 of 10 / 0 of 7 | 383 ± 4 / **402 ± 8** (0.04) | 496 ± 31 / **413 ± 26** (0.06) | 94 ± 23 / 155 ± 34 (0.14) | 0.31 / 0.55 (0.09) |
| **Sorceress** | V | 0 of 9 / 0 of 7 | 394 ± 7 / **428 ± 10** (0.01) | 432 ± 28 / **344 ± 25** (0.04) | 74 ± 20 / 112 ± 18 (0.20) | 0.18 / 0.26 (0.20) |
| Barbarian | IV | 0 of 10 / 0 of 10 | 384 ± 4 / 374 ± 3 (0.05) | 296 / 297 (0.98) | 168 / 159 (0.75) | 0.26 / 0.25 |
| Barbarian | V | 0 of 10 / 0 of 10 | 397 ± 4 / 389 ± 7 (0.31) | 251 / 252 (0.98) | 272 / 233 (0.56) | 0.27 / 0.23 |
| Paladin | IV | 0 of 10 / 1 of 10 | 392 ± 5 / 395 ± 7 (0.70) | 357 / 361 (0.92) | 304 / 281 (0.65) | 0.68 / 0.63 |
| Paladin | V | 0 of 10 / 0 of 9 | 427 ± 6 / 430 ± 7 (0.76) | 238 / 237 (0.97) | 290 / 322 (0.76) | 0.42 / 0.51 |
| Amazon | IV | 0 of 10 / 0 of 10 | 379 ± 3 / 380 ± 2 (0.76) | 587 / 587 (0.99) | 52 / 79 (0.18) | 0.12 / 0.17 |
| Amazon | V | 0 of 10 / 0 of 10 | 393 ± 7 / 396 ± 8 (0.81) | 507 / 495 (0.82) | 56 / 61 (0.77) | 0.09 / 0.09 |
| Necromancer | IV | 1 of 10 / 1 of 9 | 381 ± 4 / 379 ± 1 (0.70) | 274 / 277 (0.93) | 123 / 164 (0.33) | 0.42 / 0.49 |
| Necromancer | V | 0 of 9 / 0 of 8 | 416 ± 7 / 428 ± 7 (0.24) | 181 / 170 (0.70) | 91 / 95 (0.88) | 0.23 / 0.22 |

- **Deaths, all classes.**
  - In Act IV, 2 of 50 runs died on A and 2 of 46 on B. Bone Spirit killed one on each side, and a Venom Lord's
    Inferno one on each side.
  - In Act V, no run died on either side (48 and 44 runs).
  - Victories: 48 of 50 on A, 44 of 50 on B.
- **Where the damage comes from** didn't move. Act IV: Bone Spirit 26% / 22%, Sacrifice's self-damage 21% / 21%,
  Storm Casters 16% / 15%, Inferno 13% / 15%, Corpse Spitters 11% / 12%. Act V: Sacrifice 35% / 35%, Death Mauler
  spikes 13% / 16%, Defiled Warriors 12% / 11%.
- **The Sorceress's Acts I–III deaths: 0 of 10 on A, 3 of 10 on B.** They are HOR-228's leftover Act I deaths:
  Skeleton Archer, Spike Fiend and Dark Ranger missiles at 198–241 s, levels 12–16, before any gear matters.
  - Fisher's exact p is 0.21.
  - In the gearless control the tally is 1 of 6 on A and 0 of 6 on B.
  - HOR-228 measured about 1 smart Sorceress run in 8 dying in Act I. This is within that noise, not a loot effect.

## Gear at Act IV's start (gear on)

| Class | Arm | Items worn | Rare or unique | Bases normal / exceptional / elite | Worth | +Life | Damage Reduction | Resistances (sum) | +Own skills | FCR |
|---|---|---|---|---|---|---|---|---|---|---|
| **Sorceress** | A | 8.6 | 62% | 57 / 1 / 0 | **228** | 44 | 19 | 12 | **1.0** | 9 |
| **Sorceress** | B | 7.9 | 62% | 39 / 0 / 0 | **186** | 25 | 24 | 10 | **0.0** | 12 |
| Barbarian | A | 8.1 | 63% | 60 / 0 / 0 | 280 | 35 | 23 | 16 | 0.7 | 8 |
| Barbarian | B | 8.2 | 73% | 57 / 0 / 0 | 343 | 55 | 25 | 36 | 0.5 | 14 |
| Paladin | A | 8.1 | 62% | 58 / 0 / 0 | 278 | 33 | 23 | 25 | 0.7 | 9 |
| Paladin | B | 8.3 | 64% | 57 / 0 / 0 | 249 | 36 | 25 | 9 | 0.6 | 6 |
| Amazon | A | 7.2 | 61% | 51 / 1 / 0 | 286 | 25 | 21 | 26 | 1.1 | 11 |
| Amazon | B | 8.0 | 70% | 52 / 0 / 0 | 246 | 41 | 20 | 12 | 0.5 | 12 |
| Necromancer | A | 6.9 | 64% | 50 / 0 / 1 | 222 | 20 | 17 | 45 | 0.5 | 21 |
| Necromancer | B | 7.8 | 61% | 51 / 1 / 0 | 207 | 43 | 22 | 26 | 0.5 | 11 |

- **Column definitions.**
  - Base tiers count the worn bases of all runs together, leaving out rings and amulets.
  - Worth is the whole set's `itemScore`-weighted `gearTotals`.
  - +Own skills is +all skills, plus +class skills, plus a third of the class's +tree skills.
  - Each row is a mean over the runs that reached Act IV, at a hero level of 49–52.
- **Elite bases weren't what Normal's Act IV ran on, even before.** A's runs reached Act IV in about 21 world minutes,
  when the old by-the-minute ladder hadn't yet reached its elite bases. Its 30% elite share was Act V's, minutes 28–35.
  At Act IV's start, 1 or 2 of about 50 worn bases per class were above normal on either side.
- **Worth at Act IV is within the noise, and goes both ways,** except for the Sorceress's: Barbarian 280 → 343, Amazon
  286 → 246, Paladin 278 → 249, Necromancer 222 → 207.
- **Limit of these runs.** The patched hero kept everything she didn't wear, so her 40-cell inventory was full by Act
  III or IV, at 10–13 items. Gear at Act V's start is therefore nearly her Act IV gear, and Act IV–V drops (A's late
  elite bases among them) hardly reached her. A rerun that left the unworn items behind was started and then stopped,
  to wrap up. So these runs test the gear a hero brings into Acts IV–V, not what Act V itself drops.

## Gearless control: Acts IV and V

Six runs a class a side (five on A's Necromancer):

| Class | Act IV died A / B | Act IV kills/min A / B (p) | Act IV lives/min A / B (p) | Act V clear s A / B |
|---|---|---|---|---|
| Sorceress | 4 of 5 / 5 of 6 | 325 / 384 (0.24) | 0.76 / 0.74 (0.86) | – / 392 (1 run) |
| Barbarian | 0 of 5 / 1 of 6 | 304 / 261 (0.59) | 0.38 / 0.38 (1.00) | 407 / 419 (0.51) |
| Paladin | 3 of 3 / 4 of 5 | 267 / 314 (0.65) | 0.53 / 1.00 (0.15) | none cleared |
| Amazon | 3 of 6 / 1 of 5 | 357 / 359 (0.95) | 0.29 / 0.30 (0.88) | 446 / 430 (0.03) |
| Necromancer | 0 of 4 / 1 of 4 | 209 / 229 (0.78) | 0.93 / 0.60 (0.38) | 436 / 440 (0.87) |

- **Nothing moves beyond the noise** (one p of 0.03 out of about 20 tests). The batch's combat changes (Drain, the
  Life Stolen cap, poison) don't change Acts IV–V.
- **In particular, a gearless Sorceress on B is no slower than on A.** So her slowdown with gear on comes from her
  gear.
- **Gear, though, is what carries Normal's Act IV.** Gearless, 4 of 5 and 5 of 6 Sorceress runs die there, and
  Paladins die in 7 of 8, against 0–1 in 10 with gear on. The harness's Act IV wall (HOR-202, HOR-210) is a gearless
  hero's wall.

## Why the Sorceress is slower

At Act IV's start her +own skills are 1.0 on A and 0.0 on B. On A, 4 of her 10 runs wore a "+1 to Sorceress Skill
Levels" amulet, and others had +1 orbs and staves. On B, one run in seven wore a single +1 Lightning Skills orb.

20,000 `rollItem` drops for a Sorceress at Act III's and Act IV's item level on each side (B: item level 23 and 27; A:
minutes 17 and 22, where its runs were):

| Share of drops with… | A, Act III | B, Act III | A, Act IV | B, Act IV |
|---|---|---|---|---|
| +class skills or +all skills | 2.3% | 1.3% | 2.3% | 1.1% |
| +a Sorceress tree | 2.9% | 1.7% | 2.8% | 1.6% |
| any +skills, amulets | 39% | 26% | 38% | 25% |
| any +skills, weapons | 20% | 11% | 19% | 9% |

- **It isn't HOR-220's item levels.** This game's +1 class skills open at item level 15 on both sides
  (`CLASS_SKILL_LEVELS` minute 10, which is `itemLevelAt(10)`). B's Normal areas pass that level in Act II's Dry
  Hills.
- **It's how many other affixes each roll now competes with.** HOR-227's and HOR-230's D2 weapon, Attack Rating, poison
  and other rows gave every roll many more candidates. The +skills prefixes' share of an orb, a staff or an amulet
  fell by about 40%, and the Sorceress, whose damage is all +skills, loses the most from that.
- **B is still more generous than D2 here.** In D2 1.14 (magicprefix.txt):
  - "+1 to Sorceress Skill Levels" is Angel's: level 30 on staves and orbs, level 36 on amulets and circlets.
  - The +1 tree prefixes (Burning, Sparking, Chilling) are level 20.
  - On D2's Normal, which runs to monster level 43, a +1 class amulet only drops in late Act V.

## Proposals (not implemented)

- **No Act V monster retune.** HOR-220's decision makes that conditional on Act V getting deadlier, and it didn't: no
  Act V deaths on either side in about 90 runs with gear on. Death Mauler spikes, Act V's top source after Sacrifice,
  hit for the Mauler's A1 (51–76% of monlvl.txt's 20–24 at levels 32–38, 10–18). D2's DeathMaul skill does 10–20 +4
  a level (14–28 at Sk1lvl 2–3). So they are at or under D2's and need no cut.
- **For the Sorceress, the D2-faithful fix is in how an affix is picked, not in Act V.** D2 picks among all the rows an
  item can roll by their frequency column. This game first picks a stat family ("the affix's stat, or one for the
  class's +skills", `items.ts`), so every family HOR-227 and HOR-230 added dilutes the +skills share. The proposal:
  check the +skills and +tree prefixes' share of a roll against D2's frequencies for the same item level. The tree
  prefixes have frequency 1; the class prefixes on amulets and circlets have 4. Restore D2's share if the family pick
  undershoots it.
  - That could also move the +skills prefixes back toward D2's levels (Angel's 30 and 36, the trees 20). Both
    directions are D2's numbers, not invented ones.
  - Filed as HOR-281.
- **HOR-258** (D2's armour and jewellery rows: resistances, life tiers) will raise Normal gear's defensive worth.
  Re-run these runs after it, as HOR-220's decision 1 already says.
- **The harness should be able to wear gear.** As it stands, it tunes for a hero who never equips anything, which no
  player is. An `--equip` option along the lines of this measurement patch is filed as HOR-282. Its runs should
  also leave unworn items behind, so Act V's own drops reach the hero.
