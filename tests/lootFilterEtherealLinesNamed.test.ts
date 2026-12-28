// HOR-6787: the loot filter's two ETHEREAL lines, one under IN MY COLLECTION and one under RUNEWORDS (HOR-6684), were both
// named ETHEREAL ONLY, so players read the panel as one line listed twice. Each now names what it picks up: the
// collection's ethereal uniques (items.ts isEthereal: D2's four always-ethereal ones) and an ethereal runeword.
import { expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import ko from '../src/game/lang/ko.json';
import { untranslated } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import type { LootFilter } from '../src/game/lootFilter.ts';

async function panelLabels() {
  vi.stubGlobal('window', globalThis);
  const { lootFilterScreen } = await import('../src/game/frontend/lootFilterScreen.ts');
  const labels: string[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
    text: (text: string) => ({ width: text.length * 8, height: 16 }),
    printFit: () => {},
    picture: () => {},
    color: () => [0, 0, 0],
    target: (label: string) => labels.push(label),
  };
  const g = { drawImage: () => {}, fillRect: () => {}, fillStyle: '' } as unknown as CanvasRenderingContext2D;
  const filter: LootFilter = {};
  const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: () => {} } } as unknown as Context;
  lootFilterScreen(c, () => {}, true).draw(g, 0);
  return labels;
}

test('the ethereal switches under IN MY COLLECTION and RUNEWORDS have names of their own, not one name twice', async () => {
  const labels = await panelLabels();
  const collection = labels[labels.indexOf('IN MY COLLECTION') + 1];
  const runewords = labels[labels.indexOf('RUNEWORDS') + 1];
  expect(collection).toBe('ETHEREAL UNIQUES');
  expect(runewords).toBe('ETHEREAL RUNEWORDS');
  expect(new Set(labels).size).toBe(labels.length);
});

test('the two ethereal lines read in Korean', () => {
  const korean = new Translator([ko as Record<string, string>]);
  for (const text of ['ETHEREAL UNIQUES', 'ETHEREAL RUNEWORDS']) expect(untranslated(korean, text), text).toBeNull();
});
