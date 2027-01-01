// The extraction's parts and their fingerprints (HOR-219, tools/extract/parts.ts), measured from the code each one runs.
// The setup-assets build (tools/browser/lib/build-setup-assets.mjs) ships them in extract-parts.json, and the website's
// own-files import builds them into its workers (HOR-491, tools/web/build.ts), so either re-extracts only the parts a
// new build extracts differently. Build-time only: it bundles with esbuild.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { build, type Plugin } from 'esbuild';
import { partFingerprints, type PartsFile } from './extract/parts.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { actStretches, farmStretch } from '../src/game/terrain.ts';
import { FRONT_END_STEPS, STEPS } from './extract-all.ts';

/**
 * Each part of the extraction (a step of STEPS) and its fingerprint: a hash of the code that step runs, bundled on
 * its own from its tools/extract-<area>.ts with the install readers (install.ts: the MPQs through StormLib, D2R's CASC
 * with its path map, FLAC decode and tables, HOR-494) and the context (lib.ts: palettes,
 * tables, manifests) every step works through. esbuild follows the imports and keeps only what's used, so a change to
 * shared code (the DC6/DCC decoders, the PNG writer, the tables) changes the fingerprint of every part that runs it,
 * and a comment changes none. The install readers count as their pins (PINNED_READERS). A part's fingerprint also
 * takes in those of the parts it reads (partFingerprints()). `salt`, when given, goes into every part's: the code around the steps that differs by where
 * they run (the website's browser adapters), so a change there extracts everything again there alone.
 */
/**
 * The install readers, fingerprinted as they were when pinned rather than as they are (HOR-820): how the bytes are
 * fetched from the player's disk (tried again when a read fails, the error's code kept) changes nothing a part
 * writes, and moving every fingerprint would make every player extract everything again (and pick their folder again,
 * on the website). Each is fingerprinted from its pin in tools/parts-pins/: the file as it was on main at b7b00e02, before HOR-820.
 * A change to one that does change what's extracted copies the file over its pin, so the parts it reaches move.
 *
 * The CASC reader and D2R's path map (casc/storage.ts, casc/archives.ts) are pinned the same way since HOR-916, as on
 * main at 3a19a251: reading Steam's static storage as well changes nothing a Battle.net or classic install extracts.
 * tests/partsPins.test.ts holds those two to their pins outside the static storage's code, so a change that does
 * reach the extraction fails there until it's copied over its pin.
 *
 * The PNG writer (png-workers.ts) is pinned since HOR-1897, as it was at 40aac17a: a step counting its own images to
 * wait for them changes when they're written, not what.
 */
export const PINNED_READERS: Record<string, string> = {
  'tools/install.ts': 'install.ts.pin',
  'tools/mpq.ts': 'mpq.ts.pin',
  'tools/sourcefs.ts': 'sourcefs.ts.pin',
  'tools/casc/node.ts': 'casc-node.ts.pin',
  'tools/casc/storage.ts': 'casc-storage.ts.pin',
  'tools/casc/archives.ts': 'casc-archives.ts.pin',
  'tools/png-workers.ts': 'png-workers.ts.pin',
};

/**
 * The acts, fingerprinted as they were when pinned (build 20261018.6): the floors and the automap read only their
 * layout from them (terrain.ts actStretches: which area follows which), but bundle all of each act, its bosses' life
 * and monster levels with it, so a balance change would make every player extract those two again for nothing.
 * tests/partsPins.test.ts checks the pins lay the acts out as the real files do; a change to the layout copies the
 * files over their pins, so the parts move.
 */
export const PINNED_ACTS: Record<string, string> = {
  ...Object.fromEntries(['act1', 'act2', 'act3', 'act4', 'act5', 'cows', 'index'].map((name) => [`src/game/acts/${name}.ts`, `acts-${name}.ts.pin`])),
  'src/game/monlvl.ts': 'monlvl.ts.pin',
};

const PINNED = { ...PINNED_READERS, ...PINNED_ACTS };

/** Loads each of PINNED from its pin; its imports resolve where the real file's do. */
function pinnedReaders(root: string): Plugin {
  return {
    name: 'pinned-readers',
    setup(b) {
      b.onLoad({ filter: /[\\/](tools[\\/](install|mpq|sourcefs|png-workers|casc[\\/](node|storage|archives))|src[\\/]game[\\/](acts[\\/]\w+|monlvl))\.ts$/ }, (args) => {
        const pin = PINNED[relative(root, args.path).split(sep).join('/')];
        if (!pin) return undefined;
        return { contents: readFileSync(join(root, 'tools', 'parts-pins', pin), 'utf8'), loader: 'ts', resolveDir: dirname(args.path) };
      });
    },
  };
}

export async function extractParts(root: string, salt = ''): Promise<PartsFile> {
  const code: Record<string, string> = {};
  await Promise.all(
    STEPS.map(async (step) => {
      // extractMonsters lives in tools/extract-monsters.ts: a step whose module is named otherwise fails here.
      const module = `./tools/${step.run.name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.ts`;
      const bundled = await build({
        stdin: {
          contents: [`export { ${step.run.name} } from '${module}';`, `export { openInstall } from './tools/install.ts';`, `export { createContext } from './tools/lib.ts';`].join('\n'),
          resolveDir: root,
          sourcefile: 'part.ts',
          loader: 'ts',
        },
        absWorkingDir: root,
        bundle: true,
        platform: 'node',
        target: 'node22',
        format: 'esm',
        define: { 'process.env.NODE_ENV': '"production"' },
        // The bundle names its modules by their paths from the checkout: through node_modules as it's linked (a
        // worktree's may be a link to the main checkout's), so the same code fingerprints the same anywhere.
        preserveSymlinks: true,
        plugins: [pinnedReaders(root)],
        write: false,
        logLevel: 'warning',
      });
      const hash = createHash('sha256').update(bundled.outputFiles[0].contents);
      if (salt) hash.update(`\0${salt}`);
      code[step.name] = hash.digest('hex');
    }),
  );
  const fingerprints = partFingerprints(code, Object.fromEntries(STEPS.map((step) => [step.name, step.reads])));
  return {
    parts: Object.fromEntries(STEPS.map((step) => [step.name, { fingerprint: fingerprints[step.name], manifests: step.manifests.map((name) => `${name}.json`) }])),
    frontEnd: FRONT_END_STEPS.map((step) => step.name),
  };
}

/** The acts' layout as the pins lay them out (PINNED_ACTS): each act's stretches, then the farm's. */
export async function pinnedLayout(root: string): Promise<string> {
  const bundled = await build({
    stdin: { contents: `export { actStretches, farmStretch } from './src/game/terrain.ts'; export { ACTS } from './src/game/acts/index.ts';`, resolveDir: root, sourcefile: 'layout.ts', loader: 'ts' },
    absWorkingDir: root,
    bundle: true,
    platform: 'node',
    format: 'esm',
    plugins: [pinnedReaders(root)],
    write: false,
    logLevel: 'warning',
  });
  const m = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);
  return layoutOf(m);
}

/** The acts' layout as the real files lay them out. */
export function realLayout(): string {
  return layoutOf({ ACTS, actStretches, farmStretch });
}

/** The layout terrain.ts gives: the same shape for the pins' and the real files'. */
function layoutOf(m: { ACTS: unknown[]; actStretches(act: number): unknown; farmStretch(act: number): unknown }): string {
  return JSON.stringify([...m.ACTS.map((_, act) => m.actStretches(act)), m.farmStretch(0)]);
}
