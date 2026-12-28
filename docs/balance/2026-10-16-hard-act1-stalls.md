# Nightmare's and Hell's Act I stalls (HOR-364)

2026-10-16. Follows [HOR-358/359](2026-10-15-random-uniques.md). In that matrix (hor358-after: modest kit, 4 runs a
class), a run that fell behind its first level-ups at minutes 3-6 of Nightmare's or Hell's Act I stopped levelling for
minutes. As the field's average monster life climbed from about 200 to 1,500, a Hell Paladin sat at level 8 from minute 4
to 8 with Blessed Hammer at 1, a Nightmare Sorceress at level 5 from minute 4 to 8, and Amazon god runs at 4-5. The same
class swung from 13 to 355 Act I kills a minute across four runs. The Druid's Hell opening was weak in every run (47 a
minute kiting), and the Hell Paladin fell in 3 of 4 kiting runs.

## Causes

1. **Game: experience took half of life's share of D2's jump.** A monster's Nightmare and Hell numbers are its Normal
   ones times D2's ratio for them raised to a share (difficulty.ts `TAKEN`). Life took 0.25, but experience took 0.12,
   HOR-94's number, never measured since. In D2 a monster's experience grows more than its hit points on Nightmare and
   Hell: on Act I's roster, 1.1 to 3 times more (monstats Exp(N)/(H) against their hit points: a Hell Fallen gives 965
   times its Normal experience with 658 times its life, a Hell Dark Archer 520 times with 198). Here a Hell Act I kill
   gave about twice a Normal kill's experience and cost 3.4 to 5 times its life; on Nightmare 1.5-1.8 times for 1.9-3
   times. So a hero levelled at about half Normal's pace for the damage she dealt. A run that started slowly fell
   further behind as the act's monsters toughened (Normal's field climbs 17 → 500 life over Act I, Hell's 87 → 1,557),
   until it killed nothing and gained nothing.
2. **Harness: the smart pick never rerolled.** Its rerolls were only for a plan's own cards, and the smart plan has
   none. The stalled Hell Paladin drew four hands of passives at levels 5-8 (Vitality, Resist Fire, Holy Fire, Faster
   Run/Walk, Faster Cast Rate) with Blessed Hammer at 1. He took Vitality each time, three rerolls unspent, then killed
   nothing for four minutes. A player keen on damage rerolls such a hand. This part was the picker's fault, not the
   game's.
3. **The Druid's opening** was the experience too. Firestorm and Poison Creeper kill as slowly as before (about 1,000
   damage a kill against Hell's fire-immune Fallen, Goatmen and Zombies), but each kill now carries D2's share of
   experience, so his levels and his skills come.

## Changes

- `src/game/difficulty.ts` `TAKEN.xp` is now life's share on each difficulty, 0.25 on Nightmare and in Hell (it was
  0.12). `src/game/bestiary.ts` reads it per difficulty. A Hell Act I kill now gives 3.9-6 times its Normal experience,
  a Nightmare one 2.3-3.3 times. Normal is unchanged. A hero far ahead still meets D2's level-difference penalty
  (experience.ts `killExperience`) as she does on Normal. That penalty is what keeps the late game where it was: by
  minute 9 a run stands at levels 41-42, where the strong runs already stood.
- `tools/harness/picker.ts`: the smart pick rerolls a hand of skills and passives with nothing in it that kills (no
  level of a damage skill, no new one, no catalyst) while it holds rerolls. It doesn't reroll a full build's attribute
  and tree hands. Tests: `tests/balance.test.ts`, `tests/difficulty.test.ts`.

## Measured

`node tools/harness/matrix.ts --classes amazon,druid,paladin,sorceress,assassin,necromancer --builds smart --modes
kite,god --difficulties nightmare,hell --runs 4 --to-act 2 --carry modest --workers 4` (m1, Acts I-II, 96 runs), then
the same kiting with full runs (m2, 48 runs). Four affected classes plus two controls, the Assassin and the
Necromancer; the Barbarian was left out because another change was being made to him. Before is hor358-after, the same
six classes. Its Nightmare had TAKEN.life at 0.3, and main went back to 0.25 after it (abfff5b), so part of Nightmare's
change in kill rates is that revert.

| | Nightmare kite | Nightmare god | Hell kite | Hell god |
|---|---|---|---|---|
| Levels at minutes 3 / 6 / 9, before | 18 / 30 / 38 | 18 / 32 / 38 | 12 / 27 / 37 | 14 / 26 / 38 |
| After | 28 / 36 / 41 | 29 / 36 / 41 | 28 / 37 / 42 | 32 / 37 / 41 |
| Runs at one Act I level over 2 minutes, before → after | 0 → 0 | 2 → 0 | 1 → 0 | 0 → 0 |
| Longest time at one Act I level, before → after | 1 → 1 min | 4 → 1 min | 4 → 1 min | 2 → 1 min |
| Deaths in Acts I-II, before → after | 2 → 0 | 0 → 0 | 3 → 0 | 0 → 0 |

For comparison, Normal kiting stood at 16 / 29 / 37 (final-02bbdae).

Act I kills a minute, kiting: the median of the four runs, and the lowest run in brackets.

| | Amazon | Assassin | Druid | Necromancer | Paladin | Sorceress |
|---|---|---|---|---|---|---|
| Nightmare before | 50 (43) | 261 (239) | 326 (268) | 157 (152) | 166 (83) | 266 (191) |
| Nightmare after | 535 (400) | 283 (270) | 351 (326) | 278 (186) | 343 (191) | 401 (116) |
| Hell before | 343 (52) | 171 (68) | 47 (33) | 97 (9) | 46 (13) | 173 (36) |
| Hell after | 168 (117) | 208 (169) | 172 (116) | 306 (226) | 195 (105) | 303 (138) |

In god mode, Hell's Druid is the one at the band's edge: 126 Act I kills a minute (the lowest run 55), 0.5 times the
median class. His levels still come (14-34 at minute 4) as Firestorm works through Hell's fire-immune Fallen; kiting, he
kills 172 a minute.

Full runs, kiting (m2):

| | Nightmare before | Nightmare after | Hell before | Hell after |
|---|---|---|---|---|
| Baal killed | 18 of 24 | 15 of 24 | 15 of 24 | 18 of 24 |
| Deaths in Acts I-V | 1 / 1 / 1 / 2 / 1 | 0 / 2 / 1 / 6 / 0 | 1 / 2 / 2 / 4 / 0 | 0 / 0 / 2 / 3 / 1 |
| Lives a minute, Acts I-V | 0.16 / 0.12 / 0.14 / 0.40 / 0.22 | 0.19 / 0.14 / 0.21 / 0.39 / 0.21 | 0.27 / 0.22 / 0.19 / 0.49 / 0.20 | 0.29 / 0.23 / 0.23 / 0.52 / 0.26 |
| Level at Baal (median) | 69 | 71 | 71 | 71 |

- **No run stalls.** None of the 96 Act I-II runs sat at one Act I level for more than a minute. Kiting, every class's
  lowest Act I run kills 105 or more a minute in Hell, up from 9-68. The Paladin's Hell opening went from 46 to 195 a
  minute, and the Druid's from 47 to 172.
- **Not easier overall.** Baal fell in 33 of 48 kiting runs before and 33 after. Lives a minute are the same or a little
  higher in every act, and heroes reach Baal at the same level. The runs that died moved to Act IV, mostly to the
  Megademons' Inferno: all four Nightmare Necromancers died there, which HOR-271 also saw. The Hell Paladin killed Baal in
  3 of 4 runs, up from 1 of 4. The Nightmare Paladin killed him in none (before, 1 of 4: two deaths in Act II to Duriel
  and a Salamander pack, two in Act IV).
- The early game is faster: by minute 3 a run on Nightmare or Hell stands about 10 levels above Normal's, carrying its
  kit. By minute 9 it has met the level-difference penalty and stands 4-5 levels above.

balance:quick (Normal, 7 classes, 3 kiting runs of 12 minutes) passed. The game's Normal is unchanged; only the smart
pick's rerolls are new there. Two of 21 runs died (a Sorceress in Act I, a Necromancer in Act II), and three classes
warned for lives a minute: the Sorceress in Act I (0.51), the Barbarian (0.32) and the Necromancer (0.23) in Act II.

The matrices are in `tools/harness/reports/baseline/hor364-after/`: m1 at the top, the full runs in `full/`, and
balance:quick in `quick/`.
