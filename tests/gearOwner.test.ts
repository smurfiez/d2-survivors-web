// HOR-1690: the hand, the paper doll and the gear actions learn an owner, so the mercenary's paper doll (HOR-179's
// phase 2) moves gear by the hero's own code. The hero's slot origin keeps no owner, as every save before it; another
// owner's says whose, and a save that names one no one is goes back to the grids, never lost.
import { beforeAll, describe, expect, test } from 'vitest';
import { canEquip, displacedBy, equipSlotFor, fitsSlot, isActive, type EquipSlot, type Item } from '../src/game/items.ts';
import { heroGear, loadSave, putBack, type Equipped, type Save } from '../src/game/meta.ts';
import { HERO, HERO_SLOTS, heroDoll, isGearOwner, ownerOf, slotOrigin, type PaperDoll } from '../src/game/paperDoll.ts';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

const KEY = 'd2-survivors/save/v1';
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

let ids = 0;
const item = (base: string, type: string) => ({ id: `owner${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 3, mods: [] }) as unknown as Item;
const cap = () => item('Cap', 'head');
const ring = () => item('Ring', 'ring');
const bow = () => item('Short Bow', 'weapon');
const armor = () => item('Quilted Armor', 'body');
const buckler = () => item('Buckler', 'shield');

/** A new player's save, with `changes`. */
const empty = (changes: Partial<Save> = {}): Save => {
  localStorage.removeItem(KEY);
  return { ...loadSave('amazon'), ...changes };
};

/** A merc's four slots, D2's hireling panel's (weapon, helm, body armor, left hand), and his own rule: bows alone. */
const MERC: PaperDoll = {
  owner: 'rogue',
  slots: HERO_SLOTS.filter((s) => (['weapon', 'head', 'body', 'shield'] as EquipSlot[]).includes(s.slot)),
  fits: (it, slot) => ['weapon', 'head', 'body', 'shield'].includes(slot) && it.type === slot,
  canWear: (it) => it.type !== 'weapon' || it.base.endsWith('Bow'),
  slotFor: (it) => it.type as EquipSlot,
  displaced: () => [],
  active: () => true,
};

describe('an owner on the hand (HOR-1690)', () => {
  test("the hero's slot origin keeps no owner, as every save before; a merc's names his", () => {
    expect(slotOrigin('head')).toEqual({ slot: 'head' });
    expect(slotOrigin('head', HERO)).toEqual({ slot: 'head' });
    expect(slotOrigin('head', 'rogue')).toEqual({ slot: 'head', owner: 'rogue' });
    expect(ownerOf({ slot: 'head' })).toBe(HERO);
    expect(ownerOf({ slot: 'head', owner: 'rogue' })).toBe('rogue');
  });

  test('a save may name a short lower-case owner, nothing else', () => {
    for (const ok of ['hero', 'rogue', 'iron-wolf']) expect(isGearOwner(ok)).toBe(true);
    for (const bad of [undefined, null, 5, '', '__proto__', 'Rogue', 'a'.repeat(40), { owner: 'rogue' }]) expect(isGearOwner(bad)).toBe(false);
  });

  test("a reload with the hero's worn helm in hand puts it back on, as before", () => {
    const helm = cap();
    store({ ...empty(), cursor: { item: helm, cls: 'amazon', from: { slot: 'head' } } });
    const save = loadSave('amazon');
    expect(save.equippedByClass.amazon?.head?.id).toBe(helm.id);
    expect(save.cursor).toBeUndefined();
  });

  test("a reload with a merc's item in hand: no doll for him in the save yet, so into the hero's inventory, not lost", () => {
    const helm = cap();
    store({ ...empty(), cursor: { item: helm, cls: 'amazon', from: { slot: 'head', owner: 'rogue' } } });
    const save = loadSave('amazon');
    expect(save.equippedByClass.amazon?.head).toBeUndefined();
    expect(save.inventoryByClass.amazon?.map((i) => i.id)).toEqual([helm.id]);
  });

  test("an owner that makes no sense is the hero's", () => {
    const helm = cap();
    store({ ...empty(), cursor: { item: helm, cls: 'amazon', from: { slot: 'head', owner: '__proto__' } } });
    expect(loadSave('amazon').equippedByClass.amazon?.head?.id).toBe(helm.id);
  });

  test("putBack finds a merc's doll through its owner: back on his slot, or to the grids where his doll has none", () => {
    const worn: Equipped = {};
    const gearOf = (cls: ClassName, owner: string) => (owner === 'rogue' ? { worn, doll: MERC } : heroGear(save)(cls, owner));
    const helm = cap();
    const save = empty({ cursor: { item: helm, cls: 'amazon', from: { slot: 'head', owner: 'rogue' } } });
    expect(putBack(save, gearOf)).toBe(true);
    expect(worn.head).toBe(helm);
    expect(save.equippedByClass.amazon?.head).toBeUndefined();
    // His doll has no ring slot.
    const r = ring();
    save.cursor = { item: r, cls: 'amazon', from: { slot: 'ring1', owner: 'rogue' } };
    expect(putBack(save, gearOf)).toBe(false);
    expect(save.inventoryByClass.amazon).toContain(r);
    // The hero's own still goes on hers.
    const other = cap();
    save.cursor = { item: other, cls: 'amazon', from: { slot: 'head' } };
    expect(putBack(save, gearOf)).toBe(true);
    expect(save.equippedByClass.amazon?.head).toBe(other);
  });
});

describe("the hero's doll is items.ts's rules, unchanged", () => {
  test('her ten slots, and each rule read for her class', () => {
    expect(HERO_SLOTS.map((s) => s.slot)).toEqual(['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'belt', 'ring2', 'boots']);
    const sword = item('Short Sword', 'weapon');
    const axe = item('Hand Axe', 'weapon');
    for (const cls of ['barbarian', 'sorceress', 'assassin'] as ClassName[]) {
      const doll = heroDoll(cls);
      const worn: Equipped = { weapon: sword };
      for (const it of [sword, axe, cap(), ring(), buckler()]) {
        for (const slot of HERO_SLOTS.map((s) => s.slot)) {
          expect(doll.fits(it, slot)).toBe(fitsSlot(it, slot, cls));
          expect(doll.displaced(it, worn, slot)).toEqual(displacedBy(it, worn, cls, slot));
        }
        expect(doll.canWear(it)).toBe(canEquip(it, cls));
        expect(doll.slotFor(it, worn)).toBe(equipSlotFor(it, worn, cls));
        expect(doll.active(it, 1)).toBe(isActive(it, 1, cls));
      }
    }
  });
});

// Game's gear actions on a bare Game: no world, no screen, only the save and the notices. Each move is an action
// (HOR-7088, saveActions.ts), which finds his doll through the save: he's hired there, his worn set his record's, his
// rules MERC's (Game.mercDollOn's place), and each change of his gear is taken on (Game.afterGear's place, counted).
describe('gearActions for another owner (HOR-1690)', () => {
  type Bare = Record<string, unknown> & { gearActions: (cls: ClassName, refresh: () => void, stash?: boolean, gear?: unknown) => CharacterActions };
  let make: (save: Save) => { game: Bare; notices: string[]; changes: () => number };
  beforeAll(async () => {
    // Game.ts reads the desktop app's bridge off `window` as it loads.
    (globalThis as Record<string, unknown>).window ??= globalThis;
    const { Game } = await import('../src/game/Game.ts');
    make = (save) => {
      const notices: string[] = [];
      let changes = 0;
      const game = Object.create(Game.prototype) as Bare;
      Object.assign(game, {
        save,
        camp: false,
        hud: { banner: (t: string) => notices.push(t), refuse: (t: string) => notices.push(t) },
        mercDollOn: (s: Save, cls: ClassName, owner: string) => {
          const record = owner === 'rogue' ? s.mercs?.[cls]?.hired.rogue : undefined;
          return record ? { worn: (record.worn ??= {}) as Equipped, doll: MERC } : null;
        },
        afterGear: (_cls: ClassName, owner: string) => void (owner === 'rogue' && changes++),
      });
      return { game, notices, changes: () => changes };
    };
  });

  /** The merc in `save`: hired, fighting, his gear his record's worn set (the screen's doll). */
  const mercGear = (save: Save) => {
    save.mercs = { amazon: { active: 'rogue', hired: { rogue: { name: 0, picks: [], worn: {} } } } } as unknown as Save['mercs'];
    return { doll: MERC, worn: save.mercs!.amazon!.hired.rogue!.worn as Equipped, change: (mutate: () => void) => mutate() };
  };

  test("from the hero's inventory onto his slots and back, the hero's own gear untouched", () => {
    const [helm, body, b] = [cap(), armor(), bow()];
    const save = empty({ inventoryByClass: { amazon: [helm, body, b] } });
    const { game, changes } = make(save);
    const gear = mercGear(save);
    const merc = game.gearActions('amazon', () => {}, false, gear);
    // Right-click equips onto his doll.
    merc.equip(helm);
    merc.equip(b);
    expect(gear.worn).toEqual({ head: helm, weapon: b });
    expect(save.inventoryByClass.amazon).toEqual([body]);
    // The hand: picked up from the inventory, worn on his body slot.
    const own = game.gearActions('amazon', () => {}, false);
    own.pickUp(body, { grid: 'inventory', x: body.at!.x, y: body.at!.y });
    merc.wear('body');
    expect(gear.worn.body).toBe(body);
    expect(save.cursor).toBeUndefined();
    // Taken off into the hero's inventory.
    merc.unequip('head');
    expect(gear.worn.head).toBeUndefined();
    expect(save.inventoryByClass.amazon).toContain(helm);
    expect(save.equippedByClass.amazon ?? {}).toEqual({});
    expect(changes()).toBe(4);
  });

  test("picked up off his slot the hand says whose it was; worn over one, the two swap with his owner kept", () => {
    const [old, next] = [cap(), cap()];
    const save = empty({ inventoryByClass: { amazon: [] } });
    const { game } = make(save);
    const gear = mercGear(save);
    gear.worn.head = old;
    const merc = game.gearActions('amazon', () => {}, false, gear);
    // The hero's actions don't take his item: a pick-up names its owner.
    game.gearActions('amazon', () => {}, false).pickUp(old, slotOrigin('head', 'rogue'));
    expect(save.cursor).toBeUndefined();
    merc.pickUp(old, slotOrigin('head', 'rogue'));
    expect(save.cursor).toEqual({ item: old, cls: 'amazon', from: { slot: 'head', owner: 'rogue' } });
    expect(gear.worn.head).toBeUndefined();
    merc.wear('head');
    save.cursor = { item: next, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } };
    merc.wear('head');
    expect(gear.worn.head).toBe(next);
    expect(save.cursor).toEqual({ item: old, cls: 'amazon', from: { slot: 'head', owner: 'rogue' } });
  });

  test("what his rules refuse stays where it was, and what his doll lacks isn't worn there", () => {
    const sword = item('Short Sword', 'weapon');
    const r = ring();
    const save = empty({ inventoryByClass: { amazon: [sword, r] } });
    const { game } = make(save);
    const gear = mercGear(save);
    const merc = game.gearActions('amazon', () => {}, false, gear);
    merc.equip(sword);
    expect(gear.worn.weapon).toBeUndefined();
    expect(save.inventoryByClass.amazon).toContain(sword);
    save.inventoryByClass.amazon = [sword];
    save.cursor = { item: r, cls: 'amazon', from: { grid: 'inventory', x: 5, y: 0 } };
    merc.wear('ring1');
    expect(gear.worn).toEqual({});
    expect(save.cursor?.item).toBe(r);
  });

  test("the hero's own actions still dress the hero, her pick-ups with no owner", () => {
    const helm = cap();
    const save = empty({ inventoryByClass: { amazon: [helm] } });
    const { game } = make(save);
    const own = game.gearActions('amazon', () => {}, false);
    own.equip(helm);
    expect(save.equippedByClass.amazon?.head).toBe(helm);
    own.pickUp(helm, { slot: 'head' });
    expect(save.cursor).toEqual({ item: helm, cls: 'amazon', from: { slot: 'head' } });
    own.wear('head');
    expect(save.equippedByClass.amazon?.head).toBe(helm);
  });
});
