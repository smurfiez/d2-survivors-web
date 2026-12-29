import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AUTO_POTION_LABELS, AUTO_POTION_MODES, autoPotion, nextAutoPotion, nextAutoPotionColumn, reloadAutoPotion, setAutoPotion, type AutoPotionView } from '../src/game/autoPotion.ts';
import { AUTO_POTION_HINT, optionRows } from '../src/game/frontend/optionRows.ts';
import type { BeltPotion } from '../src/game/belt.ts';
import type { Context } from '../src/game/frontend/screens.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), play: () => {} }));
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));

import { optionsScreen } from '../src/game/frontend/screens.ts';

const KEY = 'd2s:auto-potion';

const view = (over: Partial<AutoPotionView> = {}): AutoPotionView => ({
  free: true,
  threshold: 50,
  canHeal: true,
  maxLife: 100,
  life: 100,
  manaPools: [],
  poisoned: false,
  chilled: false,
  columns: [[], [], [], []],
  ...over,
});

describe("GAME OPTIONS' AUTO POTION", () => {
  beforeEach(() => {
    localStorage.removeItem(KEY);
    reloadAutoPotion();
  });
  afterEach(() => {
    localStorage.removeItem(KEY);
    reloadAutoPotion();
  });

  test('off by default, kept in this browser, removed when set to OFF, and invalid storage falls back to OFF', () => {
    expect(AUTO_POTION_MODES).toEqual([0, 25, 50, 75]);
    expect(AUTO_POTION_LABELS).toEqual({ 0: 'OFF', 25: '25%', 50: '50%', 75: '75%' });
    expect(autoPotion()).toBe(0);
    expect(localStorage.getItem(KEY)).toBeNull();

    for (const mode of [25, 50, 75] as const) {
      setAutoPotion(mode);
      expect(localStorage.getItem(KEY)).toBe(String(mode));
      reloadAutoPotion();
      expect(autoPotion()).toBe(mode);
    }

    setAutoPotion(0);
    expect(localStorage.getItem(KEY)).toBeNull();
    reloadAutoPotion();
    expect(autoPotion()).toBe(0);

    localStorage.setItem(KEY, 'bogus');
    reloadAutoPotion();
    expect(autoPotion()).toBe(0);
    localStorage.setItem(KEY, '30');
    reloadAutoPotion();
    expect(autoPotion()).toBe(0);
  });

  test('nextAutoPotion cycles forward and backward, wrapping around', () => {
    expect(nextAutoPotion(0)).toBe(25);
    expect(nextAutoPotion(25)).toBe(50);
    expect(nextAutoPotion(50)).toBe(75);
    expect(nextAutoPotion(75)).toBe(0);
    expect(nextAutoPotion(0, -1)).toBe(75);
    expect(nextAutoPotion(25, -1)).toBe(0);
    expect(nextAutoPotion(50, -1)).toBe(25);
    expect(nextAutoPotion(75, -1)).toBe(50);
    // No value given: steps from the kept setting.
    setAutoPotion(50);
    expect(nextAutoPotion()).toBe(75);
    expect(nextAutoPotion(undefined, -1)).toBe(25);
  });

  test('GAME OPTIONS places it directly after AUTO SWAP, in the menus and in a run, with a short hint', () => {
    for (const where of [
      { inGame: false, updates: false, files: true },
      { inGame: false, updates: true, files: false },
      { inGame: true, updates: false, files: true },
      { inGame: true, updates: true, files: false },
    ]) {
      const rows = optionRows('game', where);
      const at = rows.findIndex((row) => row.toggle === 'potion');
      expect(rows[at]).toEqual({ label: 'AUTO POTION', toggle: 'potion', hint: AUTO_POTION_HINT });
      expect(rows[at - 1].toggle).toBe('swap');
    }
    expect(AUTO_POTION_HINT.length).toBeLessThanOrEqual(30);
  });

  test('optionsScreen renders AUTO POTION: OFF and cycles forward with Enter / ArrowRight and backward with ArrowLeft', () => {
    const texts: string[] = [];
    const surface = {
      view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
      ui: { fonts: {} },
      color: (name: string) => name,
      text: (text: string) => {
        texts.push(text);
        return { text, width: text.length * 8, height: 16 };
      },
      picture: () => {},
      image: () => ({ complete: false }),
      anim: () => {},
      print: (_g: unknown, text: string) => void texts.push(text),
      target: () => {},
    };
    const manifest = {
      menu: 'menu.png',
      logo: { x: 150, y: 30, layers: [] },
      buttons: { wide: ['w', 'w2'], medium: ['m', 'm2'] },
      options: { bar: 'b', skull: 's', pentagram: { file: 'p', frames: 1 } },
    };
    const c = { surface, manifest, nav: { menu: () => {}, report: () => {} } } as unknown as Context;
    const g = new Proxy({ drawImage: () => {}, fillRect: () => {} } as Record<string, unknown>, {
      get: (target, prop) => (prop in target ? target[prop as string] : () => ({ addColorStop: () => {} })),
    }) as unknown as CanvasRenderingContext2D;
    const screen = optionsScreen(c, undefined, undefined, 'game');
    const shown = () => {
      texts.length = 0;
      screen.draw(g, 1);
      return texts.find((line) => line.startsWith('AUTO POTION:'));
    };
    const press = (code: string) => screen.key!({ code } as KeyboardEvent, 1);

    expect(shown()).toBe('AUTO POTION: OFF');
    const potionAt = optionRows('game', { inGame: false, updates: false, files: false }).findIndex((row) => row.toggle === 'potion');
    for (let i = 0; i < potionAt; i++) press('ArrowDown');

    for (const expected of ['AUTO POTION: 25%', 'AUTO POTION: 50%', 'AUTO POTION: 75%', 'AUTO POTION: OFF']) {
      press('Enter');
      expect(shown()).toBe(expected);
    }
    for (const expected of ['AUTO POTION: 25%', 'AUTO POTION: 50%', 'AUTO POTION: 75%', 'AUTO POTION: OFF']) {
      press('ArrowRight');
      expect(shown()).toBe(expected);
    }
    for (const expected of ['AUTO POTION: 75%', 'AUTO POTION: 50%', 'AUTO POTION: 25%', 'AUTO POTION: OFF']) {
      press('ArrowLeft');
      expect(shown()).toBe(expected);
    }
  });
});

describe('when AUTO POTION drinks', () => {
  test('nothing while OFF, not free, dead, or the belt is empty', () => {
    expect(nextAutoPotionColumn(view({ threshold: 0, life: 1, columns: [['potion'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ free: false, life: 1, columns: [['potion'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ life: 0, columns: [['potion'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ life: 1, manaPools: [{ mana: 1, max: 100 }], columns: [[], [], [], []] }))).toBeNull();
  });

  test('low life drinks a healing potion before a rejuvenation, whichever column holds it', () => {
    expect(nextAutoPotionColumn(view({ life: 50, columns: [['rejuvenation'], ['healing'], ['potion'], []] }))).toBe(1);
    expect(nextAutoPotionColumn(view({ life: 50, columns: [[], ['potion'], ['healing'], []] }))).toBe(1);
    expect(nextAutoPotionColumn(view({ life: 25, threshold: 25, columns: [['potion'], [], [], []] }))).toBe(0);
    expect(nextAutoPotionColumn(view({ life: 26, threshold: 25, columns: [['potion'], [], [], []] }))).toBeNull();
    // A mercenary's low life is not hers: only her own life is read.
    expect(nextAutoPotionColumn(view({ life: 100, columns: [['potion'], [], [], []] }))).toBeNull();
  });

  test('falls back to a rejuvenation only when no healing column stands', () => {
    expect(nextAutoPotionColumn(view({ life: 10, columns: [['rejuvenation'], [], [], []] }))).toBe(0);
    expect(nextAutoPotionColumn(view({ life: 10, columns: [[], [], ['rejuvenation'], []] }))).toBe(2);
    expect(nextAutoPotionColumn(view({ life: 10, columns: [['mana'], ['rejuvenation'], [], []] }))).toBe(1);
  });

  test('never drinks for life under a -100% healing handicap', () => {
    const columns: BeltPotion[][] = [['healing'], ['rejuvenation'], [], []];
    expect(nextAutoPotionColumn(view({ life: 10, canHeal: false, columns }))).toBeNull();
    // Mana can still be drunk when healing is shut off.
    expect(nextAutoPotionColumn(view({ life: 10, canHeal: false, manaPools: [{ mana: 10, max: 100 }], columns: [['healing'], ['mana'], ['rejuvenation'], []] }))).toBe(1);
  });

  test('no cooldown: consecutive ticks keep drinking until the pool is above the share', () => {
    const columns: BeltPotion[][] = [['potion', 'potion'], ['rejuvenation'], [], []];
    const low = view({ life: 20, columns });
    expect(nextAutoPotionColumn(low)).toBe(0);
    columns[0].shift();
    expect(nextAutoPotionColumn(low)).toBe(0);
    columns[0].shift();
    expect(nextAutoPotionColumn(low)).toBe(1);
    expect(nextAutoPotionColumn(view({ life: 60, columns: [['potion'], [], [], []] }))).toBeNull();
  });

  test('low mana or Energy Shield drinks a mana potion, never a rejuvenation for mana alone', () => {
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 50, max: 100 }], columns: [['rejuvenation'], ['mana'], [], []] }))).toBe(1);
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 25, max: 100 }], threshold: 25, columns: [['mana'], [], [], []] }))).toBe(0);
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 26, max: 100 }], threshold: 25, columns: [['mana'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 0, max: 100 }], columns: [['rejuvenation'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 0, max: 0 }], columns: [['mana'], [], [], []] }))).toBeNull();
  });

  test('poison drinks an antidote and chill or freeze drinks a thawing potion', () => {
    expect(nextAutoPotionColumn(view({ poisoned: true, columns: [['antidote'], [], [], []] }))).toBe(0);
    expect(nextAutoPotionColumn(view({ chilled: true, columns: [['thawing'], [], [], []] }))).toBe(0);
    expect(nextAutoPotionColumn(view({ poisoned: true, columns: [['thawing'], [], [], []] }))).toBeNull();
    expect(nextAutoPotionColumn(view({ chilled: true, columns: [['antidote'], [], [], []] }))).toBeNull();
  });

  test('priority is life, then mana, then poison, then cold', () => {
    const all: BeltPotion[][] = [['thawing'], ['antidote'], ['mana'], ['healing']];
    expect(nextAutoPotionColumn(view({ life: 10, manaPools: [{ mana: 10, max: 100 }], poisoned: true, chilled: true, columns: all }))).toBe(3);
    expect(nextAutoPotionColumn(view({ manaPools: [{ mana: 10, max: 100 }], poisoned: true, chilled: true, columns: all }))).toBe(2);
    expect(nextAutoPotionColumn(view({ poisoned: true, chilled: true, columns: all }))).toBe(1);
    expect(nextAutoPotionColumn(view({ chilled: true, columns: all }))).toBe(0);
    // Skipping an unavailable higher priority reaches the lower one.
    expect(nextAutoPotionColumn(view({ life: 10, manaPools: [{ mana: 10, max: 100 }], poisoned: true, chilled: true, columns: [['thawing'], ['antidote'], [], []] }))).toBe(1);
  });
});
