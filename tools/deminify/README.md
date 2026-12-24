# tools/deminify

Deminifies the extracted D2 Survivors web bundle so the fork's client JS is
readable while we port and patch it. It works on a local copy only and never
touches the stock install.

## Input / output

| Path | What |
| --- | --- |
| `extracted/desktop/dist/web` | input: your local extract (gitignored) |
| `work/deminified/web` | output: deminified copy (gitignored, local-only) |

Both directories are local state. The extracted bundle and any deminified
output are third-party proprietary content - **never commit them**. The output
keeps the same file names and ESM export/import names, so the page still loads
it as-is.

## Usage

```bash
cd tools/deminify && npm install --ignore-scripts
node tools/deminify/deminify.mjs            # defaults: --in extracted/desktop/dist/web --out work/deminified/web
```

`--ignore-scripts` is required: webcrack pulls an `isolated-vm` native
dependency whose build fails on Node 26 (and its install script is not needed
for deminifying).

Other options: `--in <web dir>` and `--out <dir>` override the defaults.

To play the deminified bundle locally:

```bash
node tools/browser/serve.mjs --port 5299   # serves work/deminified/web at /play/ and /d2/* from local data
```

See `tools/browser/serve.mjs` and `tools/browser/lib/routes.mjs` for the dev
harness (falls back to the raw extract if `work/deminified/web` is absent).

## How it works

Each `.js` chunk under the output directory gets two passes:

1. **`rename.mjs`** - Babel scope-aware rename of minifier-mangled bindings
   (1-2 character locals/params) and import aliases to readable, unique names
   (e.g. `fn3`, `obj4`; import aliases become `<chunk-stem>_<export>`,
   e.g. `game_default`). Public import/export names are never changed, so
   cross-chunk imports keep resolving.
2. **webcrack** (`unminify` only: `unpack`/`deobfuscate`/`jsx` off) - formats
   the renamed source back to readable code.

Files that fail either pass are reported and skipped; the script exits nonzero
if any chunk failed.