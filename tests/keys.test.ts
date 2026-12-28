// HOR-5672: Options' KEYBOARD. Every key the game reads in a run, the camp and on the level-up's cards is an action with
// a key and a second key, kept in this browser; a key bound twice in a group leaves the other action, and the moves
// default to the arrows so W is free for D2's weapon swap.
import { beforeEach, describe, expect, test } from 'vitest';
import {
  beltOf,
  bindKey,
  cardKey,
  clearKey,
  DEFAULT_KEYS,
  forgetKeys,
  forgetWasdNote,
  isKey,
  KEY_ACTIONS,
  KEY_GROUP,
  keyBindings,
  keyName,
  keyNote,
  keyOf,
  movesWithWasd,
  moveWithWasd,
  pickOf,
  readBindings,
  resetKeys,
  tagAction,
  unbound,
  wasdNoteDue,
  withKey,
} from '../src/game/keys.ts';

const press = (code: string) => ({ code });

beforeEach(() => {
  localStorage.clear();
  forgetKeys();
  forgetWasdNote();
});

describe('the defaults', () => {
  test("move with the arrows alone; W is D2's weapon swap (HOR-5670), and A, S and D do nothing in a run", () => {
    expect(KEY_ACTIONS.filter((action) => isKey(press('KeyW'), action))).toEqual(['swap']);
    for (const code of ['KeyA', 'KeyS', 'KeyD']) expect(KEY_ACTIONS.filter((action) => isKey(press(code), action))).toEqual([]);
    expect(isKey(press('ArrowUp'), 'up')).toBe(true);
    expect(movesWithWasd()).toBe(false);
  });

  test("are D2's and the game's keys as they were: C, I, H, O, T, Q, Tab, P, Space, 1-4, Alt, M, L, and R, X, B on the cards", () => {
    const first = Object.fromEntries(KEY_ACTIONS.map((action) => [action, DEFAULT_KEYS[action][0]]));
    expect(first).toMatchObject({ character: 'KeyC', inventory: 'KeyI', charms: 'KeyH', mercenary: 'KeyO', skills: 'KeyT', quests: 'KeyQ', automap: 'Tab', menu: 'KeyP', clear: 'Space', belt1: 'Digit1', belt4: 'Digit4', showItems: 'AltLeft', mute: 'KeyM', dps: 'KeyL', pick1: 'Digit1', reroll: 'KeyR', skip: 'KeyX', banish: 'KeyB' });
  });

  test('take no key twice within a group (the belt and the cards share 1-3, as each is read at its own time)', () => {
    for (const group of ['run', 'cards'] as const) {
      const codes = KEY_ACTIONS.filter((action) => KEY_GROUP[action] === group).flatMap((action) => DEFAULT_KEYS[action].filter(Boolean));
      expect(new Set(codes).size).toBe(codes.length);
    }
    expect(beltOf(press('Digit2'))).toBe(1);
    expect(pickOf(press('Digit2'))).toBe(1);
    expect(pickOf(press('Numpad3'))).toBe(2);
  });

  test('Esc is never an action: it stays every screen’s way back', () => {
    expect(KEY_ACTIONS.some((action) => isKey(press('Escape'), action))).toBe(false);
    expect(bindKey('mute', 0, 'Escape')).toBeNull();
    expect(keyBindings().mute[0]).toBe('KeyM');
  });
});

describe('a key rebound', () => {
  test('does the action, and its old key does nothing', () => {
    bindKey('skills', 0, 'KeyK');
    expect(isKey(press('KeyK'), 'skills')).toBe(true);
    expect(isKey(press('KeyT'), 'skills')).toBe(false);
  });

  test('taken from another action of its group leaves that one with no key, shown red (unbound)', () => {
    expect(bindKey('up', 1, 'KeyQ')).toBe('quests');
    expect(isKey(press('KeyQ'), 'up')).toBe(true);
    expect(isKey(press('KeyQ'), 'quests')).toBe(false);
    expect(unbound('quests')).toBe(true);
    bindKey('quests', 0, 'KeyJ');
    expect(unbound('quests')).toBe(false);
  });

  test("taken by the cards leaves the run's action alone: each group is read at its own time", () => {
    expect(bindKey('reroll', 0, 'KeyM')).toBeNull();
    expect(isKey(press('KeyM'), 'reroll')).toBe(true);
    expect(isKey(press('KeyM'), 'mute')).toBe(true);
  });

  test("moved to an action's other slot leaves its first, never both on one key", () => {
    bindKey('up', 1, 'ArrowUp');
    expect(keyBindings().up).toEqual([null, 'ArrowUp']);
  });

  test('cleared, the action has its other key only; with neither it is unbound', () => {
    clearKey('showItems', 0);
    expect(isKey(press('AltRight'), 'showItems')).toBe(true);
    expect(unbound('showItems')).toBe(false);
    clearKey('showItems', 1);
    expect(unbound('showItems')).toBe(true);
  });

  test('a pad press tagged with an action does it whatever the keys are, and nothing else', () => {
    bindKey('character', 0, 'KeyZ');
    clearKey('inventory', 0);
    const e = tagAction({ code: '' }, 'inventory');
    expect(isKey(e, 'inventory')).toBe(true);
    expect(isKey(e, 'character')).toBe(false);
    expect(isKey(tagAction({ code: 'KeyZ' }, 'mute'), 'character')).toBe(false);
  });
});

describe('MOVE WITH WASD', () => {
  test("puts the moves on W, A, S and D beside the arrows, and takes them from what had them", () => {
    bindKey('mute', 0, 'KeyD');
    moveWithWasd();
    expect(movesWithWasd()).toBe(true);
    expect(keyBindings().up).toEqual(['ArrowUp', 'KeyW']);
    expect(keyBindings().right).toEqual(['ArrowRight', 'KeyD']);
    expect(unbound('mute')).toBe(true);
  });

  test('moves SWAP WEAPONS from W to E (HOR-5670), and leaves it where the player put it otherwise', () => {
    moveWithWasd();
    expect(keyBindings().swap).toEqual(['KeyE', null]);
    resetKeys();
    bindKey('swap', 0, 'KeyF');
    moveWithWasd();
    expect(keyBindings().swap).toEqual(['KeyF', null]);
  });
});

describe('kept in this browser', () => {
  test('saved as they change and read back on the next page', () => {
    bindKey('automap', 0, 'KeyN');
    moveWithWasd();
    forgetKeys();
    expect(keyBindings().automap).toEqual(['KeyN', null]);
    expect(movesWithWasd()).toBe(true);
  });

  test('RESET TO DEFAULTS puts every key back, kept too', () => {
    bindKey('automap', 0, 'KeyN');
    resetKeys();
    forgetKeys();
    expect(keyBindings()).toEqual(DEFAULT_KEYS);
  });

  test('a bad or foreign value reads as the defaults; a bad key reads as none', () => {
    expect(readBindings('nonsense')).toEqual(DEFAULT_KEYS);
    expect(readBindings({ up: [42, 'Escape'], down: 'x' }).up).toEqual([null, null]);
    expect(readBindings({ up: [42, 'Escape'], down: 'x' }).down).toEqual(DEFAULT_KEYS.down);
  });

  test("an action added since takes its default key, unless the player's own keys already have it", () => {
    const kept: Record<string, unknown> = Object.fromEntries(KEY_ACTIONS.filter((action) => action !== 'dps').map((action) => [action, DEFAULT_KEYS[action]]));
    expect(readBindings(kept).dps).toEqual(['KeyL', null]);
    kept.up = ['ArrowUp', 'KeyL'];
    expect(readBindings(kept).dps).toEqual([null, null]);
  });
});

describe('every place that names a key names the bound one', () => {
  test("keyName: a letter, a digit, D2's names for the rest", () => {
    expect(['KeyW', 'Digit3', 'Tab', 'ArrowUp', 'Numpad1', 'AltLeft', 'Space'].map(keyName)).toEqual(['W', '3', 'Tab', 'Up Arrow', 'Numpad 1', 'Alt', 'Space']);
  });

  test('a hover, a sentence and a card corner follow the binding, and say nothing while it has none', () => {
    expect(withKey('Charms', 'charms')).toBe('Charms (H)');
    expect(withKey('Charms', 'charms', true)).toBe('Charms');
    bindKey('charms', 0, 'KeyU');
    expect(withKey('Charms', 'charms')).toBe('Charms (U)');
    expect(keyNote('skills')).toBe(' (T)');
    clearKey('skills', 0);
    expect(keyNote('skills')).toBe('');
    expect(keyOf('skills')).toBeNull();
    expect(cardKey(0)).toBe('1');
    bindKey('pick1', 0, 'KeyF');
    expect(cardKey(0)).toBe('F');
  });
});

describe('the WASD line for players who moved with them before', () => {
  test('once, the first time W, A, S or D moves nothing in a run, or W swaps weapons', () => {
    expect(wasdNoteDue(press('KeyK'))).toBe(false);
    expect(wasdNoteDue(press('KeyW'))).toBe(true);
    expect(wasdNoteDue(press('KeyA'))).toBe(false);
    forgetWasdNote();
    expect(wasdNoteDue(press('KeyS'))).toBe(false);
  });

  test('never while they move her, or do something else', () => {
    moveWithWasd();
    expect(wasdNoteDue(press('KeyW'))).toBe(false);
    resetKeys();
    bindKey('mute', 0, 'KeyD');
    expect(wasdNoteDue(press('KeyD'))).toBe(false);
  });
});
