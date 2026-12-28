# A refusal triaged with no one looking (design, for the owner's review, 17 Nov)

HOR-8182. The owner, 17 Nov: "the goal at some point is not having you reviewing every case. so we need to have a solid automated system with no ai behind."

Today every refusal is traced by hand ([docs/runbooks/moderation.md](../../docs/runbooks/moderation.md)): fetch the run's job, replay it on its own build and data, find the first batch and field that differ, and match them to a cause the lead has seen before. This note is the plan for doing that on the server after every refusal, with no person or AI in the loop. The tool it runs is built: `tools/replay/triage.ts` ([replay.md, A refusal triaged](../reference/replay.md#a-refusal-triaged)). The server step is the part waiting on your yes.

## What triage does

For one refused run (its job, as the box was handed it):

1. **It replays the run as the box does.** The run's own build and the sim pack of its game data are used, through the box's own worker. It reads where the replay parted:
   - the checkpoint, act and tick;
   - the checksum's parts that differ (`heroes`, `monsters`...);
   - the sub-fields (`h.life`, `b.history`...), from the next update's sub-hashes;
   - the numbers both sides sent.
2. **It replays the run again with its art changed.** One replay has no art at all, one has every file 3 s late. Each replay is traced every tick. A simulation that reads art (HOR-7987's family) plays another world without it. The tick where the two worlds first part, before the refusal's checkpoint, shows that the art was the cause. This is the one signal no player can fake, because both sides are our own replays.
3. **It reads what's beside the parting:**
   - the batch the refusal names, and where it stands in its act (a batch sent standing still at the act's end, the checksum of the batch before it, the last act);
   - the commands in the 5 s before it, and the act's tail;
   - the server's save actions (a smith's buys and gambles);
   - the page's platform (its act header's), and the page's guard failures (HOR-8129);
   - for a refused item, the item as her start save held it (a stack, and whether the claim is its start version).
4. **It matches all this against the known causes** in `tools/replay/signatures.ts`. Each cause there has its ticket and the shape it leaves. The verdict is one of four:
   - **known**: a cause at high or medium confidence, alone at that level, with its ticket;
   - **unknown**: two causes equally sure, or only low-confidence leads, or no shape at all. The run is then traced by hand, as today;
   - **proven**: the replay agreed and no one refused the run;
   - **error**: the replay couldn't run.

### The known causes today

| Cause | Ticket | Shape | Confidence |
|---|---|---|---|
| Art-dependent simulation | HOR-7987 (HOR-8130, HOR-8157, HOR-7724) | the art-withheld or art-late replay splits from the box's at or before the parting | high, or medium if both part |
| Press on a gone item | HOR-8079 | "a command failed: Cannot read properties of null (reading 'id')" | high at a smith's window |
| Press while a roll waited | HOR-7913 (HOR-8108) | "a command failed: ... named no item" | high at a smith's window |
| Press logged while paused | HOR-8144 | "stands in 'character'", with a pause logged before the press | high |
| PLAY AGAIN with a re-draft owed | HOR-8148 | unplayable 're-draft' on a new run with no re-draft action | high |
| Another build | HOR-7802 | unplayable 'build' | high |
| Buys past Baal not logged | HOR-7988 | parts at the last act's end batch after the last boss; the tail holds only stops while the server applied buys | high |
| Gear moved after the last tick | HOR-8096 | a 0-tick end batch; only heroes and allies differ, no plain number; gear commands in the tail | high |
| The act-end race | HOR-7724, HOR-8133 | a 0-tick end batch with the checksum of the batch before it (HOR-8133 when the box refused it and the local replay agrees) | medium, or high for HOR-8133 |
| A Barbarian's preview | HOR-8092 | a Barbarian; heroes and systems apart, with her life; a screen in the batch | high, or medium/low with fewer of those |
| Stale stack claim | HOR-8125 | "item X was never made as claimed", every checkpoint agreeing, X a stack she started with | high when the claim is the start version |
| The page's guard failure | HOR-8129 | the page's first guard failure is in the parting's act, before it | medium |
| Weapon-blow notes | HOR-8116 | an early batch parts on the monsters, with a hireling | low: a lead only |

**HOR-8116 stays a lead.** Its shape isn't its alone, so triage never names HOR-8116 by itself: a person traces the run.

**Each new cause is added with its fix.** The commit that fixes a refusal's cause adds its shape to `signatures.ts`, with a test that its shape is recognised and an honest run isn't (tests/triage.test.ts). Docs work the same way: the change and its record go in one commit.

### How it was tested

All of this ran on a 4-core cloud VM, on batch/next, with the beta's own `d2/` (ff75e8ee5).

**Runs we made** (tools/replay/check.ts: the Worker's code in Node and the replay service). Their evidence is in tests/fixtures/triage/.

| Run | What triage said |
|---|---|
| An honest run | **proven**; both art probes play the same world at every tick |
| Damage ×1.5 | **unknown**, no lead |
| Speed ×1.1 | **unknown**, no lead |
| God mode | **unknown**, no lead |
| A forged item | **unknown**, no lead |
| HOR-7987's art gate put back on a scratch tree (`timings.ts` `timedAnim`), replays without art (`--replay-art withheld`) | refused at batch 1 `(floor)`, as the honest runs that found the bug were. Triage said **HOR-7987, high**: the art-withheld world parts at tick 315 on a zombie that plays its hit-recovery only with its art |

**HOR-7988 could not be re-created.** Its fix's one line, reverted on a scratch tree, no longer brings the bug back on batch/next: `check.ts --only baalwares` was proven. Something later ends the log too.

**The other causes are tested by the lead's traced cases,** as their tickets record them: the refusal's words and what the hand trace found. They are in tests/triage.test.ts.

### What the data must be

The probes need the run's own game data. On the live site's older `d2/`, which has no `timings.json`, the honest run's art-withheld replay split at tick 338 and would have been read as art-dependent. On the box this can't happen: a job plays only on its own data's sim pack. Locally, triage stops on other data, as bench.ts does.

## Running it after each refusal

**Recommended: the box triages each refusal in its spare room, and the Worker writes the result.**

1. **The Worker asks.** Once the account object judges a run refused (`online/src/replays.ts`), it sends the box `POST /triage` with:
   - the job's id;
   - the refusal's reason;
   - the claimed item's hash, for a refused item;
   - the run's guard failures.

   It goes as a background job (`x-d2s-spare`, as HOR-7772's chain replays do): taken only where a slot is idle, and stopped for any proof that would wait. A proof never waits on a triage.
2. **The box triages.** `service.ts` would keep the job of every parted verdict on its disk for 14 days, next to the build and the sim pack it already holds, so nothing is fetched again. It would run `triage.ts` on it with both probes, one worker at a time, and answer the finding as JSON. A job no longer kept, or a box that is busy all day, would answer nothing. The run then stays unlabelled and is traced by hand, as today.
3. **The Worker writes it** where moderators read:
   - **The moderation log:** one line per refusal, by the actor `triage`, its reason the finding's line, for example `triage: HOR-7987 art-dependent (high): art withheld: its world parts from the box's at act 1 tick 315 ...` (`lineOf`, 500 characters at most). `online-mod log` and `online-mod held` would show it beside the held refusal.
   - **The run itself:** the finding in a new `runs.triage` column, which `online-mod look --run <id>` would print with the run's guard failures.
   - **The refusals page:** the lead's status script would read the log and count each refusal under its ticket as **TO CONFIRM**, or under "Open" when the verdict is unknown.

**Why not the other places:**

- **A timer on the box polling the held refusals:** it would need the admin key on the box, which today holds no key to the server's moderation.
- **The lead's Mac:** it still needs someone to run it.

**Until the server step lands,** the lead's watch can run `node tools/replay/triage.ts <job> --refusal "<reason>"` on each new refusal and paste the line. That takes no server change.

**The server step touches `online/src/replays.ts`,** whose replay queue HOR-8168 is changing now. It should land after HOR-8168, as its own ticket. `service.ts` gets the `/triage` route and keeps the parted jobs, beside its other routes.

### What it costs

Triage is the box's replay, plus one replay per probe: three replays with both probes.

- **Measured here:** a one-minute run's three replays took 33 s on the 4-core VM. Most of that was the three workers' boots (about 4 s each, Vite's transforms). Play itself is 4-5 s per replay.
- **Estimated for a Terror clear:** a 15-minute clear replays in about 17-22 s at the box's speed ([replay.md, What replays cost](../reference/replay.md#what-replays-cost): 41-53 times real time). Three replays come to about one CPU-minute with the boots.
- **Per day:** at 20 refusals a day, that's about 20 CPU-minutes. The box has 96 CPU-hours a day, so it's under 0.5% of it.
- **Full tracing** (`--full`, which names the first field of an art split) costs about ten times more. Run it only on demand, not for every refusal.

## What it never does

**Triage labels refusals. It never acts on an account.** It never hides, unhides, settles, clears, releases places or bans. Every rule in docs/runbooks/moderation.md stands:

- a known cause is **TO CONFIRM** until the run replays with the fix;
- the owner's decisions stay the owner's.

**What a page sends can't make a cause sure.** A cheat could forge what its page sends about itself: its sub-fields, its finer numbers, its guard failures, its platform. A batch's parts are kept only where they hash to its checksum, but the rest is said, not proven (batchCheck.ts). So:

- the guard-failure cause is capped at medium;
- a cause that rests on the page's numbers alone (a Barbarian's life with no screen) is low;
- the surest causes rest on what our own replays did: the art probes, a replay crash, a stand, a 0-tick batch in the job's own structure.

The worst a forged batch can buy is a label that a moderator then confirms or clears by replaying with the fix. It never buys a cleared refusal.

## Decisions for the owner

1. **The server step as above:** the box in its spare room, the Worker writing the moderation log and `runs.triage`. Yes or no.
2. **Run both probes for every refusal** (about 1 CPU-minute a refusal), or only art-withheld (two thirds of that).
3. **Later, not now:** once a ticket's fix is served, let triage's known causes queue that ticket's refused runs for `replay-run` on their own. That would close the loop with no one looking, and it's your call when.
