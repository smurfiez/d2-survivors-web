# Moderating an online server

How to moderate a server you host: what to do from the moment a run is refused to the moment its cause is known, and who may hide, show or ban a player. "The operator" here is whoever runs the server and answers for it; "a moderator" is anyone they give the admin key to. On a small server they're the same person. How the replays and the moderation calls work underneath: [Proof by replay](../reference/online.md#proof-by-replay) and [Moderation](../reference/online.md#moderation). The commands to paste when an alert fires: [deploy/online.md](../../deploy/online.md#runbooks).

## The principles

1. **The goal is no refused run of an honest player.** Each one is a bug, on the page or on the server, and fixing it comes before other work.
2. **A refusal is first a question about our code.** The server replays a run and compares. When the two differ, it knows that they differ, not why. Most refusals of honest players in this project were our own bugs: a press the log missed, a picture that loaded late, a replay on the wrong build. [What the simulation must not read](../reference/replay.md#the-same-at-every-tick) lists them.
3. **Nobody is hidden or banned by mistake, and no machine decides it.** A check may hold a run or raise a flag. A person reads the evidence and decides about the account. The code can also hide accounts by itself, so [set it to hold](#set-the-server-to-hold) before you open.
4. **No case is dropped until its cause is confirmed.** "Probably a cheat" and "probably that old bug" are both open cases.
5. **Prefer what can be undone.** Hiding and banning can be undone. Junk loot can be lifted, but what it took is gone for good.
6. **Everything is written down.** Every change takes `--reason "..."`, and the server's log keeps it with who did it and when.

## Set the server to hold

Out of the box, some of the server's checks act on an account with nobody looking. These dials decide it. Each keeps its value in the server's database across updates, and `default` puts the code's own number back.

| Dial | Code default | What it does |
|---|---|---|
| `alerts refused-runs` | 5 | At this many refused runs in an hour, each refusal is **held** for a moderator and nothing is done to the account. Below it, a refusal hides its account and marks it for a ban wave |
| `alerts refused-accounts` | 2 | The same, counted in accounts refused or hidden in the hour |
| `replays flag-days` | 5 | Hides an account flagged on this many days. 0 turns the hiding off; the flags are still listed |
| `replays silent-ends` | 3 | Hides an account after this many Hardcore runs of one hero's life that ended in silence. 0 turns the hiding off |
| `replays refused-items` | 0 (off) | Takes back what a refused run's replay never made. It never touches the account itself, and it's undone if the run is cleared |

`BAN_WAVES`, a variable of the server's environment, is off unless it's `auto`. Leave it off, and apply waves by hand.

To keep the third principle, choose numbers where every refusal is held (one refused run is enough to hold) and the two hiding dials are off. Write down what you chose and why. Turn the automatic hiding on only when refusals from your own bugs have been near zero for weeks, since the server can't tell them from a cheat.

`npm run online:mod -- alerts` and `npm run online:mod -- replays` show every dial and where its value comes from.

## A run's states

| State | On the boards | Means |
|---|---|---|
| **proven** | yes | The replay agreed with everything the run claimed |
| **checking** | its player sees "being checked" | Not replayed yet, or it waits behind an earlier run of the account that isn't proven ([the proven chain](../reference/replay.md#the-proven-chain)) |
| **refused** | no | The replay, or a rule of the server's, disagreed. The verdict says where |
| **held** | no | A refusal waiting for a moderator. Nothing was done to the account |

An **error** is not a refusal. The replay couldn't run (no simulation for the build, a crash, out of memory), so the run stays "being checked". Fix the cause and ask for it again with `replay-again`.

## An account's states

| State | Means |
|---|---|
| **active** | It plays, and everyone sees its places |
| **hidden** | It plays, and only its own player sees its places. The player reads that, with a general why, under ACCOUNT, and can appeal |
| **banned** | It can't play online, and its runs are off every board |

**Junk loot** is a mark beside the state, not a state. The account plays on, but its runs keep nothing better than magic items, nor their gold ([Junk loot](../reference/online.md#junk-loot)). Only a person can set it, and only on a cheater proven by evidence.

## A refusal, step by step

1. **Seen.** The `refusals` alert, `held` and `flagged` show new refusals. Look at them every day you're open, and right after every update.
   ```bash
   npm run online:mod -- held --env live
   ```
   Several players refused at once is almost always the replay's fault. Go to [Many runs refused at once](../../deploy/online.md#many-runs-refused-at-once) before you judge anyone.
2. **Read.** `run <run>` shows the run as its account object holds it, and why it was refused. `look --run <run>` shows the account around it. Write the case down as **open**.
3. **Matched.** Give the run's job to the triage tool:
   ```bash
   node tools/replay/triage.ts <job.json> --refusal "<the refusal's reason>"
   ```
   It replays the run as the server's replay box does, then again with its art changed, and compares what it finds with the known causes in `tools/replay/signatures.ts` ([A refusal triaged](../reference/replay.md#a-refusal-triaged)). It answers one of these:
   - **known**: a cause we've met, with its ticket. The case is now **to confirm**, not closed. A match is a label.
   - **rule**: the claim broke a rule of its mode. Check that no bug of ours made the page break it.
   - **unknown**: no cause fits, or two fit equally well. Trace it.
   - **proven**: the replay agrees here. Look at what differed on the server: its build, its game data, its load.
   - **error**: the replay couldn't run.
4. **Traced.** Replay the run locally with a trace ([replay.md](../reference/replay.md#the-same-at-every-tick), `tools/replay/trace.ts`). Find the first tick that differs, the first field, and what happened at that tick: a press, a screen, a load, a hidden tab. Do this on your own machine, never by asking the server for replay after replay.
5. **Fixed or judged.** The case ends in one of two ways:
   - **Our bug.** Write a ticket, a test that fails, and the fix. Add the cause's shape to `tools/replay/signatures.ts` with a test, in the same commit. The case is **confirmed** when that very run proves with the fix, or when the bug is reproduced from it in a test. If the run doesn't prove, the case is open again.
   - **The player's doing.** This needs evidence that a person can read, and every path of ours that could have caused it ruled out first. "The log lacks this input" is first a question about our logging. Then the operator decides about the account.

   A case with no answer yet stays open, with what is known so far and who is on it. It's never closed for want of an answer.
6. **Cleaned up.** Once a cause of ours is fixed and the new simulation is on the server:
   - `replay-run <run>` replays the refused run. Proven, it ranks. The hourly sweep does this by itself for runs refused on a simulation that has since been replaced.
   - `drop-held-run <run>` closes a held refusal and leaves the account alone.
   - `unhide-account <account>` shows an account that was hidden for it, and gives back anything its refused runs lost.
   - Later clears waiting behind the run prove themselves. If they can't, `settle-run <run> --past-refused` settles the earliest one waiting, and the rest follow. Settling accepts a run on your word, so look at it first.

## What each command is for

`npm run online:mod -- <command>` runs `tools/online-mod.ts`. It talks to staging unless you add `--env live`, which asks you to type `live` before a change. It reads the admin key from `.env.deploy` and never prints it. The top of the file has every option.

**Reading (changes nothing)**

| Command | For |
|---|---|
| `log` | The moderation log, newest first |
| `look` | An account by `--name`, `--id` or `--run`: its state, its runs on the boards, its wave and its log |
| `run`, `run-state` | One run: why it ended as it did; and its whole state, with what it waits on |
| `held` | Refusals waiting for you |
| `flagged` | Accounts the replays flagged: refusals, replays that errored, silent Hardcore ends, statistics out of line. A flag is a reason to look, not a verdict |
| `integrity`, `unpressed`, `unpressed-scan` | Notes that a run's page didn't look like the game alone. Signals to read beside the replays; nothing acts on them |
| `stuck` | Refusals of the last half-hour, and the places waiting behind each |
| `other-build` | Runs held because no replay on the server can play them |
| `locked` | Hardcore heroes locked until their last seconds are checked |
| `engines` | Runs proven and refused a day by browser engine. One engine refused far more than the others is a bug of ours |
| `waves` | The ban waves due |
| `appeals` | What players wrote about their standing; `--unfiled` for those not in Linear |
| `backups` | The days a save can be put back from |

**Runs**

| Command | For |
|---|---|
| `replay-run`, `replay-again` | A refused run replayed again; all of an account's errored replays asked for again |
| `apply-held-run`, `drop-held-run` | A held refusal carried out (the account hidden and marked for a wave), or let go |
| `settle-run` | A run that can't be replayed, accepted by hand after a look |
| `hide-run`, `unhide-run` | One run off the boards, or back |
| `rechain`, `rechain-all` | Places waiting behind a refused run, read again: which can count, and which can't. A dry run unless `--apply` |
| `redraft-release`, `redraft-release-all` | A one-off repair for runs left over from an old bug (HOR-9399) |
| `free-locked`, `repair-run` | A locked Hardcore hero freed when her last seconds are lost for good; a run's lock set by hand where nothing else can |

**Accounts**

| Command | For |
|---|---|
| `hide-account`, `unhide-account` | Hidden, or shown again |
| `ban`, `unban` | Banned, or given back the state it had |
| `waves --apply` | Every due wave banned at once. Read `waves` first, name by name |
| `junk-loot`, `junk-loot-off` | The junk-loot mark set, or lifted |
| `reset-name` | A generic name in place of an insulting, hateful or impersonating one |
| `appeal-filed` | The ticket of an appeal you filed by hand, noted |
| `restore-save`, `restore-hero`, `restore-records` | A save, one hero, or lost board places given back after a bug. Dry runs unless `--apply` |
| `republish` | An account's board rows written again from its own records |

**The server** (`shut`, `open`, `shut-line`, `update`, `alerts`, `replays`, `players`, `players-most`, `invites`, `board-reset`, `retire-old-jobs`, `unretire`, `players-back`): [deploy/online.md](../../deploy/online.md#moderation).

## Who decides what

| Action | Who | When |
|---|---|---|
| Hold a refusal | the server | every refusal, once it's [set to hold](#set-the-server-to-hold) |
| Trace a refusal and fix its cause | a developer | every refusal |
| Replay a run, let a held refusal go, settle what waits behind it | a moderator | its cause is ours and fixed, or explained |
| Show a hidden account again | a moderator | the evidence against it doesn't hold |
| Lift junk loot | a moderator | the same; what runs took stays taken |
| Hide an account, or carry out a held refusal | the operator | on evidence a person has read, never on a refusal alone |
| Ban, apply a wave, set junk loot | the operator | the same, with every path of ours ruled out |
| Turn a dial that hides, bans or takes items | the operator | written down, with why |
| A pass over every account (`rechain-all --apply`, `redraft-release-all --apply`, `board-reset --apply`) | the operator | after reading its dry run |

With more than one moderator, have a second person read the evidence before a ban.

## Appeals

A hidden or junk-loot player sees it under ACCOUNT, with a general reason, and can write one appeal a week, 2,000 characters at most ([Your standing and appeals](../reference/online.md#your-standing-and-appeals)). A banned player can't sign in, so give them another way to reach you, such as your Discord or an email address.

1. Read `appeals` often. Where the server has `LINEAR_API_KEY`, each is also filed as a ticket when it's sent.
2. Open the case again from the start, as if it were new. If you can, have someone other than the person who decided do it.
3. Replay the runs on today's code. A cause fixed since then may clear them.
4. If the evidence doesn't hold, undo it the same day and say so. If it does, say that the decision stands.
5. Tell the player the outcome, never which check or number was behind it. Be courteous: you may be the one who is wrong.

## What to write down

The server's log keeps each change with its reason, so make the reason useful to someone who wasn't there: the ticket, the run, and what you saw. "HOR-n: our bug, fixed in <commit>" is good; "cheater" isn't.

Keep a list of cases outside the server too. For each one:

- the run, the build, and what differed;
- its status: **open**, **to confirm** or **confirmed**;
- the cause, its ticket, and the commit that fixed it;
- what was tried, and who is on it;
- for a decision about an account: the evidence, who decided, and the date.

Keep players' names, accounts and evidence private. Never put them in the repo, a public ticket or a chat channel. In a ticket or a commit, write "an honest player's run" and describe the cause.
