/**
 * longrun.ts's JSON as a Markdown table (HOR-727): one row a sample, or every `--every`th, with the frame (p50 / p95
 * between frames, the slowest 5%'s fps), the page's heap after a GC, its textures (Pixi's and WebGL's), the stage, and
 * each process's memory (private bytes; on Windows the GPU process's dedicated GPU memory too).
 *
 *   node tools/perf/longrun-table.ts run.json [--every 5] [--compare other.json]
 *
 * `--compare` puts a second run's rows beside the first's, matched by label (the same minute of each soak).
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const files = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const every = Number(opt('every', '1'));
const compare = opt('compare', '');

interface Row {
  label: string;
  act: number;
  difficulty?: string;
  time: number;
  gapP50: number;
  gapP95: number;
  fpsP5: number;
  heapAfterGcMB: number;
  textures: number;
  textureMB: number;
  stage: number;
  enemies: number;
  procMB: Record<string, number>;
  gl?: { textures: number; textureMB: number; canvases: number } | null;
}

const load = (file: string) => (JSON.parse(readFileSync(file, 'utf8')) as { rows: Row[] }).rows;
const pick = (rows: Row[]) => rows.filter((r, i) => i === 0 || i === rows.length - 1 || /pause/.test(r.label) || i % every === 0);
const gpuOf = (p: Record<string, number>) => p['gpu-process'] ?? p.gpu ?? p.GPU ?? 0;
const pageOf = (p: Record<string, number>) => p.renderer ?? 0;
const cells = (r: Row | undefined) =>
  r
    ? [
        `${r.gapP50} / ${r.gapP95}`,
        String(r.fpsP5),
        String(r.heapAfterGcMB),
        `${r.textures} (${r.textureMB})`,
        String(r.stage),
        String(pageOf(r.procMB)),
        `${gpuOf(r.procMB)}${r.procMB['gpu-process.gpuDedicated'] !== undefined ? ` (${r.procMB['gpu-process.gpuDedicated']})` : ''}`,
      ]
    : ['', '', '', '', '', '', ''];
const head = ['frame p50 / p95 ms', 'fps, slowest 5%', 'heap MB', 'textures (MB)', 'stage', 'page MB', 'GPU process MB (dedicated)'];

const rows = pick(load(files[0]));
const other = compare ? new Map(load(compare).map((r) => [r.label, r])) : null;
const where = (r: Row) => `${r.label} (Act ${r.act}${r.difficulty && r.difficulty !== 'normal' ? ` ${r.difficulty}` : ''}, ${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')})`;
const columns = other ? ['sample', ...head.map((h) => `before: ${h}`), ...head.map((h) => `after: ${h}`)] : ['sample', ...head];
console.log(`| ${columns.join(' | ')} |`);
console.log(`|${columns.map((_, i) => (i ? '---:' : '---')).join('|')}|`);
for (const r of rows) console.log(`| ${[where(r), ...cells(r), ...(other ? cells(other.get(r.label)) : [])].join(' | ')} |`);
