// HOR-1135: the end game's uniques. A drop in Hell is likelier to be unique, a Terror tier's more so; Normal and
// Nightmare are as they were, and a drop that can't be unique stays so.
import { expect, test } from 'vitest';
import { ENDGAME_UNIQUE, endgameUnique } from '../src/game/pickups.ts';
import { tcQuality } from '../src/game/items.ts';

test('Hell and Terror raise the unique chance; Normal and Nightmare keep theirs', () => {
  expect(endgameUnique({ difficulty: 'normal', terror: undefined })).toBe(1);
  expect(endgameUnique({ difficulty: 'nightmare', terror: undefined })).toBe(1);
  expect(endgameUnique({ difficulty: 'hell', terror: undefined })).toBe(ENDGAME_UNIQUE.hell);
  expect(endgameUnique({ difficulty: 'hell', terror: { tier: 4 } as never })).toBe(ENDGAME_UNIQUE.terror);
  expect(ENDGAME_UNIQUE.terror).toBeGreaterThan(ENDGAME_UNIQUE.hell);
});

test("as a treasure class's Unique column D2 can hold: below 1024 even on an act boss's drop", () => {
  // The act boss's own column (983) times the Terror tier's boost.
  expect(tcQuality((1024 / (1024 - 983)) * ENDGAME_UNIQUE.terror)).toBeLessThan(1024);
});
