// The save's changes outside a run as the game made them before HOR-7088: the closures of Game.gearActions, its trade
// windows' buys and Akara's and Kashya's menus, each with the screen's own gate (a ware's canBuy) and without the
// sounds, lines and redraws. Kept as the oracle tests/saveActions.test.ts plays action sequences against, so a step of
// saveActions.ts that drifts from today's rule shows. Never used by the game.
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Held } from '../src/game/meta.ts';
import { heldBound, spentCopy, takeMalus } from '../src/game/cainRewards.ts';
import { buyPotion, type AkaraPotion } from '../src/game/akaraWares.ts';
import { beltRows } from '../src/game/belt.ts';
import { hire, hireable, takeBack, type MercType } from '../src/game/hire.ts';
import { CHARMS, dropAt, fromStash as heldFromStash, GEMS_TAB, INVENTORY, lift, put, roomFor, SHARED_TABS, STASH, STASH_TABS, stashTabAccepts, stow, type Cell, type GridName, type Origin, type StashPage, type StashTab } from '../src/game/itemGrid.ts';
import { intoCount } from '../src/game/essences.ts';
import { ESSENCE, fillStacks, hasEmptySocket, isEssence, isJewel, isWirtsLeg, larzukSockets, replaceJewel, sameStack, setCount, socketJewel, socketRefusal, STACK_MOST, stackCount, takeOne, type EquipSlot, type Item } from '../src/game/items.ts';
import { isCodex } from '../src/game/questItems.ts';
import { setAway, type LootFilter } from '../src/game/lootFilter.ts';
import {
  boughtFor,
  buyBack,
  buybackRoom,
  buyPrice,
  buyRank,
  charmRefusal,
  charmsOf,
  gambleLevel,
  imbueCost,
  imbueOn,
  gambleOn,
  gamblePrice,
  gridItems,
  gridSize,
  heroGear,
  keepGear,
  legitAgain,
  putBackTo,
  rerollGamble,
  sellHeld,
  sellTo,
  soldItems,
  spendCampPoints,
  stashTabOf,
  vendorPrice,
  type PowerUpId,
  type Save,
} from '../src/game/meta.ts';
import { HERO, ownerOf, slotOrigin } from '../src/game/paperDoll.ts';
import { boundGrid, isBound } from '../src/game/questItems.ts';
import { betterTwin, collectAll, isKept, keepUnique, placeFree, swapTwin, takeUnique, uniqueSlot } from '../src/game/uniquesTab.ts';
import type { Attribute } from '../src/game/upgrades.ts';

const find = (items: readonly Item[] | undefined, id: string) => items?.find((it) => it.id === id) ?? null;
const hero = (save: Save, cls: ClassName) => heroGear(save)(cls, HERO)!;
const carried = (save: Save, cls: ClassName) => (save.inventoryByClass[cls] ??= []);
/** Game.changeGear's save side. */
const changeGear = (save: Save, mutate: () => void) => {
  mutate();
  legitAgain(save);
};

/**
 * Game.socketWith, `change` its worn gear's change: 'done' where it went in, 'refused' where Larzuk's Essence was
 * refused (the old code answered true and said why, changing nothing), 'no' where the hand swaps as any put down.
 */
function socketWith(save: Save, held: Held, target: Item, change: (fn: () => void) => void, socket?: number): 'no' | 'refused' | 'done' {
  const { item } = held;
  if (isJewel(item) && socket !== undefined && target.socketed?.[socket]) {
    change(() => {
      const old = replaceJewel(target, item, socket)!;
      save.cursor = { item: old, cls: held.cls, from: held.from };
    });
    return 'done';
  }
  if (isJewel(item)) {
    if (!hasEmptySocket(target)) return 'no';
    change(() => {
      socketJewel(target, item);
      delete save.cursor;
    });
    return 'done';
  }
  if (!isEssence(item)) return 'no';
  if (isEssence(target)) {
    if (!sameStack(target, item) || stackCount(target) >= STACK_MOST) return 'no';
    if (fillStacks([target], item) === 0) delete save.cursor;
    return 'done';
  }
  if (!held.use) return 'no';
  if (socketRefusal(target)) return 'refused';
  change(() => {
    target.sockets = larzukSockets(target);
    const left = stackCount(item) - 1;
    if (left > 0) setCount(item, left);
    else delete save.cursor;
  });
  return 'done';
}

/** New routing (2027-01-02): jewels to the Gems tab, non-jewels off the Gems page to a numbered shared tab. */
function stashRoute(save: Save, item: Item, page: StashPage): StashTab | 'uniques' | 'tabRoom' {
  if (page === 'uniques') return isJewel(item) ? (roomFor(save.stashTabs[GEMS_TAB] ?? [], item, STASH) ? GEMS_TAB : 'tabRoom') : 'uniques';
  if (page === GEMS_TAB) {
    if (stashTabAccepts(GEMS_TAB, item)) return GEMS_TAB;
    for (const tab of SHARED_TABS) if (roomFor(save.stashTabs[tab] ?? [], item, STASH)) return tab;
    return 'tabRoom';
  }
  if (isJewel(item) && roomFor(save.stashTabs[GEMS_TAB] ?? [], item, STASH)) return GEMS_TAB;
  return page;
}

export const legacy = {
  pickUp(save: Save, cls: ClassName, id: string, from: Origin): boolean {
    if (save.cursor) return false;
    if ('slot' in from) {
      const { worn } = hero(save, cls);
      const item = worn[from.slot];
      if (ownerOf(from) !== HERO || !item || item.id !== id) return false;
      changeGear(save, () => {
        delete worn[from.slot];
        save.cursor = { item, cls, from };
      });
      return true;
    }
    if ('grid' in from && from.grid === 'charms') {
      const item = find(charmsOf(save, cls), id);
      if (!item) return false;
      changeGear(save, () => {
        lift(gridItems(save, cls, 'charms'), item);
        save.cursor = { item, cls, from };
      });
      return true;
    }
    if ('uniques' in from) {
      const item = find(save.uniques, id);
      if (!item || !takeUnique(save, item)) return false;
      save.cursor = { item, cls, from };
      return true;
    }
    if ('essences' in from) return false;
    const item = find(gridItems(save, cls, from.grid), id);
    if (!item || !lift(gridItems(save, cls, from.grid), item)) return false;
    save.cursor = { item, cls, from };
    return true;
  },

  putDown(save: Save, cls: ClassName, name: GridName, cell: Cell, socket?: number): boolean {
    const held = save.cursor;
    if (!held) return false;
    if (name === 'charms') {
      const charms = gridItems(save, cls, 'charms');
      const drop = dropAt(charms, held.item, cell, CHARMS);
      if (!drop.fits) return false;
      const refused = held.cls === cls ? charmRefusal(save, cls, held.item, drop.swap) : 'charm';
      if (refused) return false;
      changeGear(save, () => {
        const at = drop.swap?.at;
        if (drop.swap && at) {
          lift(charms, drop.swap);
          save.cursor = { item: drop.swap, cls, from: { grid: 'charms', ...at } };
        } else delete save.cursor;
        put(charms, held.item, cell);
      });
      return true;
    }
    if (isBound(held.item) && (!boundGrid(name) || held.cls !== cls)) return false;
    // An essence never lies on a grid (HOR-8315): onto an item it sockets or stacks with, else back into the count.
    if (isEssence(held.item)) {
      const drop = dropAt(gridItems(save, cls, name), held.item, cell, gridSize(name));
      if (drop.fits && drop.swap) {
        const into = socketWith(save, held, drop.swap, (fn) => fn(), socket);
        if (into !== 'no') return into === 'done';
      }
      delete save.cursor;
      intoCount(save, held.item);
      return true;
    }
    if (name === GEMS_TAB && !isJewel(held.item)) return false;
    const items = gridItems(save, cls, name);
    const drop = dropAt(items, held.item, cell, gridSize(name));
    if (!drop.fits) return false;
    if (drop.swap) {
      const into = socketWith(save, held, drop.swap, (fn) => fn(), socket);
      if (into !== 'no') return into === 'done';
    }
    const swap = drop.swap;
    const at = swap?.at;
    if (swap && at) {
      lift(items, swap);
      save.cursor = { item: swap, cls, from: { grid: name, ...at } };
    } else delete save.cursor;
    put(items, held.item, cell);
    return true;
  },

  wear(save: Save, cls: ClassName, slot: EquipSlot, socket?: number): boolean {
    const held = save.cursor;
    const gear = hero(save, cls);
    const target = held && gear.worn[slot];
    if (held && (isJewel(held.item) || isEssence(held.item))) return !!target && socketWith(save, held, target, (fn) => changeGear(save, fn), socket) === 'done';
    if (!held || !gear.doll.fits(held.item, slot)) return false;
    const { item } = held;
    if (!gear.doll.canWear(item)) return false;
    const freed = [slot, ...gear.doll.displaced(item, gear.worn, slot)];
    const off = freed.flatMap((s) => (gear.worn[s] ? [{ slot: s, item: gear.worn[s]! }] : []));
    const [hand, ...rest] = [...off.filter((o) => o.slot === slot), ...off.filter((o) => o.slot !== slot)];
    const bag = [...carried(save, cls)];
    if (!stow(bag, rest.map((o) => o.item), INVENTORY)) return false;
    changeGear(save, () => {
      save.inventoryByClass[cls] = bag;
      for (const s of freed) delete gear.worn[s];
      gear.worn[slot] = item;
      if (hand) save.cursor = { item: hand.item, cls, from: slotOrigin(hand.slot, HERO) };
      else delete save.cursor;
    });
    return true;
  },

  /** Right-click on gear (not a quest item, charm, essence or jewel). */
  equip(save: Save, cls: ClassName, item: Item, at: EquipSlot | undefined, stash: boolean): boolean {
    const gear = hero(save, cls);
    const slot = at && gear.doll.fits(item, at) ? at : gear.doll.slotFor(item, gear.worn);
    if (!gear.doll.canWear(item)) return false;
    const freed = [slot, ...gear.doll.displaced(item, gear.worn, slot)];
    const tab = stash ? stashTabOf(save, cls, item) : null;
    const kept = stash && isKept(save, item);
    const grid: GridName = tab ?? 'inventory';
    const rest = gridItems(save, cls, grid).filter((i) => i !== item);
    if (!stow(rest, freed.flatMap((s) => gear.worn[s] ?? []), gridSize(grid), kept ? undefined : item.at)) return false;
    changeGear(save, () => {
      if (kept) takeUnique(save, item);
      if (tab) save.stashTabs[tab === 'personal' ? cls : tab] = rest;
      else save.inventoryByClass[cls] = rest;
      delete item.at;
      for (const s of freed) delete gear.worn[s];
      gear.worn[slot] = item;
    });
    return true;
  },

  unequip(save: Save, cls: ClassName, slot: EquipSlot): boolean {
    const gear = hero(save, cls);
    const item = gear.worn[slot];
    if (!item) return false;
    const cell = roomFor(carried(save, cls), item, INVENTORY);
    if (!cell) return false;
    changeGear(save, () => {
      delete gear.worn[slot];
      put(carried(save, cls), item, cell);
    });
    return true;
  },

  toStash(save: Save, cls: ClassName, item: Item, page: StashPage): boolean {
    const target = stashRoute(save, item, page);
    if (target === 'tabRoom') return false;
    if (target === 'uniques') {
      if (!uniqueSlot(item) || !placeFree(save, item)) return false;
      lift(carried(save, cls), item);
      keepUnique(save, item);
      return true;
    }
    if (isBound(item) && !boundGrid(target)) return false;
    const tab = gridItems(save, cls, target);
    if (isEssence(item) && fillStacks(tab, item) === 0) {
      lift(carried(save, cls), item);
      return true;
    }
    const cell = roomFor(tab, item, STASH);
    if (!cell) return false;
    lift(carried(save, cls), item);
    put(tab, item, cell);
    return true;
  },

  fromStash(save: Save, cls: ClassName, item: Item): boolean {
    const tab = stashTabOf(save, cls, item);
    const kept = isKept(save, item);
    if (tab && isEssence(item) && fillStacks(carried(save, cls), item) === 0) {
      lift(gridItems(save, cls, tab), item);
      return true;
    }
    const cell = roomFor(carried(save, cls), item, INVENTORY);
    if (!tab && !kept) return false;
    if (!cell) return false;
    if (tab) lift(gridItems(save, cls, tab), item);
    else takeUnique(save, item);
    put(carried(save, cls), item, cell);
    return true;
  },

  moveHeld(save: Save, cls: ClassName, page: StashPage): boolean {
    const held = save.cursor;
    if (!held) return false;
    if (intoCount(save, held.item)) {
      delete save.cursor;
      return true;
    }
    if (heldFromStash(held.from)) {
      const cell = roomFor(carried(save, cls), held.item, INVENTORY);
      if (!cell) return false;
      delete save.cursor;
      put(carried(save, cls), held.item, cell);
      return true;
    }
    const target = stashRoute(save, held.item, page);
    if (target === 'tabRoom') return false;
    if (target === 'uniques') return legacy.keepHeld(save, cls);
    if (isBound(held.item) && (!boundGrid(target) || held.cls !== cls)) return false;
    const tab = gridItems(save, cls, target);
    const cell = roomFor(tab, held.item, STASH);
    if (!cell) return false;
    delete save.cursor;
    put(tab, held.item, cell);
    return true;
  },

  keepHeld(save: Save, cls: ClassName): boolean {
    const held = save.cursor;
    if (!held || !uniqueSlot(held.item)) return false;
    if (keepUnique(save, held.item) === 'taken') {
      const old = swapTwin(save, held.item);
      if (!old) return false;
      save.cursor = { item: old, cls, from: held.from };
      return true;
    }
    delete save.cursor;
    return true;
  },

  /** Game.putBack, the hero's doll alone. */
  putBack(save: Save): boolean {
    const held = save.cursor;
    if (!held) return false;
    const putIt = () => void putBackTo(save, heroGear(save));
    if ('slot' in held.from && ownerOf(held.from) === HERO) changeGear(save, putIt);
    else if ('grid' in held.from && held.from.grid === 'charms') changeGear(save, putIt);
    else putIt();
    return true;
  },

  sell(save: Save, cls: ClassName, item: Item): boolean {
    if (isWirtsLeg(item) || heldBound(save, cls, item)) return false;
    if (!lift(carried(save, cls), item)) return false;
    sellTo(save, cls, item);
    return true;
  },

  sellHeld(save: Save): boolean {
    const sale = sellHeld(save);
    return !!sale && sale !== 'refused';
  },

  buyRank: (save: Save, id: PowerUpId) => buyRank(save, id),

  /** Charsi's stock bought, gated as her window's canBuy is. */
  buyStock(save: Save, cls: ClassName, item: Item): boolean {
    const cost = vendorPrice(save, cls, buyPrice(item));
    if (!roomFor(carried(save, cls), item, INVENTORY) || save.gold < cost) return false;
    save.gold -= cost;
    stow(carried(save, cls), [boughtFor(item, cost)], INVENTORY);
    save.stockByClass[cls] = save.stockByClass[cls]!.filter((it) => it !== item);
    return true;
  },

  /** A gamble, gated as her window's canBuy is. */
  gamble(save: Save, cls: ClassName, offered: Item): boolean {
    const cost = vendorPrice(save, cls, gamblePrice(offered, gambleLevel(save, cls).clvl));
    if (!roomFor(carried(save, cls), offered, INVENTORY) || save.gold < cost) return false;
    save.gold -= cost;
    const item = gambleOn(save, cls, offered, cost);
    stow(carried(save, cls), [item], INVENTORY);
    return true;
  },

  rerollGamble(save: Save, cls: ClassName): boolean {
    rerollGamble(save, cls);
    return true;
  },

  /** Buy Back, gated as her page's canBuy is. */
  buyBack(save: Save, buyer: ClassName | null, id: string): boolean {
    const entry = soldItems(save).find((s) => s.item.id === id);
    if (!entry) return false;
    const cost = vendorPrice(save, buyer, buyPrice(entry.item));
    if (!buybackRoom(save, entry, buyer) || save.gold < cost) return false;
    return !!buyBack(save, entry, buyer);
  },

  spendPoints: (save: Save, cls: ClassName, attribute: Attribute, n: number) => spendCampPoints(save, cls, attribute, n) > 0,

  hire(save: Save, cls: ClassName, type: MercType, name: number): boolean {
    if (!hireable(save, type)) return false;
    return hire(save, cls, type, name, (gear) => void keepGear(save, cls, gear));
  },

  takeBack: (save: Save, cls: ClassName, type: MercType) => takeBack(save, cls, type),

  lootFilter(save: Save, filter: LootFilter): boolean {
    if (setAway(filter)) save.lootFilter = filter;
    else delete save.lootFilter;
    return true;
  },

  /** Game.swapIn, the undo kept: with no room for the kept copy the twin goes back and nothing is lost. */
  swapTwin(save: Save, cls: ClassName, twin: Item): boolean {
    const tab = stashTabOf(save, cls, twin);
    const list = tab ? gridItems(save, cls, tab) : carried(save, cls);
    const at = twin.at;
    if (!at || !list.includes(twin)) return false;
    const old = swapTwin(save, twin);
    if (!old) return false;
    lift(list, twin);
    const size = tab ? STASH : INVENTORY;
    const there = dropAt(list, old, at, size);
    const cell = there.fits && !there.swap ? at : roomFor(list, old, size);
    if (!cell) {
      const uniques = save.uniques!;
      uniques[uniques.indexOf(twin)] = old;
      put(list, twin, at);
      return false;
    }
    put(list, old, cell);
    return true;
  },

  // From the inventory alone since HOR-8407.
  collectAll: (save: Save, cls: ClassName) => collectAll(save, [carried(save, cls)]).length > 0,

  moveCharm(save: Save, cls: ClassName, item: Item, stash: boolean): boolean {
    const charms = gridItems(save, cls, 'charms');
    if (charms.includes(item)) {
      const cell = roomFor(carried(save, cls), item, INVENTORY);
      if (!cell) return false;
      changeGear(save, () => {
        lift(charms, item);
        put(carried(save, cls), item, cell);
      });
      return true;
    }
    const tab = stash ? stashTabOf(save, cls, item) : null;
    const from = tab ? gridItems(save, cls, tab) : carried(save, cls);
    if (!from.includes(item)) return false;
    if (charmRefusal(save, cls, item)) return false;
    const cell = roomFor(charms, item, CHARMS);
    if (!cell) return false;
    changeGear(save, () => {
      lift(from, item);
      put(charms, item, cell);
    });
    return true;
  },

  liftToUse(save: Save, cls: ClassName, stack: Item, stash: boolean): boolean {
    // Off the essences' count (HOR-8315): Larzuk's alone.
    if (!save.cursor && save.essences?.includes(stack)) {
      if (stack.base !== ESSENCE) return false;
      const one = takeOne(stack);
      if (!one) {
        save.essences.splice(save.essences.indexOf(stack), 1);
        if (!save.essences.length) delete save.essences;
      }
      save.cursor = { item: one ?? stack, cls, from: { essences: true }, use: true };
      return true;
    }
    if (save.cursor || !stack.at) return false;
    const tab = stash ? stashTabOf(save, cls, stack) : null;
    const name: GridName = tab ?? 'inventory';
    const items = gridItems(save, cls, name);
    if (!items.includes(stack)) return false;
    const from = { grid: name, ...stack.at };
    const one = takeOne(stack);
    if (!one) lift(items, stack);
    save.cursor = { item: one ?? stack, cls, from, use: true };
    return true;
  },

  /** Charsi's Imbue, gated as her window's canBuy is (the Malus's ware costs 0). */
  imbue(save: Save, cls: ClassName): boolean {
    const base = save.imbueByClass?.[cls];
    if (!base) return false;
    const cost = takeMalus(save, cls, false) ? 0 : imbueCost(save, cls, base);
    if (!roomFor(carried(save, cls), base, INVENTORY) || save.gold < cost) return false;
    return !!imbueOn(save, cls);
  },

  /** Akara's caster weapon, gated as her window's canBuy is. */
  buyAkara(save: Save, cls: ClassName, item: Item): boolean {
    const cost = vendorPrice(save, cls, buyPrice(item));
    if (!roomFor(carried(save, cls), item, INVENTORY) || save.gold < cost) return false;
    save.gold -= cost;
    stow(carried(save, cls), [boughtFor(item, cost)], INVENTORY);
    save.akaraByClass = { ...save.akaraByClass, [cls]: save.akaraByClass![cls]!.filter((it) => it !== item) };
    return true;
  },

  buyPotion: (save: Save, cls: ClassName, kind: AkaraPotion) => buyPotion(save, cls, kind, beltRows(save.equippedByClass[cls]?.belt?.base)),

  /** Game.discardHeld, offered (Game.dropAction) for Wirt's Leg, a Codex or a spent copy alone, never a bound item. */
  discardHeld(save: Save): boolean {
    const held = save.cursor;
    if (!held || heldBound(save, held.cls, held.item) || !(isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(save, held.cls, held.item))) return false;
    delete save.cursor;
    return true;
  },

  betterTwin,
  STASH_TABS,
};
