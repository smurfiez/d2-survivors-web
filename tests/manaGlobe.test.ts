// HOR-5238, HOR-4271: the blue globe drew empty under "Mana: 308 / 308". Its fill was set only while a pool (Energy
// Shield's, or ?mana's) drained it, so an emptied shield's last share stayed on the globe through a run with no pool.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { manaShare } from '../src/game/d2hud.ts';

describe('the blue globe', () => {
  test('is full when no pool drains it', () => {
    expect(manaShare(undefined, 308)).toBe(1);
  });

  test('a pool fills it by its share, from empty to full', () => {
    expect(manaShare(0, 308)).toBe(0);
    expect(manaShare(154, 308)).toBe(0.5);
    expect(manaShare(308, 308)).toBe(1);
  });

  test('is full rather than unset where the share is no number', () => {
    expect(manaShare(Number.NaN, 308)).toBe(1);
    expect(manaShare(100, 0)).toBe(1);
    expect(manaShare(100, Number.NaN)).toBe(1);
  });

  test('stays within the globe past either end', () => {
    expect(manaShare(-20, 308)).toBe(0);
    expect(manaShare(400, 308)).toBe(1);
  });

  test('every HUD update sets the fill, a pool or none', () => {
    // The fill is never left at what the last pool drew (the bug was an `if (s.mana !== undefined)` around it).
    const hud = readFileSync('src/game/d2hud.ts', 'utf8');
    expect(hud).toContain('this.manaFill.style.height = percent(manaShare(s.mana, s.maxMana));');
    expect(hud).not.toMatch(/if \(s\.mana !== undefined\) this\.manaFill/);
  });
});
