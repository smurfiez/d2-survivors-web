// The online server's bundle (HOR-7088): worker.ts and the game's code it brings, into dist/worker.js, which wrangler
// deploys (wrangler.toml's [build] runs this first). The game's modules are the browser's: what they import for the
// page alone is stood in for here, never run on the server. A font, image or sound imported for its URL is an empty
// string; Pixi, which the save actions reach only through modules that also draw, is an object whose every part does
// nothing. `import.meta.env` is a live build's. node online/build.ts [--meta]: --meta also writes dist/meta.json.
import { build, type Plugin } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const here = import.meta.dirname;
const game = join(here, '../src');

/** Every file under `dir` ending .ts. */
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));

/**
 * Pixi's stand-in: each name the game's modules import from it (read from their source), one object that does nothing
 * whatever is read off it, called or built from it, and a class may extend it.
 */
function pixiStandIn(): string {
  const names = new Set<string>();
  for (const file of sources(game)) {
    for (const match of readFileSync(file, 'utf8').matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'pixi\.js'/g)) {
      for (const part of match[1].split(',')) {
        const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
    }
  }
  const exports = [...names].map((name) => `export const ${name} = none;`).join('\n');
  return `const none = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : none),
  apply: () => none,
  construct: () => none,
});
${exports}
export default none;`;
}
const ASSET = /\?(url|raw|inline|worker)$|\.(css|woff2?|ttf|png|jpe?g|webp|gif|svg|wav|mp3|ogg)$/;

const pageOnly: Plugin = {
  name: 'page-only',
  setup(b) {
    b.onResolve({ filter: ASSET }, (args) => ({ path: args.path, namespace: 'asset' }));
    b.onLoad({ filter: /.*/, namespace: 'asset' }, () => ({ contents: 'export default ""', loader: 'js' }));
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi.js', namespace: 'pixi' }));
    b.onLoad({ filter: /.*/, namespace: 'pixi' }, () => ({ contents: pixiStandIn(), loader: 'js' }));
  },
};

/**
 * D2R's rules (HOR-4429, d2rRules.ts): what that file reaches by a relative import, bundled again in a `d2r` namespace,
 * so the game's modules are a second set with their own state, their warlockInstalled.ts saying he's in. Packages stay
 * one copy (they hold no game state); a page-only import is the stand-in it is in the classic copy.
 */
const D2R_ENTRY = join(here, 'd2rRules.ts');
const WARLOCK_SWITCH = 'export const warlockFiles: WarlockFiles | null = await read();';
const d2rCopy: Plugin = {
  name: 'd2r-copy',
  setup(b) {
    b.onResolve({ filter: /^\./ }, (args) => {
      if (args.namespace !== 'd2r' && args.importer !== D2R_ENTRY) return undefined;
      return { path: resolve(dirname(args.importer), args.path), namespace: 'd2r' };
    });
    b.onLoad({ filter: /.*/, namespace: 'd2r' }, (args) => {
      let contents = readFileSync(args.path, 'utf8');
      if (args.path.endsWith('/classes/warlockInstalled.ts')) {
        if (!contents.includes(WARLOCK_SWITCH)) throw new Error(`build.ts: ${args.path} no longer reads its switch as \`${WARLOCK_SWITCH}\``);
        contents = contents.replace(WARLOCK_SWITCH, 'export const warlockFiles: WarlockFiles | null = { installed: true, rows: {} };');
      }
      const loader = args.path.endsWith('.json') ? 'json' : args.path.endsWith('.js') || args.path.endsWith('.mjs') ? 'js' : 'ts';
      return { contents, loader, resolveDir: dirname(args.path) };
    });
  },
};

const result = await build({
  entryPoints: [join(here, 'worker.ts')],
  outfile: join(here, 'dist/worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  conditions: ['workerd', 'worker', 'browser'],
  target: 'es2023',
  define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', VITE_PREVIEW: '' }), __BUILD__: JSON.stringify('online server') },
  plugins: [pageOnly, d2rCopy],
  metafile: true,
  logLevel: 'warning',
  legalComments: 'none',
});
if (process.argv.includes('--meta')) writeFileSync(join(here, 'dist/meta.json'), JSON.stringify(result.metafile));
const bytes = Object.values(result.metafile.outputs).reduce((sum, out) => sum + out.bytes, 0);
console.log(`online/dist/worker.js: ${(bytes / 1024 / 1024).toFixed(2)} MB`);
