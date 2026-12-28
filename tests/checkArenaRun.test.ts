// The balance check's arena (tools/harness/check.ts, HOR-2673), played through Vitest, which loads the game's modules
// as the tests do. One stage a process: the archetype ladder's builds (tools/balance/ladder.ts) at it, their kills and
// boss damage, its Terror stage as a tier run so Terror's damage shares apply; and the same heroes' blows to die
// against the stage's monsters (tools/balance/hero-guard.ts), Hell's at Hell, tiers 1 and 20's at Terror. Its rows go
// to CHECK_ARENA_OUT. It plays only when CHECK_ARENA_STAGE names the stage, so a plain `npx vitest run` passes it by.
import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { extracted } from './classArena.ts';
import { ARCHETYPES, ladder, STAGES } from '../tools/balance/ladder.ts';
import { GUARD_STAGES, guardRows } from '../tools/balance/hero-guard.ts';

const PLAN: Record<string, { tier?: number; guard: string[] }> = { hell: { guard: ['hell'] }, terror4: { tier: 4, guard: ['terror1', 'terror20'] } };
const id = process.env.CHECK_ARENA_STAGE ?? '';
const stage = STAGES.find((s) => s.id === id);
const finite = (x: number) => (Number.isFinite(x) ? x : null);

test.skipIf(!stage || !PLAN[id] || !process.env.CHECK_ARENA_OUT || !extracted)("the balance check's arena", { timeout: 1_800_000 }, () => {
  const arena = ladder(ARCHETYPES, [{ ...stage!, ...(PLAN[id].tier && { terrorTier: PLAN[id].tier }) }]).map(({ archetype, cls, stage, kills, boss }) => ({ archetype, cls, stage, kills, boss }));
  const guard = GUARD_STAGES.filter((s) => PLAN[id].guard.includes(s.id)).flatMap((s) =>
    guardRows(s).map((r) => ({ stage: r.stage, archetype: r.build, cls: r.cls, normal: finite(r.normal[0]), champion: finite(r.champion[0]), unique: finite(r.boss[0]), actBoss: finite(r.actBoss) })),
  );
  writeFileSync(process.env.CHECK_ARENA_OUT!, JSON.stringify({ arena, guard }, null, 1));
});
