# The live release's runbook

> **Fork note (unused upstream doc):** This fork does not use upstream's VPS/Electron scripts, `.env.deploy`, or `api.d2s.smurfiez.com`. For live fork deploys (Cloudflare Pages + `https://d2s-api.smurfiez.com`), use [tools/browser/README.md](../tools/browser/README.md), [.opencode/skills/game-update/SKILL.md](../.opencode/skills/game-update/SKILL.md), and `../d2-private-server/AGENTS.md`.

How a new build reaches the players: the desktop app's four installers (Mac for Apple silicon and for Intel, Windows, Linux), and the online server in the same go. One script runs the app's part, `deploy/live-release.sh`. It runs every check in order, says what each does and how long it takes, and stops at the first failure with the way back. Players meet one announced interruption of online play, about 5 minutes long. Then the app updates itself.

<!-- covers:
  deploy/live-release.sh
  online/test/liveRelease.test.ts
-->

If you release only the offline app, with no online server, `deploy/downloads.sh` alone is enough ([README.md](README.md#the-commands)). The parts about holding online matter only while you run a public server.

**The operator decides when to release.** Nobody else starts one, and no script does it by itself.

## Before your first release

The script comes from the original project's own setup. It expects:

- **A Mac,** for the signed and notarized Mac app.
- **Git branches** `main` and `batch/next` on `origin`. `batch/next` gathers what ships next.
- **`D2S_WORKTREES`,** a folder for git worktrees, set in your shell. Without it, they go beside your main checkout. The batch branch's own checkout is expected at `$D2S_WORKTREES/batch`.
- **Files git doesn't have,** in the main checkout or that batch checkout: `public/d2` (your extraction), `public/landing` (`node tools/landing-shots.ts`), the fonts in `public/fonts-ko`, `public/fonts-zh` and `public/fonts-zh-tw` (`node tools/korean-fonts.ts`, `node tools/chinese-fonts.ts`), `.env.deploy` and `node_modules`.
- **A live online server** ([Set up a server](../docs/runbooks/set-up-a-server.md)), and its `ONLINE_LIVE_ADMIN_KEY` in `.env.deploy`.

## Running it

From a terminal:

```bash
deploy/live-release.sh --skip-server --dry-run
```

```bash
deploy/live-release.sh --skip-server --stage
```

- **`--skip-server` is always needed.** The script refuses to run without it. Its old gates 3 to 5 updated a server on Cloudflare that no longer exists (HOR-9552). The server is updated by `tools/selfhost/update-live.sh`, in [the short hold](#the-short-hold).
- **Where it works.** It makes a worktree for the day, `release-<YYYYMMDD>`, on a branch `release/live-<date>`: `origin/main` with `origin/batch/next` merged (`tools/merge.ts`). It runs its own copy there. What that worktree holds is what ships. If the merge stops, resolve it there, commit, and run again. To go on with a release on a later day, name its folder with `--worktree <dir>`, or a new one is made.
- **One word, typed once.** It asks for `release` at the start, and nothing after that. Never let a program type the answer.
- **Without a terminal,** `D2S_OWNER_WORD` replaces the typed word. It must hold the operator's written approval for this release: their words, where and when, at least 20 characters. Set it for that one run, never in `.env.deploy`. The scripts print it in place of the prompt. `npm run online:mod`'s changes on live always need a person at a terminal.
- **What you see.** Everything is on the screen, and in `$D2S_WORKTREES/lead/tmp/live-release-<build>.log`. Each gate opens with its name, time and rollback, and closes with `ok`. The run ends with a RESULT line.
- **One heavy job at a time.** It takes a lock (`tools/heavy-lock.sh`) for the whole run, and waits if another job holds it.

| Option | What it does |
|---|---|
| `--dry-run` | Every check, and nothing changed |
| `--stage` | Uploads the installers without going live, and stops there |
| `--from <gate>`, `--to <gate>` | Resume at a gate, or stop after one ([Running again](#running-again)) |
| `--notes <file.md>` | Your own patch notes for Discord's #changelog, in place of the changelog's lines ([release.md](../docs/release.md#desktop-only-releases-after-the-20-nov-takedown)) |
| `--worktree <dir>` | The release's folder |

`--dials`, `--skip-downloads`, `--rehearse` and `--rehearse-rollback` belong to the retired gates and are refused.

## The gates

| Gate | What runs | Time | Rollback |
|---|---|---|---|
| 0 | The release worktree, its git-ignored files linked, nothing uncommitted, the extraction and the fonts current, the keys in `.env.deploy` | a minute | nothing changed |
| 1 | `npx tsc`, `npx tsc -p desktop`, the whole test suite, the balance check, the wiki's stale pages (a note) | about 25 min | nothing changed |
| 2 | The changelog folded, the installers built and checked, `deploy/downloads.sh --dry-run` with its smoke gate | about 40 min | nothing live: the commit and the tag stay local until gate 6 |
| 3-5 | Retired. The server's part is `update-live.sh`'s | | |
| 6 | `deploy/downloads.sh`: the simulation into live's buckets, the upload, the swap, the tag pushed, the feeds checked, Discord. With `--stage`, the upload alone | about 4 min | `deploy/rollback.sh`; staged: nothing live |
| 7 | The feeds checked again, missing replay kits put, the balance baseline, the website, `main` and `batch/next` pushed, a checklist | a few minutes, and 15 s a kit | none: it's live |

The times are from a 2026 Mac. Online stays open through all of these.

### 0. The release checkout

Only links are made. `public/d2` comes from the batch checkout first, since the tests ran on it. A missing file stops the run with the command that makes it. It prints what ships since live's build.

### 1. The checks

Everything runs before any player is warned. The balance check plays this commit against `tools/harness/heroes/baseline.json` ([release.md](../docs/release.md#the-balance-check)): FAIL stops the release, and a difference is listed.

### 2. Fold and build

The changelog is folded once. A commit that already has a build tag isn't folded again, and only the installers missing from `release/` are built. A Mac build counts only with both its `.dmg`s, notarized (`xcrun stapler validate`). Then `deploy/downloads.sh --dry-run` plays the smoke gate.

### 3-5. The server's gates, retired

Their code is still in the script and can't be reached.

### 6. The installers

The smoke gate isn't played again if it passed on this very commit and build in the last 6 hours (`--reuse-smoke`, HOR-9080). The apps ask for updates when they open, when they come to the front and every 30 minutes. They download in the background and offer RESTART TO UPDATE on the main menu.

### 7. After

- **The replay kits** (HOR-9290). A run can only be checked on the build that played it, so live needs a kit of every released build. This gate finds the builds that lack one and puts it, each from a worktree at its tag (`tools/replay/liveKits.ts put-missing live`). It stops while one is still missing. Once five kits were forgotten, and about 19,000 replays waited ([online.md](online.md#players-apps-on-other-builds-replay-kits)).
- **The shapes of the shipped code** (`tools/replay/chunkPut.ts`, HOR-9710), by which the server notices an edited copy ([online.md](../docs/reference/online.md#saves-from-an-outside-script)). A failure is a note.
- **The balance baseline** saved for this build and committed.
- **The website** (`deploy/site.sh`, [site.md](site.md)), built from the same commit. A failure is a note. Set up its first time by hand.
- **`origin/main` and `origin/batch/next`** moved forward to the release. If one changed meanwhile it's left alone, and the run says to merge.
- **A checklist:** the tickets that shipped, any switch to turn on by hand, and the release worktree to remove (`git worktree remove --force <it>`) once nothing is left.

## The short hold

Only the swaps need online closed (HOR-9080). So everything slow goes before, and the hold is one command. An early release that mixed the two held players for 30 minutes.

**Before the hold,** with players playing:

```bash
deploy/live-release.sh --skip-server --stage --worktree <release worktree>
```

It uploads the installers to `releases/<build>.partial` on the VPS, where nothing serves them, and ends with the hold's command. Then play every mode once on the new server and the new app, with the beta server ([release.md](../docs/release.md#the-server-and-the-apps-go-live-together-1-dec)): `node tools/replay/modesGate.ts staging`, while staging is held on the release's build.

**The hold,** from the release worktree with `.env.deploy` loaded:

```bash
sh tools/selfhost/update-live.sh --in 10 --for 10 --min-build <build> --installers <build>
```

1. It checks that the checkout is this build's commit and that the installers are staged. You type `live`.
2. It builds the image on the box. Players play on.
3. It warns them (`--in` minutes ahead), then holds online.
4. One restart puts in the new server, `MIN_BUILD=<build>` and the database's migrations.
5. It checks every shard, then live through Cloudflare. Then `deploy/downloads.sh --swap` puts the installers live.
6. It opens online, prints the message for Discord and takes one look at the first minutes.

**Right after:**

```bash
deploy/live-release.sh --skip-server --from 7 --worktree <release worktree>
```

It checks the feeds first, and stops if the hold never swapped the installers. Then it posts to #changelog.

**The way back at each step:**

| When it fails | What happens |
|---|---|
| Before the hold | Nothing live changed. Staging again replaces the upload |
| Checks, image or warning | Nothing changed. If players were already warned: `npm run online:mod -- update clear --env live --reason "no update"` |
| The new server doesn't answer | It rolls back by itself, still held: the env file and the image before. Then it opens with a message that says so |
| The installers' swap fails | It rolls back by itself: the installers, the env file and the image before |
| The swap worked, and a later check found a problem | Online stays **held**, and it prints both ways on. You decide |
| After the open | `deploy/rollback.sh` for the installers, and the server's image by hand ([Rollback](selfhost.md#rollback)) |

**The rule behind it:** the new server and the new installers go live inside the same hold, and every way back puts both back.

**Rehearse it first,** on the beta server and a scratch folder on the VPS, never on live:

```bash
bash deploy/downloads.sh --stage --rehearsal-site /home/deploy/rehearse/d2s.smurfiez.com --rehearsal-from <release worktree>
```

```bash
sh tools/selfhost/update-live.sh --env staging --in 1 --for 10 --min-build none --installers <its build> --rehearsal-site /home/deploy/rehearse/d2s.smurfiez.com --rehearsal-from <release worktree> --rehearse-rollback
```

The second fails the swap on purpose and must end with `ROLLED BACK`. Then stage again, and run it without `--rehearse-rollback` to see it go through.

## What players see

`update-live.sh` prints the messages to post, in English and Korean, with the update's own times (`online/maintenance.ts`). They speak in the first person, as the operator. An example:

**Warned** (post it then):

> Online update at 23:10 UTC (08:10 KST). I'm pausing online play then until about 23:25 UTC (08:25 KST). Finish your run or SAVE AND EXIT before then: your hero is kept. No new runs start in the last 2 minutes. The app updates itself: when its main menu offers RESTART TO UPDATE, press it to play the new version. I'll post here when it's open.

> 온라인 업데이트가 23:10 UTC (한국 시간 08:10)에 시작됩니다. 그때부터 23:25 UTC (한국 시간 08:25) 무렵까지 온라인 플레이를 잠시 멈춥니다. 그 전에 런을 끝내거나 SAVE AND EXIT 하세요. 영웅은 그대로 남습니다. 마지막 2분 동안은 새 런을 시작할 수 없습니다. 앱은 스스로 업데이트됩니다. 메인 메뉴에 "업데이트를 위해 재시작"이 보이면 눌러서 새 버전으로 플레이하세요. 열리면 여기에 다시 알릴게요.

**Open:**

> Online is back. The app updates itself: when its main menu offers RESTART TO UPDATE, press it to play the new version. Thanks for waiting!

> 온라인이 돌아왔습니다. 앱은 스스로 업데이트됩니다. 메인 메뉴에 "업데이트를 위해 재시작"이 보이면 눌러서 새 버전으로 플레이하세요. 기다려 주셔서 감사합니다!

- **Running long:** it prints a message with the new time.
- **Rolled back:** two messages, that you're putting the old version back, then that online is open as it was. Post the last one it prints.
- **#changelog** gets the patch notes from gate 7.

## Rollback first

Roll back only if the update breaks the game or new runs.

- **The server:** `update-live.sh` does it by itself during the hold.
- **Installers already live:** `deploy/rollback.sh --dry-run`, then `deploy/rollback.sh`. An app that already updated keeps the new build, because the updater never goes back. So fix and release again. If the new app breaks something online, close online first: `npm run online:mod -- shut --env live --reason "..."`.

## Rollback by hand, while held

`update-live.sh` prints the commands when it leaves online held ([Rollback](selfhost.md#rollback)). `node online/maintenance.ts live release <state>` opens online only if the update shut it. If you shut it yourself, only you open it.

## Running again

`deploy/live-release.sh --skip-server --from <gate>` goes on from there. Every gate before it must have passed on this commit, and gates 1 and 2 within the last 6 hours. The passes are in `release/live-release/gates`.

- **Gate 6 failed with nothing uploaded:** `--from 6`.
- **Gate 7 stopped on a replay kit:** fix what it says, then `--from 7`. Only the missing kits are put.
- **You committed a fix:** every gate runs again.

## The dry run

It runs gate 0's links, all of gate 1, and `deploy/downloads.sh --dry-run` with its smoke. It says what the rest would do, and changes, uploads and pushes nothing. Before the installers are built, it notes that they're missing and goes on. It ends with `RESULT: the dry run passed every gate: nothing on live changed`.

## Its test

`online/test/liveRelease.test.ts` runs the whole script in a scratch worktree with every tool replaced by a stand-in. After changing the script, run that test, then the dry run.

## What it doesn't cover

- **The beta:** [beta-update.md](beta-update.md).
- **An honest clear on live.** Live has no test key. The proof is gate 1's suite, the smoke gate and the beta.
