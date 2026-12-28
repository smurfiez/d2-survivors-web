# The Necromancer at the bottom of the band (HOR-264), 2026-10-15

`npm run balance:quick` on main failed on the Necromancer: 148 kills a minute, 0.46× the median class's 325. A re-run
gave 170, 71 and 347 (one run only reached level 27). He was also the lowest class in HOR-207's cross check, and in
HOR-216's full matrix his god-mode Acts II and V were flagged at 0.39× and 0.5×.

## Causes

Mostly the harness. In the game, Teeth was off D2's numbers.

1. **Harness: the smart pick leveled his curses as damage skills.** picker.ts counted a card as a damage skill when
   its text said "damage" or "life". Amplify Damage ("take 25% more damage"), Weaken ("deal 20% less damage") and Life
   Tap ("damage you and summons deal ... heals you") all passed. So a level of a curse scored 4, the same as a level of
   Raise Skeleton. Curses that didn't pass (Terror, Iron Maiden, Dim Vision) still scored 1.5 a level, above a passive's
   1.2.
   - In HOR-216's six smart runs, five ended with one or two curses at 8: Iron Maiden, Weaken, Terror, or Amplify Damage
     before it evolved. That is 8-16 of about 60 level-ups, and one or two of his six skill slots.
   - God run 3 leveled Amplify Damage eight times between levels 2 and 13 while Raise Skeleton stayed at 1. It killed 32
     a minute in Act I and 8 in Act II, and was level 22 when it left Act II.
   - The re-run's level-27 run had Amplify Damage at 6, Weaken at 3 and Life Tap at 1.
   - In the before matrix below, 174 of 1,331 picks went to curses.
2. **Harness: the Summoner, Bone and Poison plans list Amplify Damage, so they took every level of it.** A plan's own
   card scores 100 less its rank, so every level of it beat everything off the plan. One Poison run died in Act II at
   level 34 with Amplify Damage at 8 and Poison Dagger, its core skill, still at 7. In D2 a curse takes one point: its
   effect is the same at every level, and more points only widen it and make it last longer.
3. **Game: Teeth was tuned for a survivors pace.**
   - Here it threw 1 + l teeth (2 at level 1, 9 at 8) of 12 to 33 damage.
   - D2 1.14's Teeth throws 2 teeth, +1 a level (calc1 min(ln12, 24)). Each does 4-8 magic damage (HitShift 7), +2..5
     and +2..6 a level.
   - At the D2 level a level here is worth, that is 4 teeth at level 1 and 21 at 8. Each tooth is 0.67× a Fire Bolt at
     3 points and 0.51× at 20.
   - So a cast here dealt 0.43 of D2's ratio to Fire Bolt at level 1 and 0.57 at 8.
   - The Bone build has Teeth alone until Bone Spear. It killed 51-91 monsters a minute in Act I in god mode (median
     73), against the median class's 167.
   - D2's Teeth is the Necromancer's Charged Bolt. It is cast in the same 13-frame SC and has the same mana: 3 + 0.5 a
     level (Teeth: mana 6, lvlmana 1, manashift 7; Charged Bolt: 24, 4, 5). Each tooth dies on its first hit
     (missiles.txt teeth CollideKill).

### Checked against D2 and left as they were

- **His summons (monstats.txt, skills.txt, animdata.d2), the way HOR-212 checked the Druid's.**
  - necroskeleton, necromage, the golems and the Druid's summons all have monstats noRatio. A D2 skeleton is 21 life
    and 1-2 damage at Raise Skeleton 1.
  - Raise Skeleton adds +50% life and +7% damage a level from 4 (calc1, aurastatcalc1), and edmn (+1 a level from 9,
    +2 from 17).
  - Skeleton Mastery adds +8 life and +2 damage a level.
  - At this game's monster scale (`LIFE_PER_HP`), a skeleton's blow is:

    | Skills | D2 | Here |
    |---|---|---|
    | Raise Skeleton 1 | 6 | 20 |
    | Raise Skeleton at 20 points (8 here), no mastery | 77 | 118 |
    | Both at 20 points (Raise Skeleton 8 and Skeleton Mastery 5 here) | 237 | 236 |

  - D2 raises more skeletons (petmax 3, 3, 4, 5, 6, 7, 8, 8 at the D2 levels of levels 1-8; here 2-6).
  - D2's skeletons swing more slowly: SKA11HS is 16 frames at 224, plus aidel 15, so 1.33 s. Here it is 0.75 s.
  - D2's skeleton army at 20 points deals about 1,400 a second. Here it deals 1,900, and here it is ahead of D2's
    earlier on. The golems are ahead of D2's too: a Clay Golem at 20 points hits for 27 (×4 = 107), here for 213, and
    it also splashes.
  - D2's summons would lower him, so they were left as they are.
- **Corpse Explosion** deals 25-46% of the corpse's D2 life, plus 8-36. D2's deals 70-120%, over a radius several
  times this game's. That is kept low on purpose:
  - HOR-134 and HOR-159 found it chaining through this game's horde, which is far denser than D2's. It reached 4-10×
    the median class's kills.
  - The Assassin's Death Sentry takes its share from this one (assassin.ts `DEATH_CORPSE_SHARE`). Raising it would
    raise her, and she is already the strongest class.
- **Bone Spear, Bone Spirit, Poison Explosion and Poison Nova** are 0.36-0.47 of D2's ratio to a maxed Fire Bolt. The
  Sorceress's evolutions are 0.1-0.27 of it (sorceress.ts, "The evolutions' compression"). They are not below their
  class's peers.
- **Poison Dagger.** D2's poison by its ratio to Fire Bolt would hit harder at level 1 and softer when maxed (27 against
  12 a second at level 1, 54 against 82 at 8, over D2's longer ELen). It is a stab within reach, and the kiting driver
  stands 140 off, so its numbers aren't what holds the Poison build back.

## Changes

- `src/game/classes/necromancer.ts:50-74` ("Teeth by D2 1.14's skills.txt and missiles.txt"). Teeth now works as
  sorceress.ts's Charged Bolt (HOR-224) does:
  - Teeth a cast: 2, +1 a D2 level, at most 24 (calc1). That is 4, 6, 9, 11, 14, 16, 19 and 21 at levels 1-8. It was
    2-9.
  - A tooth deals Fire Bolt's bolt here times D2's Teeth against Fire Bolt at that D2 level (`D2_TEETH`, `asFireBolt`):
    14, 17, 19, 21, 22, 24, 24 and 25. It was 12-33.
  - The recharge is Fire Bolt's scaled by the two skills' mana (`manaRecharge`). Teeth has the same mana as Charged
    Bolt, so it recharges the same: 1.36 s at level 1, 0.59 s at 8. It was 1 s to 0.6 s.
  - The flight follows missiles.txt: Vel 16 against firebolt's 20, and the same 50 frames. That gives 336 for 1.4 s. It
    was 380 for 1.15 s.
  - The character screen's hit (`damage`) and the cast both read `teethHit`, as before (HOR-222).
- `src/game/classes/sorceress.ts:144, 184-194`: `asFireBolt`, `FIRE_BOLT_SPEED` and `FIRE_BOLT_LIFE` are exported.
  Charged Bolt's recharge formula becomes `manaRecharge(mana)`, and its numbers don't change.
- `tools/harness/picker.ts:86-92`: a card counts as a damage skill only if it names damage dealt ("14 damage", "blows
  of 64"), or if it doesn't speak only of more or less damage taken or dealt, a curse or maximum life. Curses, Battle
  Cry, Shout, Cloak of Shadows and Oak Sage are no longer damage skills. The Werebear, Static Field and Corpse
  Explosion still are.
- `tools/harness/picker.ts:115-122`: a skill that deals no damage now comes after a passive, new or a level, and after a
  new damage skill however many he holds. A level of it scores 0.9 (it was 1.5, or 4 for those counted as damage). A
  new one scores 0.8 (it was 1, or 2.5). A D2 player puts one point in such a skill and spends the rest on what kills.
  In the mid matrix, before this second rule, one smart run held Dim Vision and Terror in two of its six slots while
  Teeth was on offer four times.
- `tools/harness/builds.ts:86, 94, 102`: the Summoner, Bone and Poison plans put one point in Amplify Damage
  (`onePoint`, as the Lightning Sorceress's Static Field and Warmth have).
- Tests:
  - `tests/necromancer.test.ts` (new): D2's Teeth columns, teeth a cast, the ratio to Fire Bolt a tooth and a cast,
    the recharge against Charged Bolt's, the card, and a cast hitting for the character screen's hit.
  - `tests/balance.test.ts`: curses, cries and buffs aren't damage skills and come after passives, while the Werebear,
    Static Field and Corpse Explosion still count. The Necromancer's plans take one point of Amplify Damage.

## Before and after

`node tools/harness/matrix.ts --classes necromancer --modes kite,god --runs 3 --workers 2 --port-from 18000`, Normal,
60 world minutes. The rows show medians over 3 runs.

- **Before:** main `2e1bd42`.
- **Mid:** Teeth, the first picker rule and the plans' one point. It came before the rule that ranks non-damage
  skills after passives.
- **After:** this branch.

| Build | Mode | Before | Mid | After | After, I–V |
|---|---|---|---|---|---|
| Smart | god | 193 | 309 | 247 | 191 / 262 / 288 / 258 / 215 |
| Bone | god | 213 | 302 | 279 | 280 / 311 / 308 / 290 / 220 |
| Poison | god | 261 | 291 | 264 | 133 / 279 / 355 / 326 / 240 |
| Summoner | god | 180 | 203 | 234 | 175 / 203 / 287 / 295 / 221 |
| Smart | kite | 230 | 230 | 221 | 186 / 212 / 282 / 259 / 145 |
| Bone | kite | 284 | 290 | 207 | 109 / 248 / 270 / 276 / – |
| Poison | kite | 172 | 259 | 216 | 102 / 224 / 280 / 258 / – |
| Summoner | kite | 157 | 173 | 180 | 136 / 155 / 246 / 220 / 175 |

The class pooled (all builds' kills over all their minutes):

| | Kills/min | I | II | III | IV | V |
|---|---|---|---|---|---|---|
| God, before | 203 | 140 | 191 | 279 | 258 | 153 |
| God, mid | 255 | 199 | 263 | 315 | 292 | 208 |
| God, after | 257 | 202 | 266 | 310 | 291 | 217 |
| Kite, before | 216 | 156 | 231 | 303 | 254 | 150 |
| Kite, mid | 249 | 176 | 267 | 321 | 267 | 213 |
| Kite, after | 208 | 124 | 216 | 279 | 253 | 151 |

Against HOR-216's median class (smart, god 294 and kite 307 a run):

- **God mode.** The class went from 0.69× to 0.87×. Every act rose 11-44%. Mid and after agree.
- **The Bone build's Act I in god mode** went from 73 to 280 kills a minute, where Teeth carries it.
- **Curses.** Picks of curses went from 174 of 1,331 to 37 of 1,399.
- **Kiting** is flat: 216 before, 249 mid, 208 after. Run-to-run luck dominates it at 3 runs a build.
  - Every Bone run, every Poison run and every Summoner run died while kiting. Nearly all of those deaths came in Acts
    II-IV, to the Act IV wall every class meets (Oblivion Knights' Bone Spirit, Venom Lords' inferno) and to Act II's
    Salamanders.
  - The Bone runs' Act I fell from 204 (before) and 167 (mid) to 109. In the after runs Teeth first came at level 11,
    and the before run that reached 304 had Bone Spear by the end of the act. The Bone plan only gets Teeth when the
    cards offer it. Its starting skill is Raise Skeleton.
- **The Summoner** stays the weakest build: 0.6-0.8× its class. It died in Act II to Salamanders in all three kiting
  runs before (Act II's fast fire vipers: Run 12, 51-92% of monlvl damage), and in one mid run. Its summons are already
  at or above D2's (above), so that is left for its own issue.

### balance:quick

`npm run balance:quick -- --workers 2 --port-from 18000` on this branch passed. The Necromancer killed 244 a minute, the
median class itself (1.0×). Act I was 202 and Act II 311. Main's check had him at 148 (0.46×). The other classes:
Amazon 207, Assassin 279, Barbarian 185, Druid 314, Paladin 221, Sorceress 306. There were three warnings, none of them
his: the Barbarian's, Paladin's and Sorceress's Act II lives lost.

The picker's new rule reaches the other classes' smart picks too. The Barbarian's Battle Cry and Shout, the Assassin's
Cloak of Shadows and the Druid's Oak Sage are no longer leveled as damage skills. In this check the Barbarian killed
185 a minute, against 353 in main's failing check and 254 in HOR-216. His three runs spanned 1,264-4,033 kills, with
their passives spread over weapon masteries he doesn't use, and no run of main's had more than one cry leveled. Three
runs can't tell the rule's effect apart from luck. A smart-build cross check of all classes should confirm it.

Reports: `tools/harness/reports/baseline/hor264-after/` (the after matrix, its report, and the quick check in `quick/`)
and `tools/harness/reports/baseline/hor264-before/` (main `2e1bd42`).
