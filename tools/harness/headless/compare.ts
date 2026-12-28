/**
 * Two runs side by side (HOR-513): a browser run (matrix.ts --seed) and a Node one (headless/run.ts) of the same seed,
 * class, build and difficulty, minute by minute: level, kills, deaths and power over threat, and where they first part
 * (the first level-up pick, or the first minute, that differs). Prints a Markdown table.
 *
 * Usage: node tools/harness/headless/compare.ts <a.json> <b.json> [--labels browser,node]
 *        node tools/harness/headless/compare.ts --dirs <a dir>,<b dir> [--labels browser,node]
 * --dirs: two folders of runs (any seeds), each class's runs summed up in each: the median and range of the level and
 * kills at minutes 3, 6 and the end, the deaths, and P/T of Acts I and II (curves.ts actPace).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { actPace, type CurveRun, type MinuteRow } from '../curves.ts';

const args = process.argv.slice(2);
const files = args.filter((a) => a.endsWith('.json'));
const labelAt = args.indexOf('--labels');
const labels = labelAt >= 0 ? args[labelAt + 1].split(',') : ['a', 'b'];
const dirsAt = args.indexOf('--dirs');
if (dirsAt >= 0) {
  groups(args[dirsAt + 1].split(','));
  process.exit(0);
}
const [a, b] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as CurveRun);

/** A minute's power over threat, raw (curves.ts actPace's, over the one minute); NaN where she took no damage. */
export function minutePt(m: MinuteRow) {
  const mitigation = m.damage > 0 ? (m.takenRaw ?? NaN) / m.damage : NaN;
  const power = ((m.raw ?? NaN) / 60) * m.maxLife * mitigation;
  const threat = ((m.arrivedLife ?? NaN) / 60) * (m.monsterHit ?? NaN);
  return power / threat;
}

const deathsBy = (r: CurveRun, t: number) => (r.probe?.deaths ?? []).filter((d) => d.t <= t).length;
const same = (x: number, y: number) => x === y || (Number.isNaN(x) && Number.isNaN(y)) || Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x), Math.abs(y));
const fmt = (x: number, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '-');

const lines: string[] = [];
lines.push(`| Minute | Act | Level ${labels[0]} | Level ${labels[1]} | Kills ${labels[0]} | Kills ${labels[1]} | Deaths ${labels[0]} | Deaths ${labels[1]} | P/T ${labels[0]} | P/T ${labels[1]} | Same |`);
lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
const rows = Math.max(a.perMinute?.length ?? 0, b.perMinute?.length ?? 0);
let firstMinute: number | null = null;
for (let i = 0; i < rows; i++) {
  const ma = a.perMinute?.[i];
  const mb = b.perMinute?.[i];
  const minute = ma?.minute ?? mb?.minute ?? i + 1;
  const pa = ma ? minutePt(ma) : NaN;
  const pb = mb ? minutePt(mb) : NaN;
  const da = deathsBy(a, minute * 60);
  const db = deathsBy(b, minute * 60);
  const ok = !!ma && !!mb && ma.level === mb.level && ma.kills === mb.kills && da === db && same(pa, pb) && ma.life === (mb as any).life && ma.damage === mb.damage;
  if (!ok && firstMinute === null) firstMinute = minute;
  lines.push(`| ${minute} | ${ma?.act ?? mb?.act} | ${ma?.level ?? '-'} | ${mb?.level ?? '-'} | ${ma?.kills ?? '-'} | ${mb?.kills ?? '-'} | ${da} | ${db} | ${fmt(pa, 3)} | ${fmt(pb, 3)} | ${ok ? 'yes' : '**no**'} |`);
}
lines.push('');
lines.push(`| End | ${labels[0]} | ${labels[1]} |`, '|---|---|---|');
for (const key of ['reason', 'act', 'time', 'level', 'kills', 'gold', 'build'] as const) lines.push(`| ${key} | ${(a.end as any)?.[key] ?? '-'} | ${(b.end as any)?.[key] ?? '-'} |`);
lines.push('');
lines.push(`| Act | P/T ${labels[0]} | P/T ${labels[1]} | Kills/min ${labels[0]} | Kills/min ${labels[1]} | Level ${labels[0]} | Level ${labels[1]} |`, '|---|---|---|---|---|---|---|');
for (let act = 1; act <= 5; act++) {
  const x = actPace(a, act);
  const y = actPace(b, act);
  if (!x && !y) continue;
  lines.push(`| ${act} | ${fmt(x?.pt ?? NaN, 3)} | ${fmt(y?.pt ?? NaN, 3)} | ${fmt(x?.kills ?? NaN, 1)} | ${fmt(y?.kills ?? NaN, 1)} | ${x?.level ?? '-'} | ${y?.level ?? '-'} |`);
}
// Where they part: the first level-up pick that differs (its time, level and what was offered or taken).
const picks = [(a as any).picks ?? [], (b as any).picks ?? []];
let parted = -1;
for (let i = 0; i < Math.max(picks[0].length, picks[1].length); i++) {
  if (JSON.stringify(picks[0][i]) !== JSON.stringify(picks[1][i])) {
    parted = i;
    break;
  }
}
lines.push('');
lines.push(firstMinute === null ? 'Every minute is the same.' : `First minute that differs: ${firstMinute}.`);
lines.push(
  parted < 0
    ? `Every level-up pick is the same (${picks[0].length}).`
    : `First pick that differs: #${parted + 1} of ${picks[0].length}/${picks[1].length}: ${labels[0]} ${JSON.stringify(picks[0][parted] ?? null)}, ${labels[1]} ${JSON.stringify(picks[1][parted] ?? null)}.`,
);
console.log(lines.join('\n'));

/** Each class's runs in each folder, side by side (--dirs). */
function groups(dirs: string[]) {
  const runs = dirs.map((dir) => readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'matrix.json').map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as CurveRun));
  const sorted = (xs: number[]) => xs.filter(Number.isFinite).sort((x, y) => x - y);
  const med = (xs: number[]) => {
    const s = sorted(xs);
    return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
  };
  const cell = (xs: number[], d = 0) => {
    const s = sorted(xs);
    return s.length ? `${med(s).toFixed(d)} (${s[0].toFixed(d)}-${s[s.length - 1].toFixed(d)})` : '-';
  };
  const at = (r: CurveRun, minute: number, key: 'level' | 'kills') => {
    const row = r.perMinute?.find((m) => m.minute === minute);
    // A run that ended before then (a death) stays at what it had.
    return row ? (row[key] ?? NaN) : r.end && r.end.time < minute * 60 ? (r.end[key] ?? NaN) : NaN;
  };
  const out = [`| Class | Measure | ${labels[0]} | ${labels[1]} |`, '|---|---|---|---|'];
  const classes = [...new Set(runs.flat().map((r) => r.cls))];
  for (const cls of classes) {
    const sets = runs.map((rs) => rs.filter((r) => r.cls === cls));
    const row = (name: string, f: (r: CurveRun) => number, d = 0) => out.push(`| ${cls} | ${name} | ${sets.map((rs) => cell(rs.map(f), d)).join(' | ')} |`);
    out.push(`| ${cls} | runs | ${sets.map((rs) => rs.length).join(' | ')} |`);
    for (const minute of [3, 6]) {
      row(`level at ${minute}m`, (r) => at(r, minute, 'level'));
      row(`kills at ${minute}m`, (r) => at(r, minute, 'kills'));
    }
    row('level at end', (r) => r.end?.level ?? NaN);
    row('kills at end', (r) => r.end?.kills ?? NaN);
    out.push(`| ${cls} | deaths | ${sets.map((rs) => rs.reduce((n, r) => n + (r.probe?.deaths?.length ?? 0), 0)).join(' | ')} |`);
    row('P/T Act I', (r) => actPace(r, 1)?.pt ?? NaN, 2);
    row('P/T Act II', (r) => actPace(r, 2)?.pt ?? NaN, 2);
    row('real seconds', (r) => r.realSeconds, 1);
  }
  console.log(out.join('\n'));
}
