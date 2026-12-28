# The Druid Summoner (HOR-2273), 2026-10-22

HOR-2253 measured a Druid Summoner beside the ladder (docs/balance/2026-10-22-druid-power.md) and found him the weakest
build there: 3.0 kills a second at Terror 1, where the median build clears about 21. This is why, and what lifts him.

Measured on batch/next (= live 20261022.3, `45f7113e`) against the branch (`claude/hor-2273-druid-summoner`), the same
evening: the ladder (`npm run balance:ladder`, all five stages, each tree a copy of its commit), the Summoner beside it
(HOR-2253's build: Summon Grizzly, Spirit of Barbs, Summon Dire Wolf, Summon Spirit Wolf, Raven, the vines, Firestorm
and Arctic Blast; Ravenlore, Spirit Keeper and the rest, on the ladder's stage heroes and gear, through the ladder's own
`measure`), and the pacing arms in Node.

## Why he fell behind

**The pack hit one monster a blow, so its kills were capped by its attacks.** Its 14 bodies (five spirit wolves, three
dire wolves, the Grizzly, five ravens) land about 10 blows a second, at D2's attack times (HOR-212). A blow kills at most
one monster, and against a horde of 60 the pack's kills stop near there, however hard each blow is. A scratch
multiplier on every beast's blow, at Nightmare and Terror 1 (kills a second, Energy):

| The pack's blows × | 1 | 3 | 6 | 10 | 20 |
|---|--:|--:|--:|--:|--:|
| Nightmare | 2.5 | 5.2 | 7.1 | 8.8 | 8.7 |
| Terror 1 | 3.4 | 4.4 | 5.5 | 6.7 | 8.5 |

The median build clears 27 and 21 there. A probe of his Terror 1 horde (100 s, five acts): Arctic Blast and Firestorm,
his two fillers, did 23M of its 30M; the Grizzly 2.8M, the wolves 3.3M, the ravens 0.7M. His own blows sweep: his
Werewolf's claws CLEAVE (0.6) through the monsters on that side of him, his Werebear's paw splashes 0.6 within 70 of
its target (`druid.ts` `sweep`, `bearPaw`; ours, D2's stop at one). His beasts' didn't.

**Beside the Grizzly, the other two cards took his damage off the wolves** (a bug). Each pack card's cast set the whole
pack to its own step of the chain, every frame the pack was full: held in the ladder's order, the last was Summon
Spirit Wolf's, so the wolves bit without the Grizzly's +215% and without Dire Wolf's +525% life. Alone it moved little
(Terror 1, 3.38 → 3.44 kills a second), as the wolves were capped too.

**Checked and kept:**

- *+skills do reach his summoning skills.* An evolution's blow grows with gear's +skills as its base would (`evolvedScale`,
  HOR-387): about 2.8 times at Terror's +12, as D2's Grizzly grows at one point a +skill (its columns at 32 points against
  20, with its +damage, 2.7 times). Its D2 columns at this game's 2.5 points a +skill (D2's 50) would give the Grizzly
  7.3 times and the wolves 6-7: past every other skill's +skills growth (a spell's past its 8 follows Fire Bolt's, about
  2 times at +12). Tried: the Fury Werewolf's boss damage went to 2.8 times the median, out of the band, and the
  Summoner's kills moved 3.4 → 4.2. Left out.
- *The counts are D2's:* min(lvl, 5) ravens and spirit wolves, min(lvl, 3) dire wolves, one Grizzly (skills.txt petmax),
  all kept. D2 never raises them past those, so "more bodies" isn't D2's here, where it is the Necromancer's (HOR-1267).
- *The pelts stay items* (HOR-2253): no +skills on Ravenlore and Spirit Keeper.
- Not modelled, still: Dire Wolves eating corpses (skills.txt "fenris rage": +100% damage for 20 s, one more
  damagepercent beside Grizzly's and Heart of Wolverine's, about +10% on the dire wolves), the Grizzly's knockback, the
  ravens' blinding.

## What changed

- **His beasts strike as his wereforms do.** A wolf's bite takes CLEAVE (0.6) of it through the monsters on that side of
  the wolf, within its body and the werewolf's reach (`wolfBite`); the Grizzly's swipe splashes CLEAVE within
  BEAR_SPLASH (70) of its target (`grizzlySwipe`). The ravens peck one, as before. The cards say "a sweeping bite" and
  "a splashing swipe" (Summon Dire Wolf's card kept its words: the extra one overran the desktop column).
- **The pack's chain is the most of it he holds** (`chainOf`): Summon Spirit Wolf's or Dire Wolf's cast beside the
  Grizzly raises and keeps its wolves with Grizzly's damage and Dire Wolf's life.

## Before and after

**The Summoner beside the ladder**, kills a second (× the stage's median on batch/next: 42.0, 26.7, 18.9, 21.3, 21.4).
His points go 3:1 to Energy and Vitality as HOR-2253 measured him, and AUTO STATS would spend them (`damageAttribute`:
his beasts aren't weapon blows). His beasts take Strength (`combat.ts power`, every class's summons), and a D2 summon
Druid puts his points in Strength, never Energy, so both:

| Stage | Energy: before | Energy: after | Strength: before | Strength: after |
|---|--:|--:|--:|--:|
| Normal V | 7.8 (0.19×) | 34.2 (0.81×) | 7.7 (0.18×) | 36.2 (0.86×) |
| Nightmare | 2.5 (0.09×) | 17.8 (0.67×) | 5.4 (0.20×) | 27.2 (1.02×) |
| Hell | 2.5 (0.13×) | 8.0 (0.42×) | 2.9 (0.15×) | 13.7 (0.72×) |
| Terror 1 | 3.4 (0.16×) | 9.4 (0.44×) | 3.4 (0.16×) | 16.5 (0.77×) |
| Terror 4 | 3.0 (0.14×) | 8.5 (0.40×) | 3.5 (0.16×) | 15.4 (0.72×) |

His boss damage (Energy) 83k, 136k, 283k, 366k, 386k a second before, 94k, 146k, 288k, 370k, 390k after: a sweep
doesn't reach a lone boss, and the chain's fix gives the wolves the Grizzly's damage. On Strength he is in the band at
every stage; on Energy from Hell on he sits at 0.40-0.44×, under it. HOR-2383 (Backlog) is AUTO STATS's half of that.

**The other Druid builds**, the ladder at every stage: the Wind and Fire Druids are unchanged to the digit (no pack).
The Fury Werewolf holds the pack too:

| Fury Werewolf | Normal V | Nightmare | Hell | Terror 1 | Terror 4 |
|---|--:|--:|--:|--:|--:|
| Kills a second | 23.9 → 37.8 | 23.1 → 31.6 | 17.9 → 22.3 | 19.6 → 24.4 | 19.1 → 23.6 |
| Boss damage, × the median | 3.65 → 3.93 | 4.35 → 4.69 | 1.51 → 1.60 | 1.78 → 1.88 | 1.70 → 1.80 |

His kills come to 0.62-0.64× the top 3's from Hell on (were 0.50-0.51), and `fury:top` leaves the ladder guard's OPEN
list (tests/ladder.test.ts: the cut's 0.48× → 0.60×). Every other class's rows are unchanged to the digit.

**Pacing** (`pacing-check.ts --arms fresh,afk-1,afk-hell --runs 2 --workers 2`, base and branch from copies of the two
commits, afk-hell from 2db46b8d's Act V checkpoints; then the Druid's AFK arms again seeded, `matrix.ts --seed 1
--pin-math`, 6 runs a side, so both sides play the same runs until the change matters):

- The unseeded arms aren't comparable class by class: the same Amazon code stood 84 s and 21 s from Hell's Act I on one
  side and 169 s and 221 s on the other. Fresh Normal: 6 of 14 runs died on batch/next, 1 of 14 on the branch, with the
  Druid's two alive on both; standing from Normal's Act I, 68 s median on both.
- **Standing still from Normal's Act I, seeded:** the Druid's six runs are identical to the frame (72-97 s). His pack
  isn't up by then: a Raven's ravens peck one monster, as before.
- **Standing still from a continued Hell's Act I, seeded:** every Druid run dies inside 1:30 on both sides (the gate
  holds), but he stands longer: 12, 19, 12, 15, 20 s (one died kiting in Nightmare) before, 62, 83, 38, 15, 70, 23 s
  after, the median 15 → 50 s. His Grizzly's pack, sweeping, clears more of what reaches him. For comparison, live
  before HOR-2253 he stood 185 s there.

## For the user

- **The AFK Druid summoner stands longer in Hell** (median 15 → 50 s, all six still dead inside the gate's 1:30). That's
  the pack clearing as a band build clears; the user's rule says AFK may not get easier. The other way: only the
  Grizzly splashes (the wolves bite one): about half the lift (Energy: 18.2, 12.6, 6.0, 6.8, 7.3 kills a second), and
  about half the AFK change.
- **Add him to the ladder's archetypes?** Not done here: he moves the stages' boss median, and the Necromancer
  Summoner's boss damage falls to 0.48× in the guard's cut (HOR-1267 is changing that build too). Best added at a merge
  with both in.
- **docs/balance/ladder.md** wasn't rewritten on this branch (HOR-1267 changes it too); the numbers above are its.

## Decided (the user, 22 Oct)

- **The full splash stays:** the stress test found him not over the band, and AFK not easier with the new gate's career
  heroes.
- **He joins the ladder's archetypes** (`druidSummoner`, Strength 3:1 with Vitality), on this branch with HOR-1267's army
  merged in, so docs/balance/ladder.md is replayed with both: Terror 1 16.5 kills a second (0.76× the median, 0.41× the
  top 3's), boss 1.13×; Normal V boss 2.46×, over the band. The Necromancer Summoner: 32.0 kills (1.47×), boss 0.58×.
