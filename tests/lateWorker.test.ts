// HOR-2524: a page the service worker took over only after it loaded named its d2/ files by the hosted copy's names,
// which the player's own extraction doesn't have: it loads once more under the worker before it plays.
import { expect, test } from 'vitest';
import { startsAgain } from '../src/game/ownFiles/gate.ts';

test('taken over after it loaded: once more', () => {
  expect(startsAgain(false, true)).toBe(true);
});

test('served by the worker from the start, or not at all: it plays as it is', () => {
  expect(startsAgain(true, true)).toBe(false);
  expect(startsAgain(false, false)).toBe(false);
});
