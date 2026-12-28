// Each ladder hero against each stage's blows (HOR-2255, tools/balance/hero-guard.ts): played only when HERO_GUARD is
// set, so a plain `npx vitest run` passes it by. HERO_GUARD=1 (or a comma list of stage ids) prints the report.
import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { GUARD_STAGES, guardReport, guardRows } from '../tools/balance/hero-guard.ts';
import { ARCHETYPES } from '../tools/balance/ladder.ts';

const only = process.env.HERO_GUARD && process.env.HERO_GUARD !== '1' ? process.env.HERO_GUARD.split(',') : null;
// HERO_GUARD_WITHOUT=telekinesis: every build with that passive left out (a Sorceress's shield without its synergy).
const without = process.env.HERO_GUARD_WITHOUT?.split(',') ?? [];
const builds = ARCHETYPES.map((a) => ({ ...a, passives: a.passives.filter((id) => !without.includes(id)) }));

test.skipIf(!process.env.HERO_GUARD || !extracted)('each hero against each stage (HOR-2255)', { timeout: 3_600_000 }, () => {
  const rows = GUARD_STAGES.filter((s) => !only || only.includes(s.id)).flatMap((s) => guardRows(s, builds));
  console.log(guardReport(rows));
  if (process.env.HERO_GUARD_JSON) writeFileSync(process.env.HERO_GUARD_JSON, JSON.stringify(rows, null, 1));
});
