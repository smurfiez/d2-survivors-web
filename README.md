# d2-survivors-web

A browser port (fork) of D2 Survivors: the game runs in the browser only - no
Electron, no Node runtime for game logic - with in-browser extraction of the
player's own Diablo II / D2R files gating play, client-side replay verification,
a private server for online play, and touch-first support for phones and tablets.

Status: **planning**. Design and implementation plan live under `docs/superpowers/`.

## Documents

- Design: [`docs/superpowers/specs/2026-12-24-browser-port-design.md`](docs/superpowers/specs/2026-12-24-browser-port-design.md)
- Implementation plan (22 tasks, 6 swarm waves): [`docs/superpowers/plans/2026-12-24-browser-port.md`](docs/superpowers/plans/2026-12-24-browser-port.md)

## Ground rules

- **No game files in this repo.** The D2 Survivors game bundle and extracted
  Diablo II data are third-party/proprietary content and are never committed
  here; they are read from the player's own installations, locally. `extracted/`
  and all data directories are gitignored.
- **Browser-only runtime.** Everything that runs runs in the browser. The static
  HTTP origin and the private server are infrastructure, not game code.
- **Fork.** Client, server, build ids and auth flow are ours; the stock game
  release is only the starting point.
- **Extraction gates play.** No local extraction (or account that extracted
  once) means no play.
- **Online is build-matched.** Offline play runs whatever data the player has;
  online requires the client build to equal the server's accepted build.

## Layout (planned)

```
tools/browser/   dev harness, shim, service worker, in-browser extractor, replay worker
tools/deminify/  local deminifier for the extracted web bundle (output stays gitignored)
docs/superpowers/  design specs and implementation plans
```

Dev harness: `node tools/browser/serve.mjs` (see `tools/deminify/README.md`
for producing the deminified bundle it serves).

## License

TBD - original code in this repo only; third-party game content is not included.
