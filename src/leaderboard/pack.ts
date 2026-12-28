// A worn item as a leaderboard record keeps it (HOR-2716, storage revised 24 Oct): the save's own item (items.ts Item),
// its keys short and its lists as arrays, and no English. A unique or set item keeps its D2 stats alone, as its mods
// follow from them (items.ts upgradeItem works them out again), and a set item its green bonuses (HOR-174); every
// other item keeps its mods; an item its sockets and the jewels in them, each packed as an item (HOR-4663). The game
// reads one back with
// unpackItem and readItem and draws D2's box from it (describeItem), as the website does (src/landing/lbItems.ts).
// Pure: the server packs a version 1 record's items as it reads them. An item's Forge state (HOR-6256) as forge.ts reads it.
import { packedRecipe, readForge, temperedList, temperedLists, type ForgeState } from './forge.ts';

// `c`: a crafted item (HOR-8111), Tools of the Trade's, its recipe in `x`.
export const RARITY_CODES = { normal: 'n', magic: 'm', rare: 'r', set: 's', runeword: 'w', unique: 'u', crafted: 'c' } as const;
export type LbRarity = keyof typeof RARITY_CODES;
type RarityCode = (typeof RARITY_CODES)[LbRarity];
export const RARITY_OF: Record<RarityCode, LbRarity> = { n: 'normal', m: 'magic', r: 'rare', s: 'set', w: 'runeword', u: 'unique', c: 'crafted' };

/** A mod: its stat, value, and a flags number (1 implicit, 2 automagic, 4 StaffMods) and poison's length when there's one. */
export type PackedMod = [stat: string, value: number, flags?: number, length?: number];
/** A unique's D2 stat: its name, value, and its param and level when it has them. */
export type PackedStat = [stat: string, value: number, param?: number, level?: number];

export interface PackedItem {
  /** Its id (items.ts newId): a ring's or an amulet's look is picked by it. */
  i: string;
  /** Its base's name, its type and rarity, its name, its item level. */
  b: string;
  t: string;
  r: RarityCode;
  n: string;
  l: number;
  /** Its mods, every item's but a unique's, set item's or runeword's with stats; a runeword's automagic ones beside them (HOR-4921). */
  m?: PackedMod[];
  /** A unique's or set item's D2 stats. */
  s?: PackedStat[];
  /** A set item's green bonuses, place by place (HOR-174). */
  g?: PackedStat[][];
  /** Its base defense as rolled. */
  d?: number;
  /** 1 for an ethereal runeword (HOR-180). */
  e?: 1;
  /** Its sockets (HOR-4663), 1 to 6. */
  k?: number;
  /** The jewels in them (HOR-4663), each packed as an item of its own, none of them socketed. */
  j?: PackedItem[];
  /** A stack's size (HOR-4663): an essence's, 2 to 99 (items.ts STACK_MOST). */
  q?: number;
  /** What Charsi's Forge did to it (HOR-6256): its tempers, the Hellforge's seal, its upgrade, the service's head. */
  f?: ForgeState;
  /** A crafted item's recipe (HOR-8111, items.ts CraftRecipe): its lines' keys and tiers, and its seed. */
  x?: [lines: [key: string, tier: number][], seed: number];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** The save's item packed, or null when it isn't one (a field of the wrong kind, a rarity the game hasn't). */
export function packItem(item: unknown): PackedItem | null {
  if (!isObject(item)) return null;
  const { id, base, type, rarity, name, level, mods, stats, bonus, defense, ethereal, sockets, socketed, count, forge, craft } = item;
  if (!isText(id, 40) || !isText(base) || !isText(type, 16) || !isText(name) || !isNum(level)) return null;
  if (typeof rarity !== 'string' || !Object.hasOwn(RARITY_CODES, rarity)) return null;
  const packed: PackedItem = { i: id, b: base, t: type, r: RARITY_CODES[rarity as LbRarity], n: name, l: level };
  if (Array.isArray(stats)) {
    const out = packStats(stats);
    if (!out) return null;
    packed.s = out;
    if (Array.isArray(bonus)) {
      const places = bonus.map((place) => (Array.isArray(place) ? packStats(place) : null));
      if (places.some((place) => !place)) return null;
      packed.g = places as PackedStat[][];
    }
    // A runeword's base's automagic mods (HOR-4921) and StaffMods (HOR-5878), which no D2 stat holds; the rest follow
    // from its stats.
    const auto = Array.isArray(mods) ? packMods(mods.filter((m) => isObject(m) && (m.auto === true || m.staff === true))) : [];
    if (!auto) return null;
    if (auto.length) packed.m = auto;
  } else {
    if (!Array.isArray(mods)) return null;
    const out = packMods(mods);
    if (!out) return null;
    packed.m = out;
  }
  if (isNum(defense)) packed.d = defense;
  if (ethereal === true) packed.e = 1;
  // HOR-4663: its sockets and the jewels in them, each packed as an item, and a stack's size.
  if (isNum(sockets)) packed.k = sockets;
  if (Array.isArray(socketed) && socketed.length) {
    const jewels = socketed.map((jewel) => (isObject(jewel) && jewel.socketed === undefined ? packItem(jewel) : null));
    if (jewels.some((jewel) => !jewel)) return null;
    packed.j = jewels as PackedItem[];
  }
  if (isNum(count) && count > 1) packed.q = count;
  // HOR-8111: a crafted item's recipe, and only a crafted item's.
  if (rarity === 'crafted') {
    const recipe = packRecipe(craft);
    if (!recipe || !packed.s) return null;
    packed.x = recipe;
  }
  // HOR-6256: its Forge state, as the game keeps it.
  if (forge !== undefined) {
    const f = readForge(forge);
    if (!f) return null;
    if (Object.keys(f).length) packed.f = f;
  }
  return packed;
}

/** A crafted item's recipe packed (PackedItem.x), or null when it isn't one: at most six lines, each a key and a tier 0-3. */
function packRecipe(craft: unknown): PackedItem['x'] | null {
  if (!isObject(craft) || !Array.isArray(craft.lines) || craft.lines.length > 6 || !isNum(craft.seed) || !Number.isInteger(craft.seed) || craft.seed < 0 || craft.seed > 0xffffffff) return null;
  const lines: [string, number][] = [];
  for (const line of craft.lines) {
    if (!Array.isArray(line) || line.length !== 2 || !isText(line[0]) || !Number.isInteger(line[1]) || line[1] < 0 || line[1] > 3) return null;
    lines.push([line[0], line[1]]);
  }
  return [lines, craft.seed];
}

/** Mods packed (PackedMod), or null when one isn't a mod. */
function packMods(mods: unknown[]): PackedMod[] | null {
  const out: PackedMod[] = [];
  for (const m of mods) {
    if (!isObject(m) || !isText(m.stat) || !isNum(m.value)) return null;
    const flags = (m.implicit === true ? 1 : 0) | (m.auto === true ? 2 : 0) | (m.staff === true ? 4 : 0);
    const entry: PackedMod = [m.stat, m.value];
    if (flags || m.length !== undefined) entry.push(flags);
    if (isNum(m.length)) entry.push(m.length);
    out.push(entry);
  }
  return out;
}

/** D2 stats packed (PackedStat), or null when one isn't a stat. */
function packStats(stats: unknown[]): PackedStat[] | null {
  const out: PackedStat[] = [];
  for (const s of stats) {
    if (!isObject(s) || !isText(s.stat) || !isNum(s.value)) return null;
    const entry: PackedStat = [s.stat, s.value];
    if (s.param !== undefined || s.level !== undefined) entry.push(isNum(s.param) ? s.param : 0);
    if (isNum(s.level)) entry.push(s.level);
    out.push(entry);
  }
  return out;
}

/** A packed item checked as a record may hold it: its fields of their kinds, its lists short, or null. */
export function readPacked(raw: unknown, inSocket = false): PackedItem | null {
  if (!isObject(raw) || !Object.keys(raw).every((k) => 'ibtrnlmsgdekjqfx'.includes(k) && k.length === 1)) return null;
  const { i, b, t, r, n, l, m, s, g, d, e, k, j, q, f, x } = raw;
  if (!isText(i, 40) || !isText(b) || !isText(t, 16) || !isText(n) || !isNum(l) || Math.abs(l) > 1e6) return null;
  if (typeof r !== 'string' || !Object.hasOwn(RARITY_OF, r)) return null;
  const list = (v: unknown, most: number) => v === undefined || (Array.isArray(v) && v.length <= 32 && v.every((e) => Array.isArray(e) && e.length >= 2 && e.length <= most && isText(e[0]) && e.slice(1).every((x) => isNum(x) && Math.abs(x) <= 1e9)));
  if (!list(m, 4) || !list(s, 4) || (m === undefined && s === undefined)) return null;
  // A set item's green bonuses: setitems.txt's five places at most, beside its stats.
  if (g !== undefined && !(s !== undefined && Array.isArray(g) && g.length <= 5 && g.every((place) => place !== undefined && list(place, 4)))) return null;
  if (d !== undefined && !(isNum(d) && d >= 0 && d <= 1e6)) return null;
  if (e !== undefined && e !== 1) return null;
  // HOR-4663: 1 to 6 sockets, no more jewels than them, each a packed item with none of its own; a stack of 2 to 99 (items.ts STACK_MOST).
  const whole = (v: unknown, least: number, most: number) => typeof v === 'number' && Number.isInteger(v) && v >= least && v <= most;
  if (k !== undefined && (inSocket || !whole(k, 1, 6))) return null;
  if (j !== undefined && (inSocket || !Array.isArray(j) || j.length > ((k as number | undefined) ?? 0))) return null;
  const jewels = Array.isArray(j) ? j.map((jewel) => readPacked(jewel, true)) : undefined;
  if (jewels?.some((jewel) => !jewel)) return null;
  if (q !== undefined && !whole(q, 2, 99)) return null;
  // HOR-6256: its Forge state, never on a jewel in a socket.
  const forged = f === undefined ? undefined : inSocket ? null : readForge(f);
  if (forged === null) return null;
  // HOR-8111: a crafted item holds its recipe and its stats, and nothing else holds a recipe.
  const recipe = x === undefined ? undefined : Array.isArray(x) && x.length === 2 ? packRecipe({ lines: x[0], seed: x[1] }) : null;
  if (recipe === null || (r === 'c') !== !!recipe || (r === 'c' && s === undefined)) return null;
  return {
    i,
    b,
    t,
    r: r as RarityCode,
    n,
    l,
    ...(m !== undefined && { m: m as PackedMod[] }),
    ...(s !== undefined && { s: s as PackedStat[] }),
    ...(g !== undefined && { g: g as PackedStat[][] }),
    ...(d !== undefined && { d: d as number }),
    ...(e === 1 && { e: 1 as const }),
    ...(k !== undefined && { k: k as number }),
    ...(jewels?.length && { j: jewels as PackedItem[] }),
    ...(q !== undefined && { q: q as number }),
    ...(forged && Object.keys(forged).length && { f: forged }),
    ...(recipe && { x: recipe }),
  };
}

/** A packed item as the save keeps one, for the game's readItem: a unique's or set item's mods empty, to be worked out from its stats. */
export function unpackItem(p: PackedItem): Record<string, unknown> {
  return {
    id: p.i,
    base: p.b,
    type: p.t,
    rarity: RARITY_OF[p.r],
    name: p.n,
    level: p.l,
    mods: (p.m ?? []).map(([stat, value, flags = 0, length]) => ({
      stat,
      value,
      ...(flags & 1 ? { implicit: true } : {}),
      ...(flags & 2 ? { auto: true } : {}),
      ...(flags & 4 ? { staff: true } : {}),
      ...(length !== undefined ? { length } : {}),
    })),
    ...(p.s && { stats: p.s.map(unpackStat) }),
    ...(p.g && { bonus: p.g.map((place) => place.map(unpackStat)) }),
    ...(p.d !== undefined && { defense: p.d }),
    ...(p.e === 1 && { ethereal: true }),
    ...(p.k !== undefined && { sockets: p.k }),
    ...(p.j && { socketed: p.j.map(unpackItem) }),
    ...(p.q !== undefined && { count: p.q }),
    ...(p.f && { forge: p.f }),
    ...(p.x && { craft: { lines: p.x[0].map(([key, tier]) => [key, tier]), seed: p.x[1] } }),
  };
}

function unpackStat([stat, value, param, level]: PackedStat) {
  return { stat, value, ...(param !== undefined && { param }), ...(level !== undefined && { level }) };
}

/**
 * `items` with the jewels in their sockets beside them (HOR-4663), as the game counts a worn item's jewels with it
 * (items.ts withSocketed): what the rules that add up a hero's gear (attack.ts, find.ts) read.
 */
export const withJewels = (items: readonly PackedItem[]): PackedItem[] => items.flatMap((item) => [temperedPacked(item), ...(item.j ?? [])]);

/**
 * A packed item with its Forge tempers on (HOR-6256): its D2 stats and mods raised as the game raises them (forge.ts
 * temperedList), so the gear's ceilings count what a tempered hero's screen shows. Its own lines stay its roll's: the
 * `gear` rule holds those.
 */
export function temperedPacked(item: PackedItem): PackedItem {
  if (!item.f?.t) return item;
  const rawMods = (item.m ?? []).map(([stat, value, flags, length]) => ({ stat, value, flags, length, ...(flags && flags & 1 && { implicit: true }) }));
  // A D2 stat line its automagic sums into raises both (HOR-9415, forge.ts temperedLists).
  const both = item.s && temperedLists(item.s.map(([stat, value, param, level]) => ({ stat, value, param, level })), rawMods, item.f, packedRecipe(item));
  const stats = both && both.stats.map((l): PackedStat => {
    const entry: PackedStat = [l.stat, l.value];
    if (l.param !== undefined || l.level !== undefined) entry.push(l.param ?? 0);
    if (l.level !== undefined) entry.push(l.level);
    return entry;
  });
  const mods = item.m && (both ? both.mods : temperedList(rawMods, false, item.f)).map((l): PackedMod => {
    const entry: PackedMod = [l.stat, l.value];
    if (l.flags !== undefined || l.length !== undefined) entry.push(l.flags ?? 0);
    if (l.length !== undefined) entry.push(l.length);
    return entry;
  });
  return { ...item, ...(stats && { s: stats }), ...(mods && { m: mods }) };
}

/** What a page without the game's code shows of a packed item: its name, its base, its rarity. */
export const itemName = (p: PackedItem) => ({ name: p.n, base: p.b, rarity: RARITY_OF[p.r] });
