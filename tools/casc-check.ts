// Checks tools/casc against a real Diablo II: Resurrected install (HOR-492). Not a vitest test: it needs the player's
// install, and reads a few GB. Both installs are only read; the one temporary folder (the oracle's extraction) is made
// under the OS temp dir and removed.
//   node tools/casc-check.ts "<D2R install>" ["<classic 1.14 install>"] [--casctool <path>] [--quick]
// 1. The listing against CascLib's (casctool, the audit's build in .claude/casc-work/build/), when it's there.
// 2. Every legacy-form file (data\global, data\local): read, and its MD5 checked against its CKey in the encoding
//    table, with node:zlib. Then the same for a sample with the pure-TypeScript inflate the browser uses, for its speed.
// 3. A sample byte-compared with casctool's extraction.
// 4. With the classic install: every legacy file 1.14's MPQs also have, byte-compared (tools/mpq.ts).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { nodeFileSource, openCascFolder } from './casc/node.ts';
import { openCasc, toHex, type Casc, type CascFile } from './casc/storage.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const [, value] = argv.splice(i, 2);
  return value;
};
const quick = argv.includes('--quick') ? (argv.splice(argv.indexOf('--quick'), 1), true) : false;
const casctoolArg = flag('--casctool');
const [d2rDir, classicDir] = argv;
if (!d2rDir) throw new Error('usage: node tools/casc-check.ts "<D2R install>" ["<classic install>"] [--casctool <path>] [--quick]');

/** casctool, looked for in .claude/casc-work/build/ of this checkout or any folder above (a worktree's main checkout). */
function findCasctool(): string | null {
  if (casctoolArg) return casctoolArg;
  for (let dir = import.meta.dirname; dir !== dirname(dir); dir = dirname(dir)) {
    const tool = join(dir, '.claude', 'casc-work', 'build', 'casctool');
    if (existsSync(tool)) return tool;
  }
  return null;
}

const md5 = (data: Uint8Array) => createHash('md5').update(data).digest('hex');
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(0)} MB`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
let failures = 0;
const fail = (message: string) => {
  failures++;
  console.log(`  FAIL ${message}`);
};

// --- Open
let t = performance.now();
const casc = openCascFolder(d2rDir);
console.log(`D2R ${casc.version}: opened in ${(performance.now() - t).toFixed(0)} ms (${casc.indexCount} index entries)`);
const all = [...casc.files()];
console.log(`${all.length} named files, ${all.filter((f) => f.local).length} local`);

// --- 1. The listing against casctool's
const casctool = findCasctool();
if (casctool) {
  t = performance.now();
  const out = execFileSync(casctool, [d2rDir, 'list'], { encoding: 'utf8', maxBuffer: 256 << 20 });
  const theirs = new Map<string, string>();
  for (const line of out.split('\n')) {
    const [size, local, name] = line.split('\t');
    if (name) theirs.set(name, `${size}\t${local}`);
  }
  // CascLib also lists the build config's own files (ENCODING, ROOT, ...), the VFS roots and the mount point.
  const synthetic = (name: string) => !name.includes('\\') && (/^[A-Z-]+$/.test(name) || /^[0-9a-f]{32}$/.test(name) || name === 'vfs-root' || name.endsWith(':'));
  let missing = 0;
  let differ = 0;
  for (const file of all) {
    const v = theirs.get(file.name);
    if (v === undefined) missing++;
    else if (v !== `${file.size}\t${file.local ? 1 : 0}`) differ++;
    theirs.delete(file.name);
  }
  const extra = [...theirs.keys()].filter((name) => !synthetic(name));
  console.log(`\n1. Listing vs casctool (${secs(performance.now() - t)}): ${all.length} names; ${missing} not in casctool's, ${differ} with another size or availability, ${extra.length} only in casctool's`);
  if (missing || differ || extra.length) fail(`listing differs; casctool-only: ${extra.slice(0, 5).join(', ')}`);
} else console.log('\n1. casctool not found: listing not compared');

// --- 2. Every legacy-form file, MD5 against its CKey
const LEGACY = /^data:data\\(global|local)\\/;
const legacy = all.filter((f) => f.local && LEGACY.test(f.name) && !f.name.endsWith('.webm'));
const ext = (name: string) => (/\.([a-z0-9]+)$/.exec(name)?.[1] ?? '').toLowerCase();
const encoding = casc.encoding();
console.log(`\n2. ${legacy.length} legacy-form files (data\\global, data\\local, without the .webm videos), ${mb(legacy.reduce((s, f) => s + f.size, 0))}; encoding: ${encoding.count} CKeys`);

function verify(c: Casc, files: CascFile[], label: string) {
  let bytes = 0;
  let bad = 0;
  const started = performance.now();
  for (const file of files) {
    const data = c.read(file.name);
    if (!data || data.length !== file.size) {
      bad++;
      if (bad <= 5) fail(`${file.name}: read ${data?.length ?? 'nothing'}, listed ${file.size}`);
      continue;
    }
    bytes += data.length;
    // A single-span file's content MD5 is its CKey.
    if (file.spans.length === 1) {
      const ckey = encoding.ckeyOf(file.spans[0].ekey);
      if (ckey !== md5(data)) {
        bad++;
        if (bad <= 5) fail(`${file.name}: MD5 ${md5(data)}, CKey ${ckey} (EKey ${toHex(file.spans[0].ekey)})`);
      }
    }
  }
  const ms = performance.now() - started;
  console.log(`  ${label}: ${files.length - bad} of ${files.length} match their CKey, ${mb(bytes)} in ${secs(ms)} (${(bytes / 1e3 / ms).toFixed(0)} MB/s)`);
}
const sample = (files: CascFile[], n: number) => (files.length <= n ? files : files.filter((_, i) => i % Math.ceil(files.length / n) === 0));
verify(casc, quick ? sample(legacy, 2000) : legacy, 'node:zlib');
const pure = openCasc(nodeFileSource(d2rDir));
verify(pure, sample(legacy.filter((f) => ext(f.name) !== 'flac'), quick ? 500 : 5000), 'pure-TS inflate (the browser path), non-audio sample');
pure.close();

// The counts per format, against the audit's.
const counts = new Map<string, number>();
for (const f of legacy) counts.set(ext(f.name), (counts.get(ext(f.name)) ?? 0) + 1);
const under = (prefix: string, e: string) => legacy.filter((f) => f.name.startsWith(prefix) && ext(f.name) === e).length;
console.log(`  formats: ${['dcc', 'cof', 'dc6', 'dt1', 'ds1', 'pl2', 'dat', 'd2', 'txt', 'tbl', 'flac'].map((e) => `${counts.get(e) ?? 0} ${e}`).join(', ')}`);
console.log(`  FLAC: global\\sfx ${under('data:data\\global\\sfx\\', 'flac')}, local\\sfx ${under('data:data\\local\\sfx\\', 'flac')}, global\\music ${under('data:data\\global\\music\\', 'flac')}`);
const dc6 = all.filter((f) => ext(f.name) === 'dc6');
const localeDc6 = dc6.filter((f) => f.name.startsWith('data:locales\\'));
console.log(`  DC6 in the whole storage: ${dc6.length}, of them ${localeDc6.length} other locales' (data:locales, ${localeDc6.filter((f) => f.local).length} local)`);
const tables = (dir: string) => legacy.filter((f) => f.name.startsWith(dir) && !f.name.slice(dir.length).includes('\\') && ext(f.name) === 'txt').length;
console.log(`  tables: ${tables('data:data\\global\\excel\\')} in excel\\, ${tables('data:data\\global\\excel\\base\\')} in excel\\base\\`);
console.log(`  .tbl: ${legacy.filter((f) => ext(f.name) === 'tbl').map((f) => f.name.replace('data:data\\local\\', '')).filter((n) => n.startsWith('lng\\eng') || n.startsWith('font\\latin\\')).join(' ')}`);
console.log(`  WAV anywhere: ${all.filter((f) => ext(f.name) === 'wav').length}`);

// --- 3. A sample byte-compared with casctool's extraction
if (casctool) {
  const picked = sample(legacy, quick ? 100 : 600);
  const tmp = mkdtempSync(join(tmpdir(), 'casc-check-'));
  try {
    writeFileSync(join(tmp, 'list.txt'), picked.map((f) => f.name).join('\n'));
    t = performance.now();
    execFileSync(casctool, [d2rDir, 'extractlist', join(tmp, 'list.txt'), join(tmp, 'out')], { stdio: 'ignore' });
    let same = 0;
    for (const f of picked) {
      const theirs = readFileSync(join(tmp, 'out', ...f.name.replace(':', '\\').split('\\')));
      const ours = casc.read(f.name)!;
      if (theirs.length === ours.length && Buffer.compare(theirs, ours) === 0) same++;
      else fail(`${f.name} differs from casctool's`);
    }
    console.log(`\n3. Against casctool's bytes: ${same} of ${picked.length} identical (${secs(performance.now() - t)})`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// --- 4. Against the classic 1.14 MPQs
if (classicDir) {
  const { openArchives } = await import('./mpq.ts');
  const mpq = await openArchives(classicDir);
  t = performance.now();
  const byExt = new Map<string, { same: number; differ: string[] }>();
  let only = 0;
  for (const f of legacy) {
    const e = ext(f.name);
    if (e === 'flac') continue;
    const path = f.name.slice('data:'.length);
    const old = mpq.read(path);
    if (!old) {
      only++;
      continue;
    }
    const ours = casc.read(f.name)!;
    let row = byExt.get(e);
    if (!row) byExt.set(e, (row = { same: 0, differ: [] }));
    if (old.length === ours.length && Buffer.compare(Buffer.from(old), Buffer.from(ours)) === 0) row.same++;
    else row.differ.push(path.replace(/^data\\/, ''));
  }
  // D2R's SD sounds against 1.14's WAVs, by name: the audit's path map (lowercase, .flac, spaces as underscores).
  let wavByName = 0;
  let wavBySpaces = 0;
  const sounds = legacy.filter((f) => ext(f.name) === 'flac' && !f.name.includes('_hd.flac'));
  for (const f of sounds) {
    const wav = f.name.slice('data:'.length).replace(/\.flac$/, '.wav');
    if (mpq.has(wav)) wavByName++;
    else if (wav.includes('_') && mpq.has(wav.replace(/_/g, ' '))) wavBySpaces++;
  }
  // The loading screen, renamed with `_eng`.
  const loading = mpq.read('data\\global\\ui\\Loading\\loadingscreen.dc6');
  const loadingEng = casc.read('data:data\\global\\ui\\loading\\loadingscreen_eng.dc6');
  const loadingSame = !!loading && !!loadingEng && Buffer.compare(Buffer.from(loading), Buffer.from(loadingEng)) === 0;
  mpq.close();
  console.log(`\n4. Against 1.14's MPQs (${secs(performance.now() - t)}); ${only} legacy files 1.14 doesn't have`);
  for (const [e, row] of [...byExt].sort((a, b) => b[1].same + b[1].differ.length - (a[1].same + a[1].differ.length))) {
    const list = row.differ.length > 12 ? `${row.differ.slice(0, 12).join(', ')}, ...` : row.differ.join(', ');
    console.log(`  .${e}: ${row.same} identical, ${row.differ.length} differ${row.differ.length ? `: ${list}` : ''}`);
  }
  console.log(`  sounds: ${wavByName} of ${sounds.length} SD FLACs have a 1.14 WAV of the same name, ${wavBySpaces} more with spaces for underscores`);
  console.log(`  ui\\Loading\\loadingscreen.dc6 = D2R's loadingscreen_eng.dc6: ${loadingSame ? 'byte-identical' : 'NO'}`);
  if (!loadingSame) fail('the loading screen differs');
}

casc.close();
console.log(failures ? `\n${failures} failures` : '\nall checks passed');
process.exit(failures ? 1 : 0);
