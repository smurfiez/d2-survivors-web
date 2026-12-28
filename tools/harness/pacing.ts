/**
 * The pacing review (HOR-394): the hero's power against the field's threat, act by act, from matrix runs (matrix.ts).
 *
 * For each segment (a difficulty, fresh or continued past Baal: a continued run's acts 6-10 are its Nightmare, 11-15 its
 * Hell) and mode, by act, the median over the runs that played it of:
 *   - level as the act ends; kills a minute; lives a minute (damage taken over her average maximum life);
 *   - clear: what she dealt before the monsters' life capped it (her overkill too) over the life that came onto the
 *     field, both a second. 1 is just keeping up; 10 is ten times what the field brings;
 *   - P/T: her power (that damage a second times her effective life: maximum life times what her resistances and damage
 *     reduction take off the hits) over the threat (the field's arriving life a second times its average hit), against
 *     fresh Normal's Act I of the same mode when the folders hold it (1 = Normal's Act I, 10 = ten times as far ahead);
 *   - elite: a champion's or unique's median seconds from its arrival to its death; boss: the act boss's.
 * Early and late split each act at its third minute, to show a difficulty's opening apart from the rest.
 *
 * Runs played before HOR-394's probe additions (no `raw` in their minutes) give kills, lives, level and the boss only.
 *
 * Usage: node tools/harness/pacing.ts --dir <matrix dir>[,<dir>...] [--md out.md] [--split] [--minutes]
 *   --split   early (act minutes 0-2) and late (3+) rows for every act
 *   --minutes the per-minute curve of each segment as well (level, kills and lives by the segment's minute)
 *   --levels  when a fresh run (from Act I) first stood at each level, by difficulty: the median over the runs, then
 *             by class (the level-up screen's picks: their world time and the level)
 *   --build   when a fresh run's build first filled (every slot at its max: Game.ts notePacing), by difficulty and
 *             class: the median minute, the level then, its act, and how many runs never filled it
 *   --builds  only the runs of these build plans (builds.ts ids, comma-separated: smart)
 * The pacing review's own measures (HOR-394, curves.ts), by segment, mode and act:
 *   --life    how low her life fell (the median run's lowest share, and the lowest of all; 0 in an act she died in),
 *             her belt drinks and the life that came back to her a minute (runs from HOR-394's driver on), and her
 *             level over the field's as the act ended (D2's own level for them on the difficulty; Normal's monstats
 *             Level on Normal; older runs: Normal only)
 *   --hits    what dealt the damage she took, as shares of it: melee blows, missiles, bursts, poison, her own
 *             Sacrifice; elites and act bosses; and (HOR-394's driver on) while cursed and where she stood (driver.ts
 *             hitContext: ranged chip, pressed by a pack, surrounded, caught walking away, walking into it, standing)
 *   --heals   what came back to her against what hit her, each a second (runs from HOR-980's driver on): the damage
 *             taken, her regen (Player.regen) and the Replenish Life card's level, the life her regen gave back and
 *             every other heal's (leech, absorb, life after each kill, potions, her class's), and regen's share of the
 *             damage over all the runs' minutes; an AFK run's minutes are those she stood still
 *   --afk     each AFK run (matrix.ts --afk) and how long she stood, from the act she stood from
 *   --chests  the chests a run opened in each act, and the level-ups and evolutions in them
 * AFK runs read as mode `afk`. The pace review's targets, judged on runs of its own arms, are pacing-check.ts's
 * (npm run balance:pacing, HOR-447).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actChests, actHeals, actHits, actLife, actPace, stood, type ActPace, type CurveRun } from './curves.ts';

type Run = CurveRun;

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const dirs = opt('dir', '').split(',').filter(Boolean);
if (!dirs.length) throw new Error('--dir <matrix dir>');
const split = args.includes('--split');
const perMinute = args.includes('--minutes');
const levels = args.includes('--levels');
const builds = args.includes('--build');
const life = args.includes('--life');
const hits = args.includes('--hits');
const heals = args.includes('--heals');
const afk = args.includes('--afk');
const chests = args.includes('--chests');
const only = opt('builds', '').split(',').filter(Boolean);

const runs: Run[] = dirs.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('summary') && f !== 'matrix.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Run)
    .filter((r) => !r.error && r.probe && (!only.length || only.includes(r.build))),
);

/** World seconds as m:ss. */
const clock = (t: number) => {
  if (!Number.isFinite(t)) return '-';
  const s = Math.round(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A run's mode for the tables: kite or god, or afk for a run that stood still (matrix.ts --afk, HOR-394). */
const modeOf = (r: Run) => (r.afk ? 'afk' : r.mode);

const DIFF = ['normal', 'nightmare', 'hell'];
const NAME: Record<string, string> = { normal: 'Normal', nightmare: 'Nightmare', hell: 'Hell' };
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

/** The segment a run's act (1-15) belongs to: its difficulty, and whether the run came into it past Baal. */
function segmentOf(r: Run, act: number) {
  const past = Math.floor((act - 1) / 5);
  const start = DIFF.indexOf(r.difficulty);
  const difficulty = DIFF[start + past];
  const kind = past > 0 ? 'continued' : r.difficulty === 'normal' ? 'fresh' : 'fresh, carried';
  return { key: `${NAME[difficulty]} (${kind})`, order: (start + past) * 10 + (past > 0 ? 5 : 0), local: ((act - 1) % 5) + 1 };
}

const median = (xs: number[]) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** One run's numbers over a stretch of its minutes (and the probe's act for kills, lives and the boss): curves.ts actPace. */
type Cell = ActPace;

interface Row {
  segment: string;
  order: number;
  mode: string;
  act: string;
  local: number;
  phase: string;
  cells: Cell[];
}

const rows = new Map<string, Row>();
for (const r of runs) {
  for (let act = 1; act <= r.probe!.acts.length; act++) {
    if (!r.probe!.acts[act - 1]) continue;
    // A run from a checkpoint (--from-act) plays its first act whole; one that ended mid-act still counts it.
    const seg = segmentOf(r, act);
    const phases: [string, number, number][] = split ? [['early', 0, 2], ['late', 3, Infinity]] : [['', 0, Infinity]];
    for (const [phase, from, to] of phases) {
      const cell = actPace(r, act, from, to);
      if (!cell) continue;
      const key = `${seg.key}|${modeOf(r)}|${seg.local}|${phase}`;
      const row = rows.get(key) ?? { segment: seg.key, order: seg.order, mode: modeOf(r), act: ROMAN[seg.local - 1], local: seg.local, phase, cells: [] };
      row.cells.push(cell);
      rows.set(key, row);
    }
  }
}

// P/T against fresh Normal's Act I, by mode.
const anchor: Record<string, number> = {};
for (const row of rows.values()) if (row.segment === 'Normal (fresh)' && row.local === 1 && (row.phase === '' || row.phase === 'early')) anchor[row.mode] ??= median(row.cells.map((c) => c.pt));

const fmt = (x: number, digits = 0) => (Number.isFinite(x) ? x.toFixed(digits) : '-');
const lines: string[] = [];
lines.push(`Runs: ${runs.length} from ${dirs.join(', ')}. P/T is against fresh Normal's Act I (kite ${fmt(anchor.kite, 2)}, god ${fmt(anchor.god, 2)} raw).`, '');
lines.push('| Segment | Mode | Act | Runs | Level | Kills/min | Lives/min | Clear | P/T | Elite s | Boss s | Deaths |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
const sorted = [...rows.values()].sort((a, b) => a.order - b.order || a.mode.localeCompare(b.mode) || a.local - b.local || a.phase.localeCompare(b.phase));
for (const row of sorted) {
  const m = (f: (c: Cell) => number) => median(row.cells.map(f));
  const pt = m((c) => c.pt) / (anchor[row.mode] ?? NaN);
  const deaths = row.cells.reduce((s, c) => s + c.deaths, 0);
  lines.push(
    `| ${row.segment} | ${row.mode} | ${row.act}${row.phase ? ` ${row.phase}` : ''} | ${row.cells.length} | ${fmt(m((c) => c.level))} | ${fmt(m((c) => c.kills))} | ${fmt(m((c) => c.lives), 2)} | ${fmt(m((c) => c.clear), 1)} | ${fmt(pt, 1)} | ${fmt(m((c) => c.elite), 1)} | ${fmt(m((c) => c.boss))} | ${deaths || ''} |`,
  );
}

if (perMinute) {
  // The segment's own minutes, by segment and mode: the median over the runs at each minute of world time since the
  // segment began, of the level, the kills that minute and the lives lost that minute.
  const curves = new Map<string, Map<number, { level: number; kills: number; lives: number }[]>>();
  for (const r of runs) {
    let prevKills: number | null = null;
    for (const m of r.perMinute ?? []) {
      const seg = segmentOf(r, m.act);
      const key = `${seg.key}|${modeOf(r)}`;
      const first = r.probe!.acts.slice(Math.floor((m.act - 1) / 5) * 5).find(Boolean);
      const at = Math.round(m.minute - (first?.start ?? 0) / 60);
      const kills = prevKills === null ? NaN : (m.kills ?? NaN) - prevKills;
      prevKills = m.kills ?? NaN;
      const curve = curves.get(key) ?? new Map();
      curve.set(at, [...(curve.get(at) ?? []), { level: m.level, kills, lives: m.maxLife ? m.damage / m.maxLife : NaN }]);
      curves.set(key, curve);
    }
  }
  for (const [key, curve] of curves) {
    lines.push('', `**${key.replace('|', ', ')}**, by its minute: level / kills / lives`, '');
    const parts: string[] = [];
    for (const at of [...curve.keys()].sort((a, b) => a - b)) {
      const ms = curve.get(at)!;
      if (ms.length < 2) continue;
      parts.push(`${at}: ${fmt(median(ms.map((m) => m.level)))}/${fmt(median(ms.map((m) => m.kills)))}/${fmt(median(ms.map((m) => m.lives)), 2)}`);
    }
    lines.push(parts.join(', '));
  }
}

if (levels) {
  // When each level first came: the first pick (or stat points) at it or past it, by the run's world time.
  const MARKS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40];
  const reached = (r: Run, level: number) => {
    const pick = (r.picks ?? []).find((p) => p.level >= level);
    return pick ? pick.t : NaN;
  };
  for (const difficulty of DIFF) {
    const fresh = runs.filter((r) => r.difficulty === difficulty && (r.fromAct ?? 1) === 1);
    if (!fresh.length) continue;
    lines.push('', `**${NAME[difficulty]}, fresh: when each level first came** (${fresh.length} runs, kite and god; median, then the classes' range of medians)`, '');
    lines.push(`| Level | ${MARKS.join(' | ')} |`, `|---|${MARKS.map(() => '---').join('|')}|`);
    lines.push(`| All | ${MARKS.map((l) => clock(median(fresh.map((r) => reached(r, l))))).join(' | ')} |`);
    const classes = [...new Set(fresh.map((r) => r.cls))].sort();
    const byClass = MARKS.map((l) => classes.map((c) => median(fresh.filter((r) => r.cls === c).map((r) => reached(r, l)))).filter(Number.isFinite));
    lines.push(`| Classes | ${byClass.map((ts) => (ts.length ? `${clock(Math.min(...ts))}-${clock(Math.max(...ts))}` : '-')).join(' | ')} |`);
  }
}

if (builds) {
  for (const difficulty of DIFF) {
    const fresh = runs.filter((r) => r.difficulty === difficulty && (r.fromAct ?? 1) === 1 && r.end && 'buildFullAt' in r.end);
    if (!fresh.length) continue;
    lines.push('', `**${NAME[difficulty]}, fresh: when the build filled** (median over the runs that filled it; kite and god)`, '');
    lines.push('| Class | Runs | Filled | Minute | Level | Act | Level at the end |', '|---|---|---|---|---|---|---|');
    const classes = [...new Set(fresh.map((r) => r.cls))].sort();
    for (const cls of [...classes, 'all']) {
      const rs = fresh.filter((r) => cls === 'all' || r.cls === cls);
      const full = rs.filter((r) => r.end!.buildFullAt != null);
      const at = full.map((r) => r.end!.buildFullAt!);
      const levelAt = full.map((r) => {
        const t = r.end!.buildFullAt!;
        const before = (r.picks ?? []).filter((p) => p.t <= t);
        return before.length ? before[before.length - 1].level : NaN;
      });
      const actAt = full.map((r) => {
        const t = r.end!.buildFullAt!;
        const acts = r.probe!.acts.map((a, i) => (a && a.start <= t ? i + 1 : 0));
        return Math.max(...acts);
      });
      lines.push(`| ${cls} | ${rs.length} | ${full.length} | ${clock(median(at))} | ${fmt(median(levelAt))} | ${fmt(median(actAt))} | ${fmt(median(rs.map((r) => r.end!.level)))} |`);
    }
  }
}

/** Each segment, mode and act the runs played, in order, with the run acts of it (a fresh one only from Act I). */
function actGroups() {
  const groups = new Map<string, { segment: string; order: number; mode: string; local: number; cells: { r: Run; act: number }[] }>();
  for (const r of runs) {
    for (let act = 1; act <= r.probe!.acts.length; act++) {
      if (!r.probe!.acts[act - 1]) continue;
      const seg = segmentOf(r, act);
      // A fresh difficulty's acts from runs that played it from Act I: a checkpoint's Act V before a continue isn't one.
      if (act <= 5 && (r.fromAct ?? 1) > 1 && r.id.includes('-cont')) continue;
      const key = `${seg.key}|${modeOf(r)}|${seg.local}`;
      const g = groups.get(key) ?? { segment: seg.key, order: seg.order, mode: modeOf(r), local: seg.local, cells: [] };
      g.cells.push({ r, act });
      groups.set(key, g);
    }
  }
  return [...groups.values()].sort((a, b) => a.order - b.order || a.mode.localeCompare(b.mode) || a.local - b.local);
}

if (life) {
  lines.push('', "**Her life**: the median run's lowest share of it and the lowest of all (0 where she died), belt drinks and life back a minute (lives), her level over the field's as the act ended", '');
  lines.push('| Segment | Mode | Act | Runs | Lowest | Lowest of all | Drinks/min | Life back/min | Level over field | Deaths |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const g of actGroups()) {
    const cells = g.cells.map(({ r, act }) => actLife(r, act)).filter((c): c is NonNullable<typeof c> => !!c);
    const m = (f: (c: (typeof cells)[number]) => number) => median(cells.map(f));
    const lowest = Math.min(...cells.map((c) => c.lowest).filter(Number.isFinite));
    const deaths = cells.reduce((s, c) => s + c.deaths, 0);
    lines.push(`| ${g.segment} | ${g.mode} | ${ROMAN[g.local - 1]} | ${cells.length} | ${fmt(m((c) => c.lowest), 2)} | ${fmt(lowest, 2)} | ${fmt(m((c) => c.drinks), 2)} | ${fmt(m((c) => c.healed), 2)} | ${fmt(m((c) => c.gap))} | ${deaths || ''} |`);
  }
}

if (hits) {
  lines.push(
    '',
    "**What hit her**: shares of the monsters' damage (summed over the runs), her own Sacrifice beside it; cursed (Amplify Damage or Decrepify on her) and where she stood as a blow or missile landed, of runs with the hit tally (where: of the blows' and missiles' damage)",
    '',
  );
  lines.push('| Segment | Mode | Act | Runs | Melee | Missile | Burst | Poison | Elites, bosses | Sacrifice | Cursed | Chip | Pressed | Surrounded | Caught | Into | Standing |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const pc = (x: number, of: number) => (of > 0 ? `${Math.round((x / of) * 100)}%` : '-');
  for (const g of actGroups()) {
    const all = g.cells.map(({ r, act }) => actHits(r, act)).filter((h): h is NonNullable<typeof h> => !!h);
    const sum = (f: (h: (typeof all)[number]) => number, of = all) => of.reduce((s, h) => s + (f(h) || 0), 0);
    const total = sum((h) => h.total);
    const tallied = all.filter((h) => h.tallied);
    const placed = sum((h) => (h.kind.melee ?? 0) + (h.kind.missile ?? 0), tallied);
    const elite = sum((h) => (h.tallied ? (h.rank.champion ?? 0) + (h.rank.unique ?? 0) + (h.rank.minion ?? 0) + (h.rank.actBoss ?? 0) : (h.rank.elite ?? 0)));
    const kind = (k: string) => pc(sum((h) => h.kind[k] ?? 0), total);
    const where = (k: string) => pc(sum((h) => h.situation[k] ?? 0, tallied), placed);
    lines.push(
      `| ${g.segment} | ${g.mode} | ${ROMAN[g.local - 1]} | ${all.length} | ${kind('melee')} | ${kind('missile')} | ${kind('burst')} | ${kind('poison')} | ${pc(elite, total)} | ${pc(sum((h) => h.self), total)} | ${pc(sum((h) => h.cursed, tallied), sum((h) => h.total, tallied))} | ${where('chip')} | ${where('pressed')} | ${where('surrounded')} | ${where('caught')} | ${where('into')} | ${where('standing')} |`,
    );
  }
}

if (heals) {
  lines.push(
    '',
    "**What came back to her** (HOR-980), a second: the damage she took, her regen (the median run's, with the Replenish Life card's level), the life regen gave back and every other heal gave, and regen's share of the damage taken (over all the runs' minutes)",
    '',
  );
  lines.push('| Segment | Mode | Act | Runs | Taken/s | Regen/s | Card | Regen back/s | Other back/s | Regen/taken | Deaths |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const g of actGroups()) {
    const cells = g.cells.map(({ r, act }) => ({ h: actHeals(r, act), deaths: r.probe!.acts[act - 1]?.deaths ?? 0 })).filter((c) => !!c.h);
    if (!cells.length) continue;
    const m = (f: (h: NonNullable<(typeof cells)[number]['h']>) => number, digits = 1) => fmt(median(cells.map((c) => f(c.h!))), digits);
    // Over all the minutes played: each run's life, not its rate.
    const sum = (f: (h: NonNullable<(typeof cells)[number]['h']>) => number) => cells.reduce((s, c) => s + f(c.h!) * c.h!.seconds, 0);
    const share = sum((h) => h.taken) > 0 ? `${Math.round((sum((h) => h.regenHealed) / sum((h) => h.taken)) * 100)}%` : '-';
    const deaths = cells.reduce((s, c) => s + c.deaths, 0);
    lines.push(`| ${g.segment} | ${g.mode} | ${ROMAN[g.local - 1]} | ${cells.length} | ${m((h) => h.taken)} | ${m((h) => h.regen)} | ${m((h) => h.card, 0)} | ${m((h) => h.regenHealed)} | ${m((h) => h.otherHealed)} | ${share} | ${deaths || ''} |`);
  }
}

if (afk) {
  lines.push('', '**Standing still** (matrix.ts --afk): from the run act she stood from to her death or the run’s end', '');
  lines.push('| Run | Stood from | Level then | Minutes | Ended | Died in | Killer | Kills/min | Lives/min |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of [...runs].sort((a, b) => a.id.localeCompare(b.id))) {
    const s = stood(r);
    if (!s) continue;
    const at = (act: number) => `${segmentOf(r, act).key} ${ROMAN[segmentOf(r, act).local - 1]}`;
    lines.push(`| ${r.id} | ${at(s.from)} | ${s.levelIn} | ${fmt(s.minutes, 1)} | ${s.reason}, level ${s.levelOut} | ${s.death ? at(s.death.act) : '-'} | ${s.death?.killer ?? '-'} | ${fmt(s.kills)} | ${fmt(s.lives, 2)} |`);
  }
}

if (chests) {
  lines.push('', '**Chests**: a run’s chests in each act (median), with the level-ups and evolutions in them (runs with the chest log)', '');
  lines.push('| Segment | Mode | Act | Runs | Chests | An act boss’s | Level-ups | Evolutions |', '|---|---|---|---|---|---|---|---|');
  for (const g of actGroups()) {
    const cells = g.cells.map(({ r, act }) => actChests(r, act)).filter((c): c is NonNullable<typeof c> => !!c);
    if (!cells.length) continue;
    const m = (f: (c: (typeof cells)[number]) => number) => fmt(median(cells.map(f)), 1);
    lines.push(`| ${g.segment} | ${g.mode} | ${ROMAN[g.local - 1]} | ${cells.length} | ${m((c) => c.chests)} | ${m((c) => c.actBoss)} | ${m((c) => c.levelUps)} | ${m((c) => c.evolutions)} |`);
  }
}

const text = lines.join('\n');
const md = opt('md', '');
if (md) writeFileSync(md, text + '\n');
console.log(text);
