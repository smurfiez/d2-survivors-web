// The jewels' measure (tools/balance/jewels.ts, HOR-4663): run through Vitest, which loads the game's modules as the
// tests do. It plays only when JEWELS_STAGES names its stages, so a plain `npx vitest run` passes it by (JEWELS_CLASS, one class's builds alone; JEWELS_CASTERS, the casters alone); JEWELS_REPORT
// prints the report of the stages played.
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { STAGES } from '../tools/balance/ladder.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { playStage, report } from '../tools/balance/jewels.ts';

const stages = process.env.JEWELS_STAGES?.split(',');

test.skipIf(!(stages || process.env.JEWELS_REPORT) || !extracted)('the jewels measure (HOR-4663)', { timeout: 3_600_000 }, () => {
  for (const stage of STAGES.filter((s) => stages?.includes(s.id))) playStage(stage, process.env.JEWELS_CLASS as ClassName | undefined, process.env.JEWELS_ARCHETYPE, !!process.env.JEWELS_CASTERS);
  if (process.env.JEWELS_REPORT) console.log(report());
});
