// The rule checks on a save (HOR-2866): what no play gives, found in a save from before the seal (saveSeal.ts) as it
// loads, and in every imported save or code. A save that fails one is marked edited (Save.leaderboard.edited): it still
// plays, its runs never reach the leaderboard, and its reports say so. Each rule is exact where the game's history
// allows, and errs towards passing: a legit save must never be marked.
// - Gold within MAX_GOLD.
// - Each item:
//   - a magic, rare or white item's mods each a stat its base rolls, an affix's within the most it rolls there (items.ts
//     baseRollProblem), and no more affixes than its rarity holds; each mod within its stat's most on any base
//     (src/leaderboard/rolls.ts rollProblem);
//   - a unique's D2 stats within its uniqueitems.txt row, a set item's and its green bonuses within its setitems.txt
//     row (rollProblem, with the game's own tables; HOR-174);
//   - an item stamped with its roll is what its seed rolls again (items.ts rollMatches, HOR-2866's item seeds);
//   - its sockets within Larzuk's or its row's, and each jewel in them all of the above (HOR-4663).
// - Each hero, her bank and her run under way, and each retired one: a level 1-99, her skills and passives her class's
//   and within their maximum levels, no more of them than her slots, tree picks within three, and her stat points
//   within D2's for her level plus what a hero from before the chest cap may hold (src/leaderboard/legit.ts).
// - The Shattered Light (HOR-3194): Tyrael's wings only with all ten shards found (lightProblem).
// And the way back (HOR-2926): an item that fails is drawn with a red border and its box says why (itemFault,
// faultLine); an edited save is legit again once no hero's build and nothing worn fails (editedBlockers, meta.ts
// legitAgain), the stash and the inventories aside; and a hero's standing says whether her runs count, and why not.
import { PRE_CAP_POINTS } from '../leaderboard/legit.ts';
import { packItem } from '../leaderboard/pack.ts';
import { rollFault } from '../leaderboard/rolls.ts';
import { CLASS_PASSIVES, CLASS_SKILLS, d2StatPointsAtClear, legitStatPoints, MAX_LEVEL, MAX_TREE_PICKS, SHARED_PASSIVES } from '../leaderboard/rules.ts';
import type { ClassName } from './classes/kit.ts';
import { gearOf } from './hire.ts';
import { baseRollProblem, ownSockets, readItem, rollMatches, type Item } from './items.ts';
import { itemTables } from './itemStats.ts';
// Registers a crafted item's check with the leaderboard's rolls (HOR-8111, rolls.ts useCraftCheck) as it loads.
import './craft.ts';
import type { Save } from './meta.ts';
import type { SavedRun } from './resume.ts';
import { putAway, putAwayItems } from './weaponSwap.ts';
import { d2StatPoints, statPoints, type Build } from './upgrades.ts';

/**
 * Gold past any play's: a run pays thousands to a few hundred thousand, and the thousandth of Charsi's endless ranks
 * costs some 200 million; ten billion is a save editor's number.
 */
export const MAX_GOLD = 10_000_000_000;

/**
 * Every item a save holds: the stash and its Uniques tab (HOR-846), each inventory, Charms window (HOR-1367) and worn
 * set and weapon set put away (HOR-5670), the mercenaries' gear, Charsi's stock, gamble and imbue, and Akara's caster
 * weapons (HOR-3298).
 */
export function saveItems(save: Save): Item[] {
  const lists = (record: Partial<Record<string, Item[]>> | undefined) => Object.values(record ?? {}).flatMap((list) => list ?? []);
  return [
    ...lists(save.stashTabs),
    ...(save.uniques ?? []),
    ...lists(save.inventoryByClass),
    ...lists(save.charmsByClass),
    ...lists(save.stockByClass),
    ...lists(save.gambleByClass),
    ...lists(save.akaraByClass),
    ...Object.values(save.equippedByClass ?? {}).flatMap((worn) => Object.values(worn ?? {}).filter((item): item is Item => !!item)),
    // Each class's weapon set put away (HOR-5670): on her, and in her runs' records.
    ...putAwayItems(save),
    ...Object.values(save.mercs ?? {}).flatMap((mercs) => Object.values(mercs?.hired ?? {}).flatMap((record) => gearOf(record))),
    ...Object.values(save.imbueByClass ?? {}).filter((item): item is Item => !!item),
  ];
}

/** What an item holds that no play gives (HOR-2926): the kind its box's red line names. */
export type ItemFault = 'stat' | 'range' | 'affixes' | 'unique' | 'set' | 'runeword' | 'seed' | 'rule' | 'craft';

/**
 * Each fault as an item's box says it, in red under its lines, where D2 says what keeps her from using one: a stat its
 * base can't roll, a value past its range, too many affixes, a unique or set item outside its row, numbers its seed doesn't roll,
 * or an item from before a rule that no longer allows it.
 */
export const FAULT_LINES: Record<ItemFault, string> = {
  stat: "Not legit: a stat its base can't roll",
  range: 'Not legit: a value past what it rolls',
  affixes: 'Not legit: more affixes than it can hold',
  unique: "Not legit: stats outside its unique's",
  set: "Not legit: stats outside its set item's",
  runeword: "Not legit: stats outside its runeword's",
  seed: "Not legit: not what its roll made",
  craft: 'Not legit: not what its recipe makes',
  rule: 'Not legit: an item the game no longer makes',
};

/** Why an item is none the game rolls (its fault and a few words), or null. Quest items and Wirt's Leg are the game's own. */
function faultOf(item: Item): { fault: ItemFault; why: string } | null {
  if (item.type === 'quest') return null;
  const base = baseRollProblem(item);
  if (base) return base;
  // A unique without its D2 stats rolls them once the tables are in (items.ts upgradeItem): nothing to tell yet. A set
  // item without them holds its base's own mod alone till then, which the leaderboard's rules check as the service does
  // (HOR-2987).
  if ((item.rarity === 'unique' || item.rarity === 'runeword') && !item.stats) return null;
  // A crafted item is made again from its recipe with the tables (craft.ts craftFault, which refuses it without them
  // online): nothing to tell till they're in, so a legit save loaded first is never marked.
  if (item.rarity === 'crafted' && !itemTables()) return null;
  // Each mod within its stat's most on any base, a unique within its row (the leaderboard's own rules).
  const packed = packItem(JSON.parse(JSON.stringify(item)));
  if (!packed) return { fault: 'rule', why: 'an item the record cannot keep' };
  const rolls = rollFault(packed, itemTables());
  // A set item's row is its set item's (HOR-174), which rolls.ts tells as a unique's.
  if (rolls) return rolls.fault === 'unique' && (item.rarity === 'set' || item.rarity === 'runeword') ? { ...rolls, fault: item.rarity } : rolls;
  // One this build's reader refuses: an old item a later rule doesn't allow (the leaderboard's `gear` flag).
  if (!readItem(JSON.parse(JSON.stringify(item)))) return { fault: 'rule', why: 'an item the game no longer reads' };
  if (rollMatches(item) === false) return { fault: 'seed', why: 'not what its roll makes' };
  // HOR-4663: a unique's or set item's own sockets as its row gives them (rolls.ts holds the rest to Larzuk's), and
  // each jewel in them an item of its own, its seed and all.
  const own = ownSockets(item);
  if (own > 0 && item.sockets !== own) return { fault: 'rule', why: 'sockets other than its own' };
  for (const jewel of item.socketed ?? []) {
    const fault = faultOf(jewel);
    if (fault) return { ...fault, why: `a jewel's ${fault.why}` };
  }
  return null;
}

/** Each item's fault as last worked out, with the item as it stood then: the screens ask it of every tile they draw. */
const faults = new WeakMap<Item, { as: string; fault: { fault: ItemFault; why: string } | null }>();

/** Why `item` is none the game rolls (HOR-2926): its fault and a few words, or null. */
export function itemFault(item: Item): { fault: ItemFault; why: string } | null {
  const as = `${itemTables() ? 1 : 0}${JSON.stringify(item)}`;
  const known = faults.get(item);
  if (known?.as === as) return known.fault;
  const fault = faultOf(item);
  faults.set(item, { as, fault });
  return fault;
}

/** Why an item is none the game rolls, in a few words, or null. */
export function itemProblem(item: Item): string | null {
  const fault = itemFault(item);
  return fault ? `${item.name}: ${fault.why}` : null;
}

/** The red line an item's box ends with when no play gives it (HOR-2926), or null. */
export const faultLine = (item: Item): string | null => {
  const fault = itemFault(item);
  return fault ? FAULT_LINES[fault.fault] : null;
};

/** Why a hero's build is none play gives (her bank or her run under way, `cls`'s), or null. */
export function heroProblem(cls: ClassName, run: SavedRun): string | null {
  const build = run.build;
  if (!Number.isInteger(build.level) || build.level < 1 || build.level > MAX_LEVEL) return `${cls}: level ${build.level}`;
  const own = CLASS_SKILLS[cls];
  const passives = { ...SHARED_PASSIVES, ...CLASS_PASSIVES[cls] };
  const slots = build.slots ?? 6;
  for (const skill of build.skills) {
    if (!Object.hasOwn(own, skill.id)) return `${cls}: ${skill.id}, not her class's`;
    if (skill.level > own[skill.id]) return `${cls}: ${skill.id} at level ${skill.level}`;
  }
  for (const [id, level] of Object.entries(build.passives)) {
    if (!level) continue;
    if (!Object.hasOwn(passives, id)) return `${cls}: ${id}, not her class's`;
    if (level > passives[id]) return `${cls}: ${id} at level ${level}`;
  }
  const passiveCount = Object.values(build.passives).filter((level) => (level ?? 0) > 0).length;
  if (build.skills.length > slots || passiveCount > slots) return `${cls}: more skills or passives than her ${slots} slots`;
  if (build.trees.some((picks) => picks > MAX_TREE_PICKS)) return `${cls}: more than ${MAX_TREE_PICKS} picks on a tree`;
  if (statPoints(build) > d2StatPoints(build.level, 'hell', 0, true) + PRE_CAP_POINTS) return `${cls}: ${statPoints(build)} stat points at level ${build.level}`;
  return null;
}

/** Every hero's saved builds: each class's hero's bank and run under way, and each retired hero's (`retired`). */
function heroRuns(save: Save): [ClassName, SavedRun, boolean][] {
  const out: [ClassName, SavedRun, boolean][] = [];
  for (const [cls, hero] of Object.entries(save.heroes ?? {}) as [ClassName, NonNullable<Save['heroes']>[ClassName]][]) {
    if (hero?.kept) out.push([cls, hero.kept, false]);
    if (hero?.run) out.push([cls, hero.run, false]);
  }
  for (const [cls, retired] of Object.entries(save.retired ?? {}) as [ClassName, NonNullable<Save['retired']>[ClassName]][]) {
    for (const hero of retired ?? []) {
      if (hero.kept) out.push([cls, hero.kept, true]);
      if (hero.run) out.push([cls, hero.run, true]);
    }
  }
  return out;
}

/**
 * The Shattered Light's record no play gives (HOR-3194, quests.ts LightRecord), or null: Tyrael grants his wings only
 * once all ten shards are found, so the wings with fewer, or worn without them, are a save editor's.
 */
export function lightProblem(save: Pick<Save, 'light'>): string | null {
  const light = save.light;
  if (!light) return null;
  if (light.wings && light.shards < 10) return `the wings with ${light.shards} shards`;
  if (!light.wings && light.worn && Object.keys(light.worn).length) return 'the wings worn, not granted';
  return null;
}

/** What a save holds that no play gives: the first `most` reasons, none for a legit save. */
export function saveProblems(save: Save, most = 5): string[] {
  const out: string[] = [];
  if (!(Number.isFinite(save.gold) && save.gold <= MAX_GOLD)) out.push(`gold ${save.gold}`);
  const light = lightProblem(save);
  if (light) out.push(light);
  for (const item of saveItems(save)) {
    if (out.length >= most) return out;
    const why = itemProblem(item);
    if (why) out.push(why);
  }
  for (const [cls, run] of heroRuns(save)) {
    if (out.length >= most) return out;
    const why = heroProblem(cls, run);
    if (why) out.push(why);
  }
  return out;
}

/**
 * A worn item no play gives (HOR-2926): whose, and whether her mercenary wears it. A charm in her Charms window counts
 * as worn (HOR-1367): it works there, as gear does on her.
 */
export interface WornFault {
  cls: ClassName;
  item: Item;
  merc: boolean;
  fault: ItemFault;
  /** In her Charms window, not on her (HOR-1367). */
  charm?: true;
}

/** What each hero wears, and her mercenary fighting for her, that no play gives; `cls`'s alone with `only`. */
export function wornFaults(save: Save, only?: ClassName): WornFault[] {
  const out: WornFault[] = [];
  const classes = new Set([...Object.keys(save.equippedByClass ?? {}), ...Object.keys(save.weaponSets ?? {}), ...Object.keys(save.charmsByClass ?? {}), ...Object.keys(save.mercs ?? {})] as ClassName[]);
  for (const cls of classes) {
    if (only && cls !== only) continue;
    const add = (item: Item, merc: boolean) => {
      const fault = itemFault(item);
      if (fault) out.push({ cls, item, merc, fault: fault.fault });
    };
    for (const item of Object.values(save.equippedByClass?.[cls] ?? {})) if (item) add(item, false);
    // Her weapon set put away (HOR-5670): it counts for nothing, but it's on her and goes with her runs' records.
    for (const item of Object.values(putAway(save, cls))) add(item, false);
    for (const item of save.charmsByClass?.[cls] ?? []) {
      const fault = itemFault(item);
      if (fault) out.push({ cls, item, merc: false, fault: fault.fault, charm: true });
    }
    const mercs = save.mercs?.[cls];
    for (const item of gearOf(mercs?.active ? mercs.hired[mercs.active] : undefined)) add(item, true);
  }
  return out;
}

/**
 * What keeps an edited save marked (HOR-2926, meta.ts legitAgain): a hero's build no play gives (heroProblem, every
 * hero's, a retired one's too), and a worn item that fails, hers or her mercenary's, or a charm in her Charms window
 * (HOR-1367). Not the stash, the inventories or Charsi's: an item there keeps its red border, but no run is made with
 * it on.
 */
export function editedBlockers(save: Save): string[] {
  const out = heroRuns(save).flatMap(([cls, run]) => heroProblem(cls, run) ?? []);
  // And the Shattered Light's record (HOR-3194): play never gives the wings it holds.
  const light = lightProblem(save);
  if (light) out.push(light);
  for (const worn of wornFaults(save)) out.push(worn.charm ? `${worn.cls}: ${worn.item.name}, in her Charms window` : `${worn.cls}: ${worn.merc ? "her mercenary's " : ''}${worn.item.name}, worn`);
  return out;
}

/**
 * Whether `cls`'s runs count on the leaderboard (HOR-2926), and if not why, in the order a player fixes it: something
 * she or her mercenary wears that no play gives (take it off); more stat points than D2 gives (`build`, her build as it
 * stands: a re-draft); and an edited save's mark, kept by her build, another hero's build or gear, or by nothing yet
 * (the seal, or an import: a re-draft or a change of gear checks it again). The service refuses the same. In Hardcore,
 * first, her own mark (`unranked`, HOR-3539): she lived in a save edited outside the game or copied back, for good.
 */
export type Standing =
  | { counts: true }
  | { counts: false; why: 'gear'; item: Item; merc: boolean; charm?: true }
  | { counts: false; why: 'points'; points: number; most: number; level: number }
  | { counts: false; why: 'build' }
  | { counts: false; why: 'other'; cls: ClassName; retired: boolean }
  | { counts: false; why: 'edited' }
  | { counts: false; why: 'unranked'; mark: 'edited' | 'restored' | 'offline' | 'dead' };

export function standing(save: Save, cls: ClassName, build: Pick<Build, 'level' | 'history' | 'unspent'> | null): Standing {
  const worn = wornFaults(save, cls)[0];
  // Hardcore's mark on her (HOR-3539, meta.ts Hero.unranked): for good, before anything she could fix.
  const mark = save.mode === 'hc' ? save.heroes?.[cls]?.unranked : undefined;
  if (mark) return { counts: false, why: 'unranked', mark };
  // The leaderboard's word on her (HOR-3540, hcLife.ts SavedLife.why): a run it never saw, or a life it holds changed.
  const told = save.mode === 'hc' ? save.lives?.[cls]?.why : undefined;
  if (told) return { counts: false, why: 'unranked', mark: told };
  if (worn) return { counts: false, why: 'gear', item: worn.item, merc: worn.merc, ...(worn.charm && { charm: true as const }) };
  if (build && statPoints(build) > legitStatPoints(build.level)) return { counts: false, why: 'points', points: statPoints(build), most: d2StatPointsAtClear(build.level), level: build.level };
  if (!save.leaderboard?.edited) return { counts: true };
  const heroes = heroRuns(save).filter(([c, run]) => heroProblem(c, run));
  if (heroes.some(([c, , retired]) => c === cls && !retired)) return { counts: false, why: 'build' };
  const other = heroes[0] ?? null;
  if (other) return { counts: false, why: 'other', cls: other[0], retired: other[2] };
  const gear = wornFaults(save)[0];
  if (gear) return { counts: false, why: 'other', cls: gear.cls, retired: false };
  return { counts: false, why: 'edited' };
}

