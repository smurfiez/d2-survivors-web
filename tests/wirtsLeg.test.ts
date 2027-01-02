// Wirt's Leg as an item (HOR-376): D2's quest item in the inventory and the stash, its box and its hint, never sold or
// worn, and the leg of saves from before (Save.wirtsLeg) carried over into the inventory. weapons.txt leg by hand:
// invwidth 1, invheight 3, mindam 2, maxdam 8, quest 1.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { carriesLeg, griswoldFind, ownsLeg } from '../src/game/cowLevel.ts';
import { INVENTORY, settle } from '../src/game/itemGrid.ts';
import { itemFlippy, itemIcon, type ItemArt } from '../src/game/itemArt.ts';
import { canEquip, describeItem, isWirtsLeg, itemSize, readItem, sellPrice, WIRTS_LEG, WIRTS_LEG_HINT, wirtsLeg } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import type { World } from '../src/game/types.ts';

const KEY = 'd2-survivors/save/v1';

const save = (changes: Partial<Save> = {}): Save => ({
  version: 27,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

describe("Wirt's Leg", () => {
  test("D2's quest item: a 1×3 club in unique gold, its damage and one line of hint", () => {
    const leg = wirtsLeg();
    expect(leg).toMatchObject({ base: WIRTS_LEG, name: "Wirt's Leg", rarity: 'unique', type: 'weapon', level: 0, mods: [] });
    expect(isWirtsLeg(leg)).toBe(true);
    expect(itemSize(leg)).toEqual([1, 3]);
    const box = describeItem(leg, 'sorceress');
    expect(box.name).toBe("Wirt's Leg");
    expect(box.base).toBeNull();
    expect(box.lines.map((line) => line.text)).toEqual(['One-Hand Damage: 2 to 8', WIRTS_LEG_HINT]);
    expect(WIRTS_LEG_HINT).toBe('Bring it back to Tristram, in a harder world.');
  });

  test('Charsi pays nothing for it, and no hero wears it', () => {
    const leg = wirtsLeg();
    expect(sellPrice(leg)).toBe(0);
    expect(describeItem(leg).price).toBe(0);
    for (const cls of ['barbarian', 'sorceress', 'paladin'] as const) expect(canEquip(leg, cls)).toBe(false);
  });

  test("its art is the floor pickups' leg (items.json pickups: invleg, flpleg)", () => {
    const icon = { url: 'invleg', width: 28, height: 84 };
    const flippy = { anim: {}, restTop: -11 } as unknown as NonNullable<ItemArt['pickups']['leg']>;
    const art = { icons: {}, uniqueIcons: {}, flippies: {}, uniqueFlippies: {}, pickups: { leg: flippy }, pickupIcons: { leg: icon } } as unknown as ItemArt;
    expect(itemIcon(art, wirtsLeg())).toBe(icon);
    expect(itemFlippy(art, wirtsLeg())).toBe(flippy);
  });

  test('it comes back as the game wrote it, its cell kept, and nothing else passes for it', () => {
    const leg = { ...wirtsLeg(), at: { x: 9, y: 1 } };
    expect(readItem(JSON.parse(JSON.stringify(leg)))).toEqual(leg);
    for (const bad of [{ name: 'Wirts Leg' }, { rarity: 'rare' }, { mods: [{ stat: 'damage', value: 50 }] }, { level: 30 }, { type: 'ring' }, { id: '' }]) {
      expect(readItem({ ...leg, ...bad }), JSON.stringify(bad)).toBeNull();
    }
  });

  test('it takes its three cells in the inventory, and the hero carries it there, not in the stash', () => {
    const leg = wirtsLeg();
    const { placements } = settle([leg], INVENTORY);
    expect(placements).toEqual([{ item: leg, x: 0, y: 0 }]);
    expect(carriesLeg(save({ inventoryByClass: { sorceress: [leg] } }), 'sorceress')).toBe(true);
    expect(carriesLeg(save({ stashTabs: { sorceress: [leg] } }), 'sorceress')).toBe(false);
  });

  test('a save from before keeps its leg: Save.wirtsLeg becomes the item, once, and the save is written so', () => {
    const ring = { id: 'r1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [], at: { x: 0, y: 0 } };
    localStorage.setItem(KEY, JSON.stringify({ ...save(), inventoryByClass: { sorceress: [ring] }, wirtsLeg: ['sorceress', 'necromancer'] }));
    const loaded = loadSave('sorceress');
    expect(loaded).not.toHaveProperty('wirtsLeg');
    const bag = loaded.inventoryByClass.sorceress!;
    expect(bag.filter(isWirtsLeg)).toHaveLength(1);
    // Under what was there: the first free cells, column by column as D2 auto-places.
    expect(bag.find(isWirtsLeg)!.at).toEqual({ x: 0, y: 1 });
    expect(loaded.inventoryByClass.necromancer!.filter(isWirtsLeg)).toHaveLength(1);
    // Written back: read again, it's the same leg, not a second.
    const again = loadSave('sorceress');
    expect(again.inventoryByClass.sorceress!.filter(isWirtsLeg)).toEqual(bag.filter(isWirtsLeg));
  });

  test('a save code carries it in the inventory and the stash like any item', async () => {
    const s = save({ inventoryByClass: { paladin: [{ ...wirtsLeg(), at: { x: 4, y: 1 } }] }, stashTabs: { shared2: [{ ...wirtsLeg(), at: { x: 0, y: 0 } }] } });
    expect(await readSaveCode(await saveCode(s))).toEqual({ save: s });
  });
});

// HOR-1271: a stashed leg isn't carried, so each Act I Griswold dropped another, and the stash's legs piled up with no
// way to be rid of them. One anywhere the hero reaches is hers: Griswold leaves no second. (Its Drop between runs is
// Game's gearActions, checked in the camp's stash chest.)
describe('Griswold and a leg already found', () => {
  const at = (x: number) => ({ ...wirtsLeg(), at: { x, y: 0 } });

  test('carried: the cow portal; none anywhere: the leg', () => {
    expect(griswoldFind(save({ inventoryByClass: { druid: [at(0)] } }), 'druid')).toBe('portal');
    expect(griswoldFind(save(), 'druid')).toBe('leg');
  });

  test('in her personal tab or a shared one: neither, so no second leg piles up', () => {
    const personal = save({ stashTabs: { druid: [at(0)] } });
    expect(carriesLeg(personal, 'druid')).toBe(false);
    expect(ownsLeg(personal, 'druid')).toBe(true);
    expect(griswoldFind(personal, 'druid')).toBe('nothing');
    expect(griswoldFind(save({ stashTabs: { shared1: [at(0)] } }), 'druid')).toBe('nothing');
  });

  test("another hero's personal tab is hers alone", () => {
    expect(griswoldFind(save({ stashTabs: { sorceress: [at(0)] } }), 'druid')).toBe('leg');
  });

  // HOR-6314: in a run an item put down falls at her feet (dropGuard.ts heldDrop), the leg too, and Griswold looked in
  // the bag and the stash alone, so he dropped a second: two legs, two cow portals for one.
  test("lying on the run's floor: neither, so picking both up can't give her two", () => {
    const lying = (item: object | null, dead = false) => ({ pickups: [{ item, dead }] }) as unknown as Pick<World, 'pickups'>;
    expect(griswoldFind(save(), 'druid', lying(wirtsLeg()))).toBe('nothing');
    // Picked up again (dead) or another item: the leg, as before.
    expect(griswoldFind(save(), 'druid', lying(wirtsLeg(), true))).toBe('leg');
    expect(griswoldFind(save(), 'druid', lying(null))).toBe('leg');
    // Carried and another on the floor: the portal still.
    expect(griswoldFind(save({ inventoryByClass: { druid: [at(0)] } }), 'druid', lying(wirtsLeg()))).toBe('portal');
  });

  test("the run asks with its own floor", () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    expect(game).toContain('griswoldFind(this.save, cls, this.world)');
  });

  // HOR-8623: a Pit tier of Act I runs its events on its wave clock, so Griswold came and opened the cow portal; inside,
  // the tier's `terror` made the farm the old Cow tier and the Cow King's fall cleared the tier without Andariel.
  test('in a Terror tier: nothing, neither the portal for a carried leg nor a leg, whatever the Pit\'s switch (HOR-8852)', () => {
    const tier = (more: object = {}) => ({ pickups: [], terror: { tier: 40 }, ...more }) as unknown as Pick<World, 'pickups' | 'terror'>;
    const carrying = save({ inventoryByClass: { druid: [at(0)] } });
    expect(griswoldFind(carrying, 'druid', tier())).toBe('nothing');
    expect(griswoldFind(save(), 'druid', tier())).toBe('nothing');
    // A campaign's Act I as ever.
    expect(griswoldFind(carrying, 'druid', { pickups: [] } as unknown as Pick<World, 'pickups'>)).toBe('portal');
    expect(griswoldFind(save(), 'druid', { pickups: [] } as unknown as Pick<World, 'pickups'>)).toBe('leg');
    // And the portal itself refuses to open in one (Game.ts openCowPortal), ?cow's too.
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const open = game.slice(game.indexOf('private openCowPortal('), game.indexOf('private enterCowPortal('));
    expect(open).toMatch(/if \(plainTier\(world\)\) return;/);
  });
});

describe("the leg let go of between runs (HOR-1271)", () => {
  const source = (path: string) => new TextDecoder().decode(readFileSync(path));

  test("the stash's and Charsi's windows offer Drop for the leg alone, and it's gone", () => {
    const game = source('src/game/Game.ts');
    expect(game).toContain('...this.dropAction(stash, refresh, cls),');
    expect(game).toContain("if (kind === 'discard') return { drop: () => this.discardHeld(refresh) };");
    const discard = game.slice(game.indexOf('  private discardHeld('), game.indexOf('\n  }\n', game.indexOf('  private discardHeld(')));
    // Let go of by an action (HOR-7088, saveActions.ts discardHeld), which Game writes once it passed (act).
    expect(discard).toContain("this.act({ kind: 'discardHeld' })");
    const actions = source('src/game/saveActions.ts');
    expect(actions).toContain('(isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(save, held.cls, held.item))');
    expect(actions).toContain('delete save.cursor;');
  });

  test('the trade window shows its Drop button and takes a drop outside its panels', () => {
    expect(source('src/game/hud.ts')).toContain('sellButton: this.sellHeld, screen: this.character, dropButton: this.dropHeld };');
  });
});
