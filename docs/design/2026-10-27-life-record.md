# Hardcore's life record, as built

2026-10-27, HOR-3540, on `claude/hor-3540-hc-service`. The design is [Hardcore's record](2026-10-26-hardcore.md), "3. The
service: a life it saw" and "The Hardcore board", which the owner approved on 26 Oct. This note says where the build
departs from it, or settles what it left open, and why. What is true now is in
[leaderboard.md](../reference/leaderboard.md#hardcore) and [saves.md](../reference/saves.md#softcore-and-hardcore).

## The calls have a path of their own

The design has a clear at `POST /runs` and a death at `POST /deaths`. They're at `POST /hc/runs` and `POST /hc/deaths`,
beside `/hc/checkin`, `/hc/act`, `/hc/checkout` and `/hc/heroes`, for two reasons:

- **Softcore untouched.** `POST /runs` and `POST /deaths` answer as they did; `/runs` refuses a version 7 record
  (`mode`), and `/hc/runs` refuses anything else. A Softcore death record (a tier's, on the climb chains) and a Hardcore
  one (any death, on the life record, with where she fell) share nothing but the word.
- **The rate bucket.** The service counts a POST before it reads the body, so the bucket has to be known from the path.
  Hardcore's is 120 an hour from an address, apart from the runs' 20.

## An act's call carries its step

`POST /hc/act` sends the act's step's fingerprint beside where it is. The design says an act begun twice on one ticket is
a restored save; a call sent twice (its answer lost, a retry) must not read as one. So the same act with the same step is
one act, and the same act with another step is the restored save's. The record shows it too: an act twice on one ticket
in a record is no game's.

## CONTINUE is a new run

A tab closed mid-run checks out as the next run starts, and that's CONTINUE too: the record gets the open run's exit,
then the continued run's own check-in and ticket. Every run on the record is one ticket, start to end, so the walk is
the same for every run, and an act CONTINUE starts over is on a new ticket, never twice on one.

Not caught: a save copied back to an earlier act of the same run, before its exit, then continued. The service could tell
it from the acts the game said live that the record lacks, but a crash between an act's save and its disk write (the
desktop app flushes behind the page) would read the same, and the design's first rule is never to unrank a legit
hero for a crash. It gains a player nothing a death would cost: an act played again.

## A death outside a run

A death with no run open is a death, not an edited record: Hardcore's START OVER buries every living hero in the camp
(`end: 'startOver'`), and a hero can fall after Baal's clear ended her run, before his portal. Any other end with no run
open is `edited`.

## What the ladder believes

The design ranks by level and experience. Neither is in a step's fingerprint, so the ladder takes the highest any call
of hers said: a clear's record (held to the legit rules), a check-in's, a check-out's, her death's. A forged call could
lift a level as a forged save could before HOR-3539's seal; the band and item checks hold her clears, and the owner can
take a hero off with the removal tool. Her deepest tier is the deepest verified clear on Hardcore's boards.

## A dead hero's runs are kept

The design says a dead hero's runs are "refused as `dead`" and, under "Kept, not dropped", that `dead` is one of the
reasons an unranked hero's runs are stored with. The build keeps them: a clear of a hero the service holds dead is
stored unverified as `dead`, never on a board. Her check-ins, acts and check-outs are refused (`410 dead`), with where
she fell, so the game lays her among the fallen.

## Graves come home at the camp

The service's word that a living hero is dead (asked after by key as the game opens and as the waypoint opens, or a
check-in's `410`) lays her among the fallen as the camp is next laid, never in a run: a run under way from a copied-back
save plays out, unranked, and its hero is buried as she comes back to the camp.

## Offline, before a start

The waypoint asks the service as its panel opens when it hasn't answered for 3 minutes. The second click is asked while
the last ask got no answer, not while one is under way: a slow answer never stops a start. A run started then whose
check-in doesn't arrive leaves her unranked anyway, as the design says.

With SEND MY RUNS off her record still takes every run, so the service tells, once it's on, that runs went unseen. A death
with sending off keeps no call to send later: off means nothing goes.

## Sizes

The record keeps 96 steps one by one (`LIFE_STEPS`), about 13 Hell runs, and folds the rest into one: 2,000 runs played
offline are under 10 KB as sent. The service keeps each hero's latest 48 fingerprints (`LINE_KEPT`), so a record whose
confirmations were lost for a few runs still meets her line.
