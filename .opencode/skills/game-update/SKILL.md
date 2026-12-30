---
name: game-update
description: Use when the operator asks to update, release, deploy, or hotfix the D2 Survivors game to live, or to keep the live server and its replays in sync with a new build - including announcing the update in game and deploying when the announced time arrives.
---

# Game update (live release, server and replays in sync)

One chain keeps live's server image, `MIN_BUILD`, desktop installers, replay simulation, sim pack, D2 tables and replay kits on the same commit. The scripts already do the work; this skill runs them in the right order and stops at the right gates.

**Authority.** Run live changes only on the operator's explicit go for this window in the conversation. A request to plan, review or dry-run stops after the dry run. Every non-dry script here (`live-release.sh --stage` / `--from 7`, `update-live.sh`, `liveKits.ts put-missing live`) refuses without a person's terminal unless `D2S_OWNER_WORD` holds the operator's written approval for that run: their exact words plus where and when they said them, at least 20 characters, e.g. `"<their words>" (operator, OpenCode session, 2026-12-29 14:02 UTC)`. Set it in the environment of that run only (export it in the same shell block). Never store it in `.env.deploy`, never invent it. One session drives the live window.

**Never** run `wrangler deploy --env live` or `deploy/online.sh live`: the server runs on the box and is updated only by `tools/selfhost/update-live.sh`.

**Run from a clean release worktree of the shipping commit**, never the dirty main checkout. `deploy/live-release.sh` makes or reuses one under `$D2S_WORKTREES` (or beside the checkout) and links the git-ignored files it needs.

## What stays in sync

| Piece | Put by | Checked by |
| --- | --- | --- |
| Server image + `MIN_BUILD` + migrations | `update-live.sh --min-build <build> --installers <build>` | every shard `/health`, then live `/health` through Cloudflare |
| Installers + update feeds | `deploy/live-release.sh --skip-server --stage`, swapped inside the hold (`downloads.sh --swap`) | `feeds.ts verify` in gate 7 |
| Build simulation `builds/<build>.sim.gz`, sim pack, D2 tables | `deploy/downloads.sh` step 6 during `--stage` (`bundle.ts put live --id <build>`, `online/tables.ts live`) | `node tools/replay/bundle.ts check live --id <build>` |
| Replay kits (`kits/<build>.json`) for players' apps | `deploy/live-release.sh --skip-server --from 7` (gate 7, `liveKits.ts put-missing live`) | `node tools/replay/liveKits.ts missing live` prints nothing |

The server image commit, the `build/<build>` tag and the staged installers must be the same commit. `update-live.sh` refuses otherwise.

## 0. Preflight

```bash
curl -s https://api.d2s.smurfiez.com/health          # "ok":true, "environment":"live"
ls .env.deploy                                        # main checkout; worktree links it at gate 0
git status --short                                    # main checkout; worktree is made clean by gate 0
```

If `.env.deploy` is missing from the main checkout, stop: it must be created there from `.env.deploy.example` with the operator's keys (never invented, never printed). `update-live.sh` and gate 0 refuse without it.

If another release window is running, do not start a second. Heavy jobs (tests, builds, harness) do not overlap the window.

Decide the notice and hold times before touching live:

- `--in <N>`: minutes from the in-game notice to the hold. Default `10`. If the operator asks for a specific clock time, remember `update-live.sh` sets `at = warn time + N` after its image build; start early enough that the notice's `at` lands at or before the requested time, and report the actual `at` the script announces. Never promise a time different from the notice.
- `--for <M>`: estimated minutes online is held. Default `10` for a normal release (actual hold is about 2-5 minutes).

## 1. Dry run, then stage (no notice, no downtime)

```bash
deploy/live-release.sh --skip-server --dry-run
```

Wait for `RESULT: the dry run passed every gate: nothing on live changed`. Fix any failure before going on.

```bash
export D2S_OWNER_WORD='<operator approval>'
deploy/live-release.sh --skip-server --stage --worktree <release worktree>
```

The dry run needs no `D2S_OWNER_WORD`; the real run does unless a person is at the terminal. This runs the checks, folds the changelog, builds installers, plays the smoke gate, puts the release simulation + sim pack + tables into live's buckets (verified by `bundle.ts check live`), and uploads installers to `releases/<build>.partial`. Nothing served changes. Capture from the `RESULT` line:

- `<build>` (e.g. `20261229.1`)
- `<release worktree>`
- the hold command it prints

If the process stops before gate 6 finishes: nothing live changed. Fix and rerun `--stage` with the same worktree. If the commit changed, the full gates run again.

## 2. Modes gate on staging (before the hold)

Required for a release that updates the online server. From the release worktree with `.env.deploy` loaded:

```bash
set -a; . ./.env.deploy; set +a
export D2S_OWNER_WORD='<operator approval>'
sh tools/selfhost/update-live.sh --env staging --in 1 --for 10 --min-build none --keep-held
node tools/replay/modesGate.ts staging        # about 20 min
```

Staging must be held on the release's build while `modesGate` runs. On PASS:

```bash
node online/maintenance.ts staging release <held-...json printed by update-live.sh>
```

On FAIL or error: put staging back on its previous image using the way-back lines `update-live.sh` printed, then fix. Never touch live after a failed modes gate. If the operator's release is app-only and cannot change server or replay behavior, the modes gate may be skipped only with their agreement.

## 3. Announce in game, wait, deploy at the announced time

Run from the release worktree with `.env.deploy` loaded. This single command warns players in game (`online/maintenance.ts warn`), waits until the announced `at`, holds online, swaps the server image + `MIN_BUILD` + migrations, checks every shard and Cloudflare, swaps the staged installers, rolls back everything by itself on failure, and opens online:

```bash
set -a; . ./.env.deploy; set +a
export D2S_OWNER_WORD='<operator approval>'
sh tools/selfhost/update-live.sh --in <N> --for <M> --min-build <build> --installers <build>
```

Because it sleeps for `N` minutes and then deploys, run it only if the process will survive to the end (background or persistent shell with output teed to a log); stay in the window until it exits. Do not start another live command while it runs.

After the warn step has printed the notice (verify if in doubt):

```bash
npm run online:mod -- update --env live
```

The notice must show `update.at` and `update.back` matching what the script announced. Report the printed English and Korean Discord messages and the announced times to the operator. Players see the notice in game at 10, 5 and 1 minutes before the hold; no new run starts in the last 2 minutes.

Expected ending: `== live's online server is d2s-online:<commit>, MIN_BUILD <build>, the installers <build> live`. If it ends `ROLLED BACK`, the old version is open; relay the printed rolled-back message. If it leaves online held, report the printed state file and both way-back/open commands; the operator decides.

**If the command dies before the hold while the notice is up**, clear the notice within a minute or the server will start refusing new runs at the notice's time:

```bash
npm run online:mod -- update --env live
npm run online:mod -- update clear --env live --reason "no update"
```

Then rerun the hold (the staged upload is still there).

## 4. Sync replays: gate 7, immediately after the open

```bash
export D2S_OWNER_WORD='<operator approval>'   # same run's approval; gate 7 puts kits into live
deploy/live-release.sh --skip-server --from 7 --worktree <release worktree>
```

Gate 7 verifies the feeds, puts the replay kit of every released build live lacks one for (this build included, from its `build/<build>` worktree), and stops before cleanup while any kit is still missing. It then puts chunk shapes, saves the balance baseline, builds the site, pushes `main` and `batch/next`, and prints the checklist. If it stops on a kit, fix what it names and rerun `--from 7`; only the missing kits are put.

Do not call the release finished before gate 7 passes: a build without a kit strands old-build replay jobs.

## 5. Verify sync

From the release worktree with `.env.deploy` loaded (or the main checkout for read-only checks):

```bash
node tools/replay/bundle.ts check live --id <build>
node tools/replay/liveKits.ts missing live          # must print nothing (any build id = missing kit)
node deploy/feeds.ts live-build https://d2s.smurfiez.com   # must print <build>
curl -s https://api.d2s.smurfiez.com/health         # "ok":true, "environment":"live"
npm run online:mod -- update --env live             # no update notice left
npm run online:mod -- replays --env live            # queue/leases sane, no stuck backlog
npm run online:mod -- alerts --env live             # no players-blocked alert firing
```

Housekeeping after the live deploy: `node tools/wiki/stamp.ts <build>`, commit `src/wiki/published.json`. Close the shipped tickets and remove the release worktree once the checklist is done:

```bash
git worktree remove --force "<release worktree>"
```

## When it fails

| Where it stopped | What is live | Action |
| --- | --- | --- |
| Dry run, checks, build, stage | Nothing served changed; staged `.partial` and pre-put simulation are harmless | Fix, rerun stage; a new commit reruns all gates |
| Modes gate on staging | Live untouched; staging still held | Put staging back with printed way-back lines; fix; do not open live |
| Hold before the notice took | Nothing changed | Fix and rerun the hold command |
| While waiting for the announced time | Notice may still be up | Check `online:mod -- update --env live`; clear with `update clear --env live --reason "no update"`; rerun |
| New server or installer swap fails | Script rolls back server, `MIN_BUILD` and installers, opens on the old version | Relay the rolled-back Discord message; fix forward with a new commit |
| Swap worked, later check failed | Online stays held, new server up | Use the two printed ways: open as is, or roll everything back while held |
| After the open | New version live | Roll back only if it breaks the game or new runs: server by hand (`deploy/selfhost.md#rollback`), installers `deploy/rollback.sh --dry-run && deploy/rollback.sh`; if the new app breaks online, `npm run online:mod -- shut --env live --reason "..."` first. Apps that updated keep the new build: fix forward |
| Gate 7 stops on a kit | Installers and server live; replay kit missing | Fix what it names, rerun `--from 7` |

Reference runbooks: `deploy/live-release.md`, `deploy/selfhost.md`, `deploy/beta-update.md`, `docs/release.md`.
