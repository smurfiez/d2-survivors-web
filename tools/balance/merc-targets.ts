// The mercenaries against the design's targets (HOR-1686, docs/design/2026-10-21-mercenaries.md §3.4; the Frost Grump the
// fifth since HOR-9101), from the ladder's merc columns (npm run balance:ladder -- mercs --merc <type>:<picks> ...,
// tools/balance/ladder.ts mercLadder):
//   node tools/balance/merc-targets.ts [--metric boss|kills] [--dir tools/harness/reports/ladder]
// For each stage: a type's gain on a build is its better loadout's (a player takes the better), each type's median over
// the builds against the types' mean (0.8-1.25×), how many builds each type is the best for (3 at least), and
// the median build's gain (+10% to +20%) and the most any build gains (+35% at most), the builds the ladder's own boss
// band leaves under its floor (under half the stage's median alone) apart, as their gain is a merc's damage over next to
// none of their own.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MercRow } from './ladder.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const dir = opt('dir', 'tools/harness/reports/ladder');
const metric = opt('metric', 'boss') === 'kills' ? 'killsGain' : 'bossGain';
const TYPES = ['rogue', 'desert', 'ironWolf', 'barbarian', 'frostGrump'] as const;
const STAGES = ['normal5', 'nightmare', 'hell', 'terror1', 'terror4'];

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(0)}%`;

// Every loadout's rows: the files of one stage and one loadout each (mercs[-<type>]-<stage>-<picks>.json).
const rows: MercRow[] = readdirSync(dir)
  .filter((f) => /^mercs(-[a-zA-Z]+)?-[a-z0-9]+-[a-zA-Z]+-[a-zA-Z]+\.json$/.test(f))
  .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as MercRow[]);

for (const stage of STAGES) {
  const at = rows.filter((r) => r.stage === stage);
  if (!at.length) continue;
  const builds = [...new Set(at.map((r) => `${r.cls}/${r.archetype}`))];
  const aloneBoss = (b: string) => at.find((r) => `${r.cls}/${r.archetype}` === b)!.alone.boss;
  const floor = median(builds.map(aloneBoss)) * 0.5;
  // A build's gain from a type: its better loadout's.
  const gain = (b: string, type: string) => Math.max(...at.filter((r) => `${r.cls}/${r.archetype}` === b && r.merc.startsWith(`${type}:`)).map((r) => r[metric]), -Infinity);
  const loadouts = [...new Set(at.map((r) => r.merc))];
  const medians = Object.fromEntries(TYPES.map((t) => [t, median(builds.map((b) => gain(b, t)).filter(Number.isFinite))]));
  const mean = TYPES.reduce((s, t) => s + medians[t], 0) / TYPES.length;
  const best = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const b of builds) {
    const top = TYPES.reduce((x, t) => (gain(b, t) > gain(b, x) ? t : x), TYPES[0]);
    best[top]++;
  }
  const inBand = builds.filter((b) => aloneBoss(b) >= floor);
  const all = inBand.flatMap((b) => TYPES.map((t) => gain(b, t)).filter(Number.isFinite));
  const most = inBand.flatMap((b) => TYPES.map((t) => ({ b, t, g: gain(b, t) }))).sort((x, y) => y.g - x.g)[0];
  const under = builds.filter((b) => aloneBoss(b) < floor);
  console.log(`\n## ${stage} (${metric}; ${builds.length} builds, ${under.length} under the boss band: ${under.join(', ') || 'none'})`);
  for (const l of loadouts) console.log(`  ${l.padEnd(34)} median ${pct(median(at.filter((r) => r.merc === l).map((r) => r[metric])))}`);
  for (const t of TYPES) console.log(`  ${t.padEnd(10)} median ${pct(medians[t]).padStart(5)}  ×mean ${(mean ? medians[t] / mean : 0).toFixed(2)}  best for ${best[t]}`);
  console.log(`  every type on the median build: ${pct(median(all))}; most: ${most ? `${pct(most.g)} (${most.t} on ${most.b})` : '-'}`);
  for (const b of under) console.log(`  under the band, ${b}: ${TYPES.map((t) => `${t} ${pct(gain(b, t))}`).join(', ')}`);
}
