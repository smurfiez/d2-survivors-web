// The game's modules load in any order (HOR-874): classes/index.ts reaches skills.ts through kit.ts, combat.ts and
// itemStats.ts, and skills.ts once read ALL_SKILLS as it loaded, so a page that loaded classes/index.ts (or meta.ts)
// first stopped with "Cannot access 'ALL_SKILLS' before initialization". Each order in a fresh module graph.
import { expect, test, vi } from 'vitest';

test.each(['../src/game/classes/index.ts', '../src/game/meta.ts', '../src/game/skills.ts'])('loading %s first works', async (first) => {
  vi.resetModules();
  await import(first);
  const { SKILLS } = await import('../src/game/skills.ts');
  expect(Object.keys(SKILLS).length).toBeGreaterThan(100);
});
