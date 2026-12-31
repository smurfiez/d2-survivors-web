# The whole picture

What D2 Survivors is made of, what each machine does, how the parts talk to each other, and what still works after online play closes. Read this before the reference docs or a runbook. Each part links to the doc that has its detail.

<!-- covers:
  src/game/online/config.ts
  src/game/online/opening.ts
  src/game/online/closing.ts
-->

> **Online play closes on 31 December 2026.** Saves could be copied out of it until 31 January 2027, and the first operator's servers go after that. The offline game, the extraction, the desktop app and all the code here keep working. Lines marked **[online]** describe parts nobody runs for you any more: to have them, you run them.

## The parts

```text
 THE PLAYER'S COMPUTER
 ┌───────────────────────────────────────────────────────────┐
 │ Their Diablo II or D2R ──extractor──> art, sound, tables  │
 │                                              │            │
 │                              the game (desktop app)       │
 └───────┬───────────────────────┬──────────────┬────────────┘
         │ updates               │ report       │ online play [online]
         ▼                       ▼              ▼
 ┌──────────────────────── CLOUDFLARE ───────────────────────┐
 │   DNS, TLS, cache, protection · Turnstile · R2 storage    │
 └───────┬───────────────────────┬──────────────┬────────────┘
         ▼                       ▼              ▼
 ┌──────────────── VPS ───────────────┐  ┌── DEDICATED SERVER ──────┐
 │ Caddy: the website, the installers │  │ the online server        │
 │ and the update feed                │  │   accounts, saves, runs, │
 │ the REPORT service ──> GitHub      │  │   boards                 │
 │ the watchdog ──────────────────────┼─>│ the replay service       │
 └────────────────────────────────────┘  │   plays runs again       │
                                         └──────────────────────────┘
```

| Part | What it does | Where its code is | Needed for offline play |
|---|---|---|---|
| **The client** | The game: rules, drawing, sound, menus, saves | `src/`, wrapped by `desktop/` | Yes |
| **The extractor** | Turns the player's own Diablo II into the files the game reads | `tools/extract-all.ts`, `tools/install.ts` | Yes |
| **The VPS** | Serves the website, the installers and the update feed; takes bug reports | `deploy/`, `server/` | No |
| **Cloudflare** | Stands in front of both servers; stores replay data; checks sign-ins for bots | Settings, not code | No |
| **The online server** **[online]** | Accounts, online saves, runs, boards, moderation | `online/` | No |
| **The replay service** **[online]** | Plays an online run again to prove it | `tools/replay/` | No |

## The client

One TypeScript program, drawn with PixiJS and built by Vite. The same code runs in the desktop app, in a browser, in the online server (its rules only) and in Node for tests, balance runs and replays.

- **It ships no Blizzard file.** The player points the app at their own Diablo II 1.14 or Diablo II: Resurrected, and the extractor writes the art, sounds and data tables to their disk ([Game files](../reference/game-files.md)). Without them the browser version runs with plain shapes and no sound.
- **The desktop app** is the version players use ([The desktop app](../reference/desktop.md)). It's Electron: it finds Diablo II, runs the extractor, updates itself from the feed on the VPS, and closes the page off from the network.
- **The browser version** still builds, and is how you develop. The public one was taken down on 20 November 2026 after a request on Activision Blizzard's behalf ([Taking the site down](../takedown.md)). Don't put it back up without reading that.
- **Same input, same game.** The simulation steps in fixed ticks from a seed and draws no other random number, so a run's inputs replay to the same result on any machine ([Input logs and replays](../reference/replay.md)). Online play's proof depends on this, and so do the balance tools.

## The VPS

A small, cheap Linux machine with Caddy as its web server ([Deploying](../../deploy/README.md)).

- **The website** at the domain itself: plain pages, a wiki written from the game's code, the boards ([The plain website](../../deploy/site.md)).
- **The installers and the update feed** under `/download/`. Each release is a folder of its own, and a link called `dist` says which one is live, so going live or rolling back is one rename ([Releasing](../release.md#releases-on-the-server-and-rollback)).
- **REPORT**: the live site's Cloudflare Pages Function (`functions/api/report.ts`) takes a report from the game's menu and files it as a GitHub Issue; the Node service (`server/main.ts`) does the same for self-host ([REPORT](../report.md)).
- **The watchdog**: asks the dedicated server every 30 seconds whether it's alive and has its host power it back on when it isn't ([The watchdog](../../deploy/watchdog.md)). It's on the VPS because a machine can't notice its own death.

## Cloudflare

Nothing of the project's own code runs there now but the REPORT Pages Function (`functions/api/report.ts`), which files players' reports as GitHub Issues. It does four jobs:

- **In front of both servers**: DNS, TLS, caching the downloads, taking the brunt of floods. The servers accept web traffic only from Cloudflare.
- **R2**, file storage in two private buckets **[online]**: the runs' input logs, waiting to be replayed, and the item tables with each build's simulation.
- **Turnstile** **[online]**: the "are you a person" check at sign-in.
- **Email** **[online]**: the fallback sender for sign-in codes, after Resend.

The online server began there, as a Worker with D1 and Durable Objects, and moved to a rented machine on 25 November 2026 because the bill grew with every player. That's why its code still looks like a Worker's: [what running online play cost](../history/online-costs.md) tells the story.

## The dedicated server **[online]**

One strong machine (a Hetzner AX42 at the end) runs two things in Docker, under systemd, with Caddy in front:

**The online server** ([reference](../reference/online.md), [running it](../../deploy/selfhost.md)) is a Cloudflare Worker run by Miniflare, which stands in for Cloudflare on the machine's own disk.

- **The directory** is one SQLite database: accounts, sign-ins, the boards, the queue of replays.
- **Each account has two objects**, one for Softcore and one for Hardcore. An object holds that save and is the only thing that may change it, one change at a time.
- **It runs as several processes**, called shards. One holds the directory; the others share the accounts between them. A shard uses one processor core: [what the server is for, and why it needs cores](server.md).
- **The server owns the save.** The client doesn't upload a save. It asks for an action ("buy this", "move that"), and the server applies it with the same rules code and its own random seeds ([Save actions](../reference/save-actions.md)).

**The replay service** ([reference](../reference/replay.md)) takes a run's seed, its starting save and its inputs, plays them with no screen at many times real speed on the build the run was played on, and says whether the result matches what the player's game claimed.

## How an online run is proven **[online]**

1. The player starts a run. The server opens a ticket: a run id, the seed, the time.
2. While they play, the game sends its inputs in batches. The server checks each batch for what can't be true: time running too fast, items that couldn't have dropped.
3. The run ends. Its loot goes into the online save.
4. A run that would earn a place on the boards waits as "being checked". It's played again, by two other players' apps or by the replay service.
5. It matches, and the place counts. It doesn't, and the run is refused; a person decides anything beyond that ([Moderation](../runbooks/moderation.md)).

Most runs are never replayed. Only those that would place, and a random sample, are: replaying everything costs more machine than the game earns. Players' own computers do most of the checking: [how runs are checked](replays.md).

## Which server a build talks to

`src/game/online/config.ts` decides, from the build itself:

| Build | Server |
|---|---|
| A released build | `api.` your domain, while `src/game/online/opening.ts` `ONLINE_OPEN` is true. With it false, the menu has offline play alone |
| `npm run dev`, a preview, the Windows beta app | `api-staging.` your domain |
| `npm run dev` with `VITE_ONLINE_API` set | That address: your own machine, say |

`src/game/online/closing.ts` holds the closing dates. After them, a build offers offline play first and stops asking for a server. **If you open online play again, change those dates** ([and the texts that name them](../runbooks/shut-down.md#1-the-dates-in-a-release)), or your build will treat your server as closed.

## What still works after the close

| | After 31 December 2026 | After the servers go |
|---|---|---|
| Offline play, every class and mode | Works | Works |
| Extracting from Diablo II or D2R | Works | Works |
| Building and changing the game | Works | Works |
| App updates and downloads | From the operator's site, while it stays up | From yours, once `domain` is yours |
| Online play, boards, replays | Closed | Only if you run them |
| Copying an online save to offline | Until 31 January 2027 | No |
| REPORT | While its service is up | Only if you run it |

## Offline and online are apart on purpose

- **Offline**, the save is a file on the player's machine. They can edit it, and nothing stops them. An offline run calls no server.
- **Online**, everything starts from nothing on the server's save. An offline hero never goes online: nothing could prove how that hero was earned.

## Where to go next

- [Run the game](../start-here/run-the-game.md), [run a server](../start-here/run-a-server.md), [make a release](../start-here/make-a-release.md).
- [Every value you have to supply](../setup/README.md).
- [The runbooks](../runbooks/README.md), for a machine that's already up.
- [The code map](../reference/code-map.md), one line for every source file.
- [The history](../history/README.md): what was tried, and why it is the way it is.
