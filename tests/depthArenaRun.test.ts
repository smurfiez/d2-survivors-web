// The depth test's arena read (HOR-5084, tools/harness/depth.ts --arena): every build of the archetype ladder in the
// arena at Terror tiers, exact and with no bot, as tier runs with Terror 1's hero, level and gear and the horde's life
// by the tier's rise in monster life (leaderboard/rules.ts tierLifeScale), as the second builds' tiers (second-builds.ts
// PLACES). Its kills a second sit beside the bot's kills a minute in depth.md's scorecard: the bot kites, and underrates
// a build that pays a hero who stands (a melee build, Blessed Hammer's spiral). It plays only when DEPTH_ARENA_OUT
// names its file, so a plain `npx vitest run` passes it by.
import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { ARCHETYPES, ladder, STAGES } from '../tools/balance/ladder.ts';
import { tierLifeScale } from '../src/leaderboard/rules.ts';

const out = process.env.DEPTH_ARENA_OUT ?? '';
const tiers = (process.env.DEPTH_ARENA_TIERS ?? '10,30,60').split(',').map(Number).filter(Boolean);
const TERROR1 = STAGES.find((s) => s.id === 'terror1')!;

test.skipIf(!out || !extracted)("the depth test's arena", { timeout: 1_800_000 }, () => {
  const rows = tiers.flatMap((tier) =>
    ladder(ARCHETYPES, [{ ...TERROR1, name: `Terror ${tier}`, life: Math.round(TERROR1.life * tierLifeScale(tier)), terrorTier: tier }]).map(({ archetype, cls, kills, boss }) => ({ archetype, cls, tier, kills, boss })),
  );
  writeFileSync(out, JSON.stringify({ tiers, rows }, null, 1));
});
