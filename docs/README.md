# The docs

Two kinds of doc live in this repo, and they're kept differently. **Living docs** say what is true of the game and its tools now, and change with the code, in the same commit. **Records** say what a day found, measured or decided, and stay as they were written.

<!-- covers:
  tools/docs.ts
  tools/docs/**
  tests/docs.test.ts
  .github/workflows/docs.yml
-->

## New here

| Doc | What it covers |
|---|---|
| [Start here](start-here/README.md) | The order to read and do things in |
| [Run the game](start-here/run-the-game.md) | From a fresh clone to playing |
| [Run a server](start-here/run-a-server.md) | The online server on your machine, then for other people |
| [Make a release](start-here/make-a-release.md) | An app for a friend, and the full path |
| [The whole picture](architecture/README.md) | The client, the VPS, Cloudflare, the online server and the replays: what each does and how they fit, and what still works after online play closed |
| [What the server is for](architecture/server.md) | What the online server does besides storing saves, why it needs cores, and why it moved from Cloudflare to one machine and then another |
| [How runs are checked](architecture/replays.md) | Proof by replay in plain words, and how players' own computers do most of it |
| [Every value you have to supply](setup/README.md) | Each key, address and id taken out of this repository: what it is, what uses it, how to get yours |
| [Contributing](../CONTRIBUTING.md) | How to send a change |
| [From the original author](../AUTHOR.md) | A note from framara, what they ask of you, and where to find them |

## Running it for other people

| Doc | What it covers |
|---|---|
| [The runbooks](runbooks/README.md) | The index: find the moment you're in |
| [Set up a server](runbooks/set-up-a-server.md) | From an empty Linux machine to an online server and its replays |
| [Back up and restore](runbooks/back-up-and-restore.md) | What is backed up, and putting back a save, an account or the whole server |
| [Moderation](runbooks/moderation.md) | From a refused run to its cause, and who may hide, show or ban |
| [Close online play](runbooks/shut-down.md) | Announce it, let players copy their saves, close, delete the data |

## The history

| Doc | What it covers |
|---|---|
| [The history](history/README.md) | What the project was, with its timeline |
| [Decisions](history/decisions.md) | What was chosen, why, and what it replaced |
| [Lessons](history/lessons.md) | What to know before touching each area, and what was tried and dropped |
| [Incidents](history/incidents.md) | What broke, why, and what changed after |
| [What running online play cost](history/online-costs.md) | The start on Cloudflare, its bill and the move off it; Resend, Google and Discord sign-in |
| [Releases](history/releases.md) | Every numbered build |
| [Open problems](history/open-problems.md) | Known and unfixed |
| [Ideas](history/ideas.md) | Designed or wanted, never built |
| [The ticket index](history/tickets.md) | A line for every `HOR-…` number in the code and docs |

## The living reference

**Playing:** what the game does, as a player meets it.

| Doc | What it covers |
|---|---|
| [Menus and controls](reference/menus-and-controls.md) | D2's front end and its menus, the mouse and keys, the gamepad, NEWS and REPORT |
| [The Rogue Encampment](reference/camp.md) | The camp between runs: its people, the heroes round the bonfire, the waypoint out |
| [A run](reference/runs.md) | Acts and bosses, the act's end, experience, level-ups and skills, monsters and elites, chests, shrines and the belt |
| [Items, the stash and Charsi](reference/items.md) | Gear and required level, drops and pickups, the inventory and stash, Charsi's shop and gamble |
| [Mercenaries](reference/mercenaries.md) | D2's hirelings: hiring at Kashya, the merc in a run, his death and resurrection, the save, measuring him |
| [Difficulties and the endgame](reference/progression.md) | Past Baal: one hero a class and her bank, Nightmare and Hell, the Terror tiers, the cow level |
| [Tools of the Trade](reference/tools-of-the-trade.md) | Charsi's run past Terror 100: waves on the River of Flame, a card a pick for the item's base and lines, the handicaps, The Smith, the crafted item and its online claim |
| [Saves](reference/saves.md) | Save and Exit, resuming, one tab at a time, save codes |
| [Save actions](reference/save-actions.md) | Every change to the save outside a run as an action, `apply(save, action)`, and what's still direct |
| [Cain's quests](reference/quests.md) | Deckard Cain's 24 quests: the table, how a run completes them, which runs count, the save's record |
| [Sound and music](reference/audio.md) | D2's sounds, ambience and music: levels, and what's fetched when |
| [Languages](reference/languages.md) | English, Korean and Simplified Chinese: where text is translated and the tests that hold it |
| [The leaderboard](reference/leaderboard.md) | The run record, its checks and the legit rules online play reads too; what the old service (retired 19 Dec 2026) did with them |
| [The online server](reference/online.md) | PLAY ONLINE's server, a Worker run on your own box: accounts and sign-in, one object per account and mode, the API, its environments |
| [Input logs and replays](reference/replay.md) | An act's input log (the turn, commands, checksums) and the headless replay that proves it |

**Building:** how the code is laid out and how to extend it.

| Doc | What it covers |
|---|---|
| [The code map](reference/code-map.md) | Every source file in `src/`, `tools/`, `desktop/`, `server/` and `online/`, one line each |
| [Building an act](reference/building-an-act.md) | An act from D2's roster: phases, events, behaviours, memory |
| [Adding a class](reference/adding-a-class.md) | A class module: skills, passives, art and sounds |
| [Debug parameters and diagnostics](reference/debug.md) | URL parameters, the console's `game`, COPY DIAGNOSTICS |

**Game files:** where the art and sound come from.

| Doc | What it covers |
|---|---|
| [Game files](reference/game-files.md) | The extraction from the player's Diablo II or D2R, what it writes, how monsters are packed |
| [Your own files on the website](reference/own-files.md) | The browser's own extraction: setup, picker, workers, storage, service worker |
| [The desktop app](reference/desktop.md) | The Electron app: finding Diablo II, building, signing, updates, Windows |
| [The Android APK shell](../tools/android/README.md) | The Android WebView shell: asset store, P2P sync, background play, sign-in, self-updates |

**Shipping:** how work reaches players.

| Doc | What it covers |
|---|---|
| [The project's rules](working.md) | The game's design rules, how class balance is judged, who decides what, heavy work, and learning what D2 really does |
| [Releasing](release.md) | The two tracks, the gates, changelog fragments, the server, previews, the hosted-files switch |
| [Writing](writing.md) | How every line of English reads: docs, tickets, changelog, comments, tests, commits |
| [The state of the balance](balance-state.md) | The newest balance report, written by `npm run balance:state`: each class and skill on the live leaderboard, the bot and the ladder, and buff proposals for what trails |
| [Working without the game files](cloud.md) | What works in a fresh clone, headless Chrome, the balance harness in Node, D2's tables |
| [Provenance](reference/provenance.md) | The ownership notice in every build |
| [Deploying](../deploy/README.md) | The deploy scripts and the server |
| [REPORT's server](../deploy/report.md) and [REPORT](report.md) | The in-game bug report and the Pages Function or Node service that files it in GitHub Issues |
| [The online server's deploys](../deploy/online.md) | Staging and live: their resources and secrets, the smoke, the replays' places, the alerts (their Cloudflare Workers deleted 19 Dec 2026, HOR-9552) |
| [The online server on your own box](../deploy/selfhost.md) | How it runs there under Miniflare: each binding's stand-in, the capacity measured, the shards, the update script and its rollback, the backups |
| [The watchdog](../deploy/watchdog.md) | `deploy/watchdog.sh` (HOR-9386): the VPS checks the server's box every 30 s and, after 5 min of silence outside a planned hold, presses its power button through Hetzner Robot; setting it up, pausing it, testing it |
| [A second replay computer](../deploy/pc-replay/README.md) | A spare Windows PC as a replay place after the box (HOR-8299): Docker Desktop, the Cloudflare Tunnel, pausing and checking it |
| [The stage](../deploy/stage.md) | `tools/stage.ts`: an update played on your own computer first, with an update mid-play, heavy and load players and bots; its red cases |
| [The beta update's runbook](../deploy/beta-update.md) | How staging's online server gets a new build on the box (`tools/selfhost/update-live.sh --env staging`, `tools/selfhost/box-beta.sh update`); the beta update's script and its gates, retired 19 Dec 2026, and what of them still stands |
| [The Windows beta app](../deploy/beta-app.md) | "D2 Survivors Beta" (HOR-8709): built from batch/next beside the live app, its own identity and feed, COPY MY LIVE SAVE, and the beta server beside live's at the lowest CPU weight (`tools/selfhost/box-beta.sh`) |
| [The live release's runbook](../deploy/live-release.md) | `deploy/live-release.sh`: a live release's installers (`--skip-server`, live's online server by `tools/selfhost/update-live.sh`), each gate's time and rollback, what players see on Discord |
| [The plain website](../deploy/site.md) | d2s.smurfiez.com since the takedown (HOR-8691): the wiki, the leaderboard, Discord, Ko-fi and the downloads, with no picture, font or game file; its build and audit, the local preview and putting it up |
| [The old leaderboard's server](../deploy/leaderboard.md) and [its design](design/2026-10-24-leaderboards.md) | The VPS service the first boards ran on, retired 19 Dec 2026, and what of it stays in the repo |
| [Taking the site down](takedown.md) | The takedown, ready beforehand |
| [LEGAL.md](../LEGAL.md) | The notices: what the project is and isn't, and whose files it never holds |

[README.md](../README.md) is the front door and [AGENTS.md](../AGENTS.md) the short rules an AI assistant reads first.

## The records

Dated docs, one folder per kind: what an audit found, what a balance run measured, what a design proposed, on the day. They're the *why* behind the code and the place for numbers that were true then. They are never brought up to date: when a record's finding changes the game, the living doc that covers it says what is true now, and may link the record.

| Folder | What's in it |
|---|---|
| [audits/](audits/) | Code audits of one system each (combat, items, skills, chests...) and what they found; [why players skip some skill modifiers](audits/2026-10-26-skill-modifiers.md), with the leaderboard's numbers and the ladder's (HOR-3455) |
| [balance/](balance/) | Balance and pacing reports; `ladder.md`, `skill-ladder.md` and `mod-ladder.md` are written by `npm run balance:ladder`; `<date>-state.md` and `.json` by `npm run balance:state`, with `state-latest.json` its newest JSON |
| [design/](design/) | Specs, research and handovers |
| [items/](items/), [perf/](perf/), [rough-edges/](rough-edges/), [visuals/](visuals/) | Studies of one area on a day |
| [tools/harness/reports/baseline/](../tools/harness/reports/baseline/) | A harness run kept as a baseline |

A new record goes in its folder as `<YYYY-MM-DD>-<topic>.md`. Only its links are checked, so it stays as written.

## How the docs stay alive

1. **Each living doc names its code.** A comment under its title lists, as globs, the files whose change could make it wrong:

   ```md
   <!-- covers:
     src/game/camp*.ts
     src/game/waypoint*.ts
   -->
   ```

2. **A commit that changes that code asks about the doc.** `npm run docs:affected` lists each doc whose code your working tree changes (`-- --base origin/main` for a whole branch). Read the doc against the change. Fix what it now says wrong or misses, and commit it with the change. If it still holds, say so on a line of the commit message: `Docs: camp.md still holds (only the camera's easing changed)`. `tools/docs/hook.ts` is the same question as a Claude Code hook: set up as a `PreToolUse` hook on Bash, it refuses the commit until it's answered. It asks about the wiki too ([release.md](release.md#the-wiki), HOR-4598).
3. **The checks keep them green.** `npx vitest run` runs `tests/docs.test.ts`, and CI runs it on every push to main and every pull request (`.github/workflows/docs.yml` runs `npm run docs:check` alone for a change of docs only). It fails when:
   - a link's file or `#anchor` is gone (in any doc, records too);
   - a living doc names a path that isn't there (`src/game/camp.ts`, a bare `camp.ts`, `tools/casc/`; what git ignores, such as `public/d2/` or `dist/`, is allowed);
   - a name written beside its file isn't in that file any more: `` `upgrades.ts` `AUTO_SPLIT` ``, `` `camp.ts` CLOSED ``, `` `LAIRS` in `src/game/areas.ts` ``;
   - an `npm run` names no script of package.json's, or a `covers` glob matches nothing;
   - the code names a doc or a heading that's gone: `docs/release.md, "Who does what"`, `docs/release.md#the-gates`;
   - a living doc isn't in this index.

   A source file missing from the code map is printed as a note by `npm run docs:check`, never a failure.
4. **Drift shows.** `npm run docs:status` lists each living doc with the commits that changed its code since the doc last changed, most first: the place to start a review.

### With every change

- **Behaviour a doc describes changed:** update the doc in the same commit, in the present tense: what is, not what was.
- **Something new:** add it to the doc that covers its area, and its files to that doc's `covers`. A new area gets a new doc in `reference/`, listed here, with its own `covers`.
- **A new source file:** its line in [the code map](reference/code-map.md).
- **A renamed or removed file or name:** `npx vitest run` names every doc that still mentions it.
- **A record:** never edited to match the code (a link that broke may be fixed).

### Writing a living doc

- Say what is true now, briefly and concretely, in the docs' own voice: D2's names (Charsi, the Blood Moor, monstats.txt), ticket refs in parentheses for where a fact came from (HOR-1129). [Writing](writing.md) has the rules every line follows.
- Name code so the check can hold it: a path in backticks, a name right after its file (`` `meta.ts` `resetHero` ``) or as `` `NAME` in `file.ts` ``.
- Link rather than repeat: one doc owns each fact, the others link it. Link a record for the measurements and the why.
