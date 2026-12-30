import { describe, expect, test, vi } from 'vitest';
import type { ChoiceView } from '../src/game/upgrades.ts';
import {
  bestWishlistChoice,
  clearWishlist,
  isChoiceWishlisted,
  loadWishlist,
  redraftAutoPickOn,
  setRedraftAutoPick,
  toggleWish,
  type WishlistChoiceView,
} from '../src/game/wishlist.ts';

function view(overrides: Partial<ChoiceView> = {}): ChoiceView {
  return {
    key: 'skill:fireBolt',
    title: 'Fire Bolt',
    subtitle: 'New skill 1/6',
    text: 'Hurls a bolt of fire.',
    hint: '',
    rarity: 'magic',
    ...overrides,
  };
}

describe('wishlist storage', () => {
  test('starts empty and toggles ids on and off under d2s:wishlist', () => {
    expect(loadWishlist('sorceress').size).toBe(0);
    expect(toggleWish('sorceress', 'fireBolt')).toBe(true);
    expect([...loadWishlist('sorceress')]).toEqual(['fireBolt']);
    expect(JSON.parse(localStorage.getItem('d2s:wishlist')!)).toEqual({ sorceress: ['fireBolt'] });
    expect(toggleWish('sorceress', 'warmth')).toBe(true);
    expect(loadWishlist('sorceress')).toEqual(new Set(['fireBolt', 'warmth']));
    expect(toggleWish('sorceress', 'fireBolt')).toBe(false);
    expect(loadWishlist('sorceress')).toEqual(new Set(['warmth']));
  });

  test('isolates classes and clears one class without touching another', () => {
    toggleWish('sorceress', 'fireBolt');
    toggleWish('amazon', 'magicArrow');
    expect(loadWishlist('sorceress')).toEqual(new Set(['fireBolt']));
    expect(loadWishlist('amazon')).toEqual(new Set(['magicArrow']));
    clearWishlist('sorceress');
    expect(loadWishlist('sorceress').size).toBe(0);
    expect(loadWishlist('amazon')).toEqual(new Set(['magicArrow']));
    clearWishlist('sorceress');
    clearWishlist('never-played');
    expect(loadWishlist('amazon')).toEqual(new Set(['magicArrow']));
  });

  test('tolerates corrupt JSON and malformed entries', () => {
    localStorage.setItem('d2s:wishlist', '{broken');
    expect(loadWishlist('sorceress').size).toBe(0);
    expect(toggleWish('sorceress', 'fireBolt')).toBe(true);
    expect(loadWishlist('sorceress')).toEqual(new Set(['fireBolt']));

    localStorage.setItem('d2s:wishlist', 'null');
    expect(loadWishlist('sorceress').size).toBe(0);
    localStorage.setItem('d2s:wishlist', '[]');
    expect(loadWishlist('sorceress').size).toBe(0);
    localStorage.setItem('d2s:wishlist', JSON.stringify({ amazon: 'nope', sorceress: [1, 'warmth', null, 'warmth'] }));
    expect(loadWishlist('amazon').size).toBe(0);
    expect(loadWishlist('sorceress')).toEqual(new Set(['warmth']));
  });

  test('survives blocked storage without throwing', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    vi.stubGlobal('localStorage', blocked);
    expect(loadWishlist('sorceress').size).toBe(0);
    expect(toggleWish('sorceress', 'fireBolt')).toBe(true);
    expect(() => clearWishlist('sorceress')).not.toThrow();
    expect(redraftAutoPickOn()).toBe(false);
    expect(() => setRedraftAutoPick(true)).not.toThrow();
  });
});

describe('redraft auto-pick preference', () => {
  test('defaults off, persists on and clears when turned off', () => {
    expect(redraftAutoPickOn()).toBe(false);
    setRedraftAutoPick(true);
    expect(localStorage.getItem('d2s:redraftAutoPick')).toBe('1');
    expect(redraftAutoPickOn()).toBe(true);
    setRedraftAutoPick(false);
    expect(localStorage.getItem('d2s:redraftAutoPick')).toBeNull();
    expect(redraftAutoPickOn()).toBe(false);
  });

  test('treats anything but 1 as off', () => {
    localStorage.setItem('d2s:redraftAutoPick', 'yes');
    expect(redraftAutoPickOn()).toBe(false);
    localStorage.setItem('d2s:redraftAutoPick', '0');
    expect(redraftAutoPickOn()).toBe(false);
  });
});

describe('isChoiceWishlisted', () => {
  test('matches skill, passive, respec and evolve cards on the real ChoiceView shape', () => {
    const wish = new Set(['fireBolt', 'warmth', 'fireBall']);
    expect(isChoiceWishlisted(view({ key: 'skill:fireBolt' }), wish)).toBe(true);
    expect(isChoiceWishlisted(view({ key: 'passive:warmth', rarity: 'rare' }), wish)).toBe(true);
    expect(isChoiceWishlisted(view({ key: 'skill:fireBall' }), wish)).toBe(true);
    expect(isChoiceWishlisted(view({ key: 'skill:chargedBolt' }), wish)).toBe(false);
    expect(isChoiceWishlisted(view({ key: 'skill:fireBolt' }), new Set())).toBe(false);
  });

  test('matches explicit choice objects by type and id', () => {
    const wish = new Set(['fireBolt', 'warmth', 'fireBall', 'axeMastery', 'potion', 'strength']);
    expect(isChoiceWishlisted({ choice: { type: 'skill', id: 'fireBolt' } }, wish)).toBe(true);
    expect(isChoiceWishlisted({ choice: { type: 'respec', id: 'fireBall' } }, wish)).toBe(true);
    expect(isChoiceWishlisted({ choice: { type: 'evolve', id: 'fireBall' } }, wish)).toBe(true);
    expect(isChoiceWishlisted({ choice: { type: 'passive', id: 'warmth' } }, wish)).toBe(true);
    expect(isChoiceWishlisted({ choice: { type: 'mastery', id: 'axeMastery' } }, wish)).toBe(false);
    expect(isChoiceWishlisted({ choice: { type: 'attribute', id: 'strength' } }, wish)).toBe(false);
    expect(isChoiceWishlisted({ choice: { type: 'potion', id: 'potion' } }, wish)).toBe(false);
  });

  test('never matches potion, gold, attribute, tree or mastery cards by key', () => {
    const wish = new Set(['potion', 'gold', 'strength', '1', 'axeMastery']);
    expect(isChoiceWishlisted(view({ key: 'potion' }), wish)).toBe(false);
    expect(isChoiceWishlisted(view({ key: 'gold' }), wish)).toBe(false);
    expect(isChoiceWishlisted(view({ key: 'attribute:strength' }), wish)).toBe(false);
    expect(isChoiceWishlisted(view({ key: 'tree:1' }), wish)).toBe(false);
    expect(isChoiceWishlisted(view({ key: 'passive:axeMastery', replaces: 'passive:swordMastery' }), wish)).toBe(false);
  });

  test('matches when the card evolves into a starred target', () => {
    const targetOnly = new Set(['fireBall']);
    const v: WishlistChoiceView = { ...view({ key: 'skill:fireBolt' }), evolutionInto: 'fireBall' };
    expect(isChoiceWishlisted(v, targetOnly)).toBe(true);
    expect(isChoiceWishlisted({ key: 'skill:fireBolt', evolution: { into: 'fireBall' } }, targetOnly)).toBe(true);
    expect(isChoiceWishlisted({ key: 'passive:warmth', alsoEvolves: [{ into: 'fireBall' }] }, targetOnly)).toBe(true);
    expect(isChoiceWishlisted({ ...view({ key: 'skill:fireBolt' }), evolutionInto: 'meteor' }, targetOnly)).toBe(false);
  });
});

describe('bestWishlistChoice', () => {
  test('returns -1 for empty hand, empty wishlist or no match', () => {
    expect(bestWishlistChoice([], new Set(['fireBolt']))).toBe(-1);
    expect(bestWishlistChoice([view()], new Set())).toBe(-1);
    expect(bestWishlistChoice([view({ key: 'skill:chargedBolt' }), view({ key: 'potion' })], new Set(['fireBolt']))).toBe(-1);
  });

  test('ranks evolution above skill/respec above passive', () => {
    const wish = new Set(['warmth', 'fireBolt', 'fireBall', 'chargedBolt']);
    const ready: WishlistChoiceView = { ...view({ key: 'skill:chargedBolt' }), readyToEvolve: true };
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), view({ key: 'skill:fireBolt' })], wish)).toBe(1);
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), view({ key: 'skill:fireBolt' }), ready], wish)).toBe(2);
    expect(bestWishlistChoice([ready, view({ key: 'passive:warmth', rarity: 'rare' })], new Set(['warmth', 'chargedBolt']))).toBe(0);
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), { choice: { type: 'respec', id: 'fireBall' } }], wish)).toBe(1);
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), { choice: { type: 'evolve', id: 'fireBall' } }], wish)).toBe(1);
  });

  test('breaks priority ties by lowest index and matches evolution targets', () => {
    const wish = new Set(['fireBolt', 'chargedBolt', 'fireBall']);
    expect(bestWishlistChoice([view({ key: 'skill:fireBolt' }), view({ key: 'skill:chargedBolt' })], wish)).toBe(0);
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), view({ key: 'passive:warmth', rarity: 'rare' })], wish)).toBe(-1);
    const evolves: WishlistChoiceView = { ...view({ key: 'skill:fireBolt' }), evolutionInto: 'fireBall' };
    expect(bestWishlistChoice([view({ key: 'passive:warmth', rarity: 'rare' }), evolves], new Set(['fireBall']))).toBe(1);
  });
});
