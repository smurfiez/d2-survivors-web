// The mercenary's portrait (HOR-1681): what it shows of him, and his hover box.
import { describe, expect, test } from 'vitest';
import { portraitLines, portraitState } from '../src/game/mercPortrait.ts';
import type { MercStatus } from '../src/game/merc.ts';

const rogue = (o: Partial<MercStatus> = {}): MercStatus => ({ type: 'rogue', name: 'Aliza', level: 30, life: 576, maxLife: 576, joinsAt: null, dead: false, ...o });

describe('the portrait (HOR-1681)', () => {
  test('gone with none hired', () => {
    expect(portraitState(null)).toBeNull();
    expect(portraitLines(null)).toEqual([]);
  });
  test('his life bar in whole pixels of its 44: green while he’s well, yellow from half, red under a quarter', () => {
    expect(portraitState(rogue())).toMatchObject({ pixels: 44, waiting: false, dead: false, colour: '#18a818' });
    expect(portraitState(rogue({ life: 576 * 0.4 }))).toMatchObject({ pixels: 18, colour: '#d8c418' });
    expect(portraitState(rogue({ life: 576 * 0.1 }))).toMatchObject({ pixels: 4, colour: '#c81818' });
  });
  test('dimmed before he joins, with the level he joins at', () => {
    expect(portraitState(rogue({ joinsAt: 3 }))?.waiting).toBe(true);
    expect(portraitLines(rogue({ joinsAt: 3 })).map((l) => l.text)).toEqual(['Aliza', 'Rogue Scout', 'Joins at level 3']);
  });
  // HOR-2406: a restarted hero's Iron Wolf waits for level 15, and with no hover, nothing said so.
  test('the level he joins at said under the portrait too, seen without a hover; nothing once he stands or falls', () => {
    expect(portraitState(rogue({ joinsAt: 15 }))?.joins).toBe('Joins at level 15');
    expect(portraitState(rogue())?.joins).toBeNull();
    expect(portraitState(rogue({ joinsAt: 15, dead: true }))?.joins).toBeNull();
  });
  test('dark with an empty bar while he’s fallen', () => {
    expect(portraitState(rogue({ dead: true }))).toMatchObject({ dead: true, pixels: 0 });
    // In the camp one still fallen waits for the next run (HOR-8762).
    expect(portraitLines(rogue({ dead: true })).at(-1)).toEqual({ text: 'Fallen: back in your next run', color: 'red' });
    expect(portraitState(rogue({ dead: true }))?.veil).toBeNull();
  });

  test('fallen in a run, his face lights up again from the bottom as he comes back (HOR-8762)', () => {
    expect(portraitState(rogue({ dead: true, back: 0 }))?.veil).toBe(41);
    expect(portraitState(rogue({ dead: true, back: 0.5 }))?.veil).toBe(21);
    expect(portraitState(rogue({ dead: true, back: 1 }))?.veil).toBe(0);
    expect(portraitState(rogue({ back: null }))?.veil).toBeNull();
    expect(portraitLines(rogue({ dead: true, back: 0.3 })).at(-1)).toEqual({ text: 'Fallen: back on his feet soon', color: 'red' });
  });
  test('his name, type, level and life; his type said once without D2’s names', () => {
    expect(portraitLines(rogue()).map((l) => l.text)).toEqual(['Aliza', 'Rogue Scout', 'Level 30', 'Life: 576 / 576']);
    expect(portraitLines(rogue({ name: 'Rogue Scout' })).map((l) => l.text)).toEqual(['Rogue Scout', 'Level 30', 'Life: 576 / 576']);
  });
});
