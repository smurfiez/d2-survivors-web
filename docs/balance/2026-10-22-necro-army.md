# The Necromancer's army at D2's counts (HOR-1267), 2026-10-22

A Discord player (20 Oct): the Necromancer should command "a literal army", more skeletons and revives at once, each
weaker. Measured on batch/next (= live 20261022.3, `45f7113e`) against the branch (`claude/hor-1267-necro-army`), the
same evening, each tree a copy of its commit: the ladder (`npm run balance:ladder`, all five stages) and the pacing arms
in Node, unseeded (`pacing-check.ts --arms fresh,afk-1,afk-hell --runs 2`) and seeded (`matrix.ts --seed 1 --pin-math`,
the Necromancer alone, so both sides play the same runs until the change matters).

## D2 1.14 against the game

| | D2 (skills.txt petmax) | Before | After |
|---|---|---|---|
| Raise Skeleton | `(lvl < 4) ? lvl : 2 + lvl/3`: 8 at 20 points | 2 + l/2: 2 at level 1, 6 at 8 | D2's at the card's D2 level: 3 at 1, 5 at 4, 8 at 8 |
| Raise Skeletal Mage | the same | 1 + l/2: 1, 5 at 8 | 3 at 1, 5 at 4, 8 at 8 |
| Revive's skeletons | Raise Skeleton's (Revive keeps it) | 7 (2 + 10/2) | 8, a maxed Raise Skeleton's |
| Revived monsters | `lvl`: 20 at 20 points | 10 | 20 |

- **+skills raise what each deals, not how many come.** D2's petmax takes soft points too; here a skill's count is its
  card's (HOR-901: as its recharge), and at this game's 2.5 points a +skill a Terror Summoner would raise 18-22 skeletons
  and as many mages, and 50-60 revives. The counts above are the most there ever are. Past the card's 8, a +skill's
  count folds into each blow instead: the 8 skeletons, and the 8 mages, each deal the army before's at the raised level
  over 8 (D2's army damage in fewer bodies; the user, 22 Oct). Mages first came out 0.95× of that, shared over D2's 9-10;
  they take the skeletons' rule now.
- **Each is weaker, the army the same.** Every minion is the army before shared over D2's count at its level: a
  skeleton's life and blow are (2 + l/2) / D2's count of what one was (a quarter less at level 8, 7/8 in Revive's
  army), a mage's (1 + l/2) / D2's; a revived monster takes half of D2's 200% life and half its blow. A shared-out
  share at level 8 alone (three quarters, five eighths) left levels 1-7 up to 25% stronger, mages at level 1 88%;
  seeded fresh Normal runs found it (deaths 4 of 6 → 3 of 6), and it was put right.
- **They come as fast as they did.** A cast of Raise Skeleton or Raise Skeletal Mage raises D2's count over the count
  before, on the average (`raiseArmy`): eight skeletons in the six casts the six took. Revive raises two skeletons and
  one revived monster a cast, as before.
- **Revive's skeletons are eight, not ten.** At D2's 25 points (Revive's level 10 here) they'd be ten; ten crowded the
  act boss, fewer reached him, and the Summoner's boss damage fell 9%. Revive keeps Raise Skeleton, and an evolution
  counts its chain at 20 points.

## The ladder

Kills a second (× the stage's median), batch/next → branch. The Summoner's clear is Corpse Explosion's (Terror 1, a
probe: 220M of the horde's 256M; skeletons 2.0M, mages 1.5M), so it holds; his boss damage rises a little.

| Stage | Summoner kills | Summoner boss, × the median | Bone kills | Poison Nova kills |
|---|--:|--:|--:|--:|
| Normal V | 42.7 → 45.1 (1.07×) | 0.51 → 0.64 | 60.2 → 60.2 | 35.5 → 35.5 |
| Nightmare | 33.0 → 32.5 (1.22×) | 0.59 → 0.69 | 39.2 → 38.8 | 37.3 → 37.3 |
| Hell | 30.8 → 31.3 (1.66×) | 0.54 → 0.58 | 34.7 → 35.8 | 35.4 → 35.4 |
| Terror 1 | 31.9 → 31.7 (1.49×) | 0.51 → 0.56 | 38.8 → 38.8 | 40.3 → 40.3 |
| Terror 4 | 31.7 → 31.7 (1.49×) | 0.49 ⚠ → 0.54 | 38.4 → 38.5 | 39.6 → 39.6 |

The Bone Necromancer holds Raise Skeletal Mage from Nightmare (its boss damage 0.69 → 0.75× at Hell, 0.81 → 0.83× at
Terror 1). Every other class is unchanged to the digit.

## Pacing

- **Unseeded** (2 runs a class): the arms don't compare class by class; the same Amazon code stood 21-84 s from Hell's
  Act I on one side and 169-221 s on another. The Necromancer's fresh runs died in Acts I and II on batch/next and in
  Acts III and IV on a first version of this branch, but lived to Baal on the Druid's branch, whose Necromancer code is
  batch/next's.
- **Fresh Normal, seeded, 10 runs:** 7 died on both. On batch/next three in Act I, four in Act III; on the branch one in
  Act I, one in Act II, one in Act III, four in Act IV. Kills where they won: 8.5k, 17.2k, 11.1k before; 12.4k, 17.7k,
  15.2k after. As many die, later: more bodies stand between him and the horde. Normal is about as hard; the user may
  read the later deaths as easier.
- **Standing still from Normal's Act I, seeded, 6 runs:** 67-72 s before (median 69.5), 67-97 s after (median 68; one
  run, with five skeletons up, stood 97 s).
- **Standing still from a continued Hell's Act I, seeded, 6 runs:** the smart Necromancer never gets there on either
  side: he dies kiting a continued Nightmare or Hell first (Acts 6-9 before, 6-9 after). The gate can't judge him; the
  arms' other classes play the same as on batch/next.

## On screen

Counted in the ladder's arena (Node), each frame: Raise Skeleton and Raise Skeletal Mage at 8 hold 8 and 8 where they
held 6 and 5 (Revive's 8 where it held 7); with a golem, 17 bodies against 12. A run's Revive adds up to 20 revived
monsters (was 10), each for 180 s: at most 37 of his bodies against 23. Each is one sprite and a target search every
0.25 s (minions.ts `RETARGET`), against a field of up to 450 monsters (config.ts `MAX_ENEMIES`, 116 at Act V's 90th
percentile in the fresh arm): a few percent more sprites, no new kind of work. The mages' bolts go from 5.6 to 8.9 a
second. A revived monster keeps its kind's art loaded while it lives (MonsterBank `hold`); these are the act's own
monsters, so twice as many hold the same looks, a little longer past an act's end. No frame measure was run
(no browser).

## Decided

- D2's petmax at the card's D2 level for Raise Skeleton and Raise Skeletal Mage, Revive's 20 revived monsters and a
  maxed Raise Skeleton's 8 skeletons; no separate minion cap is needed (37 is the most, from the cards alone).
- Each weaker by as much as there are more, at every level: the army deals and stands what it did, and the Summoner
  stays in the band.
