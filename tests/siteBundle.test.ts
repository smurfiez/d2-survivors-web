// The plain website's scripts (HOR-9496): bundled as tools/site/build.ts bundles them, none takes in the game's code that
// names the hosted game's files (d2url.ts) or reads the extraction's Warlock (warlockInstalled.ts, a top-level fetch of
// d2/warlock.json), and each passes the site's audit (pages.ts auditFile). In 20261216.2 the leaderboard reached both
// through classes/trees.ts, and the site's build refused its own bundle; tsc and the other tests never built it.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { expect, test } from 'vitest';
import { auditFile } from '../src/site/pages.ts';

const ENTRIES = ['home', 'leaderboard', 'wiki', 'notes'];
const NEVER = ['src/game/d2url.ts', 'src/game/classes/warlockInstalled.ts'];

test("the site's build bundles these entries", () => {
  const source = readFileSync('tools/site/build.ts', 'utf8');
  const listed = [.../entryPoints: \{(.*)\},\n/.exec(source)![1].matchAll(/(\w+): `\$\{ROOT\}src\/site\/(\w+)\.ts`/g)];
  expect(listed.map((m) => m[1]).sort()).toEqual([...ENTRIES].sort());
  for (const m of listed) expect(m[2]).toBe(m[1]);
});

test("the site's scripts hold none of the game's hosted files", { timeout: 120_000 }, async () => {
  const bundled = await build({
    entryPoints: Object.fromEntries(ENTRIES.map((e) => [e, `src/site/${e}.ts`])),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    write: false,
    outdir: 'dist-site-test/assets',
    metafile: true,
    loader: { '.ts': 'ts', '.css': 'css', '.woff2': 'file' },
    assetNames: 'fonts/[name]-[hash]',
    logLevel: 'silent',
  });
  const inputs = Object.keys(bundled.metafile.inputs);
  for (const file of NEVER) expect(inputs, file).not.toContain(file);
  const scripts = bundled.outputFiles.filter((f) => f.path.endsWith('.js'));
  expect(scripts).toHaveLength(ENTRIES.length);
  for (const script of scripts) expect(auditFile(`assets/${script.path.split('/').pop()}`, script.text)).toBeNull();
});
