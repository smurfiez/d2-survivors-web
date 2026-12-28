// npm run balance:ladder [-- skills | mods [--classes amazon,...] | mercs [--merc desert:jab,might ...] [--merc-gear endgame|runeword|christmas|christmas-two]] [--stages hell,terror1]: the archetype power
// ladder (tools/balance/ladder.ts), played through Vitest (tests/ladderRun.test.ts), which loads the game's modules as
// the tests do: a stage a process, then the report of every stage played (docs/balance/ladder.md, or skill-ladder.md
// for `skills`, merc-ladder.md for `mercs`: the merc column, HOR-1680; merc-ladder-<type>.md for another type's
// loadouts, each --merc one of them, HOR-1683).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const mode = args.includes('skills') ? 'skills' : args.includes('mods') ? 'mods' : args.includes('mercs') ? 'mercs' : 'archetypes';
const at = args.indexOf('--stages');
const stages = at >= 0 ? args[at + 1].split(',') : ['normal5', 'nightmare', 'hell', 'terror1', 'terror4'];
const mercs = args.flatMap((a, i) => (args[i - 1] === '--merc' ? [a] : [])).join(';');
// The merc's gear (HOR-8680): endgame dresses him in the Terror tiers' uniques (classArena.ts mercEndgame).
const gear = args.includes('--merc-gear') ? args[args.indexOf('--merc-gear') + 1] : '';
const classes = args.includes('--classes') ? args[args.indexOf('--classes') + 1] : '';
// Vitest's own script through this Node: npx is npx.cmd on Windows, which Node spawns only through a shell.
const VITEST = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
const vitest = (env: Record<string, string>) =>
  spawnSync(process.execPath, [VITEST, 'run', 'tests/ladderRun.test.ts', '--maxWorkers', '2', '--silent=false', '--reporter=dot'], { stdio: env.LADDER_REPORT ? 'inherit' : 'ignore', env: { ...process.env, LADDER: mode, LADDER_MERCS: mercs, LADDER_CLASSES: classes, LADDER_MERC_GEAR: gear, ...env } }).status;
// A merc loadout a process too: three measures of every build in one runs out of memory (HOR-1683).
const loadouts = mode === 'mercs' && mercs ? mercs.split(';') : [mercs];
for (const stage of stages) {
  for (const loadout of loadouts) {
    console.log(`${mode}: ${stage}${loadout ? ` ${loadout}` : ''}`);
    if (vitest({ LADDER_STAGES: stage, LADDER_MERCS: loadout }) !== 0) process.exit(1);
  }
}
process.exit(vitest({ LADDER_REPORT: '1' }) ?? 1);
