/**
 * The tables of tools/perf/desktop.ts's runs (HOR-466), side by side: memory by process kind as each act begins and at
 * the end (phys_footprint on a Mac, else RSS, MB), the page's JS heap (the lowest in the minute, about what's left
 * after a GC), Pixi's textures and the MonsterBank; the frames by act; each travel and each act boss's arrival.
 *
 *   node tools/perf/desktop-table.ts <run.json> [<run.json> …]
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const runs = process.argv.slice(2).map((file) => ({ name: basename(file, '.json'), ...JSON.parse(readFileSync(file, 'utf8')) }));
const mb = (procs: any, kind: (type: string) => boolean) =>
  Math.round(
    Object.entries(procs ?? {})
      .filter(([type]) => kind(type))
      .reduce((sum, [, v]: [string, any]) => sum + (v.footprint || v.rss), 0),
  );
const kinds: [string, (type: string) => boolean][] = [
  ['main', (t) => t === 'main'],
  ['renderer', (t) => t === 'renderer'],
  ['GPU', (t) => t === 'gpu-process'],
  ['utilities', (t) => t.startsWith('utility')],
];

for (const run of runs) {
  const { summary, samples } = run;
  console.log(`\n## ${run.name} (${summary.target}, ${summary.data})`);
  console.log(`end: ${JSON.stringify(summary.end?.end?.reason)} at ${summary.end?.end?.time} s, overall ${JSON.stringify(summary.overall)}`);
  console.log('\n| when | main | renderer | GPU | utilities | all | JS heap (min of the minute) | textures | bank (peak) | fetched | main heap / external | open files |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  // A row as each act begins (its first sample in play), every 5 minutes, and the last.
  const rows: any[] = [];
  let act = 0;
  let next = 0;
  for (const s of samples) {
    if (s.act !== act && s.state === 'playing') {
      act = s.act;
      rows.push({ label: `Act ${act} start`, s });
    } else if (s.real >= next) rows.push({ label: `${Math.round(s.real / 60)} min`, s });
    if (s.real >= next) next += 300;
  }
  rows.push({ label: 'end', s: samples.at(-1) });
  const seen = new Set();
  for (const { label, s } of rows) {
    if (seen.has(s)) continue;
    seen.add(s);
    const minute = samples.filter((x: any) => Math.abs(x.real - s.real) <= 30 && x.heapMB);
    const heap = Math.min(...minute.map((x: any) => x.heapMB));
    const cells = kinds.map(([, kind]) => mb(s.procs, kind));
    const all = mb(s.procs, () => true);
    console.log(
      `| ${label} (${Math.round(s.real / 60)}:${String(s.real % 60).padStart(2, '0')}, t=${s.time}) | ${cells.join(' | ')} | ${all} | ${heap} | ${s.textureMB} | ${s.bankMB} (${s.bankPeakMB}) | ${s.fetched} / ${s.fetchedMB} MB | ${s.main ? `${s.main.heapMB} / ${s.main.external}` : ''} | ${s.files ?? ''} |`,
    );
  }
  console.log('\n| act | frames | fps | p50 | p95 | p99 | max | >33 ms | >50 ms | >100 ms |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [k, v] of Object.entries(summary.acts) as [string, any][]) console.log(`| ${k} | ${v.frames} | ${v.fps} | ${v.p50} | ${v.p95} | ${v.p99} | ${v.max} | ${v.over33} | ${v.over50} | ${v.over100} |`);
  console.log('\n| moment | at | worst frame in the 8 s after | >50 ms | >100 ms |');
  console.log('|---|---:|---:|---:|---:|');
  for (const t of summary.travels) console.log(`| travel into Act ${t.act} (${t.seconds} s) | ${t.t} s | ${Math.max(t.during.max, t.after.max)} | ${t.during.over50 + t.after.over50} | ${t.during.over100 + t.after.over100} |`);
  for (const m of summary.moments.filter((m: any) => m.kind === 'boss' || m.kind === 'border')) console.log(`| ${m.kind} ${m.detail} | ${m.t} s | ${m.max} | ${m.over50} | ${m.over100} |`);
  const elites = summary.moments.filter((m: any) => m.kind === 'elite');
  const worst = elites.sort((a: any, b: any) => b.max - a.max)[0];
  if (worst) console.log(`| ${elites.length} super uniques (worst: ${worst.detail}) | ${worst.t} s | ${worst.max} | ${elites.reduce((n: number, m: any) => n + m.over50, 0)} | ${elites.reduce((n: number, m: any) => n + m.over100, 0)} |`);
}
