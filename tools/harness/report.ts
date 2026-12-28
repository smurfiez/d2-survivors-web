/**
 * The balance report (HOR-193): reads a matrix's runs (matrix.ts) and writes their summary as Markdown and JSON, per
 * class, build and mode: how far they got and how fast, kills a minute, lives lost a minute per act, the act bosses'
 * kill times, the top damage sources dealt and taken, deaths by killer, and the outliers against the classes' median
 * band (summary.ts).
 *
 * Usage:
 *   node tools/harness/report.ts [--dir tools/harness/reports/<date>] [--md docs/balance/<date>.md] [--title '...']
 *     [--check] [--acts 4]
 * Without --md the Markdown goes to <dir>/report.md; the JSON summary is always <dir>/summary.json (-acts4 on both with
 * --acts 4). --check exits 1 when
 * a run errored or a class left the band (what npm run balance:quick fails on). --acts counts only those acts of each
 * run (a full matrix's Act IV, to set beside a --from-act 4 one's). Runs from a checkpoint (matrix.ts --from-act) show
 * the act they started at and count only the acts they played. Runs played with matrix.ts --equip (HOR-282) are rows of
 * their own (build +equip), with the median worth of the gear she wore at each act's start (Gear I–V).
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flagOutliers, groupRuns, renderMarkdown, summarizeActs, type RunRecord } from './summary.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const today = new Date().toLocaleDateString('sv');
const dir = opt('dir', join(root, 'tools/harness/reports', today));
const only = opt('acts', '') ? opt('acts', '').split(',').map(Number) : undefined;
// --acts writes beside the whole report rather than over it.
const suffix = only ? `-acts${only.join('')}` : '';
const md = opt('md', join(dir, `report${suffix}.md`));
const title = opt('title', `Balance report, ${today}${only ? `, Act ${only.join(', ')} only` : ''}`);

const records: RunRecord[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.startsWith('summary') && f !== 'matrix.json')
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const runs = records.map((r) => summarizeActs(r, only));
const groups = groupRuns(runs);
const flags = flagOutliers(runs, groups);

const matrix = existsSync(join(dir, 'matrix.json')) ? JSON.parse(readFileSync(join(dir, 'matrix.json'), 'utf8')) : null;
let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
} catch {
  // Not a checkout.
}
// matrix.json: every matrix run into the directory (an older one kept just the last).
const invocations: { args: string[]; wallMinutes: number }[] = matrix ? (matrix.invocations ?? [matrix]) : [];
const command = invocations.map((i) => `node tools/harness/matrix.ts ${i.args.join(' ')}`).join('; ') || 'node tools/harness/matrix.ts';
const wallMinutes = invocations.length ? Math.round(invocations.reduce((s, i) => s + i.wallMinutes, 0) * 10) / 10 : null;
writeFileSync(md, renderMarkdown({ title, date: today, commit, command, wallMinutes }, runs, groups, flags) + '\n');
writeFileSync(join(dir, `summary${suffix}.json`), JSON.stringify({ date: today, commit, groups, flags, runs: runs.map(({ dealt: _d, taken: _t, ...r }) => r) }, null, 1));
console.error(`[report] ${runs.length} runs, ${groups.length} groups, ${flags.length} flags -> ${md}`);
for (const f of flags) console.error(`  ${f.level} ${f.cls}${f.build ? ` ${f.build}` : ''} (${f.mode}): ${f.text}`);

if (args.includes('--check')) {
  const failing = flags.filter((f) => f.level === 'fail');
  if (failing.length) {
    console.error(`[report] check failed: ${failing.length} out of band or errored`);
    process.exit(1);
  }
  console.error('[report] check passed');
}
