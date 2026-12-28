# The licence notice and the build's marks

What every build of the game, the website and the desktop app says about where it came from (HOR-9404).

<!-- covers:
  src/provenance.ts
  tools/provenance/**
  LICENSE.txt
  tools/code-notice.ts
  tests/provenance.test.ts
-->

Nothing here is hidden, collected or sent, and nothing behaves differently on another site. Added at build time by `tools/code-notice.ts` (the notice) and `tools/provenance/notice.ts` (the marks):

- **The notice** (`CODE_NOTICE`): the copyright line, the licence (the D2 Survivors Community Licence 1.0) and what it covers. `LICENSE.txt` opens with it and holds the licence whole; it goes to the root of the website's build and the plain site, into app.asar and beside it. Every script and style sheet starts with the notice as a `/*! … */` comment (`codeBanner`), which a minifier keeps. Every HTML page gets a comment in its head, and the plain site's footer says it in English and Korean. The licence asks whoever shares a copy to keep the line that starts with "Required Notice:", so that line comes first.
- **The project's mark** (`PROJECT_MARK`, src/provenance.ts), the same in every build. This repository's is `d2s-community`; a fork can pick its own, so its builds are told apart from others'.
- **The release's mark** (`releaseMark`): `d2s-r-` and 12 hex digits, the project's mark and the full commit hashed. The same commit always gives the same mark. It is in each page's `d2s-origin` meta, the origin record, and the notices of the files whose names carry no content hash (the desktop app's main.cjs, preload.cjs and setup screen).
- **The origin record.** `markOrigin()` sets a frozen `globalThis.__D2S_ORIGIN__` (software, site, both marks, a one-line notice) as a page starts, for anyone to read in the browser's console. Nothing reads it back, and it is outside the simulation, so replays don't depend on it.
- **Caching.** A file named by its content's hash gets the same notice in every release, with the project's mark alone, so an unchanged file keeps its name and its bytes. The notice goes on a script before it is named (`vite.config.ts` `postBanner`, esbuild's `banner`; HOR-9710).

The first project also had a private tool that compared a suspected copy of the game with its releases. It isn't in this repository: anyone may fork the game and release their own version, and lets framara know when they do ([LICENSE.txt](../../LICENSE.txt)).
