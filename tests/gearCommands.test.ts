// HOR-7088 × HOR-7086: in a run, the character screen's hands on gear go through the command door (commands.ts,
// Game.logged), which logs each call for the act's replay and then presses the same button. The button sends the save's
// action (saveActions.ts), so its own rule decides a refusal and the player reads its own line: Larzuk's Essence on a
// ring says it can't hold sockets and spends nothing, never a generic "doesn't fit". A bare Game in a run, its gear
// screen through the door, each command logged and each line the player would read kept.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Command } from '../src/game/commands.ts';
import { CHARMS, INVENTORY, roomFor, SHARED_TABS, STASH, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ESSENCE, makeEssence, mostSockets, rollItem, SOCKET_REFUSALS, stackCount, wirtsLeg, type Item } from '../src/game/items.ts';
import { heroGear, loadSave, stashTab, type Save } from '../src/game/meta.ts';
import { heroDoll, HERO } from '../src/game/paperDoll.ts';
import { questItem } from '../src/game/questItems.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'sorceress';

type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions;
  logged: <T extends object>(screen: 'gear', actions: T) => T;
};
let Game: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads. Sockets need the item tables (items.ts mostSockets).
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

/** A bare Game in a run (another class's hero in the field, so no world is re-dressed), its gear screen through the command door. */
function inRun(save: Save) {
  const lines: string[] = [];
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  const say = (text: string) => void lines.push(text);
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'character',
    world: { player: { cls: 'barbarian' }, pickups: [] },
    inputLog: { command: (c: Command) => void commands.push(c) },
    hud: { banner: say, note: say, refuse: say, charLine: say, revealCharms: () => true },
    refilter: () => {},
  });
  const actions = game.logged('gear', game.gearActions(CLS, () => {}, true));
  return { actions, lines, commands };
}

/** An item `cls` can't wear in any slot, rolled. */
function notHers(): Item {
  const doll = heroDoll(CLS);
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: 'barbarian' });
    if (!doll.canWear(item) && doll.fits(item, 'weapon')) return item;
  }
  throw new Error('nothing the sorceress can’t wear');
}

/** A rolled item of `pick`'s kind, from a seeded roll. */
function rolled(pick: (item: Item) => boolean): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: CLS });
    if (pick(item)) return item;
  }
  throw new Error('nothing rolled');
}

/** `item` into `list`, which must have room. */
function into(list: Item[], item: Item, size = INVENTORY) {
  expect(stow(list, [item], size)).toBe(true);
  return item;
}

describe("a refusal through the command door is the action's own, with its own line", () => {
  test.skipIf(!TABLES)("Larzuk's Essence on a ring: \"That item can't hold sockets\", nothing spent, the essence still in hand", () => {
    seedRandom(5);
    const save = loadSave(CLS);
    const bag = (save.inventoryByClass[CLS] = []);
    const stack = into(bag, { ...makeEssence(40, 3), id: 'larzuk1' });
    const ring = into(bag, rolled((it) => it.type === 'ring' && mostSockets(it) === 0));
    const plate = into(bag, rolled((it) => it.type !== 'ring' && it.type !== 'amulet' && it.rarity === 'magic' && mostSockets(it) > 0 && !it.sockets));
    const { actions, lines, commands } = inRun(save);
    // Right-click lifts one off the stack to use (HOR-4663).
    actions.equip(stack);
    expect(save.cursor?.item.base).toBe(ESSENCE);
    expect(save.cursor?.use).toBe(true);
    const before = JSON.stringify(save);
    actions.putDown('inventory', { ...ring.at! });
    expect(lines).toEqual([SOCKET_REFUSALS.none]);
    expect(JSON.stringify(save)).toBe(before);
    expect(stackCount(stack)).toBe(2);
    // And on an item that can hold them, it gives them, one used.
    actions.putDown('inventory', { ...plate.at! });
    expect(plate.sockets).toBeGreaterThan(0);
    expect(save.cursor).toBeUndefined();
    // Each press was logged for the replay, as the door logs every gear call.
    expect(commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['gear.equip', 'gear.putDown', 'gear.putDown']);
  });

  test('every other refusal on the gear screen says its own line, and changes nothing', () => {
    seedRandom(6);
    const save = loadSave(CLS);
    const bag = (save.inventoryByClass[CLS] = []);
    const { actions, lines } = inRun(save);
    const once = (press: () => void) => {
      lines.length = 0;
      const before = JSON.stringify(save);
      press();
      expect(JSON.stringify(save)).toBe(before);
      return [...lines];
    };
    // A quest item put on a shared tab of the stash (HOR-1636).
    const token = into(bag, questItem('N6'));
    actions.pickUp(token, { grid: 'inventory', ...token.at! });
    expect(once(() => actions.putDown(SHARED_TABS[0], { x: 0, y: 0 }))).toEqual(['Only this hero can keep that']);
    actions.release();
    // A ring put in the Charms window (HOR-1367).
    const ring = into(bag, rolled((it) => it.type === 'ring'));
    actions.pickUp(ring, { grid: 'inventory', ...ring.at! });
    expect(once(() => actions.putDown('charms', roomFor([], ring, CHARMS)!))).toEqual(['Only charms go there']);
    actions.release();
    // Another class's weapon put on her.
    const axe = notHers();
    save.cursor = { item: axe, cls: CLS, from: { grid: 'inventory', x: 9, y: 3 } };
    expect(once(() => actions.wear('weapon'))).toEqual([expect.stringMatching(/^Only the .* can use that|^No one can use that/)]);
    delete save.cursor;
    // Ctrl-click into a full tab.
    const full = stashTab(save, CLS, SHARED_TABS[1]);
    for (let y = 0; y < STASH.rows; y++) for (let x = 0; x < STASH.columns; x++) full.push({ ...makeEssence(1), id: `full${x}-${y}`, base: 'Small Charm', type: 'charm', at: { x, y } });
    (actions as unknown as { openStashTab: (tab: string) => void }).openStashTab(SHARED_TABS[1]);
    expect(once(() => actions.toStash!(ring))).toEqual(['No room in this tab']);
    // Wirt's Leg sold (HOR-376).
    const leg = into(bag, wirtsLeg());
    expect(once(() => actions.sell(leg))).toEqual(["Charsi won't buy that"]);
    // Taking off with a full inventory.
    heroGear(save)(CLS, HERO)!.worn.gloves = rolled((it) => heroDoll(CLS).fits(it, 'gloves'));
    for (let i = 0; i < 40 && roomFor(bag, { ...ring, id: 'probe' }, INVENTORY); i++) stow(bag, [{ ...makeEssence(1), id: `fill${i}`, base: 'Small Charm', type: 'charm' }], INVENTORY);
    expect(once(() => actions.unequip('gloves'))).toEqual(['Your inventory is full']);
  });
});
