// HOR-4429: the tests that walk every class (ROSTER), again with the Warlock installed, his row last as in his
// playtest, so each plays him as it plays the classic seven: a saved run back act by act (resume), the replay's
// checkpoints, the first pick, evolutions, the run's snapshot, Tools of the Trade, the cards, stat points, weapon blows,
// the gamble and required levels. A classic install runs them in their own files.
import { expect, test, vi } from 'vitest';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

await import('./resume.test.ts');
await import('./checkpoint.test.ts');
await import('./firstPick.test.ts');
await import('./evolutions.test.ts');
await import('./snapshotStart.test.ts');
await import('./craft.test.ts');
await import('./craftDamageLine.test.ts');
await import('./cards.test.ts');
await import('./statPoints.test.ts');
await import('./weaponBlows.test.ts');
await import('./gambleVariety.test.ts');
await import('./gambleQuivers.test.ts');
await import('./reqLevels.test.ts');
await import('./evolvedIcon.test.ts');

test('the roster those tests walk has him, last', async () => {
  const { ROSTER, kitFor } = await import('../src/game/classes/index.ts');
  expect(ROSTER.at(-1)?.id).toBe('warlock');
  expect(kitFor('warlock')).toBeTruthy();
});
