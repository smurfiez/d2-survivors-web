// The skill chart's extractor (npm run skill-chart, tools/skill-chart/chart.ts, HOR-1260): run through Vitest, which
// loads the game's modules as the tests do. It runs only when SKILL_CHART names the chart's output folder, so a plain
// `npx vitest run` passes it by.
import { expect, test } from 'vitest';
import { extractChart } from '../tools/skill-chart/extract.ts';

test.skipIf(!process.env.SKILL_CHART)('the skill chart: every class read from the game', () => {
  expect(extractChart(process.env.SKILL_CHART!).checks.failed).toEqual([]);
});
