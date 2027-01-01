# Run the game

From a fresh clone to playing, in about twenty minutes. Most of that is the extraction.

<!-- covers:
  package.json
  tools/extract.ts
  vite.config.ts
-->

## What you need

- **Node 22.18 or later** (`.nvmrc`). The tools are TypeScript files that Node runs directly.
- **Your own Diablo II with Lord of Destruction 1.14**, or **Diablo II: Resurrected**, installed. Nothing of Blizzard's is in this repository, and nobody may give you theirs.
- **ffmpeg** on Windows and Linux, for the sound. A Mac uses its own `afconvert`.
- About 3 GB free.

## 1. Install

```bash
npm ci
```

The fork installs no desktop runtime; the optional Electrobun shell lives in `tools/electrobun/` and has its own dependencies.

## 2. Check that it's healthy

```bash
npx tsc
```

```bash
npx vitest run --maxWorkers 2
```

Both pass with no game files: the tests that need Diablo II's tables skip themselves. The full run takes about ten minutes on a laptop.

## 3. Extract your Diablo II

```bash
node tools/extract.ts "/path/to/Diablo II"
```

This writes the art, sounds and tables into `public/d2/`, which git ignores. It reads a D2R install the same way. [Game files](../reference/game-files.md) has its options and what each part is.

Skip this and the browser version still runs, with plain shapes, no sound and a bare class list in place of the menus and the camp. That's enough to look around, but not to judge anything. The browser port's setup screen extracts the player's own files into OPFS instead ([Your own files on the website](../reference/own-files.md)).

## 4. Play

```bash
npm run dev
```

Open `http://localhost:5173/play/`. The address without `/play/` is the old landing page.

The first time, a page asks which files to use. **Press HOSTED FILES:** here that means the `public/d2/` you just extracted, and its warning about going away is meant for the old website. USE MY OWN FILES reads a Diablo II folder in the browser instead.

A development page takes parameters that put you where you want to be: `/play/?class=sorceress&god` is a Sorceress who can't die. [Debug parameters](../reference/debug.md) lists them all.

**The browser port's build and dev harness:** `npm run setup:assets` builds the setup screen, extractor worker and part fingerprints into `work/dist/`; `npx vite build --outDir work/dist/web` builds the web tree; `node tools/browser/lib/build-src.mjs` rebuilds and verifies the replay browser worker against `replay.lock.json`; `node tools/browser/serve.mjs --api-base <url> --build <id>` serves the full site on `http://127.0.0.1:5299/play/` ([tools/browser/README.md](../../tools/browser/README.md)). **The Electrobun shell** (`tools/electrobun/`) wraps the deployed site as a desktop app ([its README](../../tools/electrobun/README.md)).

## 5. Know where online play points

`npm run dev` looks for a staging server at `api-staging.` your domain. The domain is a placeholder, so PLAY ONLINE fails until you [run a server](run-a-server.md). Offline play never calls one.

## When something's wrong

| You see | Do |
|---|---|
| "Unknown file extension .ts" | Your Node is older than 22.18 |
| Coloured shapes and no sound | `public/d2/` is empty or half done: run step 3 again |
| The extraction finds no install | Give it the folder that holds the `.mpq` files, or D2R's own folder |
| A test about tables fails after an extraction | The extraction is older than the code: run it again |

## Where to go next

- [The code map](../reference/code-map.md): a line for every source file. `src/game/Game.ts` is the heart of it.
- [CONTRIBUTING.md](../../CONTRIBUTING.md): how to send a change.
- [Working without the game files](../cloud.md): the balance harness, headless Chrome, and D2's tables without an install.
