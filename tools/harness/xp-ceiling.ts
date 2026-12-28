/**
 * The Hardcore ladder's act ceiling (HOR-3706, src/leaderboard/life.ts creditActs): the most experience one act gives at
 * each place, measured from the balance harness's runs, written to src/leaderboard/actXp.ts.
 *
 * Each run record's `xpActs` (driver.ts) holds every stretch of play in one place, with her level and experience at its
 * start and end. What the game handed her there is worked back from those through the game's own curve (rules.ts
 * xpForLevel, expRatio): her experience before ExpRatio cut it, the `raw` src/game/Game.ts gainXp passes on, her kills'
 * and chests' with the shrine's and her gear's bonus. A place's value is the most any stretch there gave; a Terror
 * tier's never less than a shallower tier's.
 *
 * Usage: node tools/harness/xp-ceiling.ts <records dir>... [--write]
 *   Measure: node tools/harness/matrix.ts --builds smart --difficulties normal --equip --career --minutes 240
 *     --career-deaths 3 --runs 2 --out <a>; then --from-save terror --climb --minutes 180 --runs 2 --out <b> (each
 *     class's career hero through the tiers until she dies). Without --write it prints the table.
 */
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expRatio, MAX_LEVEL, xpForLevel } from '../../src/leaderboard/rules.ts';

interface Stretch {
  difficulty: string;
  tier: number;
  act: number | 'cows';
  start: number;
  end: number;
  levelIn: number;
  xpIn: number;
  levelOut: number;
  xpOut: number;
}

/** What a stretch handed her before ExpRatio, from where she stood at its start to where she stood at its end. */
export function rawGained(s: Pick<Stretch, 'levelIn' | 'xpIn' | 'levelOut' | 'xpOut'>): number {
  if (s.levelIn >= MAX_LEVEL || s.levelOut < s.levelIn) return 0;
  if (s.levelOut === s.levelIn) return Math.max(0, s.xpOut - s.xpIn) / expRatio(s.levelIn);
  let raw = Math.max(0, xpForLevel(s.levelIn) - s.xpIn) / expRatio(s.levelIn);
  for (let level = s.levelIn + 1; level < s.levelOut; level++) raw += xpForLevel(level) / expRatio(level);
  if (s.levelOut < MAX_LEVEL) raw += s.xpOut / expRatio(s.levelOut);
  return raw;
}

/** The table from the stretches: the most at each difficulty's act, and each tier's, never less than a shallower one's. */
export function ceilingTable(stretches: Stretch[]) {
  const acts: Record<string, number> = {};
  const tiers = new Map<number, number>();
  for (const s of stretches) {
    const raw = Math.round(rawGained(s));
    if (raw <= 0) continue;
    if (s.tier > 0) tiers.set(s.tier, Math.max(tiers.get(s.tier) ?? 0, raw));
    else acts[`${s.difficulty}:${s.act}`] = Math.max(acts[`${s.difficulty}:${s.act}`] ?? 0, raw);
  }
  let most = 0;
  const tierRows = [...tiers.entries()].sort((a, b) => a[0] - b[0]).map(([tier, raw]) => [tier, (most = Math.max(most, raw))] as [number, number]);
  return { acts, tiers: tierRows };
}

if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const dirs = args.filter((a) => !a.startsWith('--'));
  const stretches: Stretch[] = [];
  let runs = 0;
  for (const dir of dirs) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const record = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (!Array.isArray(record.xpActs)) continue;
      runs++;
      stretches.push(...record.xpActs);
    }
  }
  const { acts, tiers } = ceilingTable(stretches);
  const order = ['normal', 'nightmare', 'hell'];
  const keys = Object.keys(acts).sort((a, b) => order.indexOf(a.split(':')[0]) - order.indexOf(b.split(':')[0]) || a.localeCompare(b));
  for (const k of keys) console.log(`${k.padEnd(14)} ${acts[k].toLocaleString('en')}`);
  for (const [tier, raw] of tiers) console.log(`tier ${String(tier).padEnd(9)} ${raw.toLocaleString('en')}`);
  console.log(`${runs} runs, ${stretches.length} stretches`);
  if (write) {
    const root = fileURLToPath(new URL('../..', import.meta.url));
    const commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
    const day = new Date().toISOString().slice(0, 10);
    const file = join(root, 'src/leaderboard/actXp.ts');
    const old = readFileSync(file, 'utf8');
    const head = old.slice(0, old.indexOf('/** What the table was measured on'));
    const body = [
      `/** What the table was measured on: the commit, the runs and when. */`,
      `export const ACT_XP_SOURCE = '${commit}, ${runs} runs (careers and Terror climbs, smart builds), ${day}';`,
      '',
      `/** By difficulty and act ('normal:1' … 'hell:5', and a difficulty's Secret Cow Level, 'hell:cows'). */`,
      `export const ACT_XP: Readonly<Record<string, number>> = {`,
      ...keys.map((k) => `  '${k}': ${acts[k]},`),
      `};`,
      '',
      `/** By Terror tier, ascending: [tier, the most an act of that tier gave]. A tier past the last measured takes the last's. */`,
      `export const ACT_XP_TIERS: readonly (readonly [tier: number, xp: number])[] = [`,
      ...tiers.map(([tier, raw]) => `  [${tier}, ${raw}],`),
      `];`,
      '',
    ];
    writeFileSync(file, head + body.join('\n'));
    console.log(`wrote ${file}`);
  }
}
