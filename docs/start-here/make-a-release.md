# Make a release

> **Fork note (unused upstream doc):** This fork does not use upstream's VPS/Electron scripts, `.env.deploy`, or `api.d2s.smurfiez.com`. For live fork deploys (Cloudflare Pages + `https://d2s-api.smurfiez.com`), use [tools/browser/README.md](../../tools/browser/README.md), [.opencode/skills/game-update/SKILL.md](../../.opencode/skills/game-update/SKILL.md), and `../d2-private-server/AGENTS.md`.

An app other people can install. The short version first, then the full one with updates and online play. You don't need permission. **When the public can download it,** [let framara know](../../AUTHOR.md).

<!-- covers:
  desktop/dist.ts
  tools/changelog.ts
  src/game/online/opening.ts
-->

## An app to hand to a friend

No server, no signing, no update feed.

1. **Set who you are:** `node tools/project.ts set domain=… author=… desktopAppId=…` ([the settings](../setup/README.md#1-the-settings-projectjson)). A build made with the placeholders looks for updates at an address that doesn't exist, which does no harm.
2. **Turn online play off,** if you run no server: `ONLINE_OPEN = false` in `src/game/online/opening.ts`. The menu then has offline play alone.
3. **Commit,** then build for the system you want:

   ```bash
   npm run desktop:dist:win -- --trial
   ```

   Also `desktop:dist` for a Mac, on a Mac, and `desktop:dist:linux`. The packages land in `release/`. `--trial` makes no build tag and leaves the changelog alone. A trial app calls itself `dev`, and a live server refuses it online play.

Windows warns about the unsigned installer. A Mac refuses an unsigned app: [sign it](../setup/README.md#7-signing-the-mac-app).

**Korean and Chinese** use the system's fonts in a trial package, unless you made Diablo II: Resurrected's own first, from your install: `tools/korean-fonts.ts` and `tools/chinese-fonts.ts` ([Languages](../reference/languages.md) has their arguments and the tool that unpacks the Korean ones). Those fonts are Blizzard's, the one thing in a package that is. To ship nothing of theirs, leave them out.

## A real release

What the full path adds: a numbered build, notes for players, an update feed the installed apps read, and a way back.

**You need a Mac and a paid Apple Developer account.** `deploy/downloads.sh` sends out all three systems together, and refuses a Mac app that isn't signed and notarized. Even its `--dry-run` talks to your VPS over ssh. Without them, hand people the trial packages above.

**Once:**

- [Every value](../setup/README.md) sections 1, 2 and 7, and `node tools/project.ts check` passing.
- [The VPS](../../deploy/README.md), serving `/download/`.
- If you renamed the app or moved to a new Electron: [tell your server](../setup/README.md#1-the-settings-projectjson), or it refuses the app.
- If you host online play: [your server](run-a-server.md#for-other-people), `ONLINE_OPEN = true`, and `src/game/online/closing.ts` with your own dates.
- The files git ignores, made on the release machine: `public/d2/` (the extraction), the Korean and Chinese fonts (a real release is refused without them: to go without, change `desktop/verify-package.ts`), and `public/landing/` (`node tools/landing-shots.ts`), which the smoke test looks at.

**Each time:**

1. **Every change has its line for players** in `changes/<ticket>.json` ([Changelog fragments](../release.md#changelog-fragments)).
2. **The checks:** `npx tsc`, `npx tsc -p desktop`, `npx vitest run`. If balance moved, `npm run balance:check`.
3. **The wiki is current:** `npm run wiki:stale` lists the pages to read again. The first time it lists every page, because they were checked against commits this repository doesn't have. Read each against the code it names, then mark it: `node tools/wiki/stale.ts --mark <file>`.
4. **Fold the changelog.** This numbers the build and commits:

   ```bash
   node tools/changelog.ts release --next --commit
   ```

5. **Build all three,** from that commit: `npm run desktop:dist`, `npm run desktop:dist:win`, `npm run desktop:dist:linux`.
6. **Rehearse.** It checks everything, plays the smoke test and uploads nothing:

   ```bash
   deploy/downloads.sh --dry-run
   ```

7. **Release,** from your own terminal: `deploy/downloads.sh`. It uploads beside the live build, then switches over in one step.
8. **Look for yourself:** an installed app updates and plays; a fresh download installs.

`deploy/live-release.sh` runs steps 2 to 8 as one command, with online play's part. It was built around one person's machines, so read [its runbook](../../deploy/live-release.md) before you trust it with yours.

**To go back:** `deploy/rollback.sh`. Apps that already updated keep the new build, so fix forward for them.

## With an online server

The server and the apps have to match, so they go out together:

- **The server first gets the build's simulation,** or no run of that build can be proven. `deploy/downloads.sh` puts it.
- **The update is announced, then short.** [The short hold](../../deploy/live-release.md#the-short-hold) is the order that got it down to minutes.
- **Try it on a second server first.** [The beta's update](../../deploy/beta-update.md).
- **Keep every build's replay kit** ([why](../../deploy/online.md#players-apps-on-other-builds-replay-kits)).

[Releasing](../release.md) has the whole of it: the branches, the gates and what each one is for.
