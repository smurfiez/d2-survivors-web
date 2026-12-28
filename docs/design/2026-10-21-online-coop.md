# Online co-op for 2-4 friends

2026-10-21, on batch/next `9b5217f`. HOR-1623. A design, no code.

**Approved by the user on 21 Oct, as written, with the recommendation on each of the decisions:** go ahead as a
beta behind a flag, Cloudflare's TURN, direct connections with RELAY ONLY, and no free-text chat at first. The tickets are HOR-1647 to HOR-1668 ("Co-op N/19", in [Tickets](#tickets)).

The user (21 Oct): "my community wants real mp". That's online play, not local co-op: two to four friends who join by an
invite code, each on their own machine and from their own Diablo II files, in the desktop app or on the website alike.
D2 is a co-op game, and its `/players` rules are already in the engine (`difficulty.ts:360-400`).

Facts about the code are `file:line` on `9b5217f`. Four read-only audits fed it: the simulation's determinism, the
desktop app's and website's security, what Blizzard data the simulation needs, and how far the code is from several
heroes. Facts about other games are sourced where they're used. Nothing here is legal advice.

## In short

**The architecture, in five lines:**

1. **Deterministic lockstep.** Every player's machine runs the same simulation from the same seed and the same inputs.
   Only inputs cross the wire.
2. **The room's creator hosts.** Each tick, the host stamps everyone's inputs into a turn and sends it to all. The
   simulation steps at a fixed 30 ticks a second, with 2-3 ticks of input delay between friends in one country.
3. **Each act's start is a sync point.** The party's heroes as records, plus the act's seed, hashed by every player.
   Joining, rejoining after a reload and recovering from a desync all happen there.
4. **WebRTC data channels between the players.** A small signaling endpoint on our VPS (plain HTTPS, no dependency)
   introduces them, and a TURN relay carries the inputs only for those who can't connect directly.
5. **A checksum of the simulation every second.** A player whose simulation parts from the host's leaves the act and
   comes back at the next one.

**Who hosts: a player, not the VPS.** The simulation reads D2's tables and animation data from the player's own
extraction. A simulation on our server would hold Blizzard's data there, which HOR-497's own-files rule forbids. It would
also run every room twice (clients must still simulate to draw), cost the VPS up to a core and a gigabyte or more of
memory per room, and send every input through one region: from Korea to a European VPS is about 250-300 ms. The VPS only
introduces the players and, as a fallback, relays their inputs.

**The security model, in five lines:**

1. **Only inputs and preset message IDs cross the wire,** in a versioned binary format with fixed sizes and bounds,
   checked before use. Nothing a peer sends is run, put in the page as HTML, fetched, or written to disk.
2. **Each player's Diablo II files and save stay on their machine.** The hero records players trade at an act's start
   are rebuilt field by field by the save import's own readers (`items.ts:3500`, `resume.ts`).
3. **Loot ownership and the gold split are decided inside the shared simulation.** A modded client can't take, copy or
   skew them in anyone else's game. A client whose simulation differs fails the checksum and is dropped.
4. **The signaling server holds rooms in memory only.** No accounts, no logged addresses, 50-bit codes, rate limits,
   size caps and timeouts, on the report service's hardening (`server/report.ts`, `deploy/d2s-report.service`).
5. **The desktop app and the site get the guards co-op needs:** a permission handler, a link allowlist, a CSP and
   WebRTC's IP policy for the app, and a CSP for the game page on the site (section 6).

**The biggest work isn't the network, it's the simulation.** Today it:

- steps at the screen's frame rate (`config.ts:44-48`);
- draws 212 random numbers from the browser's own `Math.random` (26 files);
- sizes its spawn ring by the device's screen (`Game.ts:2012-2019`);
- spawns by the device's memory budget (`monsterBank.ts:83, 97`);
- waits for art to load before it spawns, and times blows by the loaded animation (`stage.ts:603`,
  `enemies.ts:1112-1116`);
- assumes one hero in about 450 places (`world.player`, `types.ts:720`).

Phases 1 and 2 fix that. Solo gains from it too: one fixed step on every screen, a harness that can compare one screen
with another, and runs that can be replayed from their inputs.

## What the user decided, and the direction kept

**Decided by the user (21 Oct), designed around, not reopened:**

- **Loot is each player's own.** Each player gets their own drops. Player A sees B's loot but can't pick it up. An item a
  player drops from their own inventory goes on the ground for anyone, so B can take what A drops: that's trading, as
  in D2.
- **Gold on the ground is shared and split.** Whoever picks it up, the party splits it equally, computed in the shared
  simulation.
- **Chests are each player's own,** act bosses' included: each player opens their own.

**The direction, kept:**

- Online co-op only, 2-4 friends by invite code. No public lobbies, matchmaking or PvP.
- Deterministic lockstep over WebRTC, with a small signaling server on our VPS and TURN only as a fallback.
- Each player plays from their own D2 files, desktop app and website alike.

I argue against none of it. Two refinements, both from the evidence below:

- **The host stamps the turns (a star), rather than every peer waiting on every other's inputs (a full mesh).** That's
  so a slow or vanished player can't stall the room, and everyone agrees on which inputs a tick had (section 2.3).
- **"Resync from the authoritative side" happens at the next act's start,** not mid-act, until the simulation can be
  serialized whole. The act's start is a clean break already: the floor is swept, the monsters are new, and the run is
  saved there (`Game.ts:2359-2427`, `resume.ts:82-96`).

## 1. The determinism audit

Lockstep only works if the same inputs give the same game on every machine, to the bit. Today the simulation reads the
frame rate, the screen, the device's memory and the time files take to load. This section lists each, and how it becomes
device-independent: **the simulation decides, the renderer follows.**

### 1.1 How a frame steps today

- **The ticker.** Pixi calls `tick(deltaMS / 1000)` once per display frame (`Game.ts:752-761`).
- **The steps.** `tick` sets `world.view` from the screen (`layout()`, `Game.ts:2012-2019`), splits the frame into steps
  (`frameSteps`, `config.ts:44-48`: one step of the frame's own length at 20 fps or more, else equal steps of at most
  `MAX_DT` = 1/20 s), then runs `update(dt)` while the state is `playing` (`Game.ts:1995`) and draws (`Game.ts:2001`).
- **So the step is variable.** It is 1/60 s on a 60 Hz screen, 1/144 on a 144 Hz one and 1/33 on a struggling machine.
  Every timer counts down by `dt` (`stage.ts:351` and the rest), so two frame rates play two different runs even with
  the same random numbers.
- **The sim and the drawing are mixed.** The simulation writes Pixi objects itself (`enemies.ts:1170`, `spawnEnemy`),
  holds while art loads (`Game.ts:2088-2098`) and runs local screens (level-up offers, banners).

### 1.2 The random numbers

- **There is no simulation RNG.** `src/game` calls `Math.random` 212 times in 26 files (enemies.ts 42, assassin.ts 18,
  stage.ts 17, items.ts 17...). On the live site that's the browser's own, unseeded. Only the harness seeds it, with
  mulberry32 (`tools/harness/seed.ts:311-322`).
- **Cosmetic randomness is split off,** but only partly. `cosmeticRandom` (`cosmeticRandom.ts:5-8`) has 11 callers, for
  sound and light. Some cosmetic draws still take from the simulation's stream: `enemies.ts:646` (an animation's phase),
  `:1136` (an attack's shout), `monsterAuras.ts:200` (an overlay's phase). They're harmless only while every peer takes
  the same branch.
- **Item ids hold the wall clock:** `Math.random()` and `Date.now()` (`items.ts:5041-5043`).

### 1.3 Findings

Each row is something one peer's simulation can do differently from another's, and its fix.

**Time and steps**

| Where | What it reads | What it changes | Fix |
|---|---|---|---|
| `config.ts:44-48`, `Game.ts:1990-1995` | the frame rate; `?speed` | every step's `dt`, so every timer and every move | A fixed tick of 1/30 s and an accumulator; the drawing interpolates between the last two ticks (2.1) |
| `stage.ts:181-193` (`:187`, `:445`), `Game.ts:2088-2098` | art loaded (`bank.settled`), `performance.now` (`START_HOLD_LIMIT`, 30 s) | when the act's clock starts | A party barrier at the loading screen ("everyone loaded"); the simulation itself never waits |
| `Game.ts:2407`, `:2544-2553` | `setTimeout` polls, `TRAVEL_LOAD_LIMIT` | when the next act resumes; each poll runs `Director.ready` and `requestAssets` | Resume on an agreed tick; no simulation work in polls |
| `Game.ts:1995`, `:741-744`, `:2826`, `:3801`, `:3539-3557`, `:4329-4340` | local screens: skill tree, level-up, character, smith; a hidden page; a lost display | whether the world steps at all | In a party only the party's own pause holds the simulation (2.10) |
| `items.ts:5041-5043` | `Date.now`, `Math.random` | item ids differ between peers | Run ids from a counter in the simulation (3.8) |

**Art and loading**

| Where | What it reads | What it changes | Fix |
|---|---|---|---|
| `stage.ts:603, 615, 733, 755`; `shrines.ts:171, 213, 410`; `enemies.ts:1334, 1373, 2486` | a look's art loaded (`bank.anims`) | which kinds, packs, minions, shrines and raises appear | The Director decides from data alone; the renderer draws a stand-in until the art is in |
| `stage.ts:75, 380, 386` | art arriving | when the act boss and events arrive | Fixed times |
| `enemies.ts:525-532, 764, 1078-1083, 1112-1116, 1161, 1209, 1973`; `art.ts:123-127` | the monster's loaded animation, a stand-in's or none | when a blow or missile lands (animdata's event frame, or 60% of the animation); with no animation it fires at once | Timings from a catalog of every look's animdata, loaded whole as the game starts, never from the loaded art |
| `stage.ts:512-516` → `enemies.ts:714-739` (`dress`) | art arriving mid-fight | resets a monster's mode and attack | The renderer swaps the look; the monster's state is untouched |
| `monsterBank.ts:597-608` | the memory budget, textures shown | `keepOnly` deletes modes from the same `anims` object live monsters time their blows by | As above: timings never come from the bank |
| `monsterBank.ts:689-693`, `sprites.ts:210` | `performance.now`, network stalls | when a failed look retries, so which kinds spawn | As above: spawning never waits on art |
| `Game.ts:2140-2142, 2159, 2183, 2575`; `classes/art.ts:190-200, 234`; `combat.ts:645-647, 692` | the hero's own sheets: BL, GH, kick; skill art loaded | block and hit-recovery lengths (no GH, no flinch), kick timing; a skill waits for its art | Per-class timings from the gear catalog; a skill fires with or without its art |
| `barbarian.ts:1416-1417`, `sorceress.ts:1592-1594`, `assassin.ts:1198`, `necromancer.ts:1476`, `amazon.ts:1641`, `minions.ts:428-430`, `effects.ts:460` | summon and missile frame counts | how long Grim Ward, Hydras, traps, revives and Valkyries last; summons' attack speed; corpses | From the catalog, as above |
| `classes/art.ts:254-263`; `effects.ts:263, 309-311, 378-381, 388, 524`; `sorceress.ts:959, 1058-1060` | missile art present | branches that draw extra random numbers (a zone's flicker, a bolt's jitter), shifting the stream for everything after | Cosmetic draws go to `cosmeticRandom`; art branches live in the renderer |
| `scenery.ts:320, 549, 555, 623-627, 646-662, 917` | an act's scenery art loaded | obstacles, barrels (loot) and shrines exist only once their art is in | The layout from preset data, whatever has loaded |
| `Game.ts:2474-2479` | the ground's and scenery's `isReady` | when the area's border starts, so which area's monsters come | The border on the act's clock |

**The device**

| Where | What it reads | What it changes | Fix |
|---|---|---|---|
| `monsterBank.ts:450-465`, `necromancer.ts:1762`, `paladin.ts:1161, 1240` | the view and the bank's wants | off-screen monsters of dropped looks are killed or set `retiring` (changing AI, collisions, Conversion); Revive and Conversion targets | A simulation rule by age or area; the bank follows |
| `Game.ts:2012-2019` → `enemies.ts:750-751`, `stage.ts:698, 777, 916` | the screen's size and orientation, as `world.view` | the spawn ring's radius: about 612 at 1280×720, 776 at 3440×1440 | One fixed simulation view, D2's 800×600 (300 units to the nearest edge, as `layout()` already aims for) |
| `enemies.ts:783-797`, `field.ts:20-24`, `enemies.ts:2097`, `stage.ts:799`; `scenery.ts:677-682, 1018-1035, 1104-1136`; `shrines.ts:181, 208`; `Game.ts:2486, 2509-2511`; `actPortal.ts:61-70, 89-103`; `barbarian.ts:1119` | the view, as above | monsters left behind, imps' blinks, the horde's demand, which obstacles and barrels exist, shrine distances, the area's border, the portal's and smith's spot | The same fixed view |
| `Game.ts:2034-2081`, `pickups.ts:552-566`, `shrines.ts:142` | pointer pixels through the layer's position and scale; label sizes | the walk target; which item or shrine a click took | Resolved on the player's machine and sent as intents: a direction, a world point, or an entity's run id (2.2) |
| `input.ts:160-177`, `padControl.ts:223-229` | keys, the mouse and the pad, sampled each frame | the hero's direction | Sampled into tick-stamped inputs |
| `autoStats.ts:10-14` → `Game.ts:858, 2221, 2823, 2906` | AUTO STATS in localStorage | where banked points go | Each player's own setting, sent with the hero's record |
| `config.ts:60-146` (`DEBUG`) | URL switches: speed, god, t, power, mf... | simulation rules | Off in a party, or the host's values sent in the lobby for a dev room |
| `frameGuard.ts:25-32` | a throw (often the device or Pixi) | the rest of that system is skipped, on one peer only | A throw in the simulation is a desync by definition; keeping Pixi out of the simulation keeps device throws out |
| about 166 `Math.hypot`, 81 `sin`, 69 `cos`, 40 `atan2`, 23 `pow` calls | each engine's own math, which can differ by an ulp, as Node's and Chrome's V8 did (HOR-1167); Safari's and Firefox's engines are untested | everything, over time | seed.ts's fdlibm port (`seed.ts:14-287`) becomes the simulation's math, and a lint keeps `Math.sin` and the rest out of simulation code |
| `d2url.ts:21-24`; `catalog.ts:69-131, 225, 272` | each player's own extraction; optional fields an older extraction lacks | the catalog, animdata and missile data | The lobby compares a hash of the simulation's data (2.14) |

**Checked and safe:**

- `cull.ts` only sets `renderable`, and nothing in a run reads it.
- `AdaptiveScale` only changes the resolution.
- Lazy item art (HOR-1303) keeps the sheet's shape (`itemArt.ts:160-168, 345-348`), and items land by
  `framesPerDirection` (`pickups.ts:637-641`).
- The language only changes text; label sizes matter only to click tests, which become intents.
- Sorts are stable in every engine since ES2019, and none uses a random comparator.
- World timers run on world time (`effects.ts:494-506`), and `keepFinite` (`finite.ts:23-63`) is deterministic.

### 1.4 What the harness already proves, and what it doesn't

- **What it does:**
  - `seed.ts` puts mulberry32 in place of `Math.random` from the run's reset (`seed.ts:311-322`), stops the ticker
    (`:324`), and with `--pin-math` swaps sin, cos, atan, atan2, exp, log, pow and hypot for fdlibm (HOR-1167).
  - `driver.ts` steps `update(1/60)` itself (`driver.ts:1330-1337`) and waits for every load before stepping
    (`loading()`, `:828-845`).
  - `env.ts` gives Node a virtual clock, files from disk and PNG sizes without pixels.
  - `parity.ts` plays seeded, pinned cells in Chrome and Node, which must write the same records to the bit (HOR-515:
    26 cells over every flag the matrix has, `docs/perf/2026-10-17-headless-matrix.md`).
- **What that proves:** Chrome's V8 and Node's V8 agree, and nothing in play reads drawn pixels or a DOM size, as long
  as loads are awaited and the step is 1/60.
- **What it doesn't:**
  - It compares records (the end, per-minute tallies, picks, gear), not a hash of the state each second. A per-frame
    digest exists only in trace mode (`seed.ts:333-347`).
  - The step is always 1/60, so the frame-rate dependence never shows.
  - `loading()` hides every row about art timing.
  - Only V8 plays. Safari's and Firefox's engines never do.
  - Steering is put straight into `input.moveVector`, so the mouse path isn't covered. There's one hero.

### 1.5 The test that proves it

A new check in Node, beside the parity check, on `headless/boot.ts`'s `boot({ width, height, query })`:

- **Two runs of one seed and one recorded input log** (tick → direction, world point, run id, card pick):
  1. a desktop at 1280×720;
  2. an ultrawide at 3440×1440.
- **Art timing:** env.ts's `fetch` gets a latency injector (a random virtual delay per file, a different seed per run),
  and the driver's `loading()` wait is dropped. Art arriving at any time must change nothing.
- **Frame rate:** `tick()` is fed frames of 7, 16 and 33 ms. Only the number of frames drawn may change.
- **Pass:** the same checksum at every second of simulation time in all of them. On a difference it prints the
  per-section hashes and dumps the state at the first second that parts.
- **Then the browsers:** the parity check compares these checksums too, and the two-tab prototype (phase 3) compares
  Chrome with Safari and Firefox.

**What the checksum covers:** an FNV-1a over the float64 bits of the state, in array order, a hash per section so a
difference names its system:

- the tick and `world.time`; the simulation RNG's state and its count of draws;
- each hero: position, facing, life, mana, experience, level, gold, action, afflictions, buffs, skill levels and
  cooldowns;
- each monster: kind, rank, mods, position, life, mode, frame, mode time, AI time, cooldowns, dead, retiring, its
  leader;
- missiles, rings, zones, hostile missiles, and timers;
- pickups: kind, position, value, owner, run id, and the item's roll;
- corpses, kills and events; the Director's scalars (next batch, timers, packs due, kill pace, the boss);
- the terrain (the area, the border's time and radius), the scenery's obstacles, barrels and shrines; each build.

It leaves out sprites, textures, the bank, labels and sound.

## 2. The netcode

### 2.1 The tick

- **The simulation steps at a fixed 30 ticks a second (1/30 s), solo and in a party alike.** The drawing runs at the
  screen's rate and interpolates positions between the last two ticks.
- **Why 30:**
  - It's within the game's `MAX_DT` of 1/20 s, so every system already copes with steps that long.
  - It halves the simulation's work against today's 60 Hz screens, with all four heroes to simulate.
  - 2-3 ticks of input delay is 67-100 ms, the window the direction asked for.
  - D2 itself keeps 25 game frames a second (`config.ts:35-37`); 30 is close and gives a finer input delay.
- **One tick for solo too.** One code path, and the balance harness measures what players play. The cost is balance
  measured again at the new tick (the pacing check and the paired gate), and interpolation in the renderer.

### 2.2 Inputs

The simulation never reads a key, a pointer or the screen. Each player's machine turns what they do into **intents**,
stamped with the tick they apply to:

| Intent | Bytes | When |
|---|---|---|
| Direction: `i8 x, i8 y` (−127..127; a pad's tilt keeps its magnitude, `padControl.ts:298`) | 2 | every tick |
| Flags: walk-to, away, has checksum, has commands | 1 | every tick |
| Walk to a world point: `i32 x, i32 y`, in quarter units (a click, a tap) | 8 | when set |
| Checksum: `u32` hash and the `u32` tick it covers | 8 | once a second |
| Commands: `u8` count (at most 4), each `u16 seq, u8 op` and up to 8 bytes of fixed arguments | 3-11 each | rarely |

**The commands:**

- pick a card (1-3), reroll, skip, banish;
- spend a stat point (attribute, count);
- drink a belt slot;
- pick up, drop or move an item (run id, grid place);
- equip or unequip an item (run id, slot);
- interact with an entity (run id): a chest, a shrine, the portal, the smith;
- buy, sell or gamble at the smith;
- a quick message (`u8` id), or a ping (a world point and a `u8` kind);
- pause or resume the party;
- away and back.

The pointer is turned into a world point or an entity's run id on the player's machine, from their own camera. So a click
means the same on every machine whatever its screen.

**Size:** a typical tick is 3 bytes; with the checksum and a command, up to about 25. A packet carries the last 4 ticks
not yet confirmed (redundancy against loss), at most 256 bytes.

### 2.3 Turns: the host stamps them

- **The room's creator is the host,** slot 0. Each player sends their intents for tick `t + D` to the host. The host
  gathers every player's intents for tick `t` into a **turn** and sends it to all. Everyone steps tick `t` from the turn,
  the host included.
- **A late player doesn't stall the room.** If a player's intents for `t` haven't come when the host must send `t`
  (it waits at most one tick past its own clock), the host repeats that player's last direction with no commands.
  - The late intents are dropped. Commands stay unconfirmed, so the player's machine sends them again, until a turn
    carries their sequence number.
  - A player silent for half a second stands still. Silent for 3 s, the others see "X is lagging". Silent for 10 s, X
    is dropped (2.7).
- **Why a star, not a mesh.** In a mesh every peer waits for every other's inputs, and peers must agree on what to do
  when one is missing. Here the host decides once, and everyone applies the same turn. It's one hop more for the guests,
  but with the input delay set from the measured round trip, nobody feels the hop as a stall.
- **The data channels.** Two per pair, opened negotiated with fixed ids (so a peer can't open others):
  - `turns`: unreliable and unordered (`maxRetransmits: 0`), with the redundancy above;
  - `control`: reliable and ordered, for hellos, hero records, act starts, quick messages, kicks and goodbyes.
- **Four players:** the channels form a full mesh (six pairs), but the turns still go through the host. The mesh is there
  so the host can move (2.9).

### 2.4 Input delay

- **The host sets D at the run's start** from the round trips it measured in the lobby: D = the slowest guest's round
  trip plus twice its jitter, in ticks, plus one. It's never under 2 (67 ms).
  - Friends in one country: 2-3 ticks.
  - Across a continent: 3-5 ticks.
  - Korea to Europe: about 9-10 ticks (300 ms). It's playable for a game whose skills cast themselves, but walking
    feels heavy.
- **D rises mid-run** when turns arrive late, announced in a turn ("from tick T, D = 5"). It falls only at an act's
  start.
- **Only walking feels the delay.** Skills cast themselves (`skills.ts` `updateSkills`), and nothing in the game is
  aimed by hand.
- **No prediction.** The local hero is drawn where the simulation has her; drawing her ahead and correcting would show
  rubber banding, which HOR-286 removed. Rollback (re-simulating from a saved state when inputs arrive) would need the
  whole world saved every tick, with 450 monsters on screen, and isn't worth it for walking.

### 2.5 Checksums, desyncs and resync

- **Every second** each player hashes the state (1.5) at its 30th tick and sends it with that tick's intents. The host
  compares it with its own.
- **A difference is a desync.**
  - With three or four players, the one who differs from the others is out of step.
  - With two, the host's simulation is taken as the right one: there's no way to tell.
- **The player out of step leaves the act** (a `leave` in the next turn, so every simulation removes their hero on the
  same tick). Their screen says "Out of step with the party: you'll rejoin at the next act". They rejoin at the next
  act's start (2.6), like a player arriving in town in D2.
- **Two desyncs by one player in a run, and the host's machine drops them from the room** (a modded client, section
  6.9).
- **For finding the bug:** each machine keeps the last 10 s of per-section hashes. A dev build (`?coopdebug`) names the
  first system that parted, and REPORT carries it.
- **A full resync mid-act comes later** (phase 6, optional): the host sends the whole simulation's state, serialized
  (an estimated 30-80 KB compressed). It needs every simulation module's state as plain data, which the work of
  phases 1-2 heads towards but doesn't finish.

### 2.6 The act's start, the sync point

The act's start is already where the run is saved (`runSave.ts`, `actBegan`), where the floor's gear is left behind and
its gems, gold and chests carried (`pickups.ts:619-634`), and where every monster is new. In a party it becomes the
point where everything can join.

- **The act-start record**, built by the host's simulation and sent on `control`:
  - the room's seed, the run's kind (difficulty, act, Terror tier and affixes, the farm), the field policy, D;
  - the act's seed: a hash of the room's seed, the act and how many times it began;
  - for each hero: slot, name, class, the run's build as `SavedRun` holds it (`resume.ts:82-96`: counters, build, pick
    history), worn gear, inventory and belt as item records with run ids, Resurrects, rerolls, skips and banishes left,
    the chests carried in, AUTO STATS on or off.
- **Every player rebuilds the act from the record,** as CONTINUE does (`resume.ts:341` `restoreRun`, which replays the
  picks, then the gear), hashes the result, and reports "ready" with the hash from the loading screen.
- **The host starts tick 0 when every hash matches.** That barrier is also the loading wait: the act's first monsters'
  art, which today holds the simulation (`Game.ts:2088-2098`), is waited for here, outside it.
- **Size:** one hero's record is about 5-30 KB as JSON, mostly the pick history; four are well under the 256 KB cap,
  sent in 16 KB pieces.

### 2.7 A dropped player

- **Silent for 10 s, or their connection closes:** the host drops them in a turn at tick T. Every simulation removes their
  hero at T.
- **What they leave behind:**
  - Their own floor loot stays theirs, drawn dimmed, and goes with the act.
  - The gold split counts only the heroes present at each pickup.
- **What they keep:** what their own machine already wrote: the items they picked up (written at once, as solo writes
  them, `Game.ts:3769-3780`), their share of gold (banked as the run leaves, `runSave.ts:209-257`), and the act's start
  as a solo saved run (CONTINUE plays it alone later).
- **They can rejoin** at the next act's start, with the room's code (2.12).

### 2.8 A late join

- **Between acts only.** A player who joins mid-act waits on a loading screen ("Joining the party at Act III, about
  2:40") until the host's next act-start record includes their hero.
- **Not inside** a Terror tier's one act or the Moo Moo Farm. They join at the next start.
- **D2 lets a player join a game at any time;** they arrive in town. The act's start is our town: the place where a
  hero can be added without anyone's simulation having to carry her history.

### 2.9 The host leaving

- **First (phases 3-4):** the host leaving ends the room. Each player keeps what they've written, and the act's start as
  a solo saved run, as Save and Exit keeps it.
- **Then (phase 5): migration.** Every machine holds the same state up to the last confirmed turn, so any can take over:
  1. The next slot becomes host.
  2. Players report the last turn they hold. Whoever holds turns the others lack sends them on (each keeps the last few
     seconds).
  3. The new host goes on stamping. The room holds for about a second.
- **Any machine can host.** The host's own work is a few hundred bytes a tick; the simulation's cost is the same
  on every machine.

### 2.10 Pause

- **D2 doesn't pause in a multiplayer game,** and nor do the screens here in a party. The Esc menu, the character
  screen, the skill tree and the smith's window open over a running game. Their hero stands still, unless the player
  walks, and casts as always.
- **PAUSE PARTY,** in the Esc menu, holds everyone. Any player can lift it, and the host can turn off others' pauses.
  It's a turn's event, so every simulation holds on the same tick.
- **A hidden tab** keeps the simulation going: it steps on each turn's arrival from the data channel's events, which
  browsers don't throttle the way they throttle frames and timers (to confirm in phase 3, per browser). It draws
  nothing. The player's hero stands still
  (the host's fill). The desktop app keeps its window's timers running while minimized in a party (today it throttles
  them, `desktop/main.ts:192-198`).
- **iOS may suspend a hidden tab** and its connection. Then the player rejoins at the next act (2.12).

### 2.11 The camp is the lobby

- **The waypoint's panel gains a PARTY row:**
  - CREATE PARTY shows the code (`K7QM3-XRAPZ`), with COPY.
  - JOIN PARTY takes one.
  - Below it: the party's names, classes, levels, ping and a ready mark each.
- **Each player picks their own hero** in their own camp. The host picks the start, from the rows open to everyone (a
  row some member can't start is greyed, with who and why). START, the waypoint, begins the run once everyone is ready.
- **The camp itself stays each player's own** at first: no walking together, no trading there. A shared camp is a later
  nicety.
- **Not the main menu.** D2's main menu has Battle.net and Other Multiplayer, but naming either invites the Battle.net
  question (section 7), and the camp is where every run starts already.
- The panel is a new screen, so the user sees a build of it before it ships (`docs/working.md`).

### 2.12 Reconnect after a reload

- **The tab keeps the room's code, its member token and its slot in `sessionStorage`.** That survives a reload or a
  crash's reload (`desktop/pageGone.ts`), and isn't shared with other tabs.
- **On boot with a live entry, the game rejoins:** signaling again, new channels, then the next act's start. Meanwhile
  it waits on a loading screen with the act's clock. With no state, it can't watch.
- **The one-tab Web Lock** (`oneTab.ts`) is unchanged: the reloaded tab takes it again.

### 2.13 Two tabs on one machine (the prototype)

- **Two tabs share one save and one Web Lock.** The prototype gives the second tab its own storage prefix, as the
  /next/ preview does (`previewStorage.ts`, `?coopslot=2`), and skips the lock for that prefix.
- **Two windows side by side,** so neither tab is hidden.

### 2.14 Versions and data

- **The hello on `control`:** the protocol's version, the build number, and a hash of the simulation's data.
  - The data hash covers the catalog's simulation fields, itemstats, the animation timings, scenery's blocks and
    shrines, and the camp's grid: about 1 MB of the player's extraction. It's computed once after extraction, and
    stored beside the stamp (`desktop/parts.ts`, `tools/web/storage.ts`).
  - No such hash exists today (`d2url.ts:21-30`).
- **A difference refuses the join, with the reason:**
  - "Your friend plays build 20261022.1. Update to join." In the desktop app, it offers RESTART TO UPDATE.
  - "Your game files differ from the host's: extract them again." An old extraction lacks optional fields
    (`catalog.ts:69-131`); a modded install can carry other numbers.
- **The web and the desktop app ship together** (`docs/release.md`), so after both update the build numbers match.
- **Classic 1.14 and D2R extract the same tables** (`tools/casc/tables.ts:229-250`; `tools/d2r-parity.ts:12-15` allows
  only audio and two DC6s to differ), so a D2R player and a classic one can share a room. The data hash proves it per
  room.

## 3. The game in a party

Each call is decided D2 first, the genre second, in three lines: D2's rule, the genre's need, the choice. They're
mine to make (`docs/working.md`), listed for the user to veto. The genre's facts are Vampire Survivors' online co-op
([the VS wiki's Co-op page](https://vampire.survivors.wiki/w/Co-op),
[Prima's guide](https://primagames.com/tips/vampire-survivors-co-op-multiplayer-rules-tips-and-tricks-and-everything-you-need-to-know)),
the only big survivors game with online co-op.

### 3.1 Level-up cards

- **D2:** a level's points are spent whenever the player likes, and nothing pauses in a multiplayer game.
- **Genre:** VS pauses for level-ups, and online batches them so the screen comes once every player has levelled (every
  4 levels with 4 players): pauses are its pain.
- **Choice: picked without pausing.** The hand waits in a smaller strip at the screen's side, picked with 1-3 or a tap,
  with R, X and B as now, while the hero walks and casts. Hands queue, as D2's New Skill button waits. Nobody else is
  held.
  - With four heroes and about 60 levels each a run, pausing everyone for every hand would stop the game hundreds of
    times.
  - A hand of only attribute points already doesn't pause (`Game.ts:2821-2825`).
  - Chests' level-ups are taken at once, as now.

### 3.2 Experience

- **D2:** a kill's experience, raised by `/players`, is shared among party members nearby, split by their levels.
- **Genre:** VS shares one bar for the party.
- **Choice: D2's.** A gem's experience is split among the heroes within one view of the one who picks it up, by level.
  A hero alone far off takes it whole. Each hero's own level penalties apply (`experience.ts`).

### 3.3 The camera

- **D2:** each player has their own screen and goes where they like.
- **Genre:** VS online lets players roam freely; its local co-op holds everyone to one screen.
- **Choice: each player's own view, with a leash.**
  - The field (the Director's ring, the area's border, monsters left behind) is laid around the party, not one hero.
    It spawns just outside the union of the heroes' fixed views.
  - No hero may walk farther than one view's width (800 units) from the party's centre. She's held at that edge, by the
    simulation, so it's the same on every machine.
  - The act walks D2's areas in order around one place (`runs.md`, "The field"). A party scattered over a whole area
    would split the field four ways.

### 3.4 Death

- **D2:** a dead hero leaves a corpse and comes back in town. No player raises another.
- **Genre:** VS online leaves a coffin that revives over time, faster with friends beside it, and the dead watch a
  living player.
- **Choice:**
  1. **Resurrect first,** as solo: Charsi's rank brings her back at half life where she fell (`meta.ts:196-204`,
     `Game.ts:2922-2939`).
  2. **With none left, she falls as D2's corpse,** and her player watches a living friend.
  3. **A friend standing at the corpse for 5 s raises her at half life,** once per hero per act.
  4. **Otherwise she's back at the next act's start,** at full life: D2's return to town.
  5. **The run ends only when every hero is down at once.**
- **A Terror tier's fate is the party's.** It's cleared if its boss falls with anyone standing, and lost (the offer,
  and D2's Hell penalty for each) if every hero falls (`terror.ts:235`).

### 3.5 /players

- **D2:** monsters take `/players` from the number of players in the game: ×(n+1)/2 life and experience, and +6.25%
  damage a player on Nightmare and Hell (`difficulty.ts:388-400`).
- **Here:** `/players` is already a pacing ramp: 1 as each act opens, 4 (Normal) or 6 by its end, 8 in a continued run,
  more in the tiers (`playersAt`, `difficulty.ts:360-365`). The genre needs a party's horde to stay a threat (players
  already find the game easy).
- **Choice: the party adds to the ramp.** Each hero past the first adds one: `/players` = the ramp + heroes − 1, with
  D2's own formulas.
  - Experience stays capped at 8, as now (`playersExperience`).
  - Life and damage climb past 8, as the tiers already climb.
  - **The field grows with the party too,** by one knob for the floor and batches (`FIELD_PARTY`), set by the party arm
    (8.2). The target: a party standing still dies as soon as a solo hero standing still does (the AFK gate), and each
    hero's kill pace stays near solo's.
  - D2 doesn't grow the horde, but D2 isn't a horde.

### 3.6 Kept heroes, levels, difficulties and tiers

- **D2:** a game is open only to characters who have its difficulty, and a character joins with their own level and
  gear.
- **Genre:** VS puts any characters together.
- **Choice: D2's gate, then each player's own hero.**
  - The host picks a start that every member has open (the waypoint's rows, `camp.md`).
  - Each player brings their kept hero for that difficulty, or a new level-1 hero there, as solo allows
    (`progression.md`).
- **Terror N** is open to a party only when N is no higher than every member's open tier.
  - Clearing it opens N+1 for every member whose open tier was N; higher members keep theirs.
  - The affixes are the host's offer.
- **Mixed levels:** act bosses and super uniques meet the party's highest level (`experience.ts` `metLevel`). A low
  hero beside a high one levels slowly by D2's split (3.2), as in D2.
- **No best times from a party run,** as a tier run sets none. A best time stays a solo record.

### 3.7 The act's portal, bosses and the cow level

- **The portal** opens as now (`actPortal.ts`). It takes each hero who walks in to the loading screen ("2 of 3 in"),
  and moves the act on once every living hero is in, or its 90 s run out, which take everyone.
- **The smith beside it** is each player's own window. It doesn't hold the run in a party. Anyone still inside it when
  the 90 s run out is taken along.
- **Act bosses:**
  - one boss, at the party's `/players`;
  - his loot rolled for each player (3.8);
  - his sparkly chest one per player (3.9);
  - the doom curve unchanged (`difficulty.ts` doomGrace and doomEnd).
- **Baal:**
  - The win is every party member's as he falls, the fallen included (`win.ts` `winAtFall`). Each machine writes its
    own player's.
  - His screen offers CONTINUE (the host's choice, followed by all), CHARSI'S WARES (each player's own, the party
    waits) and LEAVE THE PARTY.
- **The cow level:**
  - Whoever carries Wirt's Leg when Griswold falls opens the portal for the party, and their leg is used up
    (`cowLevel.ts`).
  - The Cow tier is the host's offer, as any tier.

### 3.8 Loot (decided: each player's own)

- **The roll:** each kill's item drop is rolled once for each hero present, with that hero's class and Magic Find,
  inside the shared simulation (`dropItem`, `pickups.ts:205-222`).
  - Every machine sees the same items with the same owners.
  - The rates stay solo's per player. If the party arm finds a player's chase targets off, the loot model's pace knob
    moves (HOR-993), never an ad hoc multiplier.
- **Run ids:** every item that enters the run gets a `u32` id from a counter in the simulation, whether it comes from a
  drop or from a hero's record. Its save id (`items.ts:244`) stays on its owner's machine.
  - An id is in exactly one place: one floor, one inventory or one hero's gear.
  - Commands name items by run id, so nothing can be in two places, on any machine.
- **Ownership:** a floor item carries its owner's slot, or none.
  - A pick-up command for an item owned by someone else does nothing, in every simulation alike.
  - An item dropped from an inventory (`dropHeld`, `Game.ts:3999-4007`) lies with no owner: anyone's. That's trading.
- **On screen:**
  - A player's own loot is drawn as now.
  - Others' loot is dimmed, its name in the owner's party colour when Alt shows names, and it can't be clicked or walked
    up.
  - An ownerless item looks as normal for everyone.
- **In the save:** what a hero picks up goes into its player's own inventory and save at once, as solo
  (`Game.ts:3769-3780`). The other machines only change their simulations. An item traded from A to B leaves A's save
  when A drops it, and enters B's when B picks it up.

### 3.9 Chests (decided: each player's own)

- **A chest's drop makes one chest per hero present,** owned, set around the drop point a stride apart. Each hero opens
  only her own, by walking onto it or clicking it.
- **Others' chests are drawn dimmed,** with the owner's colour.
- **The act boss's sparkly chest too:** one each. Unopened ones go through the portal with their owner, as now
  (`Game.ts:2261-2263`, the HOR-1340 fix kept per save).
- **What a chest holds is its owner's** (`upgrades.ts` `openChest`): her evolution, her level-ups, her points, and gold
  into the party's split (3.10).

### 3.10 Gold (decided: shared and split)

- **A gold pile drops once,** not per player, and anyone can pick it up.
- **Its value is split equally among the heroes present,** in whole gold. The remainder is kept in a party pot that
  joins the next pickup, so none is lost.
- **Gold Find:** the pile's value is taken at the party's mean Gold Find, so every hero gets the same, and Gold Find
  gear helps the whole party.
  - Today the picker's Gold Find applies at pickup (`pickups.ts:670-673`). In a party that would make the Gold Find
    hero the one who should pick everything up.
- **The act's end sweep and a chest's gold join the split too.** Each hero's share is banked into its own player's save
  as the run leaves, as now (`RunGold`, `runSave.ts:209-257`).
- **On screen:** "+12" over every hero at once, and the run's gold line counts the player's own share.

### 3.11 What each save keeps

Each machine writes only its own player's save, from the shared simulation:

| What | Where it goes |
|---|---|
| Items picked up, dropped, bought, sold | the player's own inventory and stash, at once (`save.inventoryByClass`) |
| Gold | the player's share, banked as the run leaves |
| The build, level, experience | the player's saved run at each act's start, resumable solo later (`Save.runs`) |
| Wins, kept heroes, difficulties opened, Terror tiers | the player's own, as solo (`win.ts`, `terror.ts`) |
| Charsi's ranks, stock and gamble | untouched by a party run: they're between runs, each player's own (`meta.ts:288-464`) |
| Best times | none from a party run |

- **The stash** stays each player's own, used between runs.
- **Trading happens only in a run,** by dropping an item.
- **Save codes** never cross the wire.

### 3.12 Quick messages and pings (recommended, the user may veto)

- **No free-text chat at first.** Instead, D2-styled quick messages ("Help!", "Follow me", "Wait", "Portal",
  "Thanks") and pings (on the automap or the field).
  - They're preset and translated (`ko.json` too), and sent as an id, so no text crosses the wire.
  - They show as D2 shows a player's chat: over the hero's head for a few seconds, and in the corner's message lines.
- **A wheel on the pad;** keys F1-F5 on a keyboard.
- **Limits:** a message a second at most (bursts of 3), a ping every 2 s. Each player can mute another.
- **Free text later,** if players ask: limited in length and characters, drawn as text only, mutable per player, never
  logged on our server.
- **Why not chat now:**
  - It's the biggest injection and abuse surface (section 6).
  - It needs moderation we don't have.
  - Friends in an invite room are mostly on Discord voice already.

### 3.13 Names

- **D2:** a character's name is 2-15 letters, with at most one hyphen or underscore inside it.
- **The choice: D2's rule, typed once and kept in the save,** plus Hangul syllables (U+AC00-D7A3) for the Korean
  community.
  - It's normalized (NFC), and checked again on every machine that receives it.
  - It's drawn only as text, never as HTML.
  - Two equal names in a room get "(2)".
- **Why not preset names:** players want to see who's who.
- **Why not free text:** D2's rule leaves nothing to inject or spoof. No spaces, no symbols, no right-to-left marks, no
  zero-width characters, no markup.

## 4. Who hosts: the VPS or a player?

**(a) A player hosts.** It's peer-to-peer lockstep. The room's creator stamps the turns and is authoritative for the
seed, the act's starts, desyncs and the pause. The VPS only signals and, as a fallback, relays (TURN).

**(b) The VPS hosts.** A dedicated server runs each room's simulation headless in Node. Clients send it inputs and get
confirmed ticks, and still simulate to draw.

| | (a) A player hosts | (b) The VPS hosts |
|---|---|---|
| **Latency** | Guest → host → guest. Friends in one country: about 20-60 ms round trip, so D = 2-3 | Everyone → VPS → everyone, wherever the friends are. A party far from the VPS's region (a Korean party on a European VPS, say) has about 250-300 ms round trip, D ≈ 10 |
| **The VPS's CPU** | none | Node plays a 10-minute harness run in about 27.5 s on one core (HOR-515's speed runs), about 22 times real time, so about 5% of a core for one hero. Four heroes at 30 Hz: an estimated 10-20% of a core per room |
| **The VPS's memory** | none | The harness's Node runs peak at 1.4 GB (median of 849 runs; 0.4-4.4 GB). A lean server build would be less, but hundreds of MB per room |
| **At 20 rooms at once** | about 0 | about 2-5 cores and 8-28 GB: a dedicated machine, not the shared box that serves the user's other sites |
| **Bandwidth** | Through the VPS only when relayed: about 70 MB an hour for a 4-player room (5.2) | All of it: about 70 MB an hour per 4-player room, every room |
| **Cheating** | The host could forge others' turns; a modded guest is caught by the checksum | The server is the referee. But each player's hero still comes from their own save, which they can edit (6.12) |
| **The host leaving** | Migration: everyone holds the state (2.9) | No host to lose. A VPS restart ends every room |
| **Legal** | Our server holds no Blizzard data: room codes, handshakes, relayed inputs | The simulation needs D2's tables on the server (below). **HOR-497 forbids it** |
| **Work** | The lockstep and the signaling (phases 3-5) | All of (a)'s lockstep, plus a headless server build, rooms as processes, and the server's own updates in step with every build |

**What the simulation needs from D2's files** (the data audit):

- **Tables:**
  - `monster-catalog.json`: monstats, AI, resistances, sizes, sequences, areas, superuniques (`catalog.ts:285`);
  - `monster-missiles.json`;
  - `itemstats.json`: uniques, itemstatcost, charstats, armor (`assets.ts:68`);
  - `scenery.json`'s blocks and shrines;
  - `town.json`'s grid.
- **Animation data:** every monster's and class's frames, fps and animdata events, in the sheet JSONs
  (`monsterBank.ts:707`, `classes/gear.ts:82-92`). The simulation times blows by them (1.3).
- **The PNGs:** today even their headers, for sizes (`env.ts:330-333`).
- **In all:** about 14 MB of JSON, of which the simulation's own part is about 1 MB (150 KB compressed).

**Could a server simulation run without Blizzard data?**

- **Peers could upload their tables to the room.** Blizzard's data would then sit on our server, if only in memory. That
  breaks HOR-497's rule, and the server would have to trust whichever peer's numbers it got.
- **Or we could ship a "sim pack" of those numbers with the server.** That's still D2's tables in substance, a whole
  catalog, where the repo only ever carries a handful of hand-written values (`docs/cloud.md`). And a policy call
  against the own-files promise.
- **Either way, no:** without D2's data there's no D2 simulation.

**Recommendation: (a), a player hosts.** It keeps our servers free of Blizzard's data, costs nothing to run, gives the
lowest latency between friends wherever they are, and survives the host leaving once migration is in. (b) would buy
referee-grade anti-cheat a friends-only game doesn't need, at the price of the own-files rule, a dedicated machine and
latency for every party far from it.

A middle way, the VPS stamping turns without simulating, keeps the server clean. But it has (b)'s latency for distant
parties, and TURN already covers players who can't reach each other.

## 5. Infra and cost

### 5.1 The signaling endpoint

- **Where:** a new route on the existing Node service's pattern (`server/main.ts`), a separate small service on
  `127.0.0.1`, behind Caddy at `/api/room/*`, with the report service's systemd hardening and `DynamicUser=yes`.
  Node 20, no dependencies (`deploy/report.md`).
- **The wire: plain HTTPS, not WebSocket.**
  - `POST /api/room` creates a room; `POST /api/room/<code>/join` joins one.
  - `POST /api/room/<code>/signal` sends a message to a member.
  - `GET /api/room/<code>/inbox` long-polls for up to 25 s.
  - Why: Node 20 has no WebSocket server, so it would need the `ws` dependency. Long polls work through Cloudflare's
    proxy, which closes idle responses at 100 s.
- **Few messages:** no trickle ICE. Each side gathers its candidates first (1-2 s) and sends one offer or answer, so a
  join is two messages per pair.
- **What it holds, in memory only:**
  - rooms by code, up to 4 members each;
  - each member's random 128-bit token (sent in a header, never in a URL, because Caddy's access log records URLs);
  - queued messages, each kept at most 60 s.
  - No accounts, no names (they go peer to peer), no disk, no logs of addresses.
  - A room ends when empty, after 10 minutes with no one connected, or after 12 hours. The host can lock it.
- **Room codes:** 10 characters of Crockford's base32 (no I, L, O or U), shown as `K7QM3-XRAPZ`: 50 bits, from
  `crypto.randomInt`. Most are pasted from Discord, so the length costs little.
  - A thousand addresses guessing at the limits below (30 wrong codes an hour each) for a whole day would find any of
    1,000 live rooms with odds of about 1 in 1.5 million. With 8 characters (40 bits) it would be about 1 in 1,500,
    which is why it's 10.
  - A code works only while its room lives, and the host sees who joins and can kick and lock.
- **Limits:**
  - per address (a salted SHA-256, rotated daily, held only in memory: the report service's `RateLimit`,
    `server/report.ts:351-395`):
    - 10 rooms created an hour;
    - 20 joins a minute;
    - 30 wrong codes an hour, then 429 for the hour.
  - per room: 4 members, 16 join attempts a minute.
  - per message: 8 KB (an SDP with its candidates is 2-4 KB), and only `type` (`offer` or `answer`) and `sdp` (a
    string).
  - per member: 64 queued messages.
  - overall: 2,000 live rooms. Headers in 10 s, bodies in 20 s, as the report service.
- **Trusting addresses:** `CF-Connecting-IP` is believed only from loopback today (`server/main.ts:30-38`), and anyone
  who knows the server's address can forge it by going around Cloudflare. Caddy's `trusted_proxies` with Cloudflare's
  ranges fixes that for both services.

### 5.2 TURN

**Traffic:**

- A player sends about 2.7 KB/s (30 packets of about 90 bytes with UDP, DTLS and SCTP's overhead) and receives about
  3.9 KB/s of turns.
- The host of four sends about 12 KB/s.
- A 4-player room relayed whole is about 20 KB/s, so **about 70 MB an hour.**
- About one connection in ten to twenty needs TURN (strict NATs more often). That's an assumption,
  not a measurement; the beta measures it.

**At our scale:**

- 100 room-hours a day, 15% relayed: about 1 GB a day, 30 GB a month.
- Ten times that: 300 GB a month.
- Real visitor counts come from `deploy/stats.sh`.

**The options:**

| | Cost at 30-300 GB a month | Catch |
|---|---|---|
| **Cloudflare Realtime TURN** | $0. The first 1,000 GB a month are free, then $0.05/GB ([pricing](https://developers.cloudflare.com/realtime/pricing/), [TURN FAQ](https://developers.cloudflare.com/realtime/turn/faq/)) | A TURN key in the user's Cloudflare account. The signaling service mints short-lived credentials with its token, kept in the server's environment only |
| coturn on the VPS | $0, inside the VPS's traffic | TURN can't go through Cloudflare's proxy, so `turn.d2survivors.example` would publish the server's address. Today Cloudflare hides it, for every site on that box. coturn must also refuse relays to private and loopback ranges, the VPS's own included |
| coturn on a separate small VPS | a few euros a month | One more machine to keep |

- **STUN is Cloudflare's** (`stun.cloudflare.com`, free and unlimited), so no third party beyond the one that already
  proxies the site sees players' addresses.
- **Recommended: Cloudflare's TURN.** It's free at any traffic we can foresee, and keeps the VPS's address hidden. It's
  the user's account, so it's the user's call (Decisions).

### 5.3 The desktop app and the website in one room

- **Both have `RTCPeerConnection` natively** (Chromium in Electron), so both speak the same channels. No library is
  needed on either side.
- **The desktop app blocks every request that isn't its own** (`stayOffline`, `desktop/main.ts:344-350`).
  - It needs one exception: the signaling URL prefix, `https://d2survivors.example/api/room/`, exactly.
  - WebRTC's own traffic doesn't pass through that filter, so the app's ICE servers are hard-coded (section 6.5).
- **Both must run the same build** (2.14). The desktop app's updater already fetches the site's build within 30
  minutes (`desktop/updates.ts`), and RESTART TO UPDATE puts it in.
- **The /next/ preview's rooms only meet the same preview build.**

## 6. Security

### 6.1 Who could attack, and what with

- **A malicious peer:** a friend's modded client, or someone with a leaked code.
  - It can send any bytes on its data channels, any SDP through signaling, any name and any hero record.
  - It can lie in its checksums, go silent, or flood.
- **A malicious signaling client:** anyone on the internet.
  - It can create rooms, guess codes, flood joins and messages, and send oversized or malformed bodies.
- **What must never happen to another player:**
  - code running on their machine;
  - HTML or a link put in their page;
  - a fetch or a file write chosen by a peer;
  - their files or save read or sent;
  - their game crashed or frozen for good;
  - their loot or gold taken;
  - their address shown to strangers.

### 6.2 Only inputs cross the wire

- **The `turns` channel carries only the binary intents of 2.2.** A versioned format with fixed sizes and bounds,
  decoded by one small codec:
  - every length checked before it's read;
  - every number range-checked, and every enum checked against its list;
  - every run id checked to exist in the simulation;
  - an unknown version or op closes the connection.
  - The codec gets a fuzz test: random and mutated packets must decode or be refused, never throw elsewhere.
- **The `control` channel carries strict JSON,** under 16 KB a message:
  - the hello;
  - hero records;
  - the act's start;
  - quick message ids and pings;
  - kicks and goodbyes.
- **Each control message is validated as the report service validates** (`validateReport`, `server/report.ts:92-132`):
  - unknown keys refused;
  - the prototype checked (not `meta.ts:1830`'s `isRecord`, which doesn't);
  - every array and string bounded.
- **Hero records are rebuilt field by field** by the save import's readers: `readItem` with its `ITEM_NAME` and
  `ITEM_ID` patterns (`items.ts:3487-3500`), and `resume.ts`'s readers of saved runs and kept heroes, which check the
  prototype (`resume.ts:383`). A record that doesn't read is refused, and the player with it.
- **Never from a peer:**
  - code, scripts, URLs, HTML, files, save codes or assets;
  - an asset or look name passed to `d2Url` (`d2url.ts:68-76` fetches any string): peers send catalog ids, mapped to
    known looks first.
- **Nothing a peer sends is eval'd** (there's no `eval` or `new Function` in our code), **put in the DOM as HTML**
  (the two `innerHTML` sinks, `gallery.ts:493` and `padPrompts.ts:178`, take only constants), **fetched, or written to
  disk.** The one write is a player's own hero's gains, into their own save, from their own simulation.
- **No media.** We never add audio or video tracks. An offer with any `m=` line but `application` is refused before
  `setRemoteDescription`, and `ondatachannel` closes any channel a peer opens.

### 6.3 Names

Typed, by D2's rule (3.13): 2-15 letters or Hangul syllables, one inner hyphen or underscore. Checked on the sender and
again on every receiver, and drawn with `textContent` or the game's own text drawing, never `innerHTML`. Preset names
would be safer still, but D2's rule leaves no character that could inject, spoof or reorder text, and players want to
know who's who.

### 6.4 Each player's files stay theirs

- No asset, extraction or save is ever sent between players or to our server.
- The data hash (2.14) is a hash, not the data.
- The service worker only answers this origin's `d2/` requests from this browser's own storage (`tools/web/sw.ts:66-100`).
  Nothing from another origin reaches it.

### 6.5 The desktop app

**Already sound:**

- **One window:** `contextIsolation`, `sandbox`, no `nodeIntegration`, webSecurity on, no webview
  (`desktop/main.ts:179-190`).
- **The preload gives the game page only:** quitting, the update switch and restart, a REPORT post to a fixed URL, memory
  facts, and a save flush (`desktop/preload.ts:22-39`). There's no file, path or extractor access.
- **Every IPC handler checks its sender's origin and coerces its arguments.** The extractor runs only for the setup page,
  and only on a verified install (`desktop/main.ts:651-705`).
- **`app://` serves four folders,** and refuses traversal (`desktop/main.ts:284-338`).
- **Every request that isn't the app's own is cancelled** (`stayOffline`, `:344-350`). REPORT and the updater each use
  a session that allows one URL or host (`desktop/report.ts:26-31`, `desktop/updates.ts:116-121`).

So a peer's data can't reach Node or the filesystem through the page. The gaps co-op opens or touches, and their fixes:

| Gap | Where | Fix |
|---|---|---|
| WebRTC goes around `stayOffline`: ICE, STUN, TURN and SCTP aren't web requests, so "nothing leaves" stops being true | `desktop/main.ts:340-350` | Only our ICE servers, hard-coded in the app; `setWebRTCIPHandlingPolicy('default_public_interface_only')` so local addresses never show; a RELAY ONLY option (6.8) |
| Signaling is blocked | `desktop/main.ts:344-350` | One exact exception: `https://d2survivors.example/api/room/` |
| No permission handler: Electron grants every permission by default | `desktop/main.ts` (none anywhere) | `setPermissionRequestHandler` and `setPermissionCheckHandler`, refusing all but what the game uses (fullscreen, clipboard write). Data channels need none |
| Any http(s) link opens in the player's browser | `desktop/main.ts:201-204, 211-215` | An allowlist: d2survivors.example, the Discord invite and X (`betaNote.ts:52, 63`) |
| No CSP on the game page | `desktop/main.ts:308-311` | A header on `.html` in `serve()`: `default-src 'self'; connect-src 'self' https://d2survivors.example; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'`, and `import 'pixi.js/unsafe-eval'`, so Pixi needs no `'unsafe-eval'` |
| IPC checks the frame's URL, not that it's the main frame | `desktop/main.ts:122-157, 400-413` | Add `event.senderFrame === event.sender.mainFrame` |
| A minimized window throttles the page | `desktop/main.ts:192-198` | Not throttled while in a party (2.10) |

### 6.6 The website

| Gap | Where | Fix |
|---|---|---|
| No CSP on the game page | `play/index.html`, `deploy/Caddyfile.d2survivors:14-23` | A `Content-Security-Policy` for `/play/*`: scripts from `'self'` plus Umami's host and the inline loader's hash; `connect-src 'self'` plus Umami; `worker-src 'self'`; `object-src 'none'`; `base-uri 'none'`; and Pixi's `unsafe-eval` import as above |
| Umami's script runs in the game's origin, where it could read the save and the channels | `play/index.html:25-33` | Pin it by the CSP at least; better, drop it from the game page while in a party, or from the game page altogether (the landing has none) |
| No HSTS or Permissions-Policy | `deploy/Caddyfile.d2survivors:14-23` | `Strict-Transport-Security`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()` |
| `CF-Connecting-IP` can be forged around Cloudflare | `server/main.ts:30-38` | Caddy's `trusted_proxies` with Cloudflare's ranges (5.1) |

- **The service worker** is already narrow: same-origin `d2/` GETs only, from OPFS, no HTML or script types, and its
  only message is `'refresh'` (`tools/web/sw.ts:62-100`, `tools/web/serve.ts:3-12`).
- **The one new origin the page talks to is our own**, `/api/room/` on the same host, plus Cloudflare's STUN and TURN.

### 6.7 Denial of service

- **A peer flooding inputs:**
  - The receiver takes at most 120 packets a second from a peer on `turns`, and 20 messages a second on `control`, and
    drops the rest.
  - Three seconds over that, and the host kicks the peer; a guest closes the channel.
  - Commands are at most 4 a tick, 20 a second, so a peer can't make the simulation do unbounded work.
- **Oversized messages:** `turns` packets over 256 bytes and `control` messages over 16 KB close the channel. The act's
  start is at most 256 KB in pieces.
- **Stalling:** a silent peer can't stall the room past a tick (2.3), and is dropped at 10 s. A host that stalls
  everyone is the friends' problem: leave the room.
- **A host flooding guests:** guests hold the host's turns to the same limits. A turn must be for the next tick and name
  only the room's slots.
- **A room spammed with joins:** 4 members, 16 attempts a minute per room, the host's lock and kick.
- **The signaling server hammered:**
  - the limits of 5.1;
  - Cloudflare in front;
  - the service's `MemoryMax`, as the report service has (`deploy/d2s-report.service:24-42`), so it can't starve the
    other sites.
- **TURN's bandwidth:**
  - Credentials last 2 hours, minted per member of a live room.
  - coturn, if used: `max-bps` per session, a total quota, and no relays to private ranges.

### 6.8 Privacy

- **WebRTC shows each player's public address to the others** (and to TURN when relayed). That's true of every
  peer-to-peer game.
  - Local addresses are hidden: browsers use mDNS names for them, and the desktop app gets
    `default_public_interface_only` (6.5).
- **RELAY ONLY:** an option in the party panel (`iceTransportPolicy: 'relay'`). A player who turns it on shows only
  the relay's address.
- **A one-time notice** in the party panel: "Players in your party can see your IP address, as in any peer-to-peer
  game. Turn on RELAY ONLY to hide it."
- **The signaling server:**
  - It sees addresses as any web server does, and SDPs carry candidate addresses. It keeps them in memory for the
    handshake only (60 s at most).
  - It logs no address (`log_skip`, as `/api/report`), and rate-limits by a salted hash rotated daily.
- **The legal page** gains a line saying so. It's public text, so the user signs it off.

### 6.9 Desyncs as an attack

- **Valid inputs can't desync an honest simulation:** everyone applies the same turn.
- **A desync means some machine's simulation differs:**
  - a modded client;
  - a bug;
  - a different extraction, which the data hash should have refused.
- **The checksum catches it within a second.** The odd one out leaves the act and rejoins at the next (2.5). Two in a
  run, and they're dropped from the room.
- **A modded client lying about its checksum** can only get itself dropped with three or four players. With two, the host
  wins, so a modded host can push a guest out. That's a friend being rude, not a breach.

### 6.10 Loot and gold, by construction

- **Ownership is a field in the shared simulation,** and a pick-up command for another's item does nothing in every
  honest simulation.
- **Duplication can't happen in the run:** one run id, one place.
- **The split is integer arithmetic in the simulation,** on every machine.
- **A modded client can claim anything in its own game.** It then fails the checksum and is dropped.
- **What it writes to its own save is its own affair:** the save is local and editable today (save codes are JSON a
  player can change). It can't put an item in anyone else's save.

### 6.11 Dependencies

- **None added.** `RTCPeerConnection` is native in every browser and in Electron. The signaling service uses Node's
  `http` and `crypto`. No `ws`, simple-peer, PeerJS or socket.io.
- **The tests use an in-memory transport,** and the two-tab prototype uses real Chrome through the existing harness.
- **Today:** two runtime dependencies (`pixi.js`, `@fontsource/cinzel`), a lockfile with integrity hashes, `npm ci` in CI.
  - Caret ranges in `package.json` stay as they are.
  - If a library is ever needed, it's pinned to an exact version and read before it goes in.

### 6.12 What we accept

In a game for friends, one session at a time, these can't be prevented and aren't worth trying to:

- **A friend's modded client bringing an edited hero.** Saves are local and save codes editable. Bounds on every field
  keep an edited hero from crashing anyone, not from being strong.
- **Everyone's machine holds the whole game's state:** every monster, every item, everyone's loot. A modded client can
  show it all. Lockstep can't hide it.
- **The host's power:** to stall, kick, forge a guest's turns, or win a two-player checksum vote.
- **Party members seeing each other's addresses,** unless RELAY ONLY is on.
- **A friend being a nuisance within the rules:** a rude name within the charset, leaving mid-act, ping spam up to the
  limits (and the mute).

## 7. Legal exposure

Stated plainly for the user. Not legal advice.

**What changes:**

- **The project would run an online service tied to a game built on Diablo II.** It's small (meeting rooms, and a relay
  only as a fallback), but it's a service, beyond a page and a download. It makes the project more visible, and gives a
  rights holder one more thing to object to.
- **Blizzard's FAQ forbids "Battle.net emulation" outright** (HOR-1315).
  - As commonly meant, that's a server that speaks Battle.net's protocol so Blizzard's own client plays online without
    Blizzard (PvPGN and the like).
  - This design is not that: no Blizzard client, no Battle.net protocol, no accounts, realms, ladders, chat channels or
    game lists. Rooms are anonymous and last hours.
  - But Blizzard needn't read it the narrow way, and online play is the nearest the project comes to that line.
- **Nothing else in the FAQ's terms moves:**
  - It stays noncommercial; Ko-fi is the same question as before.
  - No Blizzard file goes to our server: rooms, codes, handshakes and relayed inputs only. That holds HOR-497's rule.
  - No player's files go to another player, so players don't distribute Blizzard's files to each other either.
- **Names:**
  - never "Battle.net", "realm", "ladder", or Blizzard's other online marks;
  - the entry point is the camp's PARTY row, not D2's Battle.net or Other Multiplayer buttons.
- **The takedown gets one more switch:** the signaling service off ends co-op at once (`docs/takedown.md`).
- **Privacy law:** players' addresses are personal data where GDPR applies. The signaling server keeps them in memory
  only and logs none. If Cloudflare's TURN is used, Cloudflare relays the traffic. The legal page should say both.

**My read:** online co-op among friends from their own files, with no Blizzard data on our side, is defensible in the
same way the rest of the project is, but it raises the project's profile and sits nearer the one thing the FAQ names as
forbidden. Whether to go ahead is the user's call.

## 8. Phases

### 8.1 The phases

Sizes: S is a day or so, M a few days, L a week or more.

| # | Phase | Size | What it delivers | Done when |
|---|---|---|---|---|
| 1 | **The determinism audit's fixes and its test** | L | A simulation RNG and the cosmetic split; the fixed 30 Hz tick, with drawing interpolated; the fixed view; animation timings from a catalog loaded whole; spawns that never wait on art; the field policy; the loading barrier; run ids; fdlibm math with a lint | The test of 1.5 passes for a desktop and an ultrawide, with random art latency and three frame rates. The pacing check and paired gate pass at 30 Hz |
| 2 | **Several heroes in the simulation** | L | `world.heroes` in place of `world.player` (about 450 sites); per-hero state moved off `World` and `Game` (the 29 per-world `WeakMap`s, `kit`, `build`, `pendingChests`...); monsters target the nearest hero; intents as commands; solo through the same queue | A Node run with two bot heroes plays a whole run. Solo's records are unchanged by the refactor (the parity and pacing checks) |
| 3 | **A 2-player lockstep prototype, two tabs on one machine** | M | The turn protocol, input delay, checksums, desync detection, drop. First over `BroadcastChannel`, then WebRTC with a local signaling stub; two windows, two storage prefixes (2.13) | Two Chrome windows play a whole Normal run in step, checksums equal throughout. Then Chrome against Safari and Firefox |
| 4 | **Hardening the wire and the app** | M | The codec and its fuzz test; validation of control messages; the rate and size limits; the desktop app's gaps (6.5) and the website's (6.6) | Fuzzing finds nothing that throws past the codec. The app's permission, link and CSP checks are in tests |
| 5 | **Invite rooms** | M | The signaling service and its Caddy route; TURN credentials; the party panel at the waypoint (the user sees it first); the build and data checks; reconnect after a reload; the host leaving ends the room | Two machines on different networks, one on the website and one in the desktop app, join by code and play. A reload rejoins at the next act |
| 6 | **Four players** | M | Four slots, the mesh, host migration, late join at an act's start, drop and rejoin, and optionally a full mid-act resync | Four machines play an act. The host quitting mid-act hands over in about a second |
| 7 | **The party's rules** | M | Section 3: hands without pause, D2's experience split, the leash, death and raising, `/players` with `FIELD_PARTY`, loot ownership and dimming, chests per player, the gold split, the portal for a party, quick messages and pings, names | The party arm (below) meets its targets |
| 9 | **A beta behind a flag** | S | `?coop` and an Options switch; a two-peer step in the smoke gate; the takedown's switch; the legal page's privacy line; the changelog | The user plays it with friends, then turns it on |

**Notes on the order:**

- **Phases 1-2 are the prerequisite,** and worth doing for solo alone.
- **Phases 3-4 can overlap.**
- **Phase 7 needs the party arm before its numbers are set.**

### 8.2 What the balance harness needs: a party arm

- **`matrix.ts --party 2|4`:** 2-4 bot heroes in one Node simulation, one seed, each driven by `driver.ts`'s bot,
  classes mixed by a fixed rotation. `/players` and `FIELD_PARTY` as the party sets them.
- **Records per hero:**
  - level at each act boss;
  - deaths;
  - kills;
  - each player's own drops (uniques per run, against the chase targets in `docs/working.md`);
  - gold per player.
- **The targets:**
  - **The AFK gate:** a party standing still dies no later than a solo hero standing still, act by act. That's the hard
    gate, as solo's AFK arms are.
  - **Each hero's kill pace** within 20% of solo's in the same act.
  - **Each player's uniques per run** near a solo run's.
  - **Levels at Andariel and Baal** near solo's (about 19 and 60, `runs.md`).
- **Parity:** the party arm in Node must give the same checksums as two Chrome tabs playing the same seed and inputs.
  That's the end-to-end proof of phases 1-3.

## Decisions for the user

Only what `docs/working.md` leaves to the user: legal exposure, money and accounts, credentials, anything public, and
reversing a decision of theirs.

1. **Approve the design and its phases,** so tickets can be filed. The ticket waits on it.
2. **Online play at all, given section 7:** a service nearer the FAQ's one named prohibition, with no Blizzard data on
   our side. I recommend going ahead, as a beta behind a flag, with the takedown switch.
3. **TURN, which is money and an account:**
   - **Cloudflare's TURN** (recommended): free up to 1,000 GB a month, keeps the VPS's address hidden. It needs a TURN
     key in your Cloudflare account, with its token in the server's environment only.
   - **coturn on the VPS:** free, but publishes the address of the box that serves your other sites.
   - **coturn on a separate small VPS:** a few euros a month.
4. **Privacy's default:**
   - **Direct connections, with the notice and RELAY ONLY as an option** (recommended).
   - **Or relay for everyone:** nobody's address is shown, but every room goes through TURN, about 70 MB an hour. That's
     still free under Cloudflare's 1,000 GB up to about 14,000 room-hours a month.
   - Either way, the legal page gains a privacy line, for you to sign off.
5. **Chat:** no free text at first, quick messages and pings instead (the recommendation, yours to veto).

## Decided: veto any

- **Tick:** a fixed 30 ticks a second for solo too, with the balance measured again (2.1).
- **Who hosts:** a player, the room's creator, stamping the turns (2.3, section 4).
- **Resync:** at the next act's start; a full mid-act resync only later (2.5).
- **Level-ups:** picked without pausing, hands queued (3.1).
- **Experience:** D2's party split by level among heroes within a view (3.2).
- **Camera:** each player's own view, with a leash of one view from the party's centre (3.3).
- **Death:** Resurrect, then a corpse a friend can raise in 5 s, else back at the next act. The run ends when everyone's
  down (3.4).
- **/players:** the ramp plus one per extra hero, with the field growing by a measured knob (3.5).
- **Mixed parties:** D2's difficulty gate; bosses meet the highest level; no best times from party runs (3.6).
- **The portal** waits for every living hero or its 90 s; the smith doesn't pause in a party (3.7).
- **Gold:** split equally at the party's mean Gold Find, with the remainder pooled (3.10).
- **Names:** D2's rule plus Hangul, typed and kept (3.13).
- **The lobby:** the camp's waypoint, not the main menu (2.11).

## Tickets

Filed on 21 Oct, once the user approved, in D2 Survivors, each related to HOR-1623 and blocked by what it builds on.

| # | Ticket | Phase | Size | Blocked by |
|---|---|---|---|---|
| 1 | HOR-1647: a simulation RNG and the cosmetic split; run ids from the simulation | 1 | M | |
| 2 | HOR-1649: a fixed 30 Hz tick, with drawing interpolated between ticks | 1 | M | |
| 3 | HOR-1650: the simulation reads no screen, memory or load timing: a fixed view, animation timings from a catalog, spawns that never wait on art, the room's field policy, the loading barrier | 1 | L | |
| 4 | HOR-1651: fdlibm as the simulation's math, with a lint | 1 | S | |
| 5 | HOR-1655: the device-independence test: one input log on desktop and ultrawide, random art latency, three frame rates | 1 | M | 1-4 |
| 6 | HOR-1656: several heroes in the simulation, and intents as commands (solo through the same queue) | 2 | L | 5 |
| 7 | HOR-1657: the lockstep core and the two-window prototype | 3 | M | 5, 6 |
| 8 | HOR-1658: the wire's codec, its validation and fuzz test; the rate and size limits | 4 | M | 7 |
| 9 | HOR-1652: the desktop app's co-op hardening: permissions, links, CSP, WebRTC's IP policy, IPC frames | 4 | S | |
| 10 | HOR-1653: the website's CSP, HSTS and Permissions-Policy; Umami off the game page in a party; Caddy's trusted proxies | 4 | S | |
| 11 | HOR-1654: the signaling service, its route and TURN credentials | 5 | M | |
| 12 | HOR-1659: the party panel at the camp's waypoint (the user sees it first) | 5 | M | 7, 11 |
| 13 | HOR-1664: four players, host migration, late join and rejoin at an act's start | 6 | M | 12 |
| 14 | HOR-1665: the party's rules: hands without pause, the experience split, the leash, death and raising, /players and FIELD_PARTY, the portal, the party's pause | 7 | M | 7, 17 |
| 15 | HOR-1666: the party's loot: ownership, dimming, chests per player, the gold split | 7 | M | 6, 17 |
| 16 | HOR-1660: quick messages and pings | 7 | S | 7 |
| 17 | HOR-1661: the balance harness's party arm | 7 | M | 6 |
| 19 | HOR-1668: the co-op beta behind a flag: smoke gate, takedown switch, privacy line | 9 | S | 8-16 |
