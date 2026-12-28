// The mercenary against each stage's monsters (HOR-2224, tools/balance/merc-stages.ts): played only when MERC_STAGES is
// set, so a plain `npx vitest run` passes it by. MERC_STAGES=1 (or a comma list of stage ids) prints the report;
// MERC_DPS=1 adds each type's own damage a second alone; MERC_RANKS=N gives him Charsi's wares for him at N ranks (HOR-2544).
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { MERC_STAGES, mercDps, stageLife, stageReport, stageRows, waresAt } from '../tools/balance/merc-stages.ts';

const only = process.env.MERC_STAGES && process.env.MERC_STAGES !== '1' ? process.env.MERC_STAGES.split(',') : null;
const wares = waresAt(Number(process.env.MERC_RANKS) || 0);

test.skipIf(!process.env.MERC_STAGES || !extracted)('the mercenary at each stage (HOR-2224)', { timeout: 3_600_000 }, () => {
  const stages = MERC_STAGES.filter((s) => !only || only.includes(s.id));
  const rows = stages.flatMap((s) => stageRows(s, undefined, wares));
  console.log(stageReport(rows));
  if (process.env.MERC_DPS) {
    // Each type's damage a second alone on a still target, and the seconds it takes him to kill the stage's median monster.
    const out = ['| Stage | Monster life | Rogue | Desert | Iron Wolf | Barbarian |', '| -- | --: | --: | --: | --: | --: |'];
    for (const s of stages) {
      const life = stageLife(s);
      const cells = (['rogue', 'desert', 'ironWolf', 'barbarian'] as const).map((t) => mercDps(t, s)).map((d) => `${Math.round(d)} (${(life / d).toFixed(1)} s)`);
      out.push(`| ${s.id} | ${Math.round(life)} | ${cells.join(' | ')} |`);
    }
    console.log(out.join('\n'));
  }
});
