// Builds the website's own-files import (HOR-491) with esbuild, for vite.config.ts to serve in dev and emit in a
// build, beside the game:
//   sw.js               the service worker that serves d2/ from the player's stored files (tools/web/sw.ts)
//   import/worker.js    the import worker: stores the extraction, stamps it (tools/web/import-worker.ts)
//   import/lane.js      a lane of the extraction: tools/extract-*.ts over the browser's adapters (tools/web/lane.ts)
//   import/parts.json   each part's fingerprint (tools/extract-parts.ts), for the game's page to check the stamp by
// Classic scripts, not modules: StormLib's Emscripten knows a worker by importScripts, which only those have.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, type Plugin } from 'esbuild';
import { STEPS } from '../extract-all.ts';
import { extractParts } from '../extract-parts.ts';

/** Node's modules as the lanes have them in a browser (tools/web/node/). */
function nodeShims(root: string): Plugin {
  const shim = (name: string) => join(root, 'tools', 'web', 'node', name);
  const modules: Record<string, string> = {
    fs: shim('fs.ts'),
    path: shim('path.ts'),
    zlib: shim('zlib.ts'),
    crypto: shim('crypto.ts'),
    os: shim('stubs.ts'),
    worker_threads: shim('stubs.ts'),
    child_process: shim('stubs.ts'),
    url: shim('stubs.ts'),
    util: shim('stubs.ts'),
    stream: shim('stream.ts'),
  };
  return {
    name: 'node-shims',
    setup(b) {
      b.onResolve({ filter: /^(node:)?(fs|path|zlib|crypto|os|worker_threads|child_process|url|util|stream)$/ }, (args) => ({ path: modules[args.path.replace(/^node:/, '')] }));
    },
  };
}

/**
 * The code the browser's extraction runs the steps through (Node's APIs as tools/web/node/ has them, and the lane):
 * every part's fingerprint takes it in, so a change there extracts again. The service worker and the storage don't
 * change what's extracted.
 */
function adapterCode(root: string) {
  const hash = createHash('sha256');
  hash.update(readFileSync(join(root, 'tools', 'web', 'lane.ts')));
  const dir = join(root, 'tools', 'web', 'node');
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.ts')) hash.update(`${entry.name}\0`).update(readFileSync(path));
    }
  };
  walk(dir);
  hash.update(readFileSync(join(root, 'tools', 'open-install.ts')));
  return hash.digest('hex');
}

export interface OwnFilesBuild {
  /** Each file by its path in the site. */
  files: Record<string, Uint8Array>;
}

export async function buildOwnFiles(root: string, { minify = true } = {}): Promise<OwnFilesBuild> {
  const parts = await extractParts(root, adapterCode(root));
  const steps = STEPS.map(({ name, weight, reads, early }) => ({ name, weight, reads, early }));
  const define = {
    'process.env.NODE_ENV': '"production"',
    __D2_PARTS__: JSON.stringify(parts),
    __D2_STEPS__: JSON.stringify(steps),
    // The preview at /next/ (deploy/deploy.sh --preview): its extraction in its own folder (storage.ts ownRoot, HOR-7642).
    __D2_PREVIEW__: JSON.stringify(process.env.VITE_PREVIEW === '1'),
  };
  const bundle = async (entry: string) => {
    const result = await build({
      entryPoints: [join(root, 'tools', 'web', entry)],
      absWorkingDir: root,
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: ['chrome110', 'firefox115', 'safari16'],
      define,
      plugins: [nodeShims(root)],
      minify,
      write: false,
      logLevel: 'warning',
      // Under Node the lanes find their threads' file by import.meta.url; a browser's lanes start no threads.
      logOverride: { 'empty-import-meta': 'silent' },
    });
    return result.outputFiles[0].contents;
  };
  const [sw, worker, lane] = await Promise.all([bundle('sw.ts'), bundle('import-worker.ts'), bundle('lane.ts')]);
  return {
    files: {
      'sw.js': sw,
      'import/worker.js': worker,
      'import/lane.js': lane,
      'import/parts.json': new TextEncoder().encode(JSON.stringify(parts)),
    },
  };
}
