# Random uniques and Hell's opening (HOR-358, HOR-359)

2026-10-15. Follows [HOR-271](2026-10-15-hard-difficulties.md): with a modest carried kit Nightmare was about as hard as
a fresh Normal run, and in Hell's Act I the Assassin killed 6 monsters a minute, the Sorceress 29 and the Druid 30.

## What D2 does

Read from D2MOO's D2Game (MonsterRegion.cpp `D2GAME_PopulateRoom_6FC67190`, MonsterUnique.cpp `sub_6FC6E8D0`,
`sub_6FC6E940`, `D2GAME_SpawnMinions_6FC6F440`) and the 1.14 tables:

- Each of an area's MonUMin-MonUMax placements is a **champion pack one time in five** (monumod.txt's first constant,
  "champion chance", 20) and otherwise a **random unique**: a name from UniquePrefix, UniqueSuffix and
  UniqueAppellation, **the difficulty's index + 1 random mods** (1 / 2 / 3, by monumod's upick weights, none twice)
  and **3-6 minions** of its monster's minion type.
- **Hell's Blood Moor is fire-immune.** Its Fallen and Fallen Shamans resist fire 100 in Hell (monstats ResFi(H)), half
  of Act I's opening field. The Sorceress (Fire Bolt), Assassin (Fire Blast) and Druid (Firestorm) start with fire. And
  every skill aimed at the nearest monster: in Hell the nearest is a Fallen, so a Sorceress in god mode killed 2
  monsters in nine minutes, still level 1 at minute 7. A D2 player aims past an immune at what she can hurt, and comes
  into Hell with points in a second element.

## Changes

- **HOR-358.** Nightmare's and Hell's extra packs (every 30 s and 18 s, no chest) come as a random unique four times
  in five (`src/game/randomUniques.ts`, stage.ts `randomUnique`): gold-named, 2 or 3 random mods, 3-6 minions, a
  unique's drop and no chest. Each act's pack every 90 s stays a champion pack with its chest; Normal is untouched.
  They walk at their kind's pace (enemies.ts `keepsPace`): at the hero's pace, as named uniques come, the mid matrix's
  Hell kiting runs lost 10 heroes of 28 in Act I.
- **HOR-359.** A skill's target is never a monster immune to its element (combat.ts `nearestEnemies`, during casts and
  flights); what flies still bursts on an immune one in its way, as D2's missiles do. In Hell the three fire classes
  start with a second D2 level-1 skill (`hellSkill`): Charged Bolt, Psychic Hammer, Poison Creeper.
- **Nightmare's monster life** takes 0.3 of D2's jump (difficulty.ts `TAKEN.life`), up from 0.25: an Act I monster's
  2.8 times its Normal life, up from 2.3. Hell's stays 0.25 (3.9 times). D2's levers alone left Nightmare where it was
  (the mid matrix: 20 of 28 kiting runs to Baal, lives a minute at or under HOR-271's).

## Measured

`node tools/harness/matrix.ts --builds smart --modes kite,god --difficulties nightmare,hell --runs 4 --minutes 60
--workers 4 --carry modest --url http://localhost:18490/ --port-from 18400 --max-load 16`: 7 classes, 4 runs each,
kite and god, 112 runs a matrix. Before is hor271-after (2 runs each). Mid (7476142) had the uniques at the hero's pace
and Nightmare's life at 0.25; after (5347e69) is this change. Lives are an act's damage taken over the average maximum
life, kills a minute an act's: medians over the runs that reached the act.

| | Nightmare before | Nightmare mid | Nightmare after | Hell before | Hell mid | Hell after |
|---|---|---|---|---|---|---|
| Kiting: Baal killed | 10 of 14 | 20 of 28 | 20 of 28 | 8 of 14 | 16 of 28 | 15 of 28 |
| Kiting: deaths in Acts I-V | 0 / 0 / 1 / 3 / 0 | 0 / 1 / 2 / 4 / 1 | 1 / 1 / 2 / 2 / 2 | 1 / 2 / 3 / 5 / 2 | 10 / 3 / 5 / 5 / 4 | 6 / 8 / 4 / 11 / 0 |
| Kiting: lives a minute, I-V | 0.19 / 0.22 / 0.23 / 0.51 / 0.30 | 0.15 / 0.15 / 0.16 / 0.45 / 0.24 | 0.21 / 0.13 / 0.21 / 0.45 / 0.23 | 0.26 / 0.21 / 0.33 / 0.69 / 0.32 | 0.36 / 0.21 / 0.30 / 0.64 / 0.30 | 0.29 / 0.24 / 0.19 / 0.52 / 0.20 |
| God: lives a minute, I-V | 0.21 / 0.12 / 0.17 / 0.68 / 0.28 | 0.20 / 0.13 / 0.30 / 0.66 / 0.38 | 0.17 / 0.22 / 0.25 / 0.77 / 0.38 | 0.19 / 0.28 / 0.34 / 1.00 / 0.38 | 0.35 / 0.23 / 0.36 / 0.98 / 0.47 | 0.35 / 0.21 / 0.41 / 0.92 / 0.43 |
| Kiting: kills a minute, I-V | 267 / 325 / 340 / 294 / 220 | 253 / 312 / 349 / 334 / 248 | 242 / 317 / 289 / 258 / 194 | 109 / 187 / 283 / 227 / 184 | 71 / 212 / 263 / 214 / 199 | 116 / 201 / 233 / 262 / 214 |

Hell's Act I, kills a minute, kiting (median of the runs; before had 2, after 4):

| | Amazon | Assassin | Barbarian | Druid | Necromancer | Paladin | Sorceress |
|---|---|---|---|---|---|---|---|
| Before | 299 | 6 | 206 | 30 | 182 | 205 | 29 |
| After | 343 | 171 | 184 | 47 | 97 | 46 | 173 |
| After, god mode | 26 | 227 | 288 | 77 | 103 | 244 | 131 |

Normal (balance:quick on 5347e69: 7 classes, 3 kiting runs of 12 minutes) passed with no deaths, the Barbarian
(0.28) and Paladin (0.41) warned for Act II lives a minute; the Sorceress's Act I went from 166 to 294 kills a minute
(hor271-after/quick).

- **Hell's fire openings are fixed**: the Assassin's Act I 6 → 171, the Sorceress's 29 → 173, all four kiting runs of
  each to Act II with kills climbing from minute 1. **The Druid's isn't** (30 → 47): Firestorm and Poison Creeper are
  both slow against Hell's Zombies and Quill Rats.
- **Hell's Act I still stalls at random** for every class: the run that falls behind its first level-ups at minutes 3-6,
  where the field's average life climbs from 200 to 1,500 as the act's rosters change, sits at level
  5-8 for minutes (a Paladin with Blessed Hammer at 1 and four Vitality picks, an Amazon god run). The same class swings
  from 13 to 355 kills a minute across four runs; two runs a class hid it before.
- **Nightmare isn't clearly harder than Normal yet.** Its Baal kills stay 71% of the kiting runs (a fresh Normal 8 of
  21) and its kiting lives a minute stay about Normal's (0.23 / 0.15 / 0.21 / 0.41 / 0.36). The 0.3 life share costs
  kill rates (12-15% in Acts III-V) and god-mode lives in Acts II-V (0.22 / 0.25 / 0.77 / 0.38 against 0.12 / 0.17 /
  0.68 / 0.28), not deaths.
- **Hell's Paladin** still falls in 3 of 4 kiting runs (Acts II, II, III; before IV and V); **Nightmare's Necromancer**
  in 1 of 4 (Act III; before both in Act IV), so that one was the small sample.
- Random uniques are harder than the champion packs they replace only while they hound the hero: at their own pace
  a pack of one unique and 3-6 ordinary minions takes no more of her life than 2-3 champions did.

The after matrix is in `tools/harness/reports/baseline/hor358-after/` (balance:quick in `quick/`, the mid matrix in
`mid/`).
