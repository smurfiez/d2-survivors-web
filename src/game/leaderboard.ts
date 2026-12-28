// A leaderboard run's record, made in the game (HOR-2716, docs/design/2026-10-24-leaderboards.md): as a difficulty's
// Baal or a Terror tier's boss falls (Game.ts bossFell), from the hero as she stands, her build, her worn gear and the
// save's Charsi ranks and Cain's gifts. The record's shape and the checks the server makes again are the shared
// module's (src/leaderboard/); this adds what only the game can tell (gear she can't wear, a skill not of her class)
// and the names a page without D2's files shows; and her mercenary as he stood, his panel's view of him. Her items are
// packed as the save keeps them (src/leaderboard/pack.ts), with no English: their boxes are drawn from them. And what
// the game knows of where the run came from (HOR-2866): an import, an edited save (saveCheck.ts, saveSeal.ts), a page
// with a debug parameter; and how fast it went (runPace). And her climb record (HOR-3060, climb.ts), which the service
// walks to tell a tier her chain earned. A Hardcore run's is version 7, with her life record (HOR-3540, hcLife.ts), for
// Hardcore's own boards. tools/leaderboard/seed.ts makes its examples with it.
import { kitFor } from './classes/index.ts';
import type { StatView } from './heroStats.ts';
import type { ClassName } from './classes/kit.ts';
import { canEquip, isCharm, readItem, type EquipSlot, type Item } from './items.ts';
import { packItem } from '../leaderboard/pack.ts';
import { itemFault } from './saveCheck.ts';
import type { World } from './types.ts';
import { mercFits as fitsMerc, MERC_SLOTS } from './mercGear.ts';
import type { MercView } from './mercView.ts';
import { applyRunPowerUps, POWER_UP_IDS, POWER_UPS, CHARSI_MERC_DEFENSE, CHARSI_MERC_LIFE, CHARSI_MERC_RESIST, mercWares, type Equipped, type Save } from './meta.ts';
import { SKILLS } from './skills.ts';
import { ATTRIBUTES, PASSIVES, type Attribute, type Build } from './upgrades.ts';
import { recordFlags, unionFlags } from '../leaderboard/integrity.ts';
import { HC_RECORD, PACE_SOURCES, RECORD_VERSION, sourceKeyFits, type Board, type CharmRecord, type Flag, type GearRecord, type MercRecord, type Note, type Pace, type RunRecord, type TierAct } from '../leaderboard/record.ts';
import { SLOTS } from '../leaderboard/rules.ts';
import { CHARSI_FIND_RANKS, MAX_EXTRA_RANKS } from '../leaderboard/find.ts';
import type { CharsiRanks } from '../leaderboard/wares.ts';
import type { ChaseRecord } from '../leaderboard/chase.ts';
import type { ClimbRecord } from '../leaderboard/climb.ts';
import type { LifeRecord } from '../leaderboard/life.ts';

/** The character screen's rows (heroStats.ts StatView), as the record keeps them. */
export interface StatRow {
  label: string;
  value: string;
}

/** What a record is made from: the run, the hero as she stands, and what the save adds to her. */
export interface RecordInput {
  runId: string;
  player: string;
  name: string | null;
  build: string;
  platform: 'web' | 'desktop';
  lang: 'en' | 'ko';
  endedAt: string;
  board: Board;
  time: number;
  continued: boolean;
  act?: TierAct;
  replay?: boolean;
  affixes?: string[];
  cls: ClassName;
  level: number;
  xp: number;
  glow: boolean;
  hero: Pick<Build, 'skills' | 'passives' | 'attributes' | 'trees' | 'slots' | 'history' | 'unspent'>;
  /** The modifier option on for each skill and passive (HOR-3048, Player.skillMods): the record keeps those she holds. */
  mods?: Partial<Record<string, string>>;
  equipped: Equipped;
  /** Her weapon set put away (HOR-5670, weaponSwap.ts putAway): counted for nothing, carried for the service's item checks. */
  putAway?: Partial<Record<'weapon' | 'shield', Item>>;
  /** Her Charms window (HOR-1367, Save.charmsByClass), each on its cell; none for a hero without one. */
  charms?: Item[];
  /** Charsi's ranks (Save.ranks), for her attribute points and her wares' ranks. */
  ranks: Save['ranks'];
  /** Charsi's ranks past the maximum (Save.extraRanks), for her wares' ranks (HOR-4797, HOR-5357). */
  extraRanks?: Save['extraRanks'];
  /** The save's gold as the record is made (HOR-6054): the bank and the run's gold not yet in it (RunGold.carried). */
  gold?: number;
  /** Cain's Lam Esen's Tomes read, by attribute (quests.ts cainGifts). */
  tomes: Record<Attribute, number>;
  /** The character screen's rows, as the game shows them. */
  stats: StatRow[];
  /** The few numbers the statistics read. */
  numbers: RunRecord['hero']['numbers'];
  /** Her mercenary as he stood (Game.ts mercViewOf), with Charsi's wares for him; none with none hired or joined. */
  merc?: MercInput | null;
  /** The run's pace (runPace). */
  pace?: Pace;
  imported: boolean;
  /** The save was changed outside the game (Save.leaderboard.edited: saveSeal.ts, saveCheck.ts). */
  edited?: boolean;
  /** Begun on a page with a play-changing parameter, or a dev build's (quests.ts cleanPage), or carried on from one. */
  debug?: boolean;
  /** Her climb record (HOR-3060, climb.ts climbRecord); none for a class that hasn't reached the tiers. */
  climb?: ClimbRecord;
  /** A Hardcore run's (HOR-3540): her life record (hcLife.ts), ending on this clear. The record is then version 7's. */
  life?: LifeRecord;
  /** The save's chase ledger entries no stored clear has confirmed (HOR-6135, chase.ts chaseRecord). */
  chase?: ChaseRecord;
}

/** Her mercenary as his panel reads him (mercView.ts MercView), and Charsi's wares for him (meta.ts mercWares, mercRanks). */
export interface MercInput {
  view: MercView;
  ranks: MercRecord['ranks'];
  wares: MercRecord['wares'];
}

const zero = (): Record<Attribute, number> => ({ strength: 0, dexterity: 0, vitality: 0, energy: 0 });

/** Charsi's ranks of a find ware as the record names them (record.ts FindRanks): to his maximum, then past it. */
const findRanks = (input: Pick<RecordInput, 'ranks' | 'extraRanks'>, id: 'magicFind' | 'goldFind'): [number, number] => [
  Math.min(CHARSI_FIND_RANKS, Math.max(0, input.ranks[id] ?? 0)),
  Math.min(MAX_EXTRA_RANKS, Math.max(0, Math.floor(input.extraRanks?.[id] ?? 0))),
];

/** Every ware she holds a rank of (record.ts HeroRecord.charsiRanks, HOR-5357): to its maximum, then past it. */
function charsiRanks(input: Pick<RecordInput, 'ranks' | 'extraRanks'>): CharsiRanks {
  const out: CharsiRanks = {};
  for (const id of POWER_UP_IDS) {
    const whole = Math.min(POWER_UPS[id].maxRank, Math.max(0, Math.floor(input.ranks[id] ?? 0)));
    const extra = whole === POWER_UPS[id].maxRank && POWER_UPS[id].endless ? Math.min(MAX_EXTRA_RANKS, Math.max(0, Math.floor(input.extraRanks?.[id] ?? 0))) : 0;
    if (whole > 0) out[id] = [whole, extra];
  }
  return out;
}

/** Rows the record leaves out: the bank's gold is the save's, not the hero's. */
const LEFT_OUT = new Set(['Gold']);

/**
 * The character screen's rows (heroStats.ts heroStats, the skill trees' and the rest) as the record keeps them, and the
 * numbers the statistics read from the same rows.
 */
export function statsFrom(views: readonly StatView[]): { stats: StatRow[]; numbers: RunRecord['hero']['numbers'] } {
  const num = (label: string) => {
    const n = views.find((v) => v.label === label)?.num;
    return typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
  };
  return {
    stats: views.filter((v) => !LEFT_OUT.has(v.label)).map((v) => ({ label: v.label, value: v.value })),
    numbers: {
      life: num('Life'),
      strength: num('Strength'),
      dexterity: num('Dexterity'),
      vitality: num('Vitality'),
      energy: num('Energy'),
      fireResist: num('Fire Resistance'),
      coldResist: num('Cold Resistance'),
      lightningResist: num('Lightning Resistance'),
      poisonResist: num('Poison Resistance'),
      magicFind: num('Magic Find'),
    },
  };
}

/** Charsi's attribute points as a run starts with them (meta.ts applyRunPowerUps): five a whole rank. */
export function charsiAttributes(ranks: Save['ranks']) {
  const run = { rerolls: 0, skips: 0, banishes: 0, attributes: zero() };
  applyRunPowerUps({ ranks } as Save, run);
  return run.attributes;
}

/** Her history's attribute cards and points spent, by attribute (upgrades.ts statPoints counts the same steps). */
export function historyCounts(history: readonly string[] = []) {
  const cards = zero();
  const spent = zero();
  for (const step of history) {
    const [kind, a] = step.split(':') as [string, Attribute];
    if (kind === 'attribute' && a in cards) cards[a]++;
    else if (kind === 'point' && a in spent) spent[a]++;
  }
  return { cards, spent };
}

/** A worn item as the record keeps it: the save's own, packed (src/leaderboard/pack.ts); its box is drawn from it. */
export function gearRecord(slot: EquipSlot, item: Item): GearRecord {
  const packed = packItem(JSON.parse(JSON.stringify(item)));
  if (!packed) throw new Error('leaderboard: an item the record cannot keep');
  return { slot, item: packed };
}

/** A charm of her Charms window as the record keeps it (HOR-1367): its cell and the item packed. */
export function charmRecord(item: Item): CharmRecord {
  const packed = packItem(JSON.parse(JSON.stringify(item)));
  if (!packed) throw new Error('leaderboard: an item the record cannot keep');
  return { at: [item.at?.x ?? 0, item.at?.y ?? 0], item: packed };
}

/**
 * What only the game can tell (integrity.ts has the rest): `gear`, an item her class can't wear, this build couldn't
 * have made, or no play gives (saveCheck.ts itemFault: its seed's roll too, which the service can't redo, HOR-2926);
 * `skills`, a skill or passive not of her class, or past its maximum.
 */
export function gameFlags(input: Pick<RecordInput, 'cls' | 'hero' | 'equipped' | 'putAway' | 'charms'>): Flag[] {
  const flags: Flag[] = [];
  const kit = kitFor(input.cls);
  // Her Charms window's too (HOR-1367): a charm this build couldn't have made, or no play gives.
  const charmBad = (input.charms ?? []).some((item) => !isCharm(item) || !readItem(JSON.parse(JSON.stringify(item))) || !!itemFault(item));
  // Her weapon set put away (HOR-5670) as her worn gear.
  const worn = [...Object.values(input.equipped), ...Object.values(input.putAway ?? {})];
  const gearBad = charmBad || worn.some((item) => item && (!canEquip(item, input.cls) || !readItem(JSON.parse(JSON.stringify(item))) || !!itemFault(item)));
  if (gearBad) flags.push('gear');
  const own = new Set(Object.keys(kit?.skills ?? {}));
  const passives = new Set([...Object.keys(kit?.passives ?? {}), 'vitality', 'fcr', 'frw', 'replenish', 'telekinesis']);
  const skillBad = input.hero.skills.some((s) => !own.has(s.id) || s.level > SKILLS[s.id].maxLevel);
  const passiveBad = Object.entries(input.hero.passives).some(([id, level]) => !passives.has(id) || (level ?? 0) > (PASSIVES[id as keyof typeof PASSIVES]?.maxLevel ?? 0));
  if (skillBad || passiveBad) flags.push('skills');
  return flags;
}

/** Charsi's wares for him (HOR-2544, meta.ts mercWares): what they give, and as her ranks (past the maximum counted). */
export function mercCharsi(save: Save): Pick<MercInput, 'ranks' | 'wares'> {
  const wares = mercWares(save);
  const rank = (n: number, per: number) => Math.round((n / per) * 100) / 100;
  return { wares: { ...wares }, ranks: { life: rank(wares.life, CHARSI_MERC_LIFE), resist: rank(wares.resist, CHARSI_MERC_RESIST), defense: rank(wares.defense, CHARSI_MERC_DEFENSE) } };
}

/** A skill's or passive's name, for a pick of his. */
const pickName = (id: string) => SKILLS[id as keyof typeof SKILLS]?.name ?? PASSIVES[id as keyof typeof PASSIVES]?.name ?? id;

/**
 * Her mercenary as the record keeps him: his panel's view (his type, name, level, picks, numbers), his slots' (an amulet and two rings since HOR-8679)
 * items packed, Charsi's wares for him.
 */
export function mercRecord(input: MercInput): MercRecord {
  const { view } = input;
  const worn = view.worn as Partial<Record<EquipSlot, Item>>;
  const s = view.stats;
  return {
    type: view.type,
    typeName: view.typeName,
    name: view.name,
    level: view.level,
    dead: view.dead,
    picks: view.picks.map((p) => ({ id: p.id, name: pickName(p.id), level: p.level, opensAt: p.opensAt })),
    gear: MERC_SLOTS.flatMap((slot) => (worn[slot] ? [gearRecord(slot, worn[slot]!)] : [])),
    stats: {
      strength: s.strength,
      dexterity: s.dexterity,
      damage: [Math.round(s.damage[0]), Math.round(s.damage[1])],
      defense: Math.round(s.defense),
      life: Math.round(s.life),
      lifeMax: Math.round(s.lifeMax),
      resist: { ...s.resist },
    },
    ranks: { ...input.ranks },
    wares: { ...input.wares },
  };
}

/** What only the game can tell of him: an item that doesn't fit his slot for his type, this build couldn't have made, or no play gives. */
export function mercGameFlags(merc: MercInput | null | undefined): Flag[] {
  if (!merc) return [];
  const worn = Object.entries(merc.view.worn) as [EquipSlot, Item | undefined][];
  const bad = worn.some(([slot, item]) => item && (!fitsMerc(merc.view.type, item, slot) || !readItem(JSON.parse(JSON.stringify(item))) || !!itemFault(item)));
  return bad ? ['merc'] : [];
}

/** A skill's or passive's modifier as the record keeps it (HOR-3048): its option's id, or nothing with none on. */
const modOn = (mods: RecordInput['mods'], id: string) => {
  const mod = mods && Object.hasOwn(mods, id) ? mods[id] : undefined;
  return mod ? { mod } : {};
};

/** The run's record, its flags the game's and the record's own. */
export function makeRecord(input: RecordInput): RunRecord {
  const { cards, spent } = historyCounts(input.hero.history);
  const gear = SLOTS.flatMap((slot) => {
    const item = input.equipped[slot];
    return item ? [gearRecord(slot, item)] : [];
  });
  const swap = (['weapon', 'shield'] as const).flatMap((slot) => {
    const item = input.putAway?.[slot];
    return item ? [gearRecord(slot, item)] : [];
  });
  const attributes = Object.fromEntries(ATTRIBUTES.map((a) => [a, input.hero.attributes[a]])) as Record<Attribute, number>;
  const record: RunRecord = {
    v: input.life ? HC_RECORD : RECORD_VERSION,
    runId: input.runId,
    player: input.player,
    name: input.name,
    build: input.build,
    platform: input.platform,
    lang: input.lang,
    endedAt: input.endedAt,
    board: input.board,
    time: Math.round(input.time * 10) / 10,
    continued: input.continued,
    ...(input.act !== undefined && { act: input.act }),
    ...(input.replay !== undefined && { replay: input.replay }),
    ...(input.affixes && { affixes: input.affixes.slice(0, 12) }),
    hero: {
      class: input.cls,
      level: input.level,
      xp: Math.max(0, Math.round(input.xp * 10) / 10),
      glow: input.glow,
      slots: input.hero.slots ?? 6,
      skills: input.hero.skills.map((s) => ({ id: s.id, name: SKILLS[s.id].name, level: s.level, tree: SKILLS[s.id].tree, ...modOn(input.mods, s.id) })),
      passives: Object.entries(input.hero.passives)
        .filter(([, level]) => (level ?? 0) > 0)
        .map(([id, level]) => ({ id, name: PASSIVES[id as keyof typeof PASSIVES]?.name ?? id, level: level as number, ...modOn(input.mods, id) })),
      trees: [...input.hero.trees] as [number, number, number],
      attributes,
      points: { cards, spent, unspent: input.hero.unspent ?? 0, charsi: charsiAttributes(input.ranks), tomes: ATTRIBUTES.reduce((n, a) => n + input.tomes[a], 0) },
      stats: input.stats.slice(0, 60).map((s) => ({ label: s.label.slice(0, 60), value: s.value.slice(0, 60) })),
      numbers: input.numbers,
      gear,
      // Her weapon set put away (HOR-5670), for the service's item checks; none with set II empty.
      ...(swap.length && { swap }),
      // Her Charms window (HOR-1367), each charm on its cell.
      ...(input.charms?.length && { charms: input.charms.map((item) => charmRecord(item)) }),
      // Charsi's Magic Find and Gold Find ranks (HOR-4797): the service prices these rather than reading them off her sheet.
      findRanks: { magicFind: findRanks(input, 'magicFind'), goldFind: findRanks(input, 'goldFind') },
      // Every ware's (HOR-5357): the service prices them all against the gold play can have paid.
      charsiRanks: charsiRanks(input),
      // The save's gold (HOR-6054): the service reads a save's wealth over time with its ranks.
      ...(input.gold !== undefined && Number.isFinite(input.gold) && { gold: Math.max(0, Math.floor(input.gold)) }),
    },
    ...(input.merc && { merc: mercRecord(input.merc) }),
    ...(input.pace && { pace: input.pace }),
    flags: [],
    notes: ([['imported', input.imported], ['edited', !!input.edited], ['debug', !!input.debug]] as [Note, boolean][]).filter(([, on]) => on).map(([note]) => note),
    ...(input.climb && { climb: input.climb }),
    ...(input.life && { mode: 'hc' as const, life: input.life }),
    ...(input.chase && { chase: input.chase }),
  };
  record.flags = unionFlags(gameFlags(input), mercGameFlags(input.merc), recordFlags(record));
  return record;
}

/**
 * The run's pace (HOR-2866, record.ts Pace): its kills over the seconds since they began (World.killsFrom, HOR-4168: a
 * fresh run's start, or a kept hero's on her clock, a tier's among them; a resumed run's go on from there), never less
 * than the record's time; and the damage meter's total over the seconds it has counted (damageMeter.ts: begun with the
 * run, or anew as a saved run resumes), never more than the kills'.
 */
export function runPace(world: Pick<World, 'kills' | 'killsFrom' | 'time' | 'meter'>): Pace {
  const meter = world.meter;
  const damage = meter ? meter.list.reduce((sum, s) => sum + s.damage, 0) : 0;
  const round = (n: number) => Math.round(n * 10) / 10;
  // Its biggest sources (HOR-3152), for tuning skills from what players build: whole, each rounded down so they never
  // sum past the total, which is rounded.
  const sources = (meter?.list ?? [])
    .filter((s) => s.damage >= 1 && sourceKeyFits(s.key))
    .sort((a, b) => b.damage - a.damage)
    .slice(0, PACE_SOURCES)
    .map((s): [string, number] => [s.key, Math.floor(s.damage)]);
  return { kills: world.kills, seconds: round(world.time - (world.killsFrom ?? 0)), damage: Math.round(damage), damageSeconds: round(meter ? world.time - meter.start : 0), ...(sources.length && { sources }) };
}
