/**
 * A Terror tier's acts side by side (HOR-8320): reads a depth test's runs played with --acts (depth.ts: each record
 * keeps its act) and writes, for each tier and act, how hard the act played for the same heroes. The owner, 19 Nov:
 * "act 1 in TZ N should be as hard as act 5 in same TZ tier".
 *
 * Per tier and act, over every build and seed played there:
 * - the monsters as she met them: their average life as they fell (the probe's slain: life over kills), the average
 *   blow that reached her before her resistances (each element's raw damage over its hits), and the monsters' average
 *   chance to hit her (their attack rating against her Defense, defense.ts monsterHitChance);
 * - what that did: the share of runs cleared, the median seconds to the boss's fall (the tier's 600 for a run that
 *   didn't clear), deaths a run and the median second of the first (600 for none: deaths a run saturate where she
 *   dies on every Resurrect, the first doesn't), the lives she lost a minute (damage taken over her life, as depth.md's) and the damage
 *   she took a minute, her kills a minute, and her pace: the damage she dealt the horde a minute over the life of
 *   what she killed, in monsters as met (kills count what a Fallen Shaman raises again; this counts the work);
 * - against Act V's row (the owner's mark): each act's seconds to clear, deaths a run, lives lost a minute and pace
 *   over Act V's.
 *
 * Usage:
 *   node tools/harness/depth.ts --acts 0,1,2,3,4 --seeds 10 --tiers 50,150,400,800 --builds ... --out <dir>
 *   node tools/harness/act-parity.ts <dir> [<dir2> ...]   writes <dir>/act-parity.md and .json, and prints it
 * Each act on paper, with no play: ACT_PARITY=1 npx vitest run tests/actParityRun.test.ts --silent=false (its
 * average ordinary monster's life, damage and attack rating at each tier, as spawnEnemy sets them).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { depthRowOf, median, type Way } from './depthRows.ts';

/** The tier's 10 minutes (tierClock.ts): a run that didn't clear counts them. */
const TIER_SECONDS = 600;
export const ACT_NAMES = ['I', 'II', 'III', 'IV', 'V'];

/** One tier and act, over the runs played there. */
export interface ActCell {
  tier: number;
  act: number;
  runs: number;
  cleared: number;
  /** Median seconds to the boss's fall, a run that didn't clear counting TIER_SECONDS. */
  seconds: number;
  deaths: number;
  /** Median seconds to her first death, a run with none counting TIER_SECONDS. */
  firstDeath: number;
  /** Median lives lost a minute, and damage taken a minute (thousands). */
  livesPerMinute: number;
  takenPerMinute: number;
  kpm: number;
  /**
   * Her pace through the horde: the damage she dealt it a minute (the tier's pace.dealt) over the life of what she
   * killed, in monsters as she met them. Kills a minute count what a Fallen Shaman raises and a nest brings forth again;
   * this counts the work, which is what clears a tier's set count.
   */
  pace: number;
  /** The monsters she met: average life as they fell, average raw blow, average chance to hit her. */
  monsterLife: number;
  blow: number;
  hitChance: number | null;
  /** The killing blows' most frequent monster, and its share of deaths. */
  killer: string | null;
}

interface RunOf {
  tier: number;
  act: number;
  row: ReturnType<typeof depthRowOf>;
  slainLife: number;
  slainKills: number;
  raw: number;
  hits: number;
  taken: number;
  dealt: number;
  seconds: number;
}

function runsOf(dir: string): RunOf[] {
  const runs = join(dir, 'runs');
  if (!existsSync(runs)) throw new Error(`${dir} holds no runs/`);
  const out: RunOf[] = [];
  for (const name of readdirSync(runs).filter((n) => n.endsWith('.json'))) {
    const m = /^(on|off)-([a-z]+)-([A-Za-z]+)-t(\d+)-seed(\d+)\.json$/.exec(name);
    if (!m) continue;
    const record = JSON.parse(readFileSync(join(runs, name), 'utf8'));
    if (typeof record.act !== 'number') continue;
    const row = depthRowOf({ way: m[1] as Way, cls: m[2], archetype: m[3], tier: Number(m[4]), seed: Number(m[5]) }, record);
    if (row.outcome === 'error') continue;
    const start = record.tiers?.[0]?.start ?? 0;
    let slainLife = 0;
    let slainKills = 0;
    let raw = 0;
    let hits = 0;
    let taken = 0;
    for (const a of (record.probe?.acts ?? []) as any[]) {
      if (!a || a.end < start) continue;
      for (const s of Object.values(a.slain ?? {}) as { kills: number; life: number }[]) {
        slainLife += s.life;
        slainKills += s.kills;
      }
      for (const e of Object.values(a.elements ?? {}) as { raw: number; hits: number }[]) {
        raw += e.raw;
        hits += e.hits;
      }
      taken += a.damageTaken ?? 0;
    }
    const dealt = record.tiers?.[0]?.pace?.dealt?.[0] ?? 0;
    out.push({ tier: row.tier, act: record.act, row, slainLife, slainKills, raw, hits, taken, dealt, seconds: row.seconds });
  }
  return out;
}

const sum = (xs: number[]) => xs.reduce((s, n) => s + n, 0);

/** Each tier and act's cell. */
export function actCells(dir: string): ActCell[] {
  const runs = runsOf(dir);
  const cells: ActCell[] = [];
  const tiers = [...new Set(runs.map((r) => r.tier))].sort((a, b) => a - b);
  for (const tier of tiers) {
    for (let act = 0; act < 5; act++) {
      const here = runs.filter((r) => r.tier === tier && r.act === act);
      if (!here.length) continue;
      const rolls = here.map((r) => r.row.hitRolls).filter((h): h is NonNullable<typeof h> => !!h);
      const killers = new Map<string, number>();
      for (const r of here) for (const k of r.row.killers) killers.set(k.who, (killers.get(k.who) ?? 0) + 1);
      const deaths = sum([...killers.values()]);
      const top = [...killers.entries()].sort((a, b) => b[1] - a[1])[0];
      cells.push({
        tier,
        act,
        runs: here.length,
        cleared: here.filter((r) => r.row.outcome === 'cleared').length,
        seconds: median(here.map((r) => (r.row.outcome === 'cleared' ? r.seconds : TIER_SECONDS)))!,
        deaths: sum(here.map((r) => r.row.deaths)) / here.length,
        firstDeath: median(here.map((r) => r.row.firstDeath ?? TIER_SECONDS))!,
        livesPerMinute: median(here.map((r) => r.row.livesPerMinute))!,
        takenPerMinute: median(here.map((r) => (r.seconds ? r.taken / (r.seconds / 60) / 1000 : 0)))!,
        kpm: median(here.map((r) => r.row.kpm))!,
        monsterLife: sum(here.map((r) => r.slainLife)) / Math.max(1, sum(here.map((r) => r.slainKills))),
        pace: (sum(here.map((r) => r.dealt)) / Math.max(1, sum(here.map((r) => r.seconds)) / 60)) / Math.max(1, sum(here.map((r) => r.slainLife)) / Math.max(1, sum(here.map((r) => r.slainKills)))),
        blow: sum(here.map((r) => r.raw)) / Math.max(1, sum(here.map((r) => r.hits))),
        hitChance: rolls.length ? sum(rolls.map((h) => h.chance * h.rolls)) / sum(rolls.map((h) => h.rolls)) : null,
        killer: top ? `${top[0]} ${Math.round((top[1] / deaths) * 100)}%` : null,
      });
    }
  }
  return cells;
}

export const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
export const r2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/** The report's table: a tier's acts, each against Act V's lives lost a minute and seconds to clear. */
export function actReport(cells: ActCell[], title: string): string {
  const out = [`## ${title}`, '', '| Tier | Act | Runs | Cleared | Seconds | ×V | Deaths/run | ×V | First death | Lives lost/min | ×V | Taken k/min | Kills/min | Pace | ×V | Monster life | Blow | To hit | Top killer |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const c of cells) {
    const v = cells.find((x) => x.tier === c.tier && x.act === 4);
    const secs = v ? r2(c.seconds / v.seconds) : '';
    const lives = v && v.livesPerMinute ? r2(c.livesPerMinute / v.livesPerMinute) : '';
    const deaths = v && v.deaths ? r2(c.deaths / v.deaths) : '';
    const pace = v && v.pace ? r2(c.pace / v.pace) : '';
    out.push(`| ${c.tier} | ${ACT_NAMES[c.act]} | ${c.runs} | ${c.cleared} | ${Math.round(c.seconds)} | ${secs} | ${r2(c.deaths)} | ${deaths} | ${Math.round(c.firstDeath)} | ${r2(c.livesPerMinute)} | ${lives} | ${k(c.takenPerMinute * 1000)} | ${Math.round(c.kpm)} | ${Math.round(c.pace)} | ${pace} | ${k(c.monsterLife)} | ${k(c.blow)} | ${c.hitChance === null ? '' : `${Math.round(c.hitChance * 100)}%`} | ${c.killer ?? ''} |`);
  }
  return out.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('act-parity.ts')) {
  const dirs = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((d) => resolve(d));
  if (!dirs.length) throw new Error('usage: node tools/harness/act-parity.ts <depth --acts out> [<another>]');
  for (const dir of dirs) {
    const cells = actCells(dir);
    const md = actReport(cells, dir.split('/').pop()!);
    writeFileSync(join(dir, 'act-parity.md'), md + '\n');
    writeFileSync(join(dir, 'act-parity.json'), JSON.stringify(cells, null, 1));
    console.log(md + '\n');
  }
}
