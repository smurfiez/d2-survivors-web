// HOR-8716: Charsi's anvil names its item by id wherever it lies (forgeAnvil.ts anvilItem), and nothing emptied it as
// her window shut. A player's failed-Hellforge ethereal Chains of Honor, put away in the stash, was still on the anvil
// next visit, and the tempers he meant for his new one went on it. Closing her window now clears the anvil.
import { expect, test } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';

test("closing Charsi's window empties her anvil, so the next visit starts with nothing on it", () => {
  const calls: string[] = [];
  const store = {
    reset: () => calls.push('reset'),
    info: 'Raised: +1 to All Skills',
    forgeItem: 'ring-1',
    infoTimer: 0,
    forgeShows: { clear: () => calls.push('clear'), showing: (on: boolean) => calls.push(`showing ${on}`) },
    page: 'forge',
    kind: 'charsi',
    shown: [] as unknown[] | null,
  };
  (D2Store.prototype as unknown as { close(): void }).close.call(store);
  expect(calls).toEqual(['reset', 'clear', 'showing false']);
  expect(store.forgeShows).toBeNull();
  expect(store.page).toBe('charsi');
});

test('a window with no Forge closes as before', () => {
  const store = { reset: () => {}, info: '', forgeItem: null, infoTimer: 0, forgeShows: null, page: 'wares', kind: 'akara', shown: null };
  expect(() => (D2Store.prototype as unknown as { close(): void }).close.call(store)).not.toThrow();
});
