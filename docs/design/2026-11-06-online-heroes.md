# Online heroes: accounts, heroes the server keeps, and boards for legit runs only

2026-11-06, on main `e0093e9f`. HOR-6999, its phases HOR-7085 to HOR-7092. A design, no code. Waiting for the owner's approval.

**Why.** The owner (6 Nov): "i want to do a clean slate. take down the current leaderboard system and only allow
leaderboard in a legit grounded system. current system is not good." Today's boards rank heroes whose save sits on
the player's machine. Climb chains, checkpoints and the legit rules ([leaderboard.md](../reference/leaderboard.md))
catch a lot, but they only ever check what a client says. The same day the service had to hide 3,661 stored runs
wearing magic items with tempers (HOR-7005).

## The owner's decisions (6 Nov)

- **Offline play stays as it is:** no account, the save on the device, and **no leaderboard at all**.
- **Online play is a clean slate:** accounts, heroes kept by the server, everyone starts from zero. **Offline heroes
  never move online.**
- **Sign-in:** Google, Discord, and a code sent by email (no passwords), all on Cloudflare: the owner wants everything
  there. Steam, Kakao (Korea) and LINE (Taiwan) can come later if players ask for them.
- **Fully online:** the server owns every change to an online hero, not only her save between runs: items, the stash,
  Charsi's ranks, the Forge, quests, drops.
- **A run counts only when it's played online from start to end.** A run played offline is never registered or
  acknowledged.
- **Softcore and Hardcore** both online from the first day.
- **The current boards go down the day online play opens,** not before.
- **Hosting:** Cloudflare, kept cheap. Batching and a cap on players online keep the bill bounded (the owner: $400 a
  month is too much for a non-profit project).

## In short

1. **Two modes.** PLAY OFFLINE is today's game minus the leaderboard. PLAY ONLINE needs an account (Google, Discord
   or a code by email). Its heroes live on the server, and only they rank.
2. **One Durable Object per account and mode** (Softcore, Hardcore) on Cloudflare is the single authority for that account's heroes, stash and
   everything else the save holds today. Every change is an action it checks and writes. The game keeps a copy to
   draw from, never the truth.
3. **A run is a ticket.** The server hands out a run id, each act's seed as the act starts, and its time. The game
   sends what happened every 30-60 s (10 s in Hardcore), and at once for what must never be lost (a death, a boss's
   fall). The clock is checked both ways. Silence past 60 s ends the run unranked, as leaving a game did in D2; in
   Hardcore it locks the hero until her last seconds are replayed.
4. **Proof by replay, one act at a time.** The game is deterministic, and an act replays in seconds: a Terror tier's run
   (one act) alone, a difficulty run's act from the run's start (HOR-7086). Every
   run that would place is replayed, so is the act behind every item it wears, and a sample of the rest by trust.
   Four tiers, cheapest first, decide where the CPU goes; thresholds stay on the server, and cheaters are hidden from
   others without knowing it, then banned in waves.
5. **The current leaderboard retires** the day online play opens. Whether the website's hosted files are switched off
   in the same release (HOR-497's cut-off) is still open (decision 6). No hero moves across. The one thing that does
   is two looks a player earned offline: Tyrael's wings and the golden glow (section 10).

## 1. Offline and online

| | OFFLINE | ONLINE |
|---|---|---|
| Account | none | Google or Discord |
| Heroes and save | on the device, as today | on the server; the device keeps a copy to draw from |
| Export, import, SAVES | as today | none: the server holds the only copy |
| Leaderboard | none (SEND MY RUNS and everything it sends goes) | the new boards, legit runs only |
| Connection | none needed | needed for the whole run |
| Moving a hero across | never | never (Tyrael's wings and the golden glow carry over once: section 10) |

- **The main menu** (the owner, 6 Nov): today's PLAY becomes **PLAY OFFLINE**, unchanged but for the leaderboard, and
  a new **PLAY ONLINE** sits beside it. Online isn't multiplayer. A player can have heroes in both.
- **Never named "realm", "ladder" or "Battle.net"** in anything players see. Blizzard's FAQ forbids "Battle.net
  emulation", and [the co-op design](2026-10-21-online-coop.md#7-legal-exposure) keeps those names out. This doc uses
  "online" throughout.
- The desktop app and the website both get ONLINE.
- **Online play doesn't need the cut-off,** and the cut-off doesn't need online play. The one link between them is
  decision 1: while the hosted files are on, the server can read D2's tables from them, as today's leaderboard does.

## 2. Accounts

- **Google and Discord sign-in** through OAuth 2 with PKCE, handled by the Worker. We keep the provider's user id, a
  display name the player picks (D2's name rule, `name.ts` `cleanName`), the account's creation date and its state
  (active, hidden or banned). We store no email address beyond what is needed to tell the player which account they
  are signed in with.
- **A code by email** for anyone who won't link Google or Discord: the player types an address, gets a 6-digit code
  valid for 10 minutes, and types it in. No password is ever stored. Sent by **Cloudflare Email Service** from the
  Worker (`send_email` binding, `env.EMAIL.send`), from `d2survivors.example` once it's set up for sending (SPF, DKIM, DMARC
  added by Cloudflare). It's a beta on Workers Paid: 3,000 emails a month included, then $0.35 per 1,000, so about
  $2.50-6 a month at 10,000-20,000 emails. New accounts start on a small daily quota: ask Cloudflare to raise it a
  week or two before launch. The sender sits behind one function, so another provider can take over if the beta
  fails us.
- **Email accounts are the cheapest to make,** so they get the most guard: Turnstile, a limit on codes per address and
  per network address, and no rank until the account has played a while (the length to set).
- **One account per Google or Discord user.** Linking both to one account can come later.
- **Sessions:** a signed, HTTP-only cookie on the website. In the desktop app, the system browser signs in and hands a
  one-time code back to the app.
- **Turnstile** on sign-up (free) keeps scripted accounts out. Rate limits per account and per address on every call.
- **Delete my account** from the game deletes the account, its heroes and its runs from the boards (GDPR). The privacy
  page and the legal page say what is kept, where (Cloudflare) and for how long.

## 3. The server on Cloudflare

| Piece | What it does |
|---|---|
| **Worker** | The API: sign-in, then routing each call to the player's account object. Stateless. |
| **Durable Object, one per account** | The single authority for that account's heroes, stash, Charsi's ranks, quests and gold: everything the save holds today. Calls are handled one at a time, so two tabs or a reload can never race. Its own SQLite storage holds the state. |
| **D1** | The boards, the players' public pages and the moderation log: what everyone reads. |
| **R2** | A daily snapshot of every account (rollback after a bug), and each run's input log for its replay. |
| **Queues** | Runs waiting for their replay. |
| **Replays** | Headless Node, the balance harness reading an input log (section 6). On the VPS, whose CPU is free once the old service leaves it, or Cloudflare Containers when the queue grows. |
| **Turnstile** | Sign-up. |

- **Why one object per account, not per hero:** one save holds every hero today, and the bank, the stash's tabs and
  Charsi's ranks are shared across them ([saves.md](../reference/saves.md)). One object means no change ever spans two
  authorities. Softcore and Hardcore are two saves today with nothing crossing, so an account has two objects, one for
  each.
- **Wrangler** goes in the repo as a dev dependency. The Worker and its objects are TypeScript, and share the rule code
  with the game where they can (`src/leaderboard/legit.ts`, `rolls.ts`, the record types).
- **Staging and live** are separate Cloudflare environments. Staging gets its own test accounts.
- **Deploys follow the release rules:** only the owner starts one ([release.md](../release.md)). A smoke test signs a
  test account in, plays a short run, and checks its result on the boards.

## 4. What the server owns

Every change to an online hero is an **action**: the game asks, the account object checks it against the rules and the
state it holds, writes it, and answers with the new state.

- **In the camp:** equip and unequip, the stash's moves, Charsi's ranks and wares, the Forge, the Horadric Cube,
  stat and skill points, Akara's re-draft, quests' rewards, a mercenary's hire and gear, starting a run.
- **In a run:** level-ups and their picks, pickups, drops, deaths, a boss's fall, the run's end. These come in batches
  (section 5).
- **One code for every change** (the rule that keeps this affordable): each change to a save becomes a pure function,
  `apply(save, action) → save`, in shared code. Offline play runs it on the device, the account object runs it on the
  server. Without it, every feature the game ships would need a second, server-side version, and the two would drift.
  Moving the save's changes behind those functions is most of phase 4's work.
- **The rule for each action** is the one the game already applies, through that shared code, so the two never
  disagree. An action the rules refuse is answered with the state as it was, and logged.
- **The camp feels instant:** the game applies an action at once and sends it. Small moves (the stash, equipping) go
  together in one request a few seconds later, which keeps the request count down. A refusal sets the game back to the
  server's state.
- **One build at a time:** every call carries the game's build. Once a release is live, the server refuses older builds
  with a reload, so the game and the server never apply different rules.
- **What the server can't decide alone:** drops and a run's events depend on the simulation, which the server doesn't
  run live. It takes them as claims, checks them with the cheap rules at once, and proves them by replay (section 6).
- **Charsi's Forge and the Cube are rolled by the server** from its own seed, since they happen in the camp, not in a
  run. Their results are proven by construction.

## 5. Runs

1. **The start.** The game asks to start a run (difficulty or tier, act, class), with its build and the hash of its
   game data (classic 1.14 and D2R extract the same tables, and the co-op design's data hash proves it). The account
   object checks the hero can start it and answers with a run id and the server's time. The hero as she stands is the
   run's starting state, kept for its replay.
   - **Each act's seed comes as the act starts,** never the whole run's up front. A modded game that runs the
     simulation ahead to see what drops where can only look inside the act it's in. At the act's start the game also
     sends the run's state as it carries over (the hero record, her picks, her belt), which must match the server's.
     An act's start is already a clean break the game saves at (`Game.ts`, `resume.ts`), so this is the state the game
     already writes.
2. **The batches.** Every 30-60 s the game sends what happened since the last one: kills, pickups, level-up picks, gold,
   and the chunk of its input log. Each batch carries the run's tick and the hash of the simulation's state.
   - **Sent at once,** not batched: a death, a boss's fall, the run's end.
   - **Checked at once:** the legit rules (pace, items within their rolls, stat points, resistances), the order of
     ticks, and the run's ticks against the server's clock **both ways**. A run whose game time runs ahead of real time
     (a speed hack) is ended, unranked. A ranked run's game time must also keep up with real time, pauses aside: about
     95% or better (the number to tune on real devices). That shuts out playing in slow motion to play perfectly, at no
     cost.
   - **Gains within bounds:** the gold, experience and items a batch claims must fit what its minutes of play can give
     at that tier, measured by the server's clock. That caps what a run nobody replays can add to a hero.
3. **The end.** A boss's fall or the run's end closes it. A clear that could place goes to the replay queue (section 6)
   and shows on its board as "being checked" until its replay agrees.
4. **A lost connection.** The game keeps the batches for 60 s and sends them when it can. Past that, the run ends: the
   hero keeps what the server confirmed up to her last batch, and the run counts for nothing. **In Hardcore too:** a
   disconnect never kills, as leaving a game in D2 never did. Quitting to escape a death costs the run, and a quit run
   can never rank.
   - **The hole this leaves in Hardcore, and the tail rule:** the server learns of a death only from the game. A
     cheater could hold back the message, cut the connection, and keep a hero who died since the last batch. Against
     it:
     - Hardcore batches every 10 s, so the unconfirmed tail is short.
     - **A Hardcore run that ends by silence locks its hero** until the game sends the tail's inputs, which it keeps on
       the device for this. The server replays the tail (seconds of CPU), and the replay decides: if she died, she's
       dead. A game that never sends its tail leaves its hero locked and off the boards.
     - Silent endings at low life are counted, and a hero who keeps having them is brought to a moderator.
5. **Pausing** stops the run's clock in the game. A ranked run allows short pauses only (a total cap per run, to set):
   with the both-ways clock check, it's the only slack a player has to stop and think.

## 6. Proof by replay

**The game becomes deterministic:** the same starting state, seed and inputs always play the same run, on any device.
Most of that work already exists on the `coop/next` branch, for co-op's lockstep ([the co-op design, section
1](2026-10-21-online-coop.md#1-the-determinism-audit)):

| Ticket | What | Where it stands |
|---|---|---|
| HOR-1647 | A simulation RNG for every gameplay draw, cosmetic draws apart | Done |
| HOR-1651 | fdlibm as the simulation's math | Done |
| HOR-1649 | A fixed 30 Hz tick | In Review, on `coop/next` |
| HOR-1650 | The simulation reads no screen, memory or load timing | Merged into `coop/next` |
| HOR-1655 | The device-independence test, input logs, checksums | In Review, on `coop/next` |
| HOR-1656 | The player's input as tick-stamped intents | Merged into `coop/next` |

`coop/next` stopped on 25 Oct and is 1,639 commits behind main. Bringing it up to date is phase 1.

**The replay.** The balance harness already plays the game headlessly in Node (HOR-515). For a replay it reads the
run's input log instead of playing on its own, from the hero's starting state and the run's seed, and compares its
state hash with the batches' hashes. Any difference refuses the run.

**The act is the unit of proof.** A Terror tier's run is a single act of Hell: it starts from the hero as the save holds
her and the act's own seed, and replays alone, in seconds. A difficulty run's act N replays from the run's start: its
input log carries the inputs of the run's acts before it, and the replay plays them through to rebuild the act's start
(her life, her summons and hireling, buffs, timers, the run ids handed out), checking their checksums as it passes them,
so a difference anywhere refuses the whole run (HOR-7086, decided 7 Nov over a snapshot of every module's state, which
any new feature that keeps state would quietly break). The start is derived from inputs, never claimed. An act gone back
into by CONTINUE starts from the saved run, and replays from there. Every item records the run and act it dropped in. So
a replay never has to cover more than one run:

1. **Every run that would place** on a board: highest place first.
2. **The acts that made her gear.** For each item a placing hero wears, the act it dropped in, unless already proven.
   This is what stops forged items worn in a clean run. Charsi, the Forge and the Cube act on the server and need no
   replay.
3. **A sample of her other acts.** Forged gold (so Charsi's ranks), experience or essences are capped per batch
   (section 5), and a sample of her past acts is replayed on top. A hero who cheated often fails a sample quickly; a
   failed act brings a replay of everything she has.
4. **A random sample of all acts**, weighted by trust (section 7), so cheaters who never place still get caught.

An act proven once stays proven.

**Every act's input log is kept** (R2) until the act is proven or its hero is gone, since any act may later be
sampled. Phase 2 measured it: 0.4-9 KB a minute (below).

**A replay runs the run's own build.** Releases come often, and a run recorded on one build must replay on that build's
code and rules. The replay service keeps each live build's simulation (the build id in the run ticket picks it) until
no unproven run needs it.

**The cost.** The harness plays a 10-minute run in about 27.5 s on one core (HOR-515), about 22 times real time, and
its Node process peaks around 1.4 GB. A 5-minute act replays in about 15 s. Replaying everything would be about
1,900 CPU-hours a day; replaying acts this way is a small fraction of it:

| What | Acts a day (estimate) | CPU-hours a day |
|---|---|---|
| Placing runs | a few thousand at launch, a few hundred after | 2-15 |
| A new placing hero's gear and sample (about 30 acts each) | 300 heroes a day once boards settle | about 40 at first, falling as heroes are proven |
| Random sample, 0.5% of about 500,000 acts | about 2,500 | about 10 |

So roughly 15-60 CPU-hours a day, heaviest in launch week. On the VPS that's a few cores' spare time. On Containers
it's about $40-150 a month, so the sample rates are the dial. Measured numbers from phase 2 replace these estimates.

**Measured (phase 2, HOR-7086, 7 Nov, this Mac, one core):** the harness's bot playing a 5-minute act, recorded with
`?record&lockstep` and replayed by `tools/harness/headless/replay.ts --measure` ([replay.md](../reference/replay.md)),
each replay in a fresh process. Every replay agreed with its log at every 30 s checksum.

| Act | Class | Log a minute | Replay | Times real time | Page boot | Peak memory |
|---|---|---|---|---|---|---|
| Act I, from its start | Sorceress | 9.2 KB | 4.9 s | 62× | 1.9 s | 522 MB |
| Act I, from its start | Barbarian | 9.2 KB | 4.5 s | 67× | 2.1 s | 507 MB |
| Act I, from its start | Necromancer | 9.7 KB | 5.9 s | 51× | 2.0 s | 717 MB |
| Act I, from its start | Amazon | 9.4 KB | 4.7 s | 64× | 2.2 s | 601 MB |
| Act V, its thickest horde (`?t=1450&god`) | Sorceress | 8.8 KB | 8.9 s | 34× | 1.4 s | 766 MB |
| Act V, its thickest horde (`?t=1450&god`) | Barbarian | 8.8 KB | 9.3 s | 32× | 1.5 s | 777 MB |
| Act V, its thickest horde (`?t=1450&god`) | Necromancer | 8.7 KB | 8.7 s | 34× | 1.4 s | 738 MB |

- **The log's size** is almost all the turns: a byte of flags a tick and the move's change, delta-coded, a run of
  quiet ticks in one byte. The bot turns a little every tick, the worst case: about 9 KB a minute, 7.4 KB gzipped. A
  keyboard player who changes direction every second or so writes about 0.4 KB a minute; one who holds the mouse button
  down, the point moving with her every tick, about 5.4 KB (2.6 gzipped). The header adds the save the run began from
  (0.3 KB for a fresh hero, the stash's size for a kept one) and 60 bytes every 30 s for the checksum. So a 5-minute act
  is 2-50 KB, and 500,000 acts a day 1-20 GB of R2 a day (about half that gzipped) before any is proven and dropped.
- **The replay's cost** is 5-10 s of CPU for a 5-minute act, plus about 1.5 s to boot a fresh page (Vite's start, once
  a process, not counted). That's half to two thirds of the 15 s estimated above for a Terror tier's run, which is one
  act. A difficulty run's act N also plays the acts before it: Act II with Act I before it took about 3 s in all, and a
  late act about 20-30 s where the estimate had 8. That makes item proof dearer for gear found deep in a difficulty run
  (the second line of the table, at worst three times), which the sample rates absorb; the placing runs (Terror tiers)
  and most of the random sample are single acts. So roughly 10-50 CPU-hours a day. A process peaks at 0.5-0.8 GB, Vite
  and its transforms included, so a 4 GB worker holds four or five replays at once.
- **An act a portal leads into** carries the inputs of the run's acts before it, a few KB a minute each, which its
  replay plays through and checks first (above, [replay.md](../reference/replay.md)).

**What replays don't decide:** whether a person was at the controls. The both-ways clock check and the statistics in
section 7 are for that.

## 7. Anti-cheat, layer by layer

**Four tiers, cheapest first.** Each one decides what the next, dearer one looks at, so the CPU goes where cheating is
likely, not spread thin.

| Tier | When | Cost | What it checks |
|---|---|---|---|
| 1. Rules | Every batch | almost none | The legit rules, gains per minute, the clock both ways, tick order, the state hash chain |
| 2. Statistics | Every run, on the server | milliseconds | How the run compares with every run of its class and tier: clear time, damage, kills a minute, and luck (rare drops against what Magic Find gives, over a hero's whole life); and how the inputs look (reaction times, how regular they are, hours played without a break) |
| 3. Act replays | Section 6's list, plus every act tier 2 flags | seconds each | The act played exactly as the game said |
| 4. Full replay | When an act replay fails, or tier 2 flags strongly | minutes to hours | Everything the hero has |

**Trust sets the sample.** A new account, or one with few proven acts, is sampled much more than one with hundreds of
proven acts and nothing flagged. Email accounts start lowest (section 2). Trust is earned slowly and lost at once.

**The answer never tells.**
- **Thresholds stay on the server.** The game's code is open to anyone who reads its JavaScript, so the shared rules
  (section 4) are public by nature. Tier 2's numbers are not shared code and never ship to the game.
- **Shadow hiding:** a hidden run still shows to its own player, and not to anyone else. A cheater can't tell which
  check caught them, so they can't tune their cheat against it.
- **Bans come in waves,** a week or so apart, never right after the run that tripped them, for the same reason.
- Every answer to the game is the same whether a check passed or failed, as the checkpoints' answer is today.

| Cheat | What stops it |
|---|---|
| Editing the save, gold or stash | There is no save on the device to edit (section 4) |
| Save-scumming, a Hardcore death | Deaths are written at once, and there is no older copy to reload |
| Holding back a Hardcore death and cutting the connection | The tail rule: the hero stays locked until her last seconds are sent and replayed (section 5) |
| Making items, gold or levels up | Gains capped per batch; the act behind every worn item replayed; a sample of the rest (section 6) |
| Speeding the game up | The clock check in every batch, and the replay's own time |
| Slow motion, to play perfectly | The clock check the other way, and the pause cap |
| Seeing drops ahead (running the simulation forward) | Each act's seed comes only as the act starts |
| God mode, damage or stat edits | The act replays: the hero takes the hits and deals the damage the rules give her |
| Two tabs, a reload mid-action | One object per account handles calls one at a time |
| Scripted accounts, flooding | Turnstile, rate limits, the cap on players online |
| Bots | Tier 2's input and session statistics, then shadow hiding and ban waves |

**Not worth it:** scrambling the game's code or checking it for changes. A browser game can't keep its code from the
player, and the checks above don't depend on it.

## 8. The boards

- **Same shape as today's:** Terror tiers, Softcore and Hardcore apart, each class's tab, a run's page with the hero's
  gear, skills and stats. The camp's book and the website read the new API.
- **Only online runs, only when proven.** A run shows "being checked" until its replay agrees.
- **Moderation:** hide and unhide a run, ban and unban an account, each with its reason in the log. A banned account's
  runs leave every board. All of it is reversible, as HOR-7005's hide is.
- **The wealth and statistics pages** come later, from the same data.

## 9. Cost

Estimates, on Cloudflare's prices as of this writing. About 60,000 players a day today (the VPS's access log, 4-5 Nov:
about 50,000 on the website, about 15,000 desktop apps). The owner's planning number: 70% play online, about 42,000 a
day, an hour each.

| A batch every | Requests a month | Workers, Durable Objects, D1, R2 |
|---|---|---|
| 15 s | ~300M | ~$150 |
| 30 s | ~150M | ~$75 |
| 60 s | ~75M | ~$40 |

- Plus replays: $0 on the VPS, or about $15-20 on Containers.
- **Plain requests, not WebSockets:** a Durable Object is billed for every second it's awake, and a WebSocket sending
  every few seconds never lets it sleep. That would cost thousands of dollars a month.
- **A cap on players online at once** (a queue past it) bounds the worst case. 5,000 at once keeps it near $100.
- The real hour a day is a guess. The first month's bill sets the batch interval and the cap.

## 10. The day online play opens

Online starts from zero, and offline heroes stay offline.

1. **Before:** online play runs on staging with test accounts. The replay agrees with the game on every class and
   every tier the harness plays. The owner approves the release.
2. **The release** carries PLAY ONLINE, and removes the leaderboard from offline play (SEND MY RUNS, the queue, the camp
   book's old boards).
3. **The same day:**
   - The old service's endpoints answer `410 gone` to older builds, which drop what they queued. The website's
     leaderboard page and the camp's book show the new boards, empty.
   - **If the owner decides the cut-off goes with it** (decision 6, not decided): `site.json` goes to
     `{ "hostedFiles": false }` and the server steps follow
     ([release.md, the cut-off](../release.md#the-hosted-files-switch)). From then on the website plays
     only from the player's own Diablo II or D2R files. A browser without them gets
     [the end page](../reference/own-files.md#the-end-page), which still lets a Softcore save be downloaded for the
     desktop app.
4. **A week later,** the old service stops on the VPS. Its last backup is kept for 30 days, then deleted (it holds player
   data). Its docs (`docs/reference/leaderboard.md`, `deploy/leaderboard.md`) and code go, and the code map follows.
5. **Players are told** in the changelog and on Discord (the owner posts): offline play is unchanged; online is new and
   starts from zero; offline heroes never move online; the old boards are retired; and, only if the cut-off goes with
   it, the website now needs your own Diablo II files.

**What carries over: Tyrael's wings and the golden glow** (the owner, 6 Nov). The first time a player signs in, the
game reads the saves on that device, Softcore's and Hardcore's, and the account is granted what they earned:

- **Tyrael's wings** (`Save.light`, all ten Worldstone Shards, [saves.md](../reference/saves.md)): granted to the
  account, Softcore or Hardcore as the save that earned them, for every online hero of that mode to wear.
- **The golden glow** (a restart from level 99, per class, `glow.ts`): granted to that class's online heroes in that
  mode.
- **Only from a clean save:** one the game hasn't marked edited (its seal and the rule checks, `lightProblem` for the
  wings).
- **Once each way:** an account claims once, and a save is claimed by one account only. The server keeps the save's
  identity (`Save.born` and its hero ids), so a save's code passed around grants one account, not everyone's.
- Both are looks only: they change no number in the game, so this is the one place the server takes the client's word.
- The desktop app reads its own save the same way. After the cut-off, a website player without their own files can
  download the save from the end page, import it in the desktop app, and claim from there.

## 11. Phases

0. **The owner's two big calls first:** D2's tables on our server, and Blizzard exposure (decisions 1 and 2). A no
   to the first leaves online heroes without proof by replay, which changes phases 2 and 6 and what the boards can
   promise. Phase 1 is worth doing either way: co-op needs it too.
1. (HOR-7085) **Determinism on main.** Bring `coop/next`'s work up to date (HOR-1649, 1650, 1655, 1656), with the
   device-independence test passing. This is the biggest phase.
2. (HOR-7086) **Input logs and the replay.** The game records each run's inputs, and the harness replays a log to the same state
   hash, for every class.
3. (HOR-7087) **The server's skeleton.** Wrangler, the Worker, Google, Discord and email-code sign-in, one Durable Object per account,
   Turnstile, staging, and the smoke test.
4. (HOR-7088) **Online heroes.** The account object owns the save, every camp action goes through it, and the game's ONLINE tab
   uses it.
5. (HOR-7089) **Online runs.** Run tickets, batches, the immediate events, the disconnect rule, the legit rules and the clock
   check on the server.
6. (HOR-7090) **The replay service.** The queue, the replays on the VPS (Containers as overflow), item proof, the random sample.
7. (HOR-7091) **The new boards.** The API, the camp's book, the website, and moderation.
8. (HOR-7092) **The day online play opens** (section 10).

Phases 1-2 and 3 can run side by side. Phase 4 needs 3. Phase 5 needs 1, 2 and 4. Phase 6 needs 5.

**The critical path is determinism (phases 1-2), not Cloudflare.** Accounts and online heroes (phases 3-4) could be
ready well before replays are. Decision 5 asks whether they open early.

## 12. Later: the whole website on Cloudflare

The owner (6 Nov): having everything on Cloudflare is a big win, and the website could move too. The site is static,
so it fits Workers' static assets, which serve requests for free. This waits for the cut-off: until then the site
serves D2's hosted files, which shouldn't move onto a second provider's storage.

| On the VPS today | On Cloudflare |
|---|---|
| The site (landing, `/play/`, the wiki, the leaderboards page, `/next/`'s preview) behind Caddy | Workers static assets |
| The desktop installers (`.exe`, `.dmg`, Linux) | R2, since an installer is past a static asset's size limit |
| The report service, `POST /api/report` | A Worker route |
| Co-op's signaling (HOR-1654) | A Worker or a Durable Object |
| `deploy/stats.sh` reading Caddy's log | Cloudflare's own analytics |
| `deploy.sh`, `rollback.sh`, the smoke gate | Wrangler deploys and its version rollback; the release docs rewritten |
| The leaderboard service | Retired the day online opens |
| Replays (section 6) | Containers, if the VPS goes |

With all of it moved, the VPS can be switched off. **Not on the day online opens:** that day already carries the
release and the old boards' end. It's a phase of its own afterwards, with its own release-doc rewrite.

## Decisions for the owner

1. **D2's tables on our server.** Replays need the simulation's data: about 1 MB of D2's tables and animation timings
   (the co-op design's data audit). Checking item rolls on the server needs itemstats. The current service already
   reads the hosted `d2/itemstats.json` on the VPS, which works only while the hosted files are on.
   [HOR-497](../reference/own-files.md#the-hosted-files-switch) plans to cut them off, and the co-op design turned down
   a server simulation for exactly this reason. Online play needs the opposite call: a "sim pack" of D2's numbers kept
   on our server (never in the repo), against the own-files promise. **Without it, there is no proof by replay.**
2. **Blizzard exposure.** Accounts, heroes kept on our server and public boards are nearer the "Battle.net emulation"
   the FAQ forbids than anything the project has done. No Blizzard client, protocol or marks are used. It's still the
   owner's call ([working.md](../working.md)).
3. **Where replays run:** the VPS first (free, about 1.4 GB per replay at once), Containers as overflow, as proposed.
4. **The pause cap in a ranked run,** and how many players online at once before the queue.
5. **Open online heroes before the boards?** (a) Everything opens on one day, once replays work (as planned). (b)
   PLAY ONLINE opens as soon as phases 3-5 are done, with no boards yet. The old boards stay up until the new ones
   open with replays, and online heroes rank from that day with their history replayed. (b) gets players onto the
   clean slate weeks earlier and spreads the risk over two days. Recommended: (b).
6. **The hosted files: off in the same release, or later?** The owner (6 Nov) first put the cut-off on the day online
   opens, then (7 Nov) took that back as not decided yet. Keeping them on keeps players without Diablo II
   on the website, and lets the server read D2's tables from them (decision 1). Switching them off closes the
   project's largest gap with Blizzard's terms (HOR-1315) and lets the website move to Cloudflare (section 12).

Decided since: the names PLAY OFFLINE and PLAY ONLINE; Tyrael's wings and the golden glow carried over once (sections 1
and 10). **Decision 1, yes (the owner, 7 Nov):** the server keeps a sim pack of D2's tables (never in the repo) and
replays runs with it; phase 6 (HOR-7090) starts.

**The boards (the owner, 8 Nov, HOR-7091):**
- **Ban waves stay manual:** they go out only when the owner's tool runs them, after a look at what's due. They become
  automatic (`BAN_WAVES = "auto"`) after a first month online with no wrongful refusals.
- **Hardcore's ladder lists every online hero,** as today's does, not only those who cleared a tier.
- **Statistics stay totals-only** until after the day online opens. The breakdowns come once there are runs to fill them.

**Decisions 2-6 and the sign-in apps (the owner, 8 Nov, on the recommendations made after phases 6 and 7 worked on
staging):**
- **2, Blizzard exposure: go,** with guardrails. Online stays free with nothing to buy, no Blizzard words or marks
  anywhere players see them, the sim pack stays private, and online can be shut from the server without a release.
- **3, where replays run on live: the VPS first, Cloudflare Containers as overflow.** Replays on Containers alone
  measured $50-210 a month on top of about $75 for the server, too near the $400 the owner called too much. A replay
  now peaks at 0.7 GB (the estimate was 1.4 GB).
- **4, the caps:** 10 minutes of pauses in all per ranked run (as built), and 5,000 players online at once with a queue
  past it (about $100 a month at worst). Both are server settings.
- **5, open online before the boards: no, everything opens on one day.** The reason for (b) was replays being the
  slow part; they and the boards both work on staging since 8 Nov.
- **6, the hosted files: not on the day online opens.** Their cut-off gets a date of its own later. Online doesn't need
  them: the server keeps its own sim pack.
- **Google and Discord sign-in** are set up before opening day (the owner's apps, then the routes in phase 8).

**From the online screens' design (the owner, 8 Nov, `docs/design/2026-11-08-online-screens.md` on `online/next`):**
three earlier calls change. The pause cap no longer counts the level-up cards (section 5). A Hardcore hero whose tail
never comes can be laid to rest after 24 hours locked, as a death, instead of staying locked for good (section 5's tail
rule). Charsi's Forge works online before opening day. Also: an open run finishes on its own build across a release,
and names are unique.
