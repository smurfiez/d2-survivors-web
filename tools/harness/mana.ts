/**
 * Overdrive mana against the flag off (HOR-570, src/game/overdrive.ts): matrix runs with --mana beside the same runs
 * without it (matrix.ts; the same seeds, so a pair plays the same run until the pool first holds her back). By
 * difficulty and act, over the runs of each arm:
 *   - FCR: the Faster Cast Rate she had in fights (its average over fight seconds), and the share of it the pool paid
 *     for ("held": the rate applied over the rate she had, both times the fight's seconds). The ship gate's 95%;
 *   - uptime: the share of fight seconds at her full rate; dry: with the pool under 1%;
 *   - mana a minute spent, and where it came back from (regeneration, leech, kills);
 *   - kills a minute and P/T (curves.ts actPace), each arm's median, and on over off; and paired: each seed's run on
 *     over the same run off, the median of those (the gate's 3%: a pair plays the same until the pool first holds her
 *     back, so one run that parts can move an arm's median further than mana moved anything), and how many pairs
 *     differ at all.
 * A fight is a second one of her skills is at work (skills.ts skillsAtWork).
 *
 * Usage: node tools/harness/mana.ts --off <dir>[,<dir>] --on <dir>[,<dir>] [--md out.md] [--title "median kit"]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actPace, type CurveRun, type MinuteRow } from './curves.ts';
import { median } from './summary.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

interface ManaMinute {
  fight: number;
  full: number;
  dry: number;
  nominal: number;
  effective: number;
  spent: number;
  regen: number;
  leech: number;
  kills: number;
}
type Run = CurveRun & { perMinute?: (MinuteRow & { mana?: ManaMinute })[] };

const load = (dirs: string) =>
  dirs
    .split(',')
    .filter(Boolean)
    .flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => f.endsWith('.json') && !f.startsWith('summary') && f !== 'matrix.json')
        .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Run)
        .filter((r) => !r.error && r.probe),
    );
const off = load(opt('off', ''));
const on = load(opt('on', ''));
if (!on.length) throw new Error('--on <matrix dir with --mana> [--off <the same without it>]');

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const NAME: Record<string, string> = { normal: 'Normal', nightmare: 'Nightmare', hell: 'Hell' };
const DIFF = ['normal', 'nightmare', 'hell'];

/** The rows of a table: difficulty and act, in order. */
const keys = new Map<string, { difficulty: string; act: number }>();
for (const r of [...off, ...on]) for (let act = 1; act <= (r.probe?.acts.length ?? 0); act++) if (r.probe!.acts[act - 1]) keys.set(`${r.difficulty}|${act}`, { difficulty: r.difficulty, act });

const fmt = (x: number, digits = 0) => (Number.isFinite(x) ? x.toFixed(digits) : '-');
const pct = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '-');
const ratio = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? `${((a / b - 1) * 100).toFixed(1)}%` : '-');

const lines = [`# ${opt('title', 'Overdrive mana against the flag off')}`, '', `Runs: ${on.length} with ?mana, ${off.length} without.`, ''];
lines.push('| Difficulty | Act | Runs on/off | FCR | Held | Uptime | Dry | Spent/min | Regen | Leech | Kills | Kills/min off | on | Δ | paired | P/T off | on | Δ | paired | Pairs apart |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
let worstHeld = Infinity;
let worstKills = 0;
let worstPt = 0;
let worstPairedKills = 0;
let worstPairedPt = 0;
/** A run's pair in the other arm: the same file name but for --mana's suffix. */
const offById = new Map(off.map((r) => [r.id, r]));
const pairOf = (r: Run) => offById.get(r.id.replace('-mana', ''));
for (const { difficulty, act } of [...keys.values()].sort((a, b) => DIFF.indexOf(a.difficulty) - DIFF.indexOf(b.difficulty) || a.act - b.act)) {
  const of = (runs: Run[]) => runs.filter((r) => r.difficulty === difficulty).map((r) => actPace(r, act)).filter((c) => !!c);
  const offCells = of(off);
  const onCells = of(on);
  const t: ManaMinute = { fight: 0, full: 0, dry: 0, nominal: 0, effective: 0, spent: 0, regen: 0, leech: 0, kills: 0 };
  let minutes = 0;
  for (const r of on) {
    if (r.difficulty !== difficulty) continue;
    for (const m of r.perMinute ?? []) {
      if (m.act !== act || !m.mana) continue;
      minutes++;
      for (const k of Object.keys(t) as (keyof ManaMinute)[]) t[k] += m.mana[k] ?? 0;
    }
  }
  const held = t.nominal > 0 ? t.effective / t.nominal : 1;
  const k = [median(offCells.map((c) => c.kills)), median(onCells.map((c) => c.kills))];
  const p = [median(offCells.map((c) => c.pt)), median(onCells.map((c) => c.pt))];
  worstHeld = Math.min(worstHeld, held);
  if (offCells.length && Number.isFinite(k[0] / k[1])) worstKills = Math.max(worstKills, Math.abs(k[1] / k[0] - 1));
  if (offCells.length && Number.isFinite(p[0] / p[1])) worstPt = Math.max(worstPt, Math.abs(p[1] / p[0] - 1));
  // Paired: each run on over its own run off, where both played the act.
  const pairs = on
    .filter((r) => r.difficulty === difficulty)
    .map((r) => [actPace(r, act), pairOf(r) && actPace(pairOf(r)!, act)] as const)
    .filter(([a, b]) => a && b);
  const pk = median(pairs.map(([a, b]) => a!.kills / b!.kills - 1));
  const pp = median(pairs.map(([a, b]) => a!.pt / b!.pt - 1));
  const apart = pairs.filter(([a, b]) => a!.kills !== b!.kills || a!.pt !== b!.pt).length;
  if (Number.isFinite(pk)) worstPairedKills = Math.max(worstPairedKills, Math.abs(pk));
  if (Number.isFinite(pp)) worstPairedPt = Math.max(worstPairedPt, Math.abs(pp));
  const signed = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '-');
  const share = (x: number) => (t.spent > 0 ? pct(x / t.spent) : '-');
  lines.push(
    `| ${NAME[difficulty]} | ${ROMAN[act - 1]} | ${onCells.length}/${offCells.length} | ${fmt(t.fight > 0 ? t.nominal / t.fight : 0)}% | ${pct(held)} | ${pct(t.fight > 0 ? t.full / t.fight : 1)} | ${pct(t.fight > 0 ? t.dry / t.fight : 0)} | ${fmt(minutes ? t.spent / minutes : 0)} | ${share(t.regen)} | ${share(t.leech)} | ${share(t.kills)} | ${fmt(k[0])} | ${fmt(k[1])} | ${ratio(k[1], k[0])} | ${signed(pk)} | ${fmt(p[0], 1)} | ${fmt(p[1], 1)} | ${ratio(p[1], p[0])} | ${signed(pp)} | ${apart}/${pairs.length} |`,
  );
}
lines.push('', `Lowest held: ${pct(worstHeld)}. Widest gap of the arms' medians, kills a minute: ${pct(worstKills)}; P/T: ${pct(worstPt)}. Paired: ${pct(worstPairedKills)}; ${pct(worstPairedPt)}.`);
lines.push('Regen, Leech and Kills are what came back as shares of what was spent (with the pool topped up between fights, they can pass 100%).');
const md = lines.join('\n') + '\n';
const out = opt('md', '');
if (out) writeFileSync(out, md);
process.stdout.write(md);
