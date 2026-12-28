// The ladder's command (npm run balance:ladder, tools/balance/ladder-cli.ts): run through Vitest, which loads the
// game's modules as the tests do. It plays only when LADDER names its mode ('archetypes' or 'skills'), so a plain
// `npx vitest run` passes it by: LADDER_STAGES plays those stages and keeps their rows, LADDER_REPORT writes the report
// of all those kept.
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { playLadder, STAGES, writeLadder } from '../tools/balance/ladder.ts';
import { readMercSpec, type MercSpec } from '../src/game/hire.ts';
import type { ClassName } from '../src/game/classes/index.ts';

const mode = process.env.LADDER === 'skills' ? 'skills' : process.env.LADDER === 'mods' ? 'mods' : process.env.LADDER === 'mercs' ? 'mercs' : 'archetypes';
const stages = process.env.LADDER_STAGES?.split(',');
// The merc mode's loadouts (ladder-cli.ts --merc, HOR-1683), ';' between them.
const mercs = (process.env.LADDER_MERCS ?? '').split(';').flatMap((s) => readMercSpec(s) ?? []) as MercSpec[];
// The mods mode's classes (ladder-cli.ts --classes), ',' between them: only theirs play.
// The merc mode's gear (ladder-cli.ts --merc-gear endgame, HOR-8680): unset, he fights bare.
const gear = (['endgame', 'runeword', 'christmas', 'christmas-two'] as const).find((kit) => kit === process.env.LADDER_MERC_GEAR);
const classes = process.env.LADDER_CLASSES ? (process.env.LADDER_CLASSES.split(',') as ClassName[]) : undefined;

test.skipIf(!process.env.LADDER || !extracted)('the archetype power ladder (HOR-1156)', { timeout: 3_600_000 }, () => {
  if (stages) playLadder(mode, STAGES.filter((s) => stages.includes(s.id)), mercs, classes, gear);
  if (process.env.LADDER_REPORT) console.log(writeLadder(mode, mercs, gear));
});
