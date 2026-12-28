// HOR-7088: every change to the save outside a run is an action, `apply(save, action) → save`, in shared code
// (src/game/saveActions.ts) that offline play runs on the device and the server's account object will run there. Each
// action against its rule; a refused one leaves the save as it was; the same seed rolls the same, apart from the run's
// generator; and random sequences of actions on the repo's save fixtures (tests/saveScenarios.ts) come out as today's
// direct mutations did (tests/saveActionsLegacy.ts, the old closures kept as the oracle), offline's in-place commit
// and the pure apply alike.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { CHARMS, INVENTORY, roomFor, SHARED_TABS, STASH, stow } from '../src/game/itemGrid.ts';
import { ESSENCE, isCharm, isEssence, isJewel, itemSize, makeEssence, mostSockets, rollItem, wirtsLeg, type Item } from '../src/game/items.ts';
import {
  endHeroRun,
  gridItems,
  loadSave,
  nextMercLevel,
  POWER_UP_IDS,
  redraftTarget,
  pointsOver,
  resetHero,
  resetHeroStats,
  restartHero,
  retiredOf,
  soldItems,
  statsToReset,
  stashTab,
  swapRetired,
  type Save,
} from '../src/game/meta.ts';
import { heroDoll, HERO } from '../src/game/paperDoll.ts';
import { keepUnique } from '../src/game/uniquesTab.ts';
import { questItem } from '../src/game/questItems.ts';
import { beforeRedraft, dropKept, keepBuild } from '../src/game/buildKept.ts';
import { apply, commit, GUARDED, shopMissing, STEPS as ACTION_STEPS, type ActionBody, type ActionResult, type SaveAction } from '../src/game/saveActions.ts';
import { handOver } from '../src/game/cainRewards.ts';
import { resurrect } from '../src/game/hire.ts';
import { withPick } from '../src/game/mercView.ts';
import { drawingFrom, drawWith, simRandom, SimRandom } from '../src/game/simRandom.ts';
import { seedRandom } from './random.ts';
import { CLS, SCENARIOS } from './saveScenarios.ts';
import { legacy } from './saveActionsLegacy.ts';
import { camp, charm, gearFor, nextAction, nextId, origins, picker, plain } from './saveActionPicks.ts';

/** D2's item tables where the files are here (public/d2), for the socket tests; null in a checkout without them. */
const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;


/**
 * The save without what never changes its meaning: empty lists and records, undefined fields (JSON's view of it). With
 * `clock`, each item id without its last 8 characters: the millisecond it was made (items.ts newId), which two runs of
 * the same seed at different moments don't share.
 */
function normal(value: unknown, clock = false): unknown {
  if (Array.isArray(value)) return value.map((v) => normal(v, clock));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const n = clock && k === 'id' && typeof v === 'string' ? v.slice(0, -8) : normal(v, clock);
      if (n === undefined || (Array.isArray(n) && n.length === 0) || (n && typeof n === 'object' && !Array.isArray(n) && Object.keys(n).length === 0)) continue;
      out[k] = n;
    }
    return out;
  }
  return value;
}
const same = (a: Save, b: Save, clock = false) => expect(normal(JSON.parse(JSON.stringify(a)), clock)).toEqual(normal(JSON.parse(JSON.stringify(b)), clock));

const fresh = (seed = 1) => camp(loadSave(CLS), seed);
let seedN = 1;
const act = (body: ActionBody): SaveAction => ({ ...body, seed: seedN++ });
/** `body` committed to `save` as offline play does. */
const run = (save: Save, body: ActionBody) => commit(save, act(body));
const ok = (r: ActionResult) => {
  if (!r.ok) throw new Error(`refused: ${r.error}`);
  return r;
};
const bag = (save: Save, cls: ClassName = CLS) => save.inventoryByClass[cls] ?? [];
const worn = (save: Save, cls: ClassName = CLS) => save.equippedByClass[cls] ?? {};

describe('apply is pure and a refusal changes nothing', () => {
  test("apply leaves its save untouched and returns a new one; refused, it returns the save itself and why", () => {
    const save = fresh();
    const before = structuredClone(save);
    const item = bag(save)[0];
    const r = apply(save, act({ kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
    expect(r.ok).toBe(true);
    expect(r.save).not.toBe(save);
    expect(save).toEqual(before);
    expect(r.save.cursor?.item.id).toBe(item.id);
    const refused = apply(r.save, act({ kind: 'pickUp', cls: CLS, item: bag(r.save)[0].id, from: { grid: 'inventory', ...bag(r.save)[0].at! } }));
    expect(refused).toEqual({ ok: false, save: r.save, error: 'busy' });
  });

  test('commit changes the save in place, keeping its items the same objects', () => {
    const save = fresh();
    const item = bag(save)[0];
    const r = ok(run(save, { kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
    expect(r.save).toBe(save);
    expect(save.cursor?.item).toBe(item);
  });

  const refusals: [string, (save: Save) => ActionBody][] = [
    ['a pick up with something in hand', () => ({ kind: 'pickUp', cls: CLS, item: 'nothing', from: { grid: 'inventory', x: 0, y: 0 } })],
    ['a put down with nothing in hand', () => ({ kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 } })],
    ['an item that is not there', () => ({ kind: 'sell', cls: CLS, item: 'no such item' })],
    ['a rank with no gold', () => ({ kind: 'buyRank', id: POWER_UP_IDS[0] })],
    ['a gamble with no gold', (s) => ({ kind: 'gamble', cls: CLS, item: s.gambleByClass[CLS]![0].id })],
    ['a ware with no gold', (s) => ({ kind: 'buyStock', cls: CLS, item: s.stockByClass[CLS]![0].id })],
    ['Buy Back with no gold', (s) => ({ kind: 'buyBack', buyer: CLS, item: soldItems(s)[0].item.id })],
    ['an Imbue with no gold', () => ({ kind: 'imbue', cls: CLS })],
    ["Akara's re-draft with no hero banked", () => ({ kind: 'akaraReset', cls: CLS })],
    ['a hireling with no gold', () => ({ kind: 'hire', cls: CLS, type: 'rogue', name: 0 })],
    ['a stat point with none to place', () => ({ kind: 'spendPoints', cls: CLS, attribute: 'strength', n: 1 })],
    [
      'Collect with nothing missing',
      (s) => {
        s.stashTabs = {};
        s.inventoryByClass[CLS] = [];
        return { kind: 'collectAll', cls: CLS };
      },
    ],
  ];
  for (const [name, body] of refusals) {
    test(`refused: ${name}`, () => {
      const save = fresh();
      save.gold = 0;
      if (name.startsWith('a pick up')) save.cursor = { item: bag(save).pop()!, cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
      const action = act(body(save));
      const before = JSON.stringify(save);
      const pure = apply(save, action);
      expect(pure.ok).toBe(false);
      expect(pure.save).toBe(save);
      expect(JSON.stringify(save)).toBe(before);
      const live = commit(save, action);
      expect(live.ok).toBe(false);
      expect(JSON.stringify(save)).toBe(before);
    });
  }

  test("Larzuk's Essence held over a full tab never lands there: refused over a charm, it goes back into the essences' count (HOR-8315)", () => {
    // Before the count it joined a stack there or took a cell, refused for want of one; now no essence lies on a grid.
    const save = fresh();
    const essence = save.essences!.find(isEssence)!;
    const tab = stashTab(save, CLS, SHARED_TABS[1]);
    for (let y = 0; y < STASH.rows; y++) for (let x = 0; x < STASH.columns; x++) tab.push({ ...charm('Small Charm'), at: { x, y } });
    tab[0] = { ...makeEssence(40, 98), id: nextId('essence'), at: { x: 0, y: 0 } };
    const tabBefore = JSON.stringify(tab);
    const held = essence.count ?? 1;
    ok(run(save, { kind: 'liftToUse', cls: CLS, item: essence.id, stash: true }));
    // Over a charm, which it can't socket: refused, the hand keeps it; the Stash button sends it back into the count.
    expect(run(save, { kind: 'putDown', cls: CLS, grid: SHARED_TABS[1], cell: { x: 3, y: 3 } })).toMatchObject({ ok: false, error: 'socket:none' });
    ok(run(save, { kind: 'moveHeld', cls: CLS, page: SHARED_TABS[1] }));
    expect(save.cursor).toBeUndefined();
    expect(JSON.stringify(tab)).toBe(tabBefore);
    expect(save.essences!.filter(isEssence).reduce((n, it) => n + (it.count ?? 1), 0)).toBe(held);
  });
});

describe('each action against its rule', () => {
  test('pick up, put down on free cells, and over one item the two swap', () => {
    const save = fresh();
    const b = bag(save)[0];
    const a = charm('Small Charm');
    stow(bag(save), [a], INVENTORY);
    ok(run(save, { kind: 'pickUp', cls: CLS, item: a.id, from: { grid: 'inventory', ...a.at! } }));
    expect(bag(save)).not.toContain(a);
    // A one-cell charm over b: b comes up into the hand, a lies where b was.
    const at = { ...b.at! };
    ok(run(save, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: at }));
    expect(a.at).toEqual(at);
    expect(save.cursor?.item).toBe(b);
    expect(save.cursor?.from).toEqual({ grid: 'inventory', ...at });
    // Off the grid: refused, the hand keeps it.
    expect(run(save, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 99, y: 99 } })).toMatchObject({ ok: false, error: 'fit' });
    ok(run(save, { kind: 'putBack' }));
    expect(save.cursor).toBeUndefined();
    expect(bag(save)).toContain(b);
  });

  test('worn: what the slot held comes up into the hand; off the doll it goes into the inventory', () => {
    const save = fresh();
    const old = worn(save).body!;
    const armour = gearFor(CLS, 'body');
    save.cursor = { item: armour, cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
    const r = ok(run(save, { kind: 'wear', cls: CLS, owner: HERO, slot: 'body' }));
    expect(worn(save).body).toBe(armour);
    expect(save.cursor?.item).toBe(old);
    expect(r.done.gear).toEqual([{ cls: CLS, owner: HERO }]);
    ok(run(save, { kind: 'putBack' }));
    ok(run(save, { kind: 'unequip', cls: CLS, owner: HERO, slot: 'body' }));
    expect(worn(save).body).toBeUndefined();
    expect(bag(save)).toContain(armour);
  });

  test("another class's gear isn't worn: refused 'wear', the hand keeps it", () => {
    const save = fresh();
    const other = gearFor('barbarian', 'weapon');
    if (heroDoll(CLS).canWear(other)) return;
    save.cursor = { item: other, cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
    expect(run(save, { kind: 'wear', cls: CLS, owner: HERO, slot: 'weapon' })).toMatchObject({ ok: false, error: 'wear' });
    expect(save.cursor?.item).toBe(other);
  });

  test('right-click equips from the inventory, what comes off going where it lay', () => {
    const save = fresh();
    const gloves = gearFor(CLS, 'gloves');
    stow(bag(save), [gloves], INVENTORY);
    const at = { ...gloves.at! };
    const old = worn(save).gloves!;
    ok(run(save, { kind: 'equip', cls: CLS, owner: HERO, item: gloves.id, stash: false }));
    expect(worn(save).gloves).toBe(gloves);
    expect(old.at).toEqual(at);
  });

  test('the stash: Ctrl-click across, a quest item kept off the shared tabs, and the touch Stash button', () => {
    const save = fresh();
    const item = bag(save)[0];
    ok(run(save, { kind: 'toStash', cls: CLS, item: item.id, page: 'personal' }));
    expect(stashTab(save, CLS, 'personal')).toContain(item);
    ok(run(save, { kind: 'fromStash', cls: CLS, item: item.id }));
    expect(bag(save)).toContain(item);
    const malus = questItem('N6');
    stow(bag(save), [malus], INVENTORY);
    expect(run(save, { kind: 'toStash', cls: CLS, item: malus.id, page: SHARED_TABS[0] })).toMatchObject({ ok: false, error: 'bound' });
    // The touch Stash button: the item in hand into the open tab.
    ok(run(save, { kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
    ok(run(save, { kind: 'moveHeld', cls: CLS, page: 'personal' }));
    expect(stashTab(save, CLS, 'personal')).toContain(item);
  });

  test("charms go into the Charms window and out of it; anything else is refused there", () => {
    const save = fresh();
    const grand = bag(save).find(isCharm)!;
    const r = ok(run(save, { kind: 'moveCharm', cls: CLS, item: grand.id, stash: false }));
    expect(gridItems(save, CLS, 'charms')).toContain(grand);
    expect(r.done.gear).toEqual([{ cls: CLS, owner: HERO }]);
    const ring = bag(save).find((it) => !isCharm(it))!;
    ok(run(save, { kind: 'pickUp', cls: CLS, item: ring.id, from: { grid: 'inventory', ...ring.at! } }));
    const cell = roomFor(gridItems(save, CLS, 'charms'), ring, CHARMS)!;
    expect(run(save, { kind: 'putDown', cls: CLS, grid: 'charms', cell })).toMatchObject({ ok: false, error: 'charm' });
  });

  test("Larzuk's Essence: one off the stack to use, and its sockets from the action's seed", () => {
    const save = fresh();
    const stack = save.essences!.find(isEssence)!;
    ok(run(save, { kind: 'liftToUse', cls: CLS, item: stack.id, stash: false }));
    expect(save.cursor?.use).toBe(true);
    expect(save.cursor?.item.base).toBe(ESSENCE);
    const target = bag(save).find((it) => !isCharm(it) && !isEssence(it) && !it.sockets && it.rarity !== 'runeword' && it.type !== 'quest')!;
    const r = run(save, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: target.at! });
    if (r.ok && r.done.sockets !== undefined) expect(target.sockets).toBe(r.done.sockets);
    else if (!r.ok) expect(r.error.startsWith('socket:')).toBe(true);
  });

  test("selling: an item's gold and her Buy Back page; Wirt's Leg refused", () => {
    const save = fresh();
    const item = bag(save)[0];
    const gold = save.gold;
    const r = ok(run(save, { kind: 'sell', cls: CLS, item: item.id }));
    expect(save.gold).toBe(gold + r.done.price!);
    expect(soldItems(save)[0].item).toBe(item);
    const leg = wirtsLeg();
    stow(bag(save), [leg], INVENTORY);
    expect(run(save, { kind: 'sell', cls: CLS, item: leg.id })).toMatchObject({ ok: false, error: 'sale' });
    ok(run(save, { kind: 'buyBack', buyer: CLS, item: item.id }));
    expect(bag(save)).toContain(item);
  });

  test("Charsi's ranks, stock, gamble, Reroll and Imbue take her prices", () => {
    const save = fresh();
    let gold = save.gold;
    ok(run(save, { kind: 'buyRank', id: POWER_UP_IDS[0] }));
    expect(save.ranks[POWER_UP_IDS[0]]).toBe(1);
    expect(save.gold).toBeLessThan(gold);
    const ware = save.stockByClass[CLS]![0];
    gold = save.gold;
    const bought = ok(run(save, { kind: 'buyStock', cls: CLS, item: ware.id }));
    expect(save.gold).toBe(gold - bought.done.price!);
    expect(bag(save)).toContain(ware);
    expect(save.stockByClass[CLS]).not.toContain(ware);
    const gambled = ok(run(save, { kind: 'gamble', cls: CLS, item: save.gambleByClass[CLS]![0].id }));
    expect(bag(save)).toContain(gambled.done.item);
    const offer = save.gambleByClass[CLS]!.map((it) => it.id);
    ok(run(save, { kind: 'rerollGamble', cls: CLS }));
    expect(save.gambleByClass[CLS]!.map((it) => it.id)).not.toEqual(offer);
    const imbued = ok(run(save, { kind: 'imbue', cls: CLS }));
    expect(imbued.done.item?.rarity).toBe('rare');
    expect(bag(save)).toContain(imbued.done.item);
  });

  test("a trade window's first showing rolls what it lacks, and nothing after", () => {
    const save = loadSave(CLS);
    const first = ok(run(save, { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: true }));
    expect(first.done.same).toBeUndefined();
    expect(save.stockByClass[CLS]?.length).toBeGreaterThan(0);
    expect(save.gambleByClass[CLS]?.length).toBeGreaterThan(0);
    expect(save.imbueByClass?.[CLS]).toBeDefined();
    expect(save.akaraByClass?.[CLS]).toBeDefined();
    expect(ok(run(save, { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: true })).done.same).toBe(true);
  });

  test("Akara's potions: as many as the worn belt holds, at her price", () => {
    const save = fresh();
    const gold = save.gold;
    ok(run(save, { kind: 'buyPotion', cls: CLS, potion: 'healing' }));
    expect(save.beltBought?.[CLS]).toEqual(['healing']);
    expect(save.gold).toBeLessThan(gold);
  });

  test('Kashya: a hire paid, another taken back free, a pick, a fallen one resurrected', () => {
    const save = fresh();
    const gold = save.gold;
    ok(run(save, { kind: 'hire', cls: CLS, type: 'rogue', name: 3 }));
    expect(save.mercs?.[CLS]?.active).toBe('rogue');
    expect(save.gold).toBeLessThanOrEqual(gold);
    save.hireOpen = 1;
    expect(run(save, { kind: 'hire', cls: CLS, type: 'barbarian', name: 0 })).toMatchObject({ ok: false, error: 'shut' });
    save.mercs![CLS]!.hired.rogue!.dead = true;
    ok(run(save, { kind: 'resurrectMerc', cls: CLS }));
    expect(save.mercs![CLS]!.hired.rogue!.dead).toBeUndefined();
    save.hireOpen = 5;
    ok(run(save, { kind: 'hire', cls: CLS, type: 'desert', name: 1 }));
    ok(run(save, { kind: 'takeBack', cls: CLS, type: 'rogue' }));
    expect(save.mercs?.[CLS]?.active).toBe('rogue');
    expect(run(save, { kind: 'takeBack', cls: CLS, type: 'rogue' })).toMatchObject({ ok: false, error: 'rule' });
    expect(run(save, { kind: 'mercPick', cls: CLS, slot: 0, pick: 'no such pick' })).toMatchObject({ ok: false, error: 'rule' });
  });

  test('the LOOT FILTER: kept while a line hides or sells, gone when none does', () => {
    const save = fresh();
    ok(run(save, { kind: 'lootFilter', filter: { normal: 'hide' } as never }));
    ok(run(save, { kind: 'lootFilter', filter: {} }));
    expect(save.lootFilter).toBeUndefined();
  });

  test("Akara's start over and re-draft on a banked hero, and Hardcore's swap refused with her run kept", () => {
    const banked = SCENARIOS.find((s) => s.levels.kept && !s.levels.run)!.save();
    camp(banked, 3);
    ok(run(banked, { kind: 'akaraReset', cls: CLS }));
    const again = SCENARIOS.find((s) => s.levels.kept && !s.levels.run)!.save();
    ok(run(again, { kind: 'akaraRestart', cls: CLS }));
    expect(again.retired?.[CLS]?.length).toBeGreaterThan(0);
    const withRun = SCENARIOS.find((s) => s.levels.kept && s.levels.run)!.save();
    withRun.mode = 'hc';
    const before = JSON.stringify(withRun);
    expect(run(withRun, { kind: 'akaraSwap', cls: CLS, index: 0 }).ok).toBe(false);
    expect(JSON.stringify(withRun)).toBe(before);
  });
});

describe('randomness comes from the action, never the run', () => {
  test('the same seed gambles the same item; another seed another', () => {
    // Its id carries the millisecond it was made too (items.ts newId).
    vi.spyOn(Date, 'now').mockReturnValue(1_762_500_000_000);
    const save = fresh();
    const offered = save.gambleByClass[CLS]![0].id;
    const one = ok(apply(save, { kind: 'gamble', cls: CLS, item: offered, seed: 42 }));
    const two = ok(apply(save, { kind: 'gamble', cls: CLS, item: offered, seed: 42 }));
    expect(one.done.item).toEqual(two.done.item);
    const others = [43, 44, 45, 46].map((seed) => JSON.stringify(ok(apply(save, { kind: 'gamble', cls: CLS, item: offered, seed })).done.item));
    expect(others.some((it) => it !== JSON.stringify(one.done.item))).toBe(true);
  });

  test("an action's draws leave the world's generator where it was", () => {
    const save = fresh();
    drawWith(null);
    const probe = new SimRandom(7);
    const next = () => probe.next();
    const expected = drawingFrom(next, () => [simRandom(), simRandom()]);
    const again = new SimRandom(7);
    drawingFrom(
      () => again.next(),
      () => {
        simRandom();
        ok(apply(save, { kind: 'rerollGamble', cls: CLS, seed: 9 }));
        ok(apply(save, { kind: 'imbue', cls: CLS, seed: 10 }));
        expect([expected[0], simRandom()]).toEqual(expected);
      },
    );
  });
});

// ——— Sequences on the save fixtures, against today's direct mutations ———

/** Today's direct mutation for `body` on `save` (the legacy oracle), with the items it names found by id. */
function today(save: Save, body: ActionBody): boolean {
  const cls = CLS;
  // Where an item lies, or the essences' count (HOR-8315), which no grid holds.
  const byId = (id: string) => origins(save, cls).find((o) => o.item.id === id)?.item ?? save.essences?.find((it) => it.id === id) ?? null;
  switch (body.kind) {
    case 'pickUp':
      return legacy.pickUp(save, cls, body.item, body.from);
    case 'putDown':
      return legacy.putDown(save, cls, body.grid, body.cell, body.socket);
    case 'wear':
      return legacy.wear(save, cls, body.slot, body.socket);
    case 'equip':
      return legacy.equip(save, cls, byId(body.item)!, body.slot, body.stash);
    case 'unequip':
      return legacy.unequip(save, cls, body.slot);
    case 'toStash':
      return legacy.toStash(save, cls, byId(body.item)!, body.page);
    case 'fromStash':
      return legacy.fromStash(save, cls, byId(body.item)!);
    case 'moveHeld':
      return legacy.moveHeld(save, cls, body.page);
    case 'keepHeld':
      return legacy.keepHeld(save, cls);
    case 'putBack':
      return legacy.putBack(save);
    case 'discardHeld':
      return legacy.discardHeld(save);
    case 'sell':
      return legacy.sell(save, cls, byId(body.item)!);
    case 'sellHeld':
      return legacy.sellHeld(save);
    case 'buyRank':
      return legacy.buyRank(save, body.id);
    case 'buyStock':
      return legacy.buyStock(save, cls, save.stockByClass[cls]!.find((it) => it.id === body.item)!);
    case 'gamble':
      return legacy.gamble(save, cls, save.gambleByClass[cls]!.find((it) => it.id === body.item)!);
    case 'rerollGamble':
      return legacy.rerollGamble(save, cls);
    case 'buyBack':
      return legacy.buyBack(save, body.buyer, body.item);
    case 'spendPoints':
      return legacy.spendPoints(save, cls, body.attribute, body.n);
    case 'lootFilter':
      return legacy.lootFilter(save, body.filter);
    case 'hire':
      return legacy.hire(save, cls, body.type, body.name);
    case 'takeBack':
      return legacy.takeBack(save, cls, body.type);
    case 'swapTwin':
      return legacy.swapTwin(save, cls, byId(body.item)!);
    case 'collectAll':
      return legacy.collectAll(save, cls);
    case 'moveCharm':
      return legacy.moveCharm(save, cls, byId(body.item)!, body.stash);
    case 'liftToUse':
      return legacy.liftToUse(save, cls, byId(body.item)!, body.stash);
    case 'imbue':
      return legacy.imbue(save, cls);
    case 'buyAkara':
      return legacy.buyAkara(save, cls, save.akaraByClass![cls]!.find((it) => it.id === body.item)!);
    case 'buyPotion':
      return legacy.buyPotion(save, cls, body.potion);
    default:
      throw new Error(`no oracle for ${body.kind}`);
  }
}

/** Steps a fixture plays. */
const STEPS = 250;

describe("sequences of actions on the save fixtures come out as today's direct mutations", () => {
  const kindsPassed = new Set<string>();
  const fixtures = [{ name: 'a new player', save: () => loadSave(CLS) }, ...SCENARIOS];
  fixtures.forEach((fixture, n) => {
    test(fixture.name, () => {
      // The clock runs: a new item's id carries the millisecond it was made (items.ts newId), which the oracle's run and
      // the action's needn't share, so ids are compared without it (normal's `clock`).
      let save = camp(fixture.save(), 100 + n);
      const p = picker(1000 + n);
      let passed = 0;
      for (let i = 0; i < STEPS; i++) {
        const body = nextAction(save, p);
        const action: SaveAction = { ...body, seed: Math.floor(p.next() * 2 ** 32) };
        const before = JSON.stringify(save);
        const pure = apply(save, action);
        // The input is never changed, whatever the answer.
        expect(JSON.stringify(save)).toBe(before);
        // Today's code on a copy, its draws from the same seed.
        const old = structuredClone(save);
        const random = new SimRandom(action.seed);
        const was = drawingFrom(
          () => random.next(),
          () => today(old, body),
        );
        expect({ step: i, kind: body.kind, ok: pure.ok }).toEqual({ step: i, kind: body.kind, ok: was });
        if (pure.ok) same(pure.save, old, true);
        // Offline's commit, in place on a copy of the same save, agrees with apply; refused, it left its save as it was.
        const live = structuredClone(save);
        const committed = commit(live, action);
        expect(committed.ok).toBe(pure.ok);
        same(live, pure.save, true);
        if (pure.ok) {
          passed++;
          kindsPassed.add(body.kind);
          if (pure.done.into) kindsPassed.add(`${body.kind}:into`);
          if (pure.done.sockets !== undefined) kindsPassed.add('larzuk');
        }
        save = pure.save;
      }
      // Enough of them passed to mean something.
      expect(passed).toBeGreaterThan(STEPS / 5);
    });
  });

  test('every kind with an oracle passed somewhere among them', () => {
    // Larzuk's sockets, a jewel into worn gear and letting go have tests of their own below, the twin swap too.
    const kinds = ['pickUp', 'putDown', 'putDown:into', 'wear', 'equip', 'unequip', 'toStash', 'fromStash', 'moveHeld', 'keepHeld', 'putBack', 'sell', 'sellHeld', 'buyRank', 'buyStock', 'gamble', 'rerollGamble', 'buyBack', 'spendPoints', 'lootFilter', 'hire', 'takeBack', 'swapTwin', 'collectAll', 'moveCharm', 'liftToUse', 'imbue', 'buyAkara', 'buyPotion'];
    expect(kinds.filter((kind) => !kindsPassed.has(kind))).toEqual([]);
  });
});

// ——— The paths the sequences seldom reach, each against today's code ———

/** `body` with `seed` through apply, the oracle and commit alike: they agree, and the result. */
function againstToday(save: Save, body: ActionBody, seed = 7): ActionResult {
  const pure = apply(save, { ...body, seed });
  const old = structuredClone(save);
  const random = new SimRandom(seed);
  const was = drawingFrom(
    () => random.next(),
    () => today(old, body),
  );
  expect(pure.ok).toBe(was);
  if (pure.ok) same(pure.save, old, true);
  const live = structuredClone(save);
  expect(commit(live, { ...body, seed }).ok).toBe(pure.ok);
  same(live, pure.ok ? pure.save : save, true);
  return pure;
}

/** A rolled item `pick` takes (the test's seeded draws). */
function rolledAs(pick: (item: Item) => boolean): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: CLS });
    if (pick(item)) return item;
  }
  throw new Error('nothing rolled');
}

/** An inventory item Larzuk's Essence can socket. */
const socketable = (save: Save) => bag(save).find((it) => plain(it) && !it.sockets && it.rarity !== 'runeword' && mostSockets(it) > 0 && it.rarity !== 'unique' && it.rarity !== 'set');

describe('sockets, essences, letting go and the twin swap, against today', () => {
  // Sockets need the item tables (an item's most, items.ts mostSockets), as tests/sockets.test.ts reads them.
  beforeAll(() => useItemStats(TABLES));
  afterAll(() => useItemStats(null));

  test.skipIf(!TABLES)("Larzuk's Essence lifted to use sockets an item from the seed, and a ring refuses it with nothing spent", () => {
    const save = fresh(11);
    const stack = save.essences!.find(isEssence)!;
    const lifted = againstToday(save, { kind: 'liftToUse', cls: CLS, item: stack.id, stash: false });
    const held = lifted.save;
    // Room for the two items it's put down on: her bag emptied (the essences lie in the count, HOR-8315).
    held.inventoryByClass[CLS] = [];
    const target = rolledAs((it) => plain(it) && it.rarity === 'magic' && !it.sockets && mostSockets(it) > 0);
    const ring = rolledAs((it) => it.type === 'ring' && mostSockets(it) === 0);
    expect(stow(bag(held), [target, ring], INVENTORY)).toBe(true);
    expect(socketable(held)).toBe(target);
    const r = againstToday(held, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { ...target.at! } });
    expect(r.ok && r.done.sockets).toBeGreaterThan(0);
    const refused = againstToday(held, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { ...ring.at! } });
    expect(refused).toMatchObject({ ok: false, error: 'socket:none' });
  });

  test.skipIf(!TABLES)('a jewel into worn gear, then another in place of it, the first up into the hand', () => {
    const save = fresh(12);
    worn(save).body!.sockets = Math.max(1, mostSockets(worn(save).body!));
    delete worn(save).body!.socketed;
    const [a, b] = bag(save).filter(isJewel);
    save.cursor = { item: a, cls: CLS, from: { grid: 'inventory', ...a.at! } };
    bag(save).splice(bag(save).indexOf(a), 1);
    const into = againstToday(save, { kind: 'wear', cls: CLS, owner: HERO, slot: 'body' });
    expect(into.ok && into.done.into).toBe(true);
    const next = into.save;
    const second = next.inventoryByClass[CLS]!.find((it) => it.id === b.id)!;
    next.cursor = { item: second, cls: CLS, from: { grid: 'inventory', ...second.at! } };
    next.inventoryByClass[CLS]!.splice(next.inventoryByClass[CLS]!.indexOf(second), 1);
    const swapped = againstToday(next, { kind: 'wear', cls: CLS, owner: HERO, slot: 'body', socket: 0 });
    expect(swapped.ok && swapped.save.cursor?.item.id).toBe(a.id);
  });

  test("a jewel onto a grid item's empty socket, and Larzuk's Essence back onto its count", () => {
    const save = fresh(13);
    const target = bag(save).find((it) => (it.sockets ?? 0) > 0 && !it.socketed?.length);
    const jewel = bag(save).find(isJewel)!;
    if (target) {
      const held = againstToday(save, { kind: 'pickUp', cls: CLS, item: jewel.id, from: { grid: 'inventory', ...jewel.at! } }).save;
      const r = againstToday(held, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { ...target.at! } });
      expect(r.ok && r.done.into).toBe(true);
    }
    // Larzuk's Essence lifted off the count (HOR-8315) and put down on empty cells: back into the count, no cell taken.
    const counted = save.essences!.find(isEssence)!;
    const held = againstToday(save, { kind: 'liftToUse', cls: CLS, item: counted.id, stash: false }).save;
    const free = roomFor(bag(held), held.cursor!.item, INVENTORY)!;
    const joined = againstToday(held, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: free });
    expect(joined.ok && joined.done.into).toBe(true);
    expect(joined.save.essences!.find((it) => it.id === counted.id)?.count).toBe(counted.count);
  });

  test("Wirt's Leg let go of between runs; anything else stays in the hand", () => {
    const save = fresh(14);
    const leg = bag(save).find((it) => it.base === wirtsLeg().base)!;
    const held = againstToday(save, { kind: 'pickUp', cls: CLS, item: leg.id, from: { grid: 'inventory', ...leg.at! } }).save;
    expect(againstToday(held, { kind: 'discardHeld' }).ok).toBe(true);
    const ring = bag(save).find(plain)!;
    const other = againstToday(save, { kind: 'pickUp', cls: CLS, item: ring.id, from: { grid: 'inventory', ...ring.at! } }).save;
    expect(againstToday(other, { kind: 'discardHeld' })).toMatchObject({ ok: false, error: 'rule' });
  });

  /** A save keeping `kept` on its Uniques tab, a twin that rolls better on its personal tab. */
  function twins(seed: number) {
    const save = fresh(seed);
    seedRandom(seed);
    for (let i = 0; i < 200; i++) {
      // Rolled better by its Defense (uniquesTab.ts rollsBetter's last say): the tests' items roll no unique stats.
      const kept: Item = { ...rollItem(40, 0, { minRarity: 'unique', difficulty: 'nightmare', itemLevel: 40, cls: CLS }), defense: 10 };
      if (!keepUniqueOf(save, kept)) continue;
      const twin: Item = { ...structuredClone(kept), id: nextId('twin'), defense: 20 };
      if (!legacy.betterTwin(save, twin)) continue;
      drawWith(null);
      return { save, kept, twin };
    }
    throw new Error('no twin rolled');
  }
  const keepUniqueOf = (save: Save, item: Item) => keepUnique(save, item) === null;

  test('a better twin swaps in, the kept copy where it lay', () => {
    const { save, kept, twin } = twins(15);
    stow(stashTab(save, CLS, 'personal'), [twin], STASH);
    const r = againstToday(save, { kind: 'swapTwin', cls: CLS, item: twin.id });
    expect(r.ok && r.save.uniques?.some((it) => it.id === twin.id)).toBe(true);
    expect(r.ok && r.save.stashTabs[CLS]?.some((it) => it.id === kept.id)).toBe(true);
  });

  test("a swap refused halfway (no room for a bigger kept copy) moves nothing: the kept copy isn't lost", () => {
    // A twin smaller than Quilted Armor's 2×3, its kept copy put on that base (a runeword's copies can differ so).
    let pair = twins(16);
    for (let seed = 17; itemSize(pair.twin)[0] * itemSize(pair.twin)[1] >= 6; seed++) pair = twins(seed);
    const { save, kept, twin } = pair;
    (save.uniques ?? []).find((it) => it.id === kept.id)!.base = 'Quilted Armor';
    // The twin in a tab whose every other cell holds a one-cell charm.
    const tab = stashTab(save, CLS, SHARED_TABS[2]);
    tab.length = 0;
    const [w, h] = itemSize(twin);
    tab.push({ ...twin, at: { x: 0, y: 0 } });
    for (let y = 0; y < STASH.rows; y++) for (let x = 0; x < STASH.columns; x++) if (x >= w || y >= h) tab.push({ ...charm('Small Charm'), at: { x, y } });
    const before = JSON.stringify(save);
    const r = run(save, { kind: 'swapTwin', cls: CLS, item: twin.id });
    expect(r).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(JSON.stringify(save)).toBe(before);
  });

  test('Collect, a charm moved, Imbue, Akara\'s weapon and potion, each as today', () => {
    const save = fresh(17);
    againstToday(save, { kind: 'collectAll', cls: CLS });
    againstToday(save, { kind: 'moveCharm', cls: CLS, item: bag(save).find(isCharm)!.id, stash: false });
    expect(againstToday(save, { kind: 'imbue', cls: CLS }).ok).toBe(true);
    expect(againstToday(save, { kind: 'buyAkara', cls: CLS, item: save.akaraByClass![CLS]![0].id }).ok).toBe(true);
    expect(againstToday(save, { kind: 'buyPotion', cls: CLS, potion: 'healing' }).ok).toBe(true);
    save.gold = 0;
    expect(againstToday(save, { kind: 'imbue', cls: CLS })).toMatchObject({ ok: false, error: 'gold' });
    expect(againstToday(save, { kind: 'buyPotion', cls: CLS, potion: 'healing' })).toMatchObject({ ok: false, error: 'gold' });
  });
});

describe("Akara, Cain and Kashya against their rule code, on every save fixture", () => {
  for (const fixture of SCENARIOS) {
    test(fixture.name, () => {
      const base = camp(fixture.save(), 21);
      /** `body` as an action, and `direct` (today's calls) on a copy: the same save, and the same answer. */
      const check = (body: ActionBody, direct: (save: Save) => boolean, save = base) => {
        const action = act(body);
        const r = apply(save, action);
        const old = structuredClone(save);
        // Today's calls draw from the action's seed too (a tier lost rolls its offers again).
        const random = new SimRandom(action.seed);
        expect(r.ok).toBe(drawingFrom(() => random.next(), () => direct(old)));
        if (r.ok) same(r.save, old, true);
        else same(r.save, save);
        return r;
      };
      // Her re-draft, the build it replaces kept to restore (HOR-7957, buildKept.ts).
      check({ kind: 'akaraReset', cls: CLS }, (s) => {
        const before = beforeRedraft(s, CLS);
        const keeps = !pointsOver(s, CLS) && !s.leaderboard?.edited;
        if (!resetHero(s, CLS)) return false;
        if (before && keeps) keepBuild(s, CLS, before);
        else dropKept(s, CLS);
        return true;
      });
      // Her stats-only reset (HOR-8314): nothing to give back refused before the gold is looked at.
      check({ kind: 'akaraStats', cls: CLS }, (s) => statsToReset(s, CLS) && !!resetHeroStats(s, CLS));
      // Game.openAkara's start over and swap: her saved run ended first, then the rule.
      check({ kind: 'akaraRestart', cls: CLS }, (s) => {
        if (!redraftTarget(s, CLS, true)) return false;
        endHeroRun(s, CLS);
        return restartHero(s, CLS);
      });
      if (retiredOf(base, CLS).length) {
        check({ kind: 'akaraSwap', cls: CLS, index: 0 }, (s) => {
          endHeroRun(s, CLS);
          return swapRetired(s, CLS, 0);
        });
      }
      check({ kind: 'cainHandOver', cls: CLS }, (s) => (handOver(s, CLS), true));
      const hired = ok(apply(base, act({ kind: 'hire', cls: CLS, type: 'rogue', name: 2 }))).save;
      hired.mercs![CLS]!.hired.rogue!.dead = true;
      check({ kind: 'resurrectMerc', cls: CLS }, (s) => resurrect(s, CLS, nextMercLevel(s, CLS, 'rogue')), hired);
      const picks = hired.mercs![CLS]!.hired.rogue!.picks;
      for (const pick of ['no such pick', picks[0]]) {
        check({ kind: 'mercPick', cls: CLS, slot: 1, pick }, (s) => {
          const merc = s.mercs![CLS]!.hired.rogue!;
          const next = withPick('rogue', merc.picks as never, 1, pick as never);
          if (!next) return false;
          merc.picks = next;
          return true;
        }, hired);
      }
    });
  }
});

describe('one id, one item', () => {
  test('an id that names two items is refused, not guessed at; a pick up by its cell takes the one there', () => {
    const save = fresh(31);
    const [a, b] = bag(save).filter(plain);
    b.id = a.id;
    const before = JSON.stringify(save);
    expect(run(save, { kind: 'sell', cls: CLS, item: a.id })).toMatchObject({ ok: false, error: 'ambiguous' });
    expect(run(save, { kind: 'equip', cls: CLS, owner: HERO, item: a.id, stash: false })).toMatchObject({ ok: false, error: 'ambiguous' });
    expect(JSON.stringify(save)).toBe(before);
    ok(run(save, { kind: 'pickUp', cls: CLS, item: b.id, from: { grid: 'inventory', ...b.at! } }));
    expect(save.cursor?.item).toBe(b);
  });
});

describe("a guarded step's half-done change is put back", () => {
  test('a step that writes then refuses: the live save comes back exactly as it was', () => {
    const save = fresh(41);
    const before = JSON.stringify(save);
    const real = ACTION_STEPS.akaraSwap;
    try {
      ACTION_STEPS.akaraSwap = ((s: Save) => {
        s.gold = 1;
        delete s.inventoryByClass[CLS];
        (s as unknown as Record<string, unknown>).stray = true;
        return { ok: false, error: 'rule' };
      }) as never;
      expect(run(save, { kind: 'akaraSwap', cls: CLS, index: 0 })).toMatchObject({ ok: false, error: 'rule' });
      expect(JSON.stringify(save)).toBe(before);
      ACTION_STEPS.akaraSwap = ((s: Save) => {
        s.gold = 1;
        throw new Error('broken step');
      }) as never;
      expect(() => run(save, { kind: 'akaraSwap', cls: CLS, index: 0 })).toThrow('broken step');
      expect(JSON.stringify(save)).toBe(before);
    } finally {
      ACTION_STEPS.akaraSwap = real;
    }
  });

  test("a save that can't be copied: the guarded step is refused before it runs, nothing changed", () => {
    const save = fresh(42);
    (save as unknown as Record<string, unknown>).hook = () => 0;
    const before = JSON.stringify(save);
    expect(run(save, { kind: 'akaraRestart', cls: CLS })).toMatchObject({ ok: false, error: 'uncopyable' });
    expect(JSON.stringify(save)).toBe(before);
  });

  test('only the steps that may write before they refuse are guarded: a gear set too (HOR-8608)', () => {
    expect([...GUARDED].sort()).toEqual(['akaraRestart', 'akaraSwap', 'wearGearSet']);
  });
});

describe("a trade window's redraw sends nothing once it has what it shows", () => {
  test('shopMissing: true until rolled, false after', () => {
    const save = loadSave(CLS);
    const shown = { cls: CLS, stock: true, imbue: true, gamble: true, akara: true } as const;
    expect(shopMissing(save, shown)).toBe(true);
    ok(run(save, { kind: 'shopShown', ...shown }));
    expect(shopMissing(save, shown)).toBe(false);
  });
});
