// The second builds' command (tools/balance/second-builds.ts, HOR-4165, HOR-4195): run through Vitest, which loads the
// game's modules as the tests do. It plays only when SECOND_BUILDS names a place ('nightmare', 'hell', 't10', 't25',
// 't50', with SECOND_BUILDS_CLASS and SECOND_BUILDS_LABEL) or 'report', so a plain `npx vitest run` passes it by.
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { keepRows, playSecondBuilds, secondBuildsReport, type Place } from '../tools/balance/second-builds.ts';
import type { ClassName } from '../src/game/classes/index.ts';

const place = process.env.SECOND_BUILDS;

test.skipIf(!place || !extracted)('the second builds against their class main build (HOR-4165, HOR-4195)', { timeout: 3_600_000 }, () => {
  if (place === 'report') console.log(secondBuildsReport());
  else keepRows(playSecondBuilds(place as Place, process.env.SECOND_BUILDS_CLASS as ClassName, process.env.SECOND_BUILDS_LABEL ?? 'now'));
});
