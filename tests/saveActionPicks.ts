// The camp a save fixture is dressed as and the random actions its screens could send (HOR-7088), shared by the save
// actions' tests (tests/saveActions.test.ts) and the online server's (online/test/saves.test.ts), which plays the same
// sequences through the account object.
import type { ClassName } from '../src/game/classes/kit.ts';
import { akaraStockFor } from '../src/game/akaraWares.ts';
import { CHARMS, INVENTORY, SHARED_TABS, STASH, STASH_TABS, stow, type GridName, type Origin, type StashPage } from '../src/game/itemGrid.ts';
import { intoCount } from '../src/game/essences.ts';
import { isCharm, isEssence, isJewel, makeEssence, mostSockets, rollItem, rollShrineJewel, TERROR_ESSENCE, wirtsLeg, type EquipSlot, type Item } from '../src/game/items.ts';
import { ensureGamble, ensureImbue, ensureStock, gridItems, heroGear, POWER_UP_IDS, sellTo, soldItems, stashTab, type Save } from '../src/game/meta.ts';
import { heroDoll, HERO } from '../src/game/paperDoll.ts';
import { activeMerc, BUILT } from '../src/game/hire.ts';
import { MERC_SLOTS, mercOwner } from '../src/game/mercGear.ts';
import { MERC_POOL } from '../src/game/mercView.ts';
import { questItemKind } from '../src/game/questItems.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import { ATTRIBUTES } from '../src/game/upgrades.ts';
import type { ActionBody } from '../src/game/saveActions.ts';
import type { OpenRedraft } from '../src/game/redraftSteps.ts';
import { SimRandom } from '../src/game/simRandom.ts';
import { keepUnique } from '../src/game/uniquesTab.ts';
import { FORGE_ACTS } from '../src/leaderboard/forge.ts';
import { seedRandom } from './random.ts';
import { CLS } from './saveScenarios.ts';
import { legacy } from './saveActionsLegacy.ts';

export const SLOTS: EquipSlot[] = ['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'ring2', 'belt', 'boots'];
let ids = 0;
/** A test item's id, never one another test item has. */
export const nextId = (prefix: string) => `${prefix}${++ids}`;
export const charm = (base: 'Small Charm' | 'Grand Charm'): Item => ({ id: nextId('charm'), base, type: 'charm', rarity: 'magic', name: base, level: 30, mods: [{ stat: 'life', value: 10 }] });
const worn = (save: Save, cls: ClassName = CLS) => save.equippedByClass[cls] ?? {};

/** A gear item `cls`'s doll takes in `slot`, rolled. */
export function gearFor(cls: ClassName, slot: EquipSlot): Item {
  const doll = heroDoll(cls);
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls });
    if (!isCharm(item) && !isJewel(item) && !isEssence(item) && doll.fits(item, slot) && doll.canWear(item)) return item;
  }
  throw new Error(`no ${slot} rolled`);
}

/** `save` as a camp has it: gold, gear worn and carried, the stash's tabs, charms, Larzuk's Essence, her stock and gamble, a sale. */
export function camp(save: Save, seed: number, cls: ClassName = CLS): Save {
  seedRandom(seed);
  save.gold = 3_000_000;
  const worn = heroGear(save)(cls, HERO)!.worn;
  for (const slot of ['weapon', 'body', 'gloves', 'ring1', 'boots'] as EquipSlot[]) worn[slot] ??= gearFor(cls, slot);
  const bag = gridItems(save, cls, 'inventory');
  for (let i = 0; i < 5; i++) stow(bag, [rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls })], INVENTORY);
  stow(bag, [charm('Grand Charm')], INVENTORY);
  // Larzuk's Essence in the save's essences' count (HOR-8315), off every grid.
  intoCount(save, { ...makeEssence(40, 5), id: nextId('essence') });
  for (let i = 0; i < 4; i++) stow(stashTab(save, cls, 'personal'), [rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls })], STASH);
  for (let i = 0; i < 3; i++) stow(stashTab(save, cls, SHARED_TABS[0]), [rollItem(40, 0, { minRarity: 'rare', difficulty: 'nightmare', itemLevel: 40, cls })], STASH);
  stow(gridItems(save, cls, 'charms'), [charm('Small Charm')], { columns: 5, rows: 4 });
  ensureStock(save, cls);
  ensureGamble(save, cls);
  ensureImbue(save, cls);
  akaraStockFor(save, cls);
  const sold = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls });
  sellTo(save, cls, sold);
  // Uniques for the Uniques tab, and points to place on a hero that has a build; Kashya's second town open.
  for (let i = 0; i < 2; i++) stow(stashTab(save, cls, 'personal'), [rollItem(40, 0, { minRarity: 'unique', difficulty: 'nightmare', itemLevel: 40, cls })], STASH);
  const hero = save.heroes?.[cls];
  for (const run of [hero?.run, hero?.kept]) if (run) run.build.unspent = 12;
  save.hireOpen = 5;
  // Jewels, gear with sockets for them, Wirt's Leg to let go of.
  stow(bag, [rollShrineJewel(40, 40, cls), rollShrineJewel(40, 40, cls), wirtsLeg()], INVENTORY);
  for (const item of bag.filter((it) => !isCharm(it) && !isJewel(it) && !isEssence(it)).slice(0, 3)) if (mostSockets(item) > 0) item.sockets = Math.min(2, mostSockets(item));
  // A unique kept on the Uniques tab and a twin that rolls better in the stash, for the Swap.
  const kept: Item = { ...rollItem(40, 0, { minRarity: 'unique', difficulty: 'nightmare', itemLevel: 40, cls }), defense: 10 };
  if (keepUnique(save, kept) === null) stow(stashTab(save, cls, 'personal'), [{ ...structuredClone(kept), id: nextId('twin'), defense: 20 }], STASH);
  // What a test rolls after this draws from a seed too, never the world's own generator: every run the same.
  seedRandom(seed + 7919);
  return save;
}


/**
 * Burning Essences of Terror for Charsi's Forge (HOR-7092), two stacks of 20 in the save's count (HOR-8315), and some of her
 * gear tempered already (to 10 on one, so the Hellforge takes it, and Clean has some to take off).
 */
export function forgeReady(save: Save, cls: ClassName = CLS): Save {
  for (let i = 0; i < 2; i++) (save.essences ??= []).push({ ...makeEssence(40, 20, TERROR_ESSENCE), id: nextId('terror') });
  // A rare or unique of hers (the fixtures' worn gear is mostly magic, which Temper never takes).
  const gear = origins(save, cls).map(({ item }) => item).filter((item) => plain(item) && item.rarity !== 'magic');
  gear.slice(0, 2).forEach((item, i) => (item.forge = { t: { [item.stats ? 's0' : 'm0']: i === 0 ? 10 : 2 } }));
  return save;
}

/** mulberry32, the test's own picks. */
export function picker(seed: number) {
  const r = new SimRandom(seed);
  const next = () => r.next();
  return { next, pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], int: (n: number) => Math.floor(next() * n) };
}

/** Where every item `cls` reaches lies, as a pick up's origin. */
export function origins(save: Save, cls: ClassName): { item: Item; from: Origin }[] {
  const out: { item: Item; from: Origin }[] = [];
  for (const grid of ['inventory', ...STASH_TABS, 'charms'] as GridName[]) for (const item of gridItems(save, cls, grid)) if (item.at) out.push({ item, from: { grid, ...item.at } });
  for (const [slot, item] of Object.entries(worn(save, cls))) if (item) out.push({ item, from: { slot: slot as EquipSlot } });
  for (const item of save.uniques ?? []) out.push({ item, from: { uniques: true } });
  return out;
}

export const plain = (item: Item) => !isCharm(item) && !isJewel(item) && !isEssence(item) && item.type !== 'quest';

/** A try at Charsi's Forge (HOR-7092): on something she reaches, most often her gear, sometimes what the Forge doesn't take. */
function forgeAction(save: Save, p: ReturnType<typeof picker>): ActionBody {
  const cls = CLS;
  const items = origins(save, cls).map(({ item }) => item);
  const gear = items.filter(plain);
  const act = p.pick(['temper', 'temper', 'temper', ...FORGE_ACTS] as const);
  // Clean and the Hellforge most often on an item holding tempers, where they do something.
  const tempered = gear.filter((item) => item.forge?.t);
  if ((act === 'clean' || act === 'hellforge') && tempered.length && p.next() < 0.7) return { kind: 'forge', cls, item: p.pick(tempered).id, act };
  // A temper most often on what it takes (never a magic item, HOR-6743), so a fixture of mostly magic gear still has its
  // tries land: the picks no longer meet the essences on the grids (HOR-8315), which shifted them.
  const temperable = gear.filter((item) => item.rarity !== 'magic');
  if (act === 'temper' && temperable.length && p.next() < 0.5) return { kind: 'forge', cls, item: p.pick(temperable).id, act };
  const item = gear.length && p.next() < 0.85 ? p.pick(gear) : p.pick(items);
  return { kind: 'forge', cls, item: item.id, act };
}

/**
 * The camp's own changes (HOR-7599) and Akara's, Cain's and Kashya's, as their screens could send them (the online
 * server's tests: `camp`): her word of the Search for Cain, the weapon sets swapped, a quest item used (a tree or an
 * attribute for a Book or a Tome), the Token, the Codex, a Skill Modifier option on or off, the wings, Akara's re-draft,
 * stats-only reset, start over and swap, Cain's hand-over, a hireling's pick and his resurrection. Often refused: what the save holds
 * decides, as on the screen.
 */
function campAction(save: Save, p: ReturnType<typeof picker>): ActionBody {
  const cls = CLS;
  const quest = origins(save, cls).map(({ item }) => item).filter((item) => item.type === 'quest');
  const anyItem = () => (quest.length && p.next() < 0.8 ? p.pick(quest) : p.pick(origins(save, cls)).item).id;
  const kind = p.pick(['akaraSearch', 'swapWeapons', 'useQuest', 'useQuest', 'useToken', 'readCodex', 'setSkillMod', 'wearWings', 'akaraReset', 'akaraStats', 'akaraRestart', 'akaraSwap', 'cainHandOver', 'mercPick', 'resurrectMerc', 'redraftOpen', 'redraftOpen', 'redraftPick'] as const);
  switch (kind) {
    // Akara's re-draft opened (HOR-7599): her saved run's or her bank's for a start; a card with none open, refused.
    case 'redraftOpen':
      return { kind, cls, onRun: p.next() < 0.7, bound: p.pick([null, 'normal', 'nightmare', 'hell'] as const) };
    case 'redraftPick':
      return { kind, cls, index: p.int(3) };
    case 'swapWeapons':
      return { kind, cls, from: p.pick(['world', 'character', 'stash'] as const) };
    case 'useQuest': {
      const item = quest.filter((it) => !['codex', 'token', 'standard'].includes(questItemKind(it) ?? ''));
      const id = item.length && p.next() < 0.8 ? p.pick(item).id : anyItem();
      const choice = p.pick([undefined, 1, 2, 3, ...ATTRIBUTES]);
      return { kind, cls, item: id, ...(choice !== undefined && { choice }) };
    }
    case 'useToken':
    case 'readCodex': {
      const own = quest.filter((it) => questItemKind(it) === (kind === 'useToken' ? 'token' : 'codex'));
      return { kind, cls, item: own.length && p.next() < 0.8 ? p.pick(own).id : anyItem() };
    }
    case 'setSkillMod': {
      const skills = Object.keys(SKILL_MODS);
      const skill = p.pick(skills);
      const options = SKILL_MODS[skill] ?? [];
      return { kind, cls, skill, option: options.length && p.next() < 0.8 ? p.pick(options).id : null };
    }
    case 'wearWings':
      return { kind, cls, on: p.next() < 0.6 };
    case 'akaraSwap':
      return { kind, cls, index: p.int(3) };
    case 'mercPick': {
      const type = p.pick(['rogue', 'desert'] as const);
      return { kind, cls, slot: p.int(2), pick: p.pick(MERC_POOL[type]) };
    }
    default:
      return { kind, cls };
  }
}

/**
 * A step of the re-draft open (HOR-7599, the online server's tests: `redraft`): a card of its hand taken or banished,
 * now and then one past it, a Reroll, a Skip, or Done. Often refused (none left, Done on a hand that isn't evolutions).
 */
function redraftAction(open: OpenRedraft, p: ReturnType<typeof picker>): ActionBody {
  const cls = open.cls;
  const kind = p.pick(['redraftPick', 'redraftPick', 'redraftPick', 'redraftPick', 'redraftReroll', 'redraftSkip', 'redraftBanish', 'redraftDone'] as const);
  if (kind === 'redraftPick' || kind === 'redraftBanish') return { kind, cls, index: p.next() < 0.9 ? p.int(Math.max(1, open.hand.length)) : p.int(9) };
  return { kind, cls };
}

/**
 * A move on her hireling's doll (HOR-7594, the online server's tests: `merc`): the hand's item worn on him, an item put
 * on him from her bag or the stash, one of his taken off or picked up. Null with no hireling of a built type fighting.
 */
function mercAction(save: Save, p: ReturnType<typeof picker>): ActionBody | null {
  const cls = CLS;
  const merc = activeMerc(save, cls);
  if (!merc || !BUILT.includes(merc.type)) return null;
  const owner = mercOwner(merc.type);
  // Every hireling wears any helm and any body armor (mercGear.ts): those most often, so his moves pass as often as not.
  const anyMerc = (item: Item) => item.type === 'head' || item.type === 'body';
  const held = save.cursor?.item;
  if (held) return { kind: 'wear', cls, owner, slot: anyMerc(held) && p.next() < 0.7 ? (held.type as EquipSlot) : p.pick(MERC_SLOTS) };
  const worn = Object.entries(merc.record.worn ?? {}).filter((entry): entry is [EquipSlot, Item] => !!entry[1]);
  const kind = p.pick(['equip', 'equip', 'unequip', 'pickUp'] as const);
  if (kind === 'pickUp' && worn.length) {
    const [slot, item] = p.pick(worn);
    return { kind, cls, item: item.id, from: { slot, owner } };
  }
  if (kind === 'unequip') return { kind, cls, owner, slot: p.pick(MERC_SLOTS) };
  const gear = [...gridItems(save, cls, 'inventory'), ...STASH_TABS.flatMap((tab) => gridItems(save, cls, tab))].filter((it) => !!it.at && plain(it));
  const easy = gear.filter(anyMerc);
  const from = easy.length && p.next() < 0.7 ? easy : gear;
  return from.length ? { kind: 'equip', cls, owner, item: p.pick(from).id, stash: true } : null;
}

/**
 * A random action that today's code has an oracle for, as the camp's screens could send it; with `forge`, Charsi's
 * Forge's tries mixed in (online's alone: offline's go to the old leaderboard's service, which has no oracle here); with
 * `merc`, moves on her hireling's doll (the online server's tests alone, HOR-7594: the save actions' oracle has no
 * doll for him), and a hire where none fights yet; with `camp`, the camp's own changes (HOR-7599), and with `redraft` (the
 * re-draft open, as the server holds it) mostly its steps.
 */
export function nextAction(save: Save, p: ReturnType<typeof picker>, { forge = false, merc = false, camp = false, redraft = null as OpenRedraft | null } = {}): ActionBody {
  const cls = CLS;
  // A re-draft open (HOR-7599, `camp`): its steps, now and then another action, which it refuses (`busy`).
  if (camp && redraft && p.next() < 0.9) return redraftAction(redraft, p);
  if (forge && p.next() < 0.3) return forgeAction(save, p);
  if (camp && p.next() < 0.3) return campAction(save, p);
  if (merc && p.next() < 0.3) return mercAction(save, p) ?? { kind: 'hire', cls, type: p.pick(['rogue', 'desert'] as const), name: p.int(20) };
  const held = save.cursor;
  const cellIn = (grid: GridName) => {
    const size = grid === 'inventory' ? INVENTORY : grid === 'charms' ? CHARMS : STASH;
    return { x: p.int(size.columns), y: p.int(size.rows) };
  };
  // A put down on an item, often: its cell, to socket a jewel or join a stack.
  const onItem = (grid: GridName) => {
    const items = gridItems(save, cls, grid).filter((it) => !!it.at);
    return items.length && p.next() < 0.6 ? { ...p.pick(items).at! } : cellIn(grid);
  };
  if (held) {
    if (!plain(held.item) && held.item.type !== 'quest') {
      const kind = p.pick(['putDown', 'putDown', 'putDown', 'wear', 'wear', 'moveHeld', 'putBack'] as const);
      const socket = p.pick([undefined, 0, 1]);
      if (kind === 'putDown') {
        const grids: GridName[] = [...(['inventory', 'personal', SHARED_TABS[0]] as GridName[]), ...(isJewel(held.item) ? (['gems'] as GridName[]) : [])];
        const grid = p.pick(grids);
        return { kind, cls, grid, cell: onItem(grid), ...(socket !== undefined && { socket }) };
      }
      if (kind === 'wear') return { kind, cls, owner: HERO, slot: p.pick(SLOTS), ...(socket !== undefined && { socket }) };
      if (kind === 'moveHeld') {
        const pages: StashPage[] = ['personal', SHARED_TABS[0], ...(isJewel(held.item) ? (['gems'] as StashPage[]) : [])];
        return { kind, cls, page: p.pick(pages) };
      }
      return { kind };
    }
    const kind = p.pick(['putDown', 'putDown', 'putDown', 'wear', 'moveHeld', 'putBack', 'sellHeld', 'keepHeld', 'discardHeld'] as const);
    if (kind === 'putDown') {
      const grid = p.pick(['inventory', 'personal', SHARED_TABS[0], 'charms'] as GridName[]);
      return { kind, cls, grid, cell: cellIn(grid) };
    }
    if (kind === 'wear') return { kind, cls, owner: HERO, slot: p.pick(SLOTS) };
    if (kind === 'moveHeld') return { kind, cls, page: p.pick(['personal', SHARED_TABS[0], 'uniques'] as StashPage[]) };
    if (kind === 'keepHeld') return { kind, cls };
    return { kind };
  }
  const all = origins(save, cls);
  const carried = gridItems(save, cls, 'inventory').filter((it) => !!it.at);
  const stashed = STASH_TABS.flatMap((tab) => gridItems(save, cls, tab)).filter((it) => !!it.at);
  const kind = p.pick(['pickUp', 'pickUp', 'pickUp', 'pickUp', 'equip', 'unequip', 'toStash', 'fromStash', 'sell', 'buyRank', 'buyStock', 'gamble', 'rerollGamble', 'buyBack', 'spendPoints', 'lootFilter', 'hire', 'takeBack', 'swapTwin', 'collectAll', 'moveCharm', 'liftToUse', 'liftToUse', 'imbue', 'buyAkara', 'buyPotion'] as const);
  const fallback: ActionBody = { kind: 'buyRank', id: p.pick(POWER_UP_IDS) };
  switch (kind) {
    case 'pickUp': {
      const { item, from } = p.pick(all);
      return { kind, cls, item: item.id, from };
    }
    case 'equip': {
      const gear = [...carried, ...stashed].filter(plain);
      return gear.length ? { kind, cls, owner: HERO, item: p.pick(gear).id, stash: true } : fallback;
    }
    case 'unequip':
      return { kind, cls, owner: HERO, slot: p.pick(SLOTS) };
    case 'toStash': {
      if (!carried.length) return fallback;
      const item = p.pick(carried);
      const pages: StashPage[] = ['personal', SHARED_TABS[0], SHARED_TABS[1], 'uniques', ...(isJewel(item) ? (['gems'] as StashPage[]) : [])];
      return { kind, cls, item: item.id, page: p.pick(pages) };
    }
    case 'fromStash':
      return stashed.length ? { kind, cls, item: p.pick(stashed).id } : fallback;
    case 'sell':
      return carried.length ? { kind, cls, item: p.pick(carried).id } : fallback;
    case 'buyRank':
      return { kind, id: p.pick(POWER_UP_IDS) };
    case 'buyStock': {
      const stock = save.stockByClass[cls] ?? [];
      return stock.length ? { kind, cls, item: p.pick(stock).id } : fallback;
    }
    case 'gamble':
      return { kind, cls, item: p.pick(save.gambleByClass[cls]!).id };
    case 'rerollGamble':
      return { kind, cls };
    case 'buyBack': {
      const sold = soldItems(save);
      return sold.length ? { kind, buyer: p.pick([cls, null]), item: p.pick(sold).item.id } : fallback;
    }
    case 'spendPoints':
      return { kind, cls, attribute: p.pick(['strength', 'dexterity', 'vitality', 'energy'] as const), n: 1 + p.int(5) };
    case 'lootFilter':
      return { kind, filter: p.pick([{}, { normal: 'hide' }, { magic: 'sell' }] as never[]) };
    case 'hire':
      return { kind, cls, type: p.pick(['rogue', 'desert'] as const), name: p.int(20) };
    case 'takeBack':
      return { kind, cls, type: p.pick(['rogue', 'desert'] as const) };
    case 'swapTwin': {
      const twins = [...carried, ...stashed].filter((it) => legacy.betterTwin(save, it));
      return twins.length ? { kind, cls, item: p.pick(twins).id } : { kind: 'collectAll', cls };
    }
    case 'collectAll':
      return { kind, cls };
    case 'moveCharm': {
      const charms = [...carried, ...stashed, ...gridItems(save, cls, 'charms')].filter(isCharm);
      return charms.length ? { kind, cls, item: p.pick(charms).id, stash: true } : fallback;
    }
    case 'liftToUse': {
      const stacks = [...(save.essences ?? [])].filter(isEssence);
      return stacks.length ? { kind, cls, item: p.pick(stacks).id, stash: true } : fallback;
    }
    case 'imbue':
      return { kind, cls };
    case 'buyAkara': {
      const stock = save.akaraByClass?.[cls] ?? [];
      return stock.length ? { kind, cls, item: p.pick(stock).id } : fallback;
    }
    case 'buyPotion':
      return { kind, cls, potion: p.pick(['healing', 'antidote', 'thawing', 'mana'] as const) };
  }
}

