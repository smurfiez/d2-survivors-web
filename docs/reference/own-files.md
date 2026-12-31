# Your own files on the website

The website playing from the player's own Diablo II or D2R, extracted once in the browser: the hosted-files switch, the setup, the picker, the extraction's workers, storage and the service worker.

<!-- covers:
  src/game/ownFiles/**
  src/game/site.ts
  src/game/d2url.ts
  public/site.json
  tools/web/**
  tools/install-check.ts
  tools/open-install.ts
  tools/sourcefs.ts
  tools/casc/locate.ts
  tools/harness/own-files.ts
  play/setup.html
  vite.config.ts
-->

The website plays from the player's own Diablo II as the desktop app does, from a classic 1.14 install or a Diablo II: Resurrected one, extracted in the browser instead of downloaded from the site's `d2/` (HOR-491, HOR-494, part of HOR-484). The extraction is the one in [Game files](game-files.md), run in Web Workers.

## The hosted-files switch

The website serves none of Diablo II's files (HOR-497). `/site.json`, one small file on the server, still says so: `src/game/site.ts` reads it once as the page starts, and off is the default ([docs/release.md](../release.md#the-hosted-files-switch)).

- **Off**, as the website has it: the page asks the server for no `d2/` file (`src/main.ts` refuses one unless the player's own files are in use). A browser without own files gets [the end page](#the-end-page) in place of the game, whatever the device (`src/game/ownFiles/gate.ts` `route`, HOR-5702). When the browser shim (`tools/browser/shim/index.js`) or the Android APK shell ([the Android shell](../../tools/android/README.md)) already serves a whole active generation at `d2/`, `__d2ShimActive` is `true` and `ownFilesGate` enters `PLAY` regardless of the switch or device check. Own files picked on a browser that can import play as before; stored files that aren't whole, or that a new build extracts differently, still go to the setup to extract again. The setup offers USE MY OWN FILES… and DESKTOP APP. A player who played with the hosted files once and reaches the setup without the end page is told there that the game runs on their own files now and their heroes are safe (`moved.ts`); the end page marks that notice shown.
- **On**, as a local server has it (`site.ts` `urlDecides`): the page plays the checkout's `public/d2`. A first plain visit goes to the setup, which offers HOSTED FILES beside the player's own: on your machine, that's the `public/d2` you extracted. Its warning that they're going away was the old website's. `?hosted=0` shows the website's way anywhere.
- D2R's Korean and Chinese fonts (`public/fonts-ko`, `public/fonts-zh`, `public/fonts-zh-tw`; `tools/korean-fonts.ts`, `tools/chinese-fonts.ts`, HOR-8561, HOR-8586) don't go to the website either: `deploy/deploy.sh` takes them out, and those languages fall to the system's fonts there until the player's own files are in. The desktop app carries its own copy ([Languages](languages.md)).

## The end page

With the hosted files off, the game's page without the player's own files shows one page in plain DOM (`plain.ts`, HOR-5702), with nothing of Blizzard's on it: the site's icon, Metamorphous and EB Garamond, D2's gold on black. Nothing on it leads into the game.

- "The hosted version is no longer available", then the way on: USE MY OWN FILES… (the setup, with the page's `?hosted=` carried along) where the browser can import; on a browser that can't, why not instead (play on a computer, or in a recent Chrome, Edge, Firefox or Safari). GET THE DESKTOP APP goes to the website's download section (`moved.ts` `DOWNLOAD_PAGE`).
- **The save.** Where a Softcore save is stored, DOWNLOAD MY SAVE saves the same file SAVES exports (`saveTransfer.ts` `downloadSaveFile`, `saveFileName`) and COPY AS A CODE copies its code (shown in a box to copy by hand where the clipboard is refused). SAVES' Import, in the desktop app or another browser, reads either ([saves.md](saves.md#moving-a-save)). Where a Hardcore save is stored, the page says "Hardcore saves stay where they're played: they can't be exported or imported." and offers nothing of it (the owner's line, HOR-3532). A browser with neither shows no save part.
- **Nothing written.** The page reads Softcore's save alone: `main.ts` fixes its mode as Softcore's (`saveMode.ts` `fixMode`) without settling the stored mode, so a player whose last page was Hardcore's comes back to Hardcore once their own files are in. `endedSave.ts` makes the code from the stored save with `loadSave` and `saveCode`, as SAVES does, and writes no save. An export notes the day for SAVES' reminder (`keepSave.ts` `noteExported`), as SAVES' does.
- `?hosted=0` shows it on any server; `?saves` still opens SAVES alone, with Import, from the setup's SAVES.

## The setup screen

- `play/setup.html` (`src/game/ownFiles/setup.ts`) sits beside the game at `/play/`. It comes up on a first plain visit to `/play/` (no query, nothing chosen yet) on a desktop browser that can import, and from the end page's USE MY OWN FILES… or with stored files that need extracting again; from Options → GAME OPTIONS → GAME FILES (outside a run), with `?setup`, and whenever the stored files need extracting again.
- Its first screen on a local server is short: "Play with your own Diablo II files: faster, no download.", USE MY OWN FILES… and HOSTED FILES with its warning, and a small How it works link. How it works is a panel (BACK, Esc, the pad's B) with the rest: the MPQs it needs as the desktop app names them (`tools/install-check.ts` `CLASSIC_MPQS`: d2data, d2char, d2sfx, d2exp, patch_d2; music and speech optional), the space it keeps (about 1.1 GB, `ownFiles/setup.ts` `NEEDED_BYTES`), the browsers (desktop Chrome, Edge, Firefox and Safari), D2R from Battle.net or Steam, SAVES and the hosted files.
- A warning that stops the player shows where it happens: too little space for the site on the first screen, a wrong folder (named, with what it lacks) once picked.
- A good folder reads "Diablo II found" or "Diablo II: Resurrected found" (its sounds and music are D2R's), with EXTRACT and CHANGE FOLDER; then the progress, with CANCEL; then PLAY. With files stored it offers PLAY, EXTRACT AGAIN… and REMOVE FROM THIS BROWSER.
- It wears the desktop app's looks (`src/setup/ember.ts`, then `d2look.ts` once the front end is read from the install, in seconds), as a page of the site with its header bar and footer (HOR-730, `src/landing/setup-look.css`). Before the front end is read no D2 font may be used, so it is set in Metamorphous and EB Garamond (SIL OFL), self-hosted from `src/game/ownFiles/fonts/` with their licences; Hangul falls to D2R's Korean fonts.

## Picking the folder

- `picker.ts` uses the File System Access API's `showDirectoryPicker()` where there is one (Chrome, Edge), and keeps its handle in IndexedDB so a later build can read the folder again; elsewhere (Firefox, Safari) `<input type="file" webkitdirectory>`. `?picker=input` forces the input.
- The install may be below the folder picked: a Steam library or its `steamapps/common` (HOR-865, `tools/casc/locate.ts`), up to three folders down.
- `detectInstall()` (`tools/install-check.ts`, page-safe) tells a classic folder from a D2R one by its paths alone: Battle.net's `.build.info` beside `Data/data`, or Steam's `Data/.build.config` beside its archives (HOR-916); a classic folder missing an MPQ is told which. Only the files the extraction reads are kept: the top level's MPQs, or D2R's storage (`install-check.ts` `installReads()`).

## The extraction

- **Workers.** `tools/web/import-worker.ts` hands the steps (`tools/extract-all.ts` STEPS) to up to four lanes (`tools/web/lane.ts`; half the cores, or the setup's `?lanes=`) as `tools/lanes.ts` does under Node, and stores what they write. The lanes run `tools/extract-*.ts` as they are, over Node's APIs as `tools/web/node/` gives them: `fs` writes go to the import worker, `zlib` is pako's synchronous deflate (the fast level, as the desktop app's), `crypto` a synchronous SHA-1/SHA-256, audio stays WAV, and each lane writes its own PNGs. The rest of Node they import (`os`, `worker_threads`, `child_process`, `url`, `util`) is `stubs.ts`'s: one core, no memory to count on (`tools/lanes.ts` `memoryForLanes`, HOR-1897), no threads or programs. A name a bundled module imports that the stubs lack fails the site's build, which tsc and the tests don't run, so `tests/webStubs.test.ts` follows the bundles' imports and holds each name to the stubs.
- **The file source** is the same seam the D2R reader uses (HOR-492): an install is a `FileSource` (`tools/casc/source.ts`: `open`, `read` by range, `list`), and `tools/open-install.ts` opens it as the extractors' `Archives`: the MPQs through StormLib's WASM, reading the picked files through `tools/sourcefs.ts` (an Emscripten file system over the FileSource, as StormJS's build has no WORKERFS), or D2R's CASC through `tools/casc/archives.ts`.
- **D2R's Exocet.** A D2R install brings Exocet itself: the Interface step stores it as `fonts/exocet.otf` among the player's files, and the HTML text wears it (`webFont.ts`), where a classic install's is traced from D2's bitmap font. The website's build never serves a `d2/fonts/` (`vite.config.ts` drops it).
- **Measured:** a classic install stores about 1.07 GB in Chrome (HOR-491); the real D2R install took 56-58 s in 3 lanes for 1.51 GB (D2R's sounds as WAV), and a run after it made no request to `d2/` (HOR-494).

## Storage and updates

- The files go into the Origin Private File System under `d2/` (`tools/web/storage.ts`), beside `d2-stamp.json`, a stamp like the desktop app's (`tools/extract/parts.ts`) with each part's fingerprint. Setup asks for persistent storage (`navigator.storage.persist()`). The preview at `/next/` shares the live site's origin: its build (`VITE_PREVIEW`, `tools/web/build.ts`'s `__D2_PREVIEW__`) keeps its files and stamp under `d2s-next/` instead (`storage.ts` `ownRoot`, HOR-7642), so live and the preview never see each other's parts.
- A build that extracts some parts differently sends the player to setup to extract only those again, and stored files that lost some, to extract them all again, from the folder picked last time (HOR-867, `src/game/ownFiles/refresh.ts`): with no click where the browser still lets the page read its kept handle, one click (UPDATE GAME FILES, then the browser's prompt) where it asks first, and in Firefox and Safari, which keep no handle, by picking that folder again (the page names it). The game then starts.
- The import worker and its lanes load under the page's own build (`importer.ts` `importWorkerUrl()`, HOR-975), so a worker the browser cached from the build before never stamps old parts as current. Item files older than the game (uniques with no art or stats, `staleItems.ts`, but for our own, which no extraction holds, `ownUniques.ts` `isOwnUnique`; or runewords with no base that takes a socket, `runewordsWithoutSockets`, HOR-4274; or runewords with no properties of their own, `runewordsWithoutProps`, HOR-4922, which never drop) mark the stored Items part outdated, once a build, and setup extracts it again. Tables extracted without runewords (`runewordsOff`, HOR-4432: none read from runes.txt, or no base takes a socket) are played as they are, the reason in the report's log.

## Serving

- `sw.js` (`tools/web/sw.ts`) answers the game's `d2/…` requests from the stored files, byte ranges included, at the same URLs, once they're whole, this build's and in use (the stamp's `enabled`). Then a file not stored is a 404, never a request to the site. Only while the stored files aren't in use (none, or switched off for the hosted files while the switch is on) do `d2/` requests go on to the network. The setup page gets the stored files whatever the stamp says, so it wears the front end before the rest is in. Nothing but `d2/` goes through the worker.
- Which files a browser plays with is `d2s:files` in localStorage, `own` or `hosted` (`choice.ts`); the own files are in use when it says `own` and the service worker controls the page (a hard reload bypasses it). `d2url.ts` drops the hosted copy's hashes and WebP twins for them, deciding as the page loads; a page the service worker takes over only after that (the gate waits for it) loads once more under it (`gate.ts` `startsAgain`, HOR-2524), or it would ask for WebP names the player's files don't have and draw the plain class select with no heroes.

## Building and testing

- The bundles (`sw.js`, `import/worker.js`, `import/lane.js`, `import/parts.json`) are built by esbuild from `vite.config.ts` (`tools/web/build.ts`), at the site's root beside `d2/`; the dev server builds them on first request. The desktop app's build leaves them out (`D2_IMPORT=off`). A change to the browser adapters (`tools/web/lane.ts`, `tools/web/node/`, `tools/open-install.ts`) goes into every part's fingerprint, so the website alone extracts everything again.
- `npx vite build`, then `node tools/harness/own-files.ts --install "/path/to/Diablo II"`, proves it end to end in one muted headless Chrome: a fresh profile goes to setup, extracts, plays a run with no request reaching the server's `d2/`, a second visit plays without extracting again, and a part made outdated is extracted alone again (screenshots and `report.json` in `tools/harness/reports/own-files/`). `?debug` on the setup puts `window.ownFiles` on the page for it.
