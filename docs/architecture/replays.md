# How runs are checked, and how players' computers do most of it

Online play has boards, so a run that ranks has to be honest. The server doesn't watch the game being played. It keeps what the player pressed, and later **plays the run again** to see whether it ends the same way. Players' own computers do most of that work, each checking other people's runs in the background. This page is the overview. The details are in [Input logs and replays](../reference/replay.md) (the replay itself), [Proof by replay](../reference/online.md#proof-by-replay) (what is replayed and what follows) and [Players' replays](../reference/online.md#players-replays) (sharing the work out).

## Why a replay can prove a run

The simulation is deterministic: the same build, game data, starting save, seed and inputs always give the same run, on any computer. It ticks 30 times a second whatever the screen does, and draws every random number from the run's own seed.

So the game sends its inputs in batches while it's played, each with a checksum of the whole world at that moment. A replay feeds the same inputs to the same build with no screen, and compares checksums as it goes. If somebody edited their gold, their damage or their drops, the worlds differ and the replay says where.

Three things have to stay true:

- **Nothing that plays may depend on the machine:** no clock, no frame rate, no "has this picture loaded". Almost every honest run ever refused broke this rule through a bug of ours ([The same at every tick](../reference/replay.md#the-same-at-every-tick)).
- **Every action that changes play must be in the log.** A new button that isn't logged makes honest runs fail.
- **A run is replayed on the build that played it,** so each released build's replay has to be kept.

## A run's path

```
 player's game ── inputs and checksums, in batches ──► online server
                                                          │ quick checks on each batch
                                                          ▼
                                                     the run ends
                                                          │ would it rank, or was it picked?
                                             no ◄─────────┴─────────► yes: a job in the queue
                                    kept, not replayed                    │
                                                        ┌─────────────────┴──────────────┐
                                                        ▼                                ▼
                                             two players' apps                 the server's own
                                             replay it, apart                  replay service
                                                        │ both agree                     │
                                                        ├──── they don't ───────────────►│
                                                        ▼                                ▼
                                                     proven                     proven or refused
```

Runs that would take a place are replayed, with the earlier runs that place rests on, every Tools of the Trade run, and a small random sample. The rest aren't: replaying everything would cost far more than the project had.

## Players' computers

**Why it exists.** On 22 November, a day after opening, 23,795 jobs were waiting and the oldest had waited 22.5 hours. About 2,200 came in an hour, and the project's machines played about 250. There was no money for more machines, but every player has the game, its data and a spare processor core (HOR-8447).

**What the app does.** The desktop app asks the server for a job, replays it and sends back the verdict:

- It's on by default, and the player can turn it off: HELP CHECK RUNS in GAME OPTIONS.
- It runs only while the app is open, signed in and on mains power.
- Each replay has the system's lowest priority. There's one at a time during a run, up to three at rest, and they pause if the player's own frames slow down.
- An app never gets its own account's runs. The run's id and its account's are taken out before the job is sent.
- Runs from another build come with that build's **replay kit**, which the app downloads once and checks by its hash.

**Why one player's word isn't enough.** The server treats an app as somebody who might lie:

- **Two apps check each job** on their own, from different accounts and networks. The second is drawn at random from those asking.
- **They're asked for answers the job doesn't contain:** some of the run's own checksums are held back, and one is asked for at a moment the run never sent. Only an app that really replayed the run knows them.
- **Some jobs are tests.** The server already knows the answer, or checks it afterwards on its own machine. An app that gets those wrong stops being asked.
- **Players' apps can prove a run but never refuse one.** If they disagree, or both say the run is wrong, the server's own machine decides.

**How much it did.** On 3 December, in less than 13 hours, 2,984 apps proved 38,060 runs. In the day before 14 December they proved 28,772 and left 20,652 to the project's machine, which got through about 960 of those (HOR-9052, HOR-9430).

It isn't a peer-to-peer network. Apps never talk to each other. The server hands out every job, keeps every save and has the last word.

## What the server's own machine still does

- Every refusal, every job the apps disagree on, and the audits.
- The last moments of a Hardcore run that lost its connection.
- Very long runs, and anything no app has taken in time.

It plays them in the replay service, which runs beside the online server and can also run on [a spare PC](../../deploy/pc-replay/README.md).

## If you run your own server

- **Players' apps are off until you turn them on.** The setting is `player-replays`, 0 by default: the share of accounts whose apps are given jobs. `npm run online:mod -- replays player-replays 1 --reason "..."` gives them to everyone ([the dials](../reference/online.md#what-replays-cost)).
- **You need the replay service anyway,** for the jobs above. With few players, it can do everything: two apps besides the runner's have to be online for a job to be shared.
- **Put out each build's replay kit when you release the next.** From 4 to 9 December nobody did, and about 19,000 jobs were stranded that no app could take (HOR-9290, [replay kits](../../deploy/online.md#players-apps-on-other-builds-replay-kits)).
- **When many runs are refused at once, suspect the code first** and judge nobody until you know why ([Moderation](../runbooks/moderation.md)).

## Where the code is

| Part | Files |
|---|---|
| Recording a run | `src/game/inputLog.ts`, `src/game/intent.ts`, `src/game/commands.ts` |
| Playing it again | `tools/replay/play.ts`, `tools/harness/headless/replay.ts` |
| The replay service | `tools/replay/service.ts`, `tools/replay/worker.ts` |
| What is replayed, and what follows | `online/src/replays.ts`, `online/src/replayRules.ts`, `online/src/replayJob.ts`, `online/src/replayer.ts` |
| Sharing jobs with players | `online/src/playerReplays.ts`, `online/src/playerKits.ts` |
| The app's side | `desktop/replays.ts`, `desktop/replayKits.ts`, `src/game/frontend/helpReplays.ts` |
| Making a build's kit | `tools/replay/kit.ts`, `tools/replay/liveKits.ts` |
