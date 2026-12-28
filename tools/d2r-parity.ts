// The D2R extraction against the classic one (HOR-493, docs/design/2026-10-18-d2r-tables.md): two output folders
// diffed file by file, and the manifests value by value. It fails when anything differs but what is meant to, the
// audio (D2R's SD sounds: the files, and audio.json's loop ends and volumes) and the two DC6s D2R redrew. The data
// hash's files (src/game/dataHash.ts) must be the same: one hash for both installs (HOR-7941).
//   node tools/d2r-parity.ts <classic out> <d2r out>
//   node tools/d2r-parity.ts --extract "<classic install>" "<D2R install>" <classic out> <d2r out>
// --extract runs both extractions first, one after the other (each takes the machine's spare cores). Keep the output
// folders outside the repo: they are Blizzard's files.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** What may differ: D2R's audio, and the store buttons and Druid tree frame it redrew. */
const EXPECTED = [/\.(m4a|wav)$/, /^ui\/storebtn-\d+\.png$/, /^ui\/skilltree-dru-3\.png$/];
/** audio.json's values that are the audio's own: where a loop ends (D2R's files) and the volumes (D2R's). */
const EXPECTED_AUDIO = /\.(loop\.1|volume)$/;
/**
 * hirelings.json's values that are D2R's own: its sounds' volumes. Its rows are 1.14's, Nightmare's and Hell's too
 * (extract-hirelings.ts D2R_PINS, HOR-7941).
 */
const expectedHireling = (key: string) => /^\.sounds\..+\.volume$/.test(key);

const args = process.argv.slice(2);
if (args[0] === '--extract') {
  const [, classic, d2r, classicOut, d2rOut] = args;
  if (!d2rOut) throw new Error('Usage: node tools/d2r-parity.ts --extract <classic install> <D2R install> <classic out> <d2r out>');
  // Only here: it loads StormLib.
  const { extractAll } = await import('./extract-all.ts');
  await extractAll(classic, classicOut, { kind: 'classic' });
  await extractAll(d2r, d2rOut, { kind: 'd2r' });
  args.splice(0, 3);
}
const [a, b] = args;
if (!a || !b) throw new Error('Usage: node tools/d2r-parity.ts <classic out> <d2r out>');

const walk = (root: string, dir = root, out = new Map<string, number>()) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(root, path, out);
    else out.set(relative(root, path).replace(/\\/g, '/'), statSync(path).size);
  }
  return out;
};
const hash = (path: string) => createHash('md5').update(readFileSync(path)).digest('hex');
const classic = walk(a);
const d2r = walk(b);
const same: string[] = [];
const differ: string[] = [];
const only: string[] = [];
for (const [path, size] of classic) {
  if (!d2r.has(path)) only.push(`classic only: ${path}`);
  else if (size === d2r.get(path) && hash(join(a, path)) === hash(join(b, path))) same.push(path);
  else differ.push(path);
}
for (const path of d2r.keys()) if (!classic.has(path)) only.push(`D2R only: ${path}`);

const leaves = (x: unknown, path: string, out: Map<string, string>) => {
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) leaves(v, `${path}.${k}`, out);
  else out.set(path, JSON.stringify(x));
  return out;
};
const unexpected = [...only, ...differ.filter((path) => path !== 'audio.json' && path !== 'hirelings.json' && !EXPECTED.some((re) => re.test(path))).map((p) => `differs: ${p}`)];
let audioValues = 0;
let hirelingValues = 0;
for (const path of differ.filter((p) => p.endsWith('.json'))) {
  const classicJson = JSON.parse(readFileSync(join(a, path), 'utf8'));
  const la = leaves(classicJson, '', new Map());
  const lb = leaves(JSON.parse(readFileSync(join(b, path), 'utf8')), '', new Map());
  for (const key of new Set([...la.keys(), ...lb.keys()])) {
    if (la.get(key) === lb.get(key)) continue;
    if (path === 'audio.json' && EXPECTED_AUDIO.test(key) && la.has(key) && lb.has(key)) audioValues++;
    else if (path === 'hirelings.json' && expectedHireling(key)) hirelingValues++;
    else unexpected.push(`${path}${key}: ${la.get(key) ?? '(none)'} -> ${lb.get(key) ?? '(none)'}`);
  }
}
const expected = differ.filter((path) => EXPECTED.some((re) => re.test(path)));
console.log(`${classic.size} files from classic, ${d2r.size} from D2R: ${same.length} identical; ${expected.length} differ as expected (audio, redrawn DC6s); audio.json: ${audioValues} loop ends and volumes; hirelings.json: ${hirelingValues} volumes`);
for (const line of unexpected.slice(0, 50)) console.log(`  ${line}`);
if (unexpected.length) {
  console.log(`${unexpected.length} unexpected differences`);
  process.exit(1);
}
console.log('Parity: nothing differs but the audio and the two redrawn DC6s.');
