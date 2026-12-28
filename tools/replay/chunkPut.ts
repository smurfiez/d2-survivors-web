/**
 * The shapes of the chunks a build shipped, put where the server reads them (HOR-9710, online/src/shippedChunks.ts): each
 * script of the game's page in the packed apps, its lines' lengths and its `.act(` calls' places, as
 * `chunks/<file>.json` in the environment's private RUNS bucket. An edited copy of a chunk is told by them. About 1 KB a
 * file; our own code's measurements, nothing of Blizzard's.
 *
 *   node tools/replay/chunkPut.ts put staging|live --release <release/> --build <id> [--dry-run]
 *   node tools/replay/chunkPut.ts put staging|live --web <a build's web/ folder> [--dry-run]
 *
 * `--release`: read out of every app.asar unpacked there, each of build <id>. `--web`: an older build's page built again
 * from its tag; a chunk's name is its content's hash, so the same name is the same file. Live's put from a person's
 * terminal alone, as every live step.
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chunkKey, OUR_CHUNK, shapeOf, type ChunkShape } from '../../online/src/shippedChunks.ts';
import { putObject } from '../selfhost/r2Put.ts';
import { tempDir } from '../tempDir.ts';
import { deployEnv } from './bundle.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** An app.asar's files by path, those `want` takes: a pickled JSON tree after two 32-bit sizes, then the bytes. */
export function asarFiles(file: string, want: (path: string) => boolean): Map<string, string> {
  const fd = openSync(file, 'r');
  try {
    const read = (length: number, at: number) => {
      const bytes = Buffer.alloc(length);
      readSync(fd, bytes, 0, length, at);
      return bytes;
    };
    const head = read(16, 0);
    const base = 8 + head.readUInt32LE(4);
    const found = new Map<string, string>();
    interface Node {
      files?: Record<string, Node>;
      size?: number;
      offset?: string;
    }
    const visit = (node: Node, at: string) => {
      for (const [name, child] of Object.entries(node.files ?? {})) {
        const path = at ? `${at}/${name}` : name;
        if (child.files) visit(child, path);
        else if (child.offset !== undefined && want(path)) found.set(path, read(child.size ?? 0, base + Number(child.offset)).toString('utf8'));
      }
    };
    visit(JSON.parse(read(head.readUInt32LE(12), 16).toString('utf8')) as Node, '');
    return found;
  } finally {
    closeSync(fd);
  }
}

/** Every app.asar under `dir`. */
const asarsIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? asarsIn(join(dir, e.name)) : e.name === 'app.asar' ? [join(dir, e.name)] : []));

/** An app's version (2026.1219.1) as its build's id (20261219.1). */
const buildOf = (version: string) => version.replace(/^(\d{4})\.(\d+)\./, (_, year: string, day: string) => `${year}${day.padStart(4, '0')}.`);

/** The shapes of the chunks among `sources`: one name twice must be one content, and one of them the game's. */
export function shapesOf(sources: Iterable<[file: string, source: string]>): Map<string, ChunkShape> {
  const seen = new Map<string, string>();
  for (const [file, source] of sources) {
    if (!OUR_CHUNK.test(file)) continue;
    if ((seen.get(file) ?? source) !== source) throw new Error(`two different files are named ${file}: a name no longer says its content`);
    seen.set(file, source);
  }
  const shapes = new Map([...seen].map(([file, source]) => [file, shapeOf(source)] as const));
  if (![...shapes.values()].some((s) => s.acts?.length)) throw new Error("no chunk holds Game.act's calls (online/src/shippedChunks.ts shapeOf): the page's build has changed its shape");
  return shapes;
}

/** The page's chunks in a release's apps, every one of them build `build`'s. */
export function releaseChunks(dir: string, build: string): [string, string][] {
  const asars = asarsIn(dir);
  if (!asars.length) throw new Error(`${dir}: no app.asar there`);
  return asars.flatMap((asar) => {
    const files = asarFiles(asar, (path) => path === 'package.json' || /(^|\/)web\/assets\/[^/]+\.m?js$/.test(path));
    const { version } = JSON.parse(files.get('package.json') ?? '{}') as { version?: string };
    if (buildOf(version ?? '') !== build) throw new Error(`${asar} is build ${buildOf(version ?? '?')}, not ${build}`);
    files.delete('package.json');
    return [...files].map(([path, source]): [string, string] => [path.slice(path.lastIndexOf('/') + 1), source]);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
  };
  const [what, target] = args;
  const [release, build, web] = [opt('release'), opt('build'), opt('web')];
  if (what !== 'put' || (target !== 'staging' && target !== 'live') || !(web || (release && build))) {
    console.error('usage: node tools/replay/chunkPut.ts put staging|live --release <dir> --build <id> | --web <dir> [--dry-run]');
    process.exit(2);
  }
  const dry = args.includes('--dry-run');
  if (target === 'live' && !dry && !(process.stdin.isTTY || (process.env.D2S_OWNER_WORD ?? '').length >= 20)) throw new Error("put live: from a person's terminal only");
  if (dry && !web && !existsSync(release!)) {
    console.log(`would put the shapes of build ${build}'s chunks, once ${release} holds its apps`);
    process.exit(0);
  }
  const assets = web && join(web, 'assets');
  const shapes = shapesOf(assets ? readdirSync(assets).map((f): [string, string] => [f, OUR_CHUNK.test(f) ? readFileSync(join(assets, f), 'utf8') : '']) : releaseChunks(release!, build!));
  const names = [...shapes].filter(([, s]) => s.acts).map(([file, s]) => `${file} the game's, ${s.lines.length} lines and ${s.acts!.length} act calls`).join(', ');
  if (dry) console.log(`would put ${shapes.size} chunks' shapes into d2s-online-runs-${target}/chunks/: ${names}`);
  else {
    const env = deployEnv();
    const dir = tempDir('shipped-chunks');
    for (const [file, shape] of shapes) {
      const out = join(dir, `${file}.json`);
      writeFileSync(out, JSON.stringify(shape));
      await putObject({ target, bucket: `d2s-online-runs-${target}`, key: chunkKey(file), file: out, type: 'application/json', env, online: join(root, 'online') });
    }
    console.log(`put ${shapes.size} chunks' shapes into d2s-online-runs-${target}/chunks/ (private): ${names}`);
  }
}
