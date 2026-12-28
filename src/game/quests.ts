// Deckard Cain's quests (HOR-1609's design, docs/design/2026-10-21-cain-challenges.md §3, §7, §8 and §10; HOR-1633):
// the 24 quests' table, the engine that follows a run's events, which runs count, and the save's record of them.
//
// - The table: six quests a tier, N1-N6 (Normal), M1-M6 (Nightmare), H1-H6 (Hell) and T1-T6 (Terror), each with D2's
//   quest reward it pays. A quest counts on its tier or any harder one (countsOn): Normal < Nightmare < Hell < Terror
//   tier 1 < 2 < ..., so a Terror tier is Hell or harder for a quest of one act, and a quest done on a harder tier
//   completes every easier tier's version of it too (the Search for Cain on Hell is N1, M1 and H1 at once).
// - The engine (QuestRun, one a run: world.quests) listens to the run's events as they happen, small hooks in the code
//   that has them: a named monster's arrival and fall (stage.ts boss, combat.ts kill), an act boss's arrival, his
//   weakening and his doom's last ebb (stage.ts doomBoss), the hits he lands (deathCause.ts noteHit), the damage he
//   takes by its source (damageMeter.ts meterDealt), the Cow King's fall, a Terror tier's clear (Game.bossFell) and
//   loss (terror.ts tierLost), and the build as a boss falls. What it tallies inside an act (the named slain, the
//   boss's hits and damage, the arrivals) lives here in memory only, begun anew with each act, a CONTINUE's too. It
//   never reads the save's records (unlocked, baalSlain, Save.terror, best times) to decide: there is no backfill.
// - Credit at the moment: in a run that counts, the class's mark is written and the save written urgently, as win.ts
//   winAtFall writes a win. A run that doesn't count (a dev build, a page with a play-changing parameter, a browser
//   under automation, or a run started on such a page: `tainted`) completes nothing; the harness reads what it would
//   have completed (questsReported) for the completion rates (HOR-1638).
// - Before Cain is first freed (the Search for Cain, part 2's gibbet: QuestRun.cainFreed), only the Search for Cain is
//   open. The report-only engine ignores that gate, so the harness's rates are each quest's own.
import type { ClassName } from './classes/kit.ts';
import type { Difficulty } from './difficulty.ts';
import type { Save } from './meta.ts';
import type { Enemy, World } from './types.ts';

export type QuestId =
  | 'N1' | 'N2' | 'N3' | 'N4' | 'N5' | 'N6'
  | 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6'
  | 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6'
  | 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6';

/** The tier a quest is on: it counts there or on any harder one. */
export type QuestTier = 'normal' | 'nightmare' | 'hell' | 'terror';

/**
 * D2's quest reward a quest pays (§4): Akara's ring for the Search for Cain, then by how hard the quest is, the Horadric
 * Malus or the Token of Absolution, Lam Esen's Tome, the Potion of Life, the Scroll of Resistance and the Book of Skill;
 * Terror's capstone the Horadric Scroll. questItems.ts makes them items (HOR-1636), and QUEST_GIFTS sizes their gifts.
 */
export type QuestReward = 'ring' | 'malus' | 'token' | 'tome' | 'potion' | 'scroll' | 'book' | 'horadric';

export interface QuestDef {
  id: QuestId;
  /** Its name, as §3 gives it: the Quest Log's, and the grey line on its reward's box. */
  name: string;
  tier: QuestTier;
  reward: QuestReward;
  /** Akara's ring's item level: magic on Normal, rare on Nightmare and Hell, as D2's. */
  ringLevel?: number;
}

/** The 24 quests, as §3's table lists them; their conditions are QuestRun's, by id. */
export const QUESTS: readonly QuestDef[] = [
  // The Search for Cain; Act I by Name; the Secret Cow Level; Andariel at Full Strength; Untouched by Duriel; One Tree.
  { id: 'N1', name: 'The Search for Cain', tier: 'normal', reward: 'ring', ringLevel: 7 },
  { id: 'N2', name: 'Act I by Name', tier: 'normal', reward: 'malus' },
  { id: 'N3', name: 'The Secret Cow Level', tier: 'normal', reward: 'tome' },
  { id: 'N4', name: 'Andariel at Full Strength', tier: 'normal', reward: 'potion' },
  { id: 'N5', name: 'Untouched by Duriel', tier: 'normal', reward: 'scroll' },
  { id: 'N6', name: 'One Tree', tier: 'normal', reward: 'book' },
  // The Search for Cain; the High Council; Duriel in Thirty; Untouched by Mephisto; the Chaos Sanctuary; Six Evolutions.
  { id: 'M1', name: 'The Search for Cain', tier: 'nightmare', reward: 'ring', ringLevel: 28 },
  { id: 'M2', name: 'The High Council', tier: 'nightmare', reward: 'token' },
  { id: 'M3', name: 'Duriel in Thirty', tier: 'nightmare', reward: 'tome' },
  { id: 'M4', name: 'Untouched by Mephisto', tier: 'nightmare', reward: 'potion' },
  { id: 'M5', name: 'The Chaos Sanctuary', tier: 'nightmare', reward: 'scroll' },
  { id: 'M6', name: 'Six Evolutions', tier: 'nightmare', reward: 'book' },
  // The Search for Cain; Pindleskin; Rite of Passage; One Tree in Hell; Untouched by Diablo; Baal in a Minute.
  { id: 'H1', name: 'The Search for Cain', tier: 'hell', reward: 'ring', ringLevel: 49 },
  { id: 'H2', name: 'Pindleskin', tier: 'hell', reward: 'malus' },
  { id: 'H3', name: 'Rite of Passage', tier: 'hell', reward: 'tome' },
  { id: 'H4', name: 'One Tree in Hell', tier: 'hell', reward: 'potion' },
  { id: 'H5', name: 'Untouched by Diablo', tier: 'hell', reward: 'scroll' },
  { id: 'H6', name: 'Baal in a Minute', tier: 'hell', reward: 'book' },
  // The Cow Tier; Every Act; Terror 10; Three in a Row; No Potions; Terror 15.
  { id: 'T1', name: 'The Cow Tier', tier: 'terror', reward: 'malus' },
  { id: 'T2', name: 'Every Act', tier: 'terror', reward: 'token' },
  { id: 'T3', name: 'Terror 10', tier: 'terror', reward: 'tome' },
  { id: 'T4', name: 'Three in a Row', tier: 'terror', reward: 'potion' },
  { id: 'T5', name: 'No Potions', tier: 'terror', reward: 'scroll' },
  { id: 'T6', name: 'Terror 15', tier: 'terror', reward: 'horadric' },
];

export const QUEST_IDS: readonly QuestId[] = QUESTS.map((q) => q.id);
const BY_ID = new Map(QUESTS.map((q) => [q.id, q]));
export const questDef = (id: QuestId) => BY_ID.get(id)!;
export const isQuestId = (value: unknown): value is QuestId => typeof value === 'string' && BY_ID.has(value as QuestId);

/** Each tier's Search for Cain: open before Cain is freed, as nothing else is. */
const SEARCH_FOR_CAIN: readonly QuestId[] = ['N1', 'M1', 'H1'];

/**
 * The numbers §3 calls provisional, set before release from the harness's completion rates (HOR-1638, §11): a tier's
 * hardest quest done by about one bot run in five, its easiest by half or more. Measured 21 Oct on the rewarded twins
 * (docs/balance/2026-10-21-cain-rewards.md): Duriel's 30 s held (25% of the rewarded runs), Baal's went to 60 s (none
 * of 14 Hell fights came inside 30 s; one Hell run in five at 68 s), T6's tier to 15 (the best tenth of the 14
 * rewarded climbs reached 15.2). The Ancients' 30 s is unmeasured: the bot slew all three in Hell or harder twice
 * in 104 runs.
 */
export const QUEST_NUMBERS = {
  /** M3 Duriel in Thirty: seconds from his coming to his fall. */
  duriel: 30,
  /** H6 Baal in a Minute: seconds from his coming to his fall (HOR-1638 measured 60; HOR-2049 named it so). */
  baal: 60,
  /** H3 Rite of Passage: seconds from "The Ancients awaken" to the last of the three falling. */
  ancients: 30,
  /** T3 Terror 10: the tier cleared, or higher. */
  terror10: 10,
  /** T6 Terror 15: the tier the best tenth of the rewarded climbs reach (HOR-1638 measured 15; HOR-2049 named it so). */
  terror20: 15,
  /** T4 Three in a Row: tiers cleared with none lost between. */
  row: 3,
  /**
   * N6 One Tree and H4 One Tree in Hell: the least share of the act boss's damage, from his coming to his fall, one
   * tree's skills must deal (HOR-2543; until then every skill held of one tree, which a continued hero's forced new
   * skills all but ruled out past Normal). One number for both: H4 is N6's feat at Hell's Baal, as Untouched is
   * Duriel's, Mephisto's and Diablo's. Set from the harness's shares, docs/balance/2026-10-23-one-tree.md.
   */
  oneTree: 0.75,
  /** M6 Six Evolutions: evolved skills held at once as an act boss falls. */
  evolutions: 6,
} as const;

// ——— Cain's gifts ———

/**
 * What each reward gives once used (§4), by the quest's id through its reward: the save holds ids and marks, never
 * amounts, so no record can carry more than this table's set. The Potion of Life is D2's +20 life (shown as 40 at
 * LIFE_SCALE), the Scroll of Resistance +10 to the four resistances, a Book of Skill +1 to the tree it was read for (the
 * three are +1 to all skills), Lam Esen's Tome +5 to the attribute it was read for, and the Horadric Scroll +1 to all
 * skills. cainRewards.ts applies them.
 */
export const QUEST_GIFTS = { potion: 20, scroll: 10, book: 1, tome: 5, horadric: 1 } as const;

/** A Tome's attribute by its mark (QuestMark). */
export const TOME_ATTRIBUTES = { s: 'strength', d: 'dexterity', v: 'vitality', e: 'energy' } as const;

/** What `cls`'s used rewards add up to: D2 life, resistances, +all skills, +each tree and +each attribute. */
export interface CainGifts {
  life: number;
  resist: number;
  allSkills: number;
  trees: [number, number, number];
  attributes: Record<(typeof TOME_ATTRIBUTES)[keyof typeof TOME_ATTRIBUTES], number>;
}

/** `cls`'s gifts from Cain's record: each used reward's, sized by QUEST_GIFTS. Nothing for a class with none. */
export function cainGifts(save: Save, cls: ClassName): CainGifts {
  const gifts: CainGifts = { life: 0, resist: 0, allSkills: 0, trees: [0, 0, 0], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } };
  const marks = save.cain?.quests?.[cls];
  if (!marks) return gifts;
  for (const id of QUEST_IDS) {
    const mark = marks[id];
    if (!mark || mark === 'o' || mark === 'g') continue;
    const { reward } = questDef(id);
    if (reward === 'potion' && mark === 'u') gifts.life += QUEST_GIFTS.potion;
    else if (reward === 'scroll' && mark === 'u') gifts.resist += QUEST_GIFTS.scroll;
    else if (reward === 'horadric' && mark === 'u') gifts.allSkills += QUEST_GIFTS.horadric;
    else if (reward === 'book' && (mark === '1' || mark === '2' || mark === '3')) gifts.trees[Number(mark) - 1] += QUEST_GIFTS.book;
    else if (reward === 'tome' && mark in TOME_ATTRIBUTES) gifts.attributes[TOME_ATTRIBUTES[mark as keyof typeof TOME_ATTRIBUTES]] += QUEST_GIFTS.tome;
  }
  return gifts;
}

// ——— The X+N rule ———

const DIFFICULTY_RANK: Record<Difficulty, number> = { normal: 0, nightmare: 1, hell: 2 };
const TIER_RANK: Record<QuestTier, number> = { normal: 0, nightmare: 1, hell: 2, terror: 3 };

/** How hard a run is, for the quests: Normal 0, Nightmare 1, Hell 2, Terror tier N 2 + N. */
export const questRank = (difficulty: Difficulty, tier: number | null | undefined) => (tier ? DIFFICULTY_RANK.hell + tier : DIFFICULTY_RANK[difficulty]);

/** Whether quest `id` counts in a run of rank `rank` (questRank): on its tier or any harder one. */
export const countsOn = (id: QuestId, rank: number) => rank >= TIER_RANK[questDef(id).tier];

// ——— Counted runs ———

/**
 * The page's parameters that change play, as config.ts DEBUG reads them (§8): a run on a page with any of them counts
 * for no quest. Drawing and routing ones (?res, ?perf, ?camp, ?phone...) don't matter.
 */
export const PLAY_PARAMS: readonly string[] = [
  't', 'god', 'speed', 'difficulty', 'first', 'slots', 'terror', 'act', 'affixes', 'farm', 'cow', 'power', 'mf',
  'mana', 'manakit', 'manacost', 'manaregen', 'manathrottle', 'carry', 'replay', 'class', 'smoke', 'checkpoints', 'probe',
  // The Search for Cain's test arm (HOR-1634, config.ts DEBUG.inifuss).
  'inifuss',
  // The mercenaries' test arms (HOR-1680, HOR-1683, HOR-1686, HOR-2544, HOR-2609: config.ts DEBUG.merc, mercPicks, hireAll,
  // mercRanks, mercGear).
  'merc', 'mercpicks', 'hireall', 'mercranks', 'mercgear',
  // The balance gate's career (HOR-2215: config.ts DEBUG.counts).
  'counts',
  // The treasure thief's test arm (HOR-2552, config.ts DEBUG.thief).
  'thief',
  // Skill modifier points lent in a dev build (HOR-2581: config.ts DEBUG.modPoints).
  'modpoints',
  // AUTO SELL's balance arm (HOR-1265: config.ts DEBUG.autoSell, matrix.ts --autosell).
  'autosell',
  // The Shattered Light's test arms (HOR-3194: config.ts DEBUG.shard, DEBUG.shards).
  'shard', 'shards',
  // The Christmas event whatever the date (HOR-9085: config.ts DEBUG.christmas).
  'christmas',
  // The ubers' rewards laid beside the hero (HOR-6135: config.ts DEBUG.chase), and the Diablo Clone without a Stone
  // (HOR-406: DEBUG.clone).
  'chase', 'clone',
  // The keys always dropping (HOR-6157: DEBUG.keys), and a Pandemonium level's tier at once (HOR-6176: DEBUG.uber).
  'keys', 'uber',
  // A run of The Siege at once (HOR-8155: config.ts DEBUG.siege).
  'siege',
  // The run's view and field policy forced (HOR-1650: config.ts DEBUG.view, DEBUG.field).
  'view', 'field', 'lockstep',
  // Deckard Cain freed and his Quest Log filled in the save (HOR-1635, HOR-1637: config.ts DEBUG.cain).
  'cain',
];

/**
 * Whether a run started on this page may count for Cain's quests: not a dev build (`dev`, import.meta.env.DEV), no
 * play-changing parameter in `search`, and not a browser under automation (`webdriver`, navigator.webdriver). A run
 * started on a page that isn't is `tainted` for good (resume.ts RunCounters).
 */
export function cleanPage(search: string, dev: boolean, webdriver: boolean): boolean {
  if (dev || webdriver) return false;
  const params = new URLSearchParams(search);
  return !PLAY_PARAMS.some((name) => params.has(name));
}

// ——— The save's record (meta.ts Save.cain, version 9) ———

/**
 * A quest's mark: `o` earned, its reward owed; `g` given; `u` used; a Book's tree once read (`1`-`3`), a Tome's
 * attribute (`s`trength, `d`exterity, `v`itality, `e`nergy).
 */
export type QuestMark = 'o' | 'g' | 'u' | '1' | '2' | '3' | 's' | 'd' | 'v' | 'e';

/** The marks a quest's reward can carry: owed and given, then what using it leaves (Akara's ring is gear once given). */
const MARKS: Record<QuestReward, readonly QuestMark[]> = {
  ring: ['o', 'g'],
  malus: ['o', 'g', 'u'],
  token: ['o', 'g', 'u'],
  potion: ['o', 'g', 'u'],
  scroll: ['o', 'g', 'u'],
  horadric: ['o', 'g', 'u'],
  book: ['o', 'g', '1', '2', '3'],
  tome: ['o', 'g', 's', 'd', 'v', 'e'],
};

export const marksOf = (id: QuestId) => MARKS[questDef(id).reward];

/** A class's Terror tallies, kept between runs: tiers cleared since its last tier lost, and the acts cleared one in (bits). */
export interface TerrorTally {
  row: number;
  acts: number;
}

/** Cain's record: unset while he waits in Tristram. Bounded by the table: no list in it grows with play (HOR-1338). */
export interface CainRecord {
  /** The class that first freed him: he stands in the camp from then on, for every hero. */
  freed: ClassName;
  /** Each class's quests done, by id, with its mark. */
  quests?: Partial<Record<ClassName, Partial<Record<QuestId, QuestMark>>>>;
  /** Each class's Terror tallies (T2, T4). */
  terror?: Partial<Record<ClassName, TerrorTally>>;
}

/** Every act's bit set: T2's five acts. */
const ALL_ACTS = 0b11111;
/** A row's sanity bound: no climb clears this many tiers. */
const MAX_ROW = 9999;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}
const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/**
 * Cain's record from a save, a stored one or a code's, as strictly as the stash's: a known class for `freed` or none
 * at all; then by known class only, each quest a known id with a mark its reward can carry, each tally whole numbers in
 * range. Whatever else is in it is dropped, the rest kept. Unset (undefined) for none, or one without a known `freed`.
 */
export function readCain(raw: unknown, classes: readonly ClassName[]): CainRecord | undefined {
  if (!isRecord(raw) || !classes.includes(raw.freed as ClassName)) return undefined;
  const cain: CainRecord = { freed: raw.freed as ClassName };
  if (isRecord(raw.quests)) {
    const quests: NonNullable<CainRecord['quests']> = {};
    for (const cls of classes) {
      const marks = raw.quests[cls];
      if (!isRecord(marks)) continue;
      const kept: Partial<Record<QuestId, QuestMark>> = {};
      for (const id of QUEST_IDS) {
        const mark = Object.hasOwn(marks, id) ? marks[id] : undefined;
        if (marksOf(id).includes(mark as QuestMark)) kept[id] = mark as QuestMark;
      }
      if (Object.keys(kept).length) quests[cls] = kept;
    }
    if (Object.keys(quests).length) cain.quests = quests;
  }
  if (isRecord(raw.terror)) {
    const terror: NonNullable<CainRecord['terror']> = {};
    for (const cls of classes) {
      const tally = raw.terror[cls];
      if (isRecord(tally) && isInt(tally.row, 0, MAX_ROW) && isInt(tally.acts, 0, ALL_ACTS)) terror[cls] = { row: tally.row, acts: tally.acts };
    }
    if (Object.keys(terror).length) cain.terror = terror;
  }
  return cain;
}

/** `cls`'s mark on quest `id`, or null while it isn't done. */
export const questMark = (save: Save, cls: ClassName, id: QuestId): QuestMark | null => save.cain?.quests?.[cls]?.[id] ?? null;

/** Whether Cain is free: in the camp, his quests open. */
export const cainFreed = (save: Save) => !!save.cain;

// ——— Terror's tallies ———

/** What a run that doesn't count tallies of the tiers, by class, apart from the save's: this page's alone. */
const reportTallies = new Map<ClassName, TerrorTally>();

/**
 * `cls`'s tier run is lost (terror.ts tierLost: a death, or left unsaved): Three in a Row starts over, in the save's
 * tallies and the report's alike.
 */
export function lostTier(save: Save, cls: ClassName) {
  const tally = save.cain?.terror?.[cls];
  if (tally) tally.row = 0;
  const reported = reportTallies.get(cls);
  if (reported) reported.row = 0;
}

// ——— The engine ———

/** What the engine needs of the run: Game's. */
export interface QuestHost {
  readonly save: Save;
  cls(): ClassName;
  /** Whether the run counts now (cleanPage, and the run not `tainted`). */
  counts(): boolean;
  /** The build as it stands. */
  build(): BuildShape;
  /**
   * The skill tree (1-3) a damage source of hers deals from (damageLines.ts sourceTree: the meter's key, a skill's,
   * a summon's, a Paladin's aura's...), or null for one of no tree (gear's procs, the mercenary, a plain attack).
   * Without it no source has a tree, and One Tree can't be done.
   */
  treeOf?(source: string): number | null;
  /** The save, written urgently (meta.ts writeSave). */
  write(): void;
  /**
   * A quest just completed for good in a run that counts, its reward now owed (HOR-1637): D2's quest-complete sound,
   * one gold line and the Quest Log's button flashing.
   */
  completed?(id: QuestId): void;
}

/** The build as Six Evolutions reads it: the evolutions it counts as held (evolutionsHeld). */
export interface BuildShape {
  evolutions: number;
}

/**
 * The evolutions a build counts as held for Six Evolutions, by id: each evolution it holds, and each step one of them
 * evolved on from (HOR-5910), as Berserk still counts the Concentrate it was and Battle Command the Battle Orders. A
 * Barbarian otherwise held six only by learning Bash again after Berserk, and a dozen players read the quest as broken.
 * A step whose evolution `keeps` it stays on the bar, so it counts only while it's there. `kit` is the class's skills.
 */
export function evolutionsHeld(held: readonly string[], kit: Readonly<Record<string, { evolution?: { into: string; keeps?: true } }>>): Set<string> {
  const evolutions = new Set(Object.values(kit).flatMap((s) => (s.evolution ? [s.evolution.into] : [])));
  const from = new Map(Object.entries(kit).flatMap(([id, s]) => (s.evolution && !s.evolution.keeps ? [[s.evolution.into, id] as const] : [])));
  const counted = new Set<string>();
  for (const id of held) {
    for (let step: string | undefined = id; step && evolutions.has(step) && !counted.has(step); step = from.get(step)) counted.add(step);
  }
  return counted;
}

/** The tree that has dealt the most of the act boss's damage this fight, and its share of all he has taken. */
export interface TreeShare {
  tree: number;
  share: number;
}

/**
 * The One Tree quests' share (HOR-2543) from the damage the act boss has taken by source, `treeOf` each source's tree:
 * the tree that dealt the most, over everything her side dealt him. What no tree deals (gear's procs, the mercenary,
 * a plain attack, a shrine) counts against it, so the feat stays the build's: one tree's skills doing the killing.
 * Null before any tree has dealt him damage.
 */
export function treeShare(damage: ReadonlyMap<string, number>, treeOf: (source: string) => number | null): TreeShare | null {
  const byTree = [0, 0, 0];
  let total = 0;
  for (const [source, amount] of damage) {
    total += amount;
    const tree = treeOf(source);
    if (tree) byTree[tree - 1] += amount;
  }
  const most = Math.max(...byTree);
  return most > 0 ? { tree: byTree.indexOf(most) + 1, share: most / total } : null;
}

/** Whether a share makes One Tree: QUEST_NUMBERS.oneTree's or more. */
export const oneTreeHeld = (share: TreeShare | null) => !!share && share.share >= QUEST_NUMBERS.oneTree;

/** Act I's ten named monsters (N2). */
const ACT_I_NAMED = ['Corpsefire', 'Bishibosh', 'Bonebreaker', 'Blood Raven', 'Coldcrow', 'Rakanishu', 'Treehead WoodFist', 'Griswold', 'The Countess', 'The Smith'];
/** The High Council (M2). */
const COUNCIL = ['Toorc Icefist', 'Geleb Flamefinger', 'Ismail Vilehand', 'Bremm Sparkfist', 'Wyand Voidbringer', 'Maffer Dragonhand'];
/** The Chaos Sanctuary's seal bosses (M5). */
const SEALS = ['Infector of Souls', 'Lord De Seis', 'Grand Vizier of Chaos'];
/** The Ancients (H3). */
const ANCIENTS = ['Talic the Defender', 'Madawc the Guardian', 'Korlic the Protector'];
/** Pindleskin, slain before Nihlathak comes (H2). */
const PINDLESKIN = 'Pindleskin';

/**
 * The quests that slay a list of named monsters in one act, by id: the act (0-4) and the names. The Quest Log counts
 * what's left of one in the act being played (QuestRun.namedLeft, HOR-1637), as D2 counts the Den's.
 */
export const NAMED_QUESTS: Readonly<Partial<Record<QuestId, { act: number; names: readonly string[] }>>> = {
  N2: { act: 0, names: ACT_I_NAMED },
  M2: { act: 2, names: COUNCIL },
  M5: { act: 3, names: SEALS },
  H3: { act: 4, names: ANCIENTS },
};

/**
 * Every named monster a quest asks her to slay (NAMED_QUESTS's, and H2's Pindleskin): the automap gives them a mark of
 * their own (automap.ts enemyMark, HOR-8316). Treehead WoodFist and Rakanishu, whom the Search for Cain hangs on
 * (cainSearch.ts), are Act I's named among them.
 */
export const QUEST_NAMED: ReadonlySet<string> = new Set([...Object.values(NAMED_QUESTS).flatMap((q) => q?.names ?? []), PINDLESKIN]);

// ——— The Search for Cain's steps ———

/**
 * Where a tier's Search for Cain stands, as the Quest Log tells it (HOR-1637): the Tree of Inifuss and its Scroll, the
 * Scroll taken to Akara, the Cairn Stones and Tristram's portal, then Cain in his gibbet. A step is done in one run or
 * between runs, in the camp (design §1).
 */
export type SearchStep = 'tree' | 'akara' | 'stones' | 'cain';

/**
 * `cls`'s Search for Cain's step on a tier (Normal, Nightmare or Hell) before it's done, from the chain's state
 * (HOR-1634, cainSearch.ts): the Key to the Cairn Stones hers (her inventory or personal tab), the stones; in Tristram
 * on that tier (`inTristram`), Cain in his gibbet; the Scroll of Inifuss hers, Akara; neither, the Tree. The Scroll and
 * the Key are no difficulty's: either serves on every tier still open. Read by their misc.txt codes, as cainSearch.ts
 * imports this module.
 */
export function searchStep(save: Save, cls: ClassName, inTristram = false): SearchStep {
  const has = (code: string) => [save.inventoryByClass?.[cls], save.stashTabs?.[cls]].some((bag) => bag?.some((item) => item.type === 'quest' && item.base === code));
  if (has('bkd')) return inTristram ? 'cain' : 'stones';
  return has('bks') ? 'akara' : 'tree';
}

/** The quests a page's runs that don't count would have completed, in order: what the harness's records carry. */
const reported: QuestId[] = [];
export const questsReported = (): readonly QuestId[] => reported;

/**
 * One run's quests (world.quests): the run's events in, completions out. `done` is what this run has completed, in
 * order, whether it counts or not.
 */
export class QuestRun {
  readonly done: QuestId[] = [];
  /** The named monsters spawned (stage.ts boss): super uniques, Blood Raven and Izual among them. */
  private named = new WeakSet<Enemy>();
  /** This act's named, as each came and fell (world time). */
  private arrived = new Map<string, number>();
  private slain = new Map<string, number>();
  /** This act's boss, once he's come: when, the hits he has landed, and whether he has weakened or is ebbing out. */
  private boss: { at: number; hits: number; weakened: boolean; ebbing: boolean } | null = null;
  /** The damage he has taken since he came, by the meter's source (damageMeter.ts meterKey): the One Tree quests'. */
  private bossDamage = new Map<string, number>();
  /** The ones the doom took (bossEbbing): their deaths count for nothing. */
  private ebbed = new WeakSet<Enemy>();

  private readonly host: QuestHost;

  constructor(host: QuestHost) {
    this.host = host;
  }

  /** An act begins (stage.ts startAct): its tallies start anew; a trip to the farm and back keeps the act's. */
  actStarted(world: World, back = false) {
    if (world.farm || back) return;
    this.arrived.clear();
    this.slain.clear();
    this.boss = null;
    this.bossDamage.clear();
  }

  /** A named monster has come (stage.ts boss). */
  namedArrived(world: World, e: Enemy) {
    this.named.add(e);
    if (e.name && !this.arrived.has(e.name)) this.arrived.set(e.name, world.time);
    // A Council member holds his ground while The High Council waits on him (HOR-6663), as D2's hold Travincal and the
    // Durance till slain: a plain super unique backs off unfought after a minute (stage.ts staying), and M2 was lost.
    if (world.act === 2 && !world.farm && e.name && COUNCIL.includes(e.name) && this.waitsOn(world, 'M2')) e.questHeld = true;
  }

  /** Whether quest `id` can still be earned in this run: it counts on the tier, Cain is free, and it isn't done or marked. */
  private waitsOn(world: World, id: QuestId) {
    if (this.done.includes(id) || !countsOn(id, questRank(world.difficulty, world.terror?.tier))) return false;
    // As complete() gates it: a counted run before Cain is free earns no quest, so none waits.
    if (this.host.counts() && !cainFreed(this.host.save)) return false;
    return !questMark(this.host.save, this.host.cls(), id);
  }

  /** The act boss has come (stage.ts). */
  bossArrived(world: World) {
    this.boss = { at: world.time, hits: 0, weakened: false, ebbing: false };
    this.bossDamage.clear();
  }

  /**
   * The act boss took `amount` from her side (damageMeter.ts meterDealt, past his resistances, never the overkill),
   * credited to the meter's line `source`: the One Tree quests' tally, from his coming.
   */
  bossDealt(source: string, amount: number) {
    if (this.boss) this.bossDamage.set(source, (this.bossDamage.get(source) ?? 0) + amount);
  }

  /**
   * One Tree's share in the act being played (HOR-2543): the tree dealing most of the act boss's damage and its share,
   * from his coming, and as he fell once he has; null before any tree has dealt him damage. The Quest Log shows it.
   */
  oneTreeShare(): TreeShare | null {
    return this.boss ? treeShare(this.bossDamage, (source) => this.host.treeOf?.(source) ?? null) : null;
  }

  /**
   * One Tree quest `id`'s share for the Quest Log (HOR-2543): N6's in Act III, H4's in Act V on a tier it counts on,
   * once their boss has come, and as he fell; null anywhere else.
   */
  oneTreeShareFor(world: World, id: QuestId): TreeShare | null {
    const act = id === 'N6' ? 2 : id === 'H4' ? 4 : -1;
    if (world.farm || world.act !== act || !countsOn(id, questRank(world.difficulty, world.terror?.tier))) return null;
    return this.oneTreeShare();
  }

  /** "<boss> weakens" (stage.ts doomBoss): full strength is past. */
  bossWeakened() {
    if (this.boss) this.boss.weakened = true;
  }

  /**
   * The doom's last ebb is about to take him (stage.ts doomBoss): a death by doom, which never counts; `e` the one it
   * takes, the Cow tier's King among them (HOR-2152).
   */
  bossEbbing(e?: Enemy) {
    if (e) this.ebbed.add(e);
    if (this.boss) this.boss.ebbing = true;
  }

  /**
   * How many of named quest `id`'s monsters (NAMED_QUESTS) are left to slay in the act being played, or null outside
   * that act (another act, the farm): the Quest Log's "Named monsters left" (HOR-1637).
   */
  namedLeft(world: World, id: QuestId): number | null {
    const quest = NAMED_QUESTS[id];
    if (!quest || world.farm || world.act !== quest.act) return null;
    return quest.names.filter((name) => !this.slain.has(name)).length;
  }

  /** A blow or missile of his has landed on the hero (deathCause.ts noteHit, notePoisoned). */
  bossHit() {
    if (this.boss) this.boss.hits++;
  }

  /**
   * A monster has died (combat.ts kill), `loot` false for the act's end wave (fallAtActEnd), which never counts. Her
   * allies' kills count, as D2 gives a summon's kill to its master; a named one that backs off never comes here.
   */
  slainMonster(world: World, e: Enemy, loot: boolean) {
    if (!loot) return;
    if (e === world.cowKing && !this.ebbed.has(e)) {
      this.complete(world, 'N3');
      // The Cow tier in The Siege's Moo Moo Farm (HOR-9030): its King's fall clears it, as a tier's clear does in the
      // Pit (tierCleared); the Siege sends no tier clear (win.ts winAtFall), and its red portal is the Cow tier's only way
      // since HOR-8155, so T1 was earned nowhere.
      if (world.siege && world.terror?.cow) this.complete(world, 'T1');
    }
    if (e.rank === 'actBoss') return this.bossSlain(world);
    if (!this.named.has(e) || !e.name) return;
    this.slain.set(e.name, world.time);
    const all = (names: readonly string[]) => names.every((name) => this.slain.has(name));
    if (world.farm) return;
    if (world.act === 0 && all(ACT_I_NAMED)) this.complete(world, 'N2');
    if (world.act === 2 && all(COUNCIL)) this.complete(world, 'M2');
    if (world.act === 4 && e.name === PINDLESKIN && !this.arrived.has('Nihlathak')) this.complete(world, 'H2');
    if (world.act === 4 && all(ANCIENTS)) {
      const awoke = Math.min(...ANCIENTS.map((name) => this.arrived.get(name) ?? Infinity));
      if (ANCIENTS.every((name) => this.slain.get(name)! - awoke <= QUEST_NUMBERS.ancients)) this.complete(world, 'H3');
    }
  }

  /** The act boss has fallen, by her hand or her allies': never by his doom. */
  private bossSlain(world: World) {
    const boss = this.boss;
    // A Pandemonium level's uber and Uber Tristram's Prime Evils stand in an act's boss's place, never as him: none of
    // that act's boss quests is theirs (Lilith never weakens, so she'd be Act I's "before she weakens").
    if (!boss || boss.ebbing || world.farm || world.terror?.uber || world.terror?.finale) return;
    const within = (seconds: number) => world.time - boss.at <= seconds;
    const untouched = boss.hits === 0;
    const build = this.host.build();
    switch (world.act) {
      case 0:
        if (!boss.weakened) this.complete(world, 'N4');
        break;
      case 1:
        if (untouched) this.complete(world, 'N5');
        if (within(QUEST_NUMBERS.duriel)) this.complete(world, 'M3');
        break;
      case 2:
        if (oneTreeHeld(this.oneTreeShare())) this.complete(world, 'N6');
        if (untouched) this.complete(world, 'M4');
        break;
      case 3:
        if (!boss.weakened && SEALS.every((name) => this.slain.has(name))) this.complete(world, 'M5');
        if (untouched) this.complete(world, 'H5');
        break;
      case 4:
        if (oneTreeHeld(this.oneTreeShare())) this.complete(world, 'H4');
        if (within(QUEST_NUMBERS.baal)) this.complete(world, 'H6');
        break;
    }
    if (build.evolutions >= QUEST_NUMBERS.evolutions) this.complete(world, 'M6');
  }

  /** A Terror tier is cleared (Game.bossFell, as win.ts winAtFall writes it). */
  tierCleared(world: World) {
    const run = world.terror;
    if (!run) return;
    const tally = this.tally();
    // A replay (HOR-1333) is no part of the climb: it neither counts toward Three in a Row, Terror 10 and Terror 15 nor
    // breaks the row (terror.ts tierLost). Every Act and No Potions are no climb's, and count.
    const climb = !run.replay;
    if (climb) tally.row = Math.min(MAX_ROW, tally.row + 1);
    // The Cow tier's farm is no act, nor a Pandemonium level (HOR-6176) nor Uber Tristram (HOR-6185).
    if (!run.cow && !run.uber && !run.finale) tally.acts |= 1 << world.act;
    if (run.cow) this.complete(world, 'T1');
    if (tally.acts === ALL_ACTS) this.complete(world, 'T2');
    if (climb && run.tier >= QUEST_NUMBERS.terror10) this.complete(world, 'T3');
    if (climb && tally.row >= QUEST_NUMBERS.row) this.complete(world, 'T4');
    if (run.affixes.includes('nobelt')) this.complete(world, 'T5');
    if (climb && run.tier >= QUEST_NUMBERS.terror20) this.complete(world, 'T6');
    if (this.host.counts() && this.host.save.cain) this.host.write();
  }

  /**
   * Cain steps out of his gibbet in Tristram (part 2, HOR-1634, calls it): the Search for Cain, on the run's tier and
   * every easier one. The first rescue frees him for every hero.
   */
  cainFreed(world: World) {
    const { save } = this.host;
    if (this.host.counts() && !save.cain) save.cain = { freed: this.host.cls() };
    for (const id of SEARCH_FOR_CAIN) this.complete(world, id);
  }

  /** The class's Terror tallies: the save's in a run that counts once Cain is free, else this page's. */
  private tally(): TerrorTally {
    const { save } = this.host;
    const cls = this.host.cls();
    if (this.host.counts()) {
      // Before Cain is free the tiers' quests aren't open: nothing tallies toward them.
      if (!save.cain) return { row: 0, acts: 0 };
      const terror = (save.cain.terror ??= {});
      return (terror[cls] ??= { row: 0, acts: 0 });
    }
    let tally = reportTallies.get(cls);
    if (!tally) reportTallies.set(cls, (tally = { ...(save.cain?.terror?.[cls] ?? { row: 0, acts: 0 }) }));
    return tally;
  }

  /**
   * Quest `id`'s condition has held: on its tier or harder, once a run. In a run that counts and is open (Cain free, or
   * the Search for Cain), the class's mark is written `o` (owed) and the save written at once; one already marked keeps
   * its mark. In one that doesn't, it's only reported.
   */
  private complete(world: World, id: QuestId) {
    if (this.done.includes(id) || !countsOn(id, questRank(world.difficulty, world.terror?.tier))) return;
    const { save } = this.host;
    if (!this.host.counts()) {
      this.done.push(id);
      reported.push(id);
      return;
    }
    if (!save.cain) return;
    this.done.push(id);
    const cls = this.host.cls();
    const quests = (save.cain.quests ??= {});
    const marks = (quests[cls] ??= {});
    if (marks[id]) return;
    marks[id] = 'o';
    this.host.write();
    this.host.completed?.(id);
  }
}

// ——— The Shattered Light (HOR-3194, shards.ts) ———

/**
 * The Shattered Light, the Quest Log's own quest on its fifth tab (questLog.ts), dark until the first shard: ten
 * Worldstone Shards found by exploring, then Baal in the Worldstone Chamber, then Tyrael's wings. Not one of Cain's: no
 * tier, no reward item, nothing that counts for the leaderboard.
 */
export const SHATTERED_LIGHT = {
  name: 'The Shattered Light',
  /** Its icon, the D2 quest nearest it: Eve of Destruction's, the Worldstone Keep's. */
  icon: 'a5q6',
  /** The Quest Log's line while shards are still to find, and once all ten are. */
  seeking: 'A shard of light found. Others lie scattered across the world, off the beaten path.',
  gathered: 'Bring the Shattered Light to the Worldstone Chamber, and defeat the Lord of Destruction there.',
  /** What it gave, once Tyrael has spoken. */
  reward: "Tyrael's Wings",
} as const;

/**
 * The save's record of it (Save.light): the shards found (1-10), Tyrael's wings granted (the whole save's, for every
 * hero), and which heroes wear them, by class (each hero's own toggle, character.ts). Unset before the first shard.
 */
export interface LightRecord {
  shards: number;
  wings?: true;
  worn?: Partial<Record<ClassName, true>>;
}

/**
 * The record from a save, a stored one or a code's, strictly: whole shards 1-10, the wings `true` or unset, the worn
 * heroes known classes each `true`; anything else in it dropped. A record with no shard is none. The wings with fewer
 * than ten shards read as they are, and the rule checks mark such a save edited (saveCheck.ts lightProblem).
 */
export function readLight(raw: unknown, classes: readonly ClassName[]): LightRecord | undefined {
  if (!isRecord(raw) || !isInt(raw.shards, 1, 10)) return undefined;
  const light: LightRecord = { shards: raw.shards };
  if (raw.wings === true) light.wings = true;
  if (light.wings && isRecord(raw.worn)) {
    const worn: Partial<Record<ClassName, true>> = {};
    for (const cls of classes) if (Object.hasOwn(raw.worn, cls) && raw.worn[cls] === true) worn[cls] = true;
    if (Object.keys(worn).length) light.worn = worn;
  }
  return light;
}

/** The shards the save has found (0-10). */
export const shardsFound = (save: Save) => save.light?.shards ?? 0;

/** Whether Tyrael's wings are the save's (every hero's to wear). */
export const wingsGranted = (save: Save) => !!save.light?.wings;

/** Whether `cls`'s hero wears them. */
export const wingsWorn = (save: Save, cls: ClassName) => wingsGranted(save) && !!save.light?.worn?.[cls];

/** One more shard found: the count after it, at most ten. */
export function takeShard(save: Save): number {
  const shards = Math.min(10, shardsFound(save) + 1);
  save.light = { ...save.light, shards };
  return shards;
}

/** Tyrael has spoken: the wings are the save's, and `cls`'s hero wears them at once. False with fewer than ten, or given. */
export function grantWings(save: Save, cls: ClassName): boolean {
  const light = save.light;
  if (!light || light.shards < 10 || light.wings) return false;
  light.wings = true;
  light.worn = { ...light.worn, [cls]: true };
  return true;
}

// ——— The Stolen Presents (HOR-9089, the Christmas event: christmas.ts) ———

/** The presents Krampus stole from the Rogues (krampus.ts): one comes back each time he's felled. */
export const PRESENTS_WANTED = 12;

/**
 * The Stolen Presents, the Christmas event's quest (HOR-9089, christmas.ts), on the Quest Log's fifth tab beside the
 * Shattered Light (questLog.ts), dark until the first present: twelve taken back from Krampus (krampus.ts), brought to
 * the camp's tree (christmasTree.ts), for Krampus's Horns (items.ts KRAMPUS_HORNS). Not one of Cain's: no tier.
 */
export const STOLEN_PRESENTS = {
  name: 'The Stolen Presents',
  /** Its icon, the D2 quest nearest it: Sisters' Burial Grounds', the Rogues' own. */
  icon: 'a1q2',
  /** The Quest Log's line while presents are still to take back, once all twelve are, and once brought. */
  seeking: "Krampus has stolen the Rogues' presents. Fell him in your runs to take them back.",
  gathered: 'Bring the presents to the Christmas tree in the Rogue Encampment.',
  /** What it gives. */
  reward: "Krampus's Horns",
  /** Twelve more for Krampus's Mask (HOR-9177): the log's line while they're taken back, once all twelve are, and its reward. */
  seekingMask: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Mask.",
  gatheredMask: "Bring the twelve more presents to the Christmas tree for Krampus's Mask.",
  rewardMask: "Krampus's Mask",
  /** Twelve more past the Mask's for Krampus's Lash (HOR-9184): the log's lines and its reward, as the Mask's. */
  seekingLash: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Lash.",
  gatheredLash: "Bring the twelve more presents to the Christmas tree for Krampus's Lash.",
  rewardLash: "Krampus's Lash",
  /** Twelve more past the Lash's for Krampus's Hide (HOR-9188): the log's lines and its reward, as the Lash's. */
  seekingHide: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Hide.",
  gatheredHide: "Bring the twelve more presents to the Christmas tree for Krampus's Hide.",
  rewardHide: "Krampus's Hide",
} as const;

/**
 * The save's record of the Stolen Presents (Save.christmas): the presents taken back from Krampus (1-12), and `given`
 * once the twelve are brought to the tree and Krampus's Horns handed over (once a save, to the hero who brought them).
 * Then twelve more (HOR-9177, the owner, 6 Dec): `mask`, the presents taken back past the first twelve (1-12), and
 * `maskGiven` once those are brought for Krampus's Mask. Then twelve more again (HOR-9184): `lash`, past the Mask's
 * twelve (1-12), and `lashGiven` once those are brought for Krampus's Lash. Then twelve more past those (HOR-9188):
 * `hide` (1-12), and `hideGiven` once they're brought for Krampus's Hide. Each round apart from the one before, so a
 * build before reads the rounds it knows as they were. Unset before the first. The presents only grow: a run may raise
 * them, never lower them, and `given`, `maskGiven`, `lashGiven` and `hideGiven` are the camp's save action's alone
 * (online/runPatch.ts).
 */
/** The wishes a letter to Diablo may ask (HOR-9204, christmasLetter.ts), in the letter's order. */
export const WISHES = ['essences', 'soj', 'skiller', 'keys', 'craft', 'temper'] as const;
export type Wish = (typeof WISHES)[number];

/** The save's record of the letter: its wish, else none. */
export function readLetter(raw: unknown): Wish | undefined {
  return (WISHES as readonly unknown[]).includes(raw) ? (raw as Wish) : undefined;
}

export interface ChristmasRecord {
  presents: number;
  given?: true;
  mask?: number;
  maskGiven?: true;
  lash?: number;
  lashGiven?: true;
  hide?: number;
  hideGiven?: true;
  /**
   * The letter to Diablo (HOR-9204, christmasLetter.ts): the wish it asked, once all 48 presents are back (`hideGiven`).
   * Once a save, the camp's save action's alone, never removed (online/runPatch.ts).
   */
  letter?: Wish;
}

/**
 * The record from a save, a stored one or a code's, strictly: whole presents 1-12, `given` true with all twelve or unset;
 * `mask` whole 1-12 only past the first twelve, `maskGiven` true with all twelve of them or unset; `lash` whole 1-12
 * only past the Mask's twelve, `lashGiven` true with all twelve of them or unset; `hide` whole 1-12 only past the Lash's
 * twelve, `hideGiven` true with all twelve of them or unset; `letter` one of the wishes, only with `hideGiven`.
 */
export function readChristmas(raw: unknown): ChristmasRecord | undefined {
  if (!isRecord(raw) || !isInt(raw.presents, 1, PRESENTS_WANTED)) return undefined;
  const christmas: ChristmasRecord = { presents: raw.presents };
  if (raw.given === true && raw.presents === PRESENTS_WANTED) christmas.given = true;
  if (raw.presents === PRESENTS_WANTED && isInt(raw.mask, 1, PRESENTS_WANTED)) {
    christmas.mask = raw.mask;
    if (raw.maskGiven === true && raw.mask === PRESENTS_WANTED) christmas.maskGiven = true;
    if (raw.mask === PRESENTS_WANTED && isInt(raw.lash, 1, PRESENTS_WANTED)) {
      christmas.lash = raw.lash;
      if (raw.lashGiven === true && raw.lash === PRESENTS_WANTED) christmas.lashGiven = true;
      if (raw.lash === PRESENTS_WANTED && isInt(raw.hide, 1, PRESENTS_WANTED)) {
        christmas.hide = raw.hide;
        if (raw.hideGiven === true && raw.hide === PRESENTS_WANTED) christmas.hideGiven = true;
        const letter = christmas.hideGiven ? readLetter(raw.letter) : undefined;
        if (letter) christmas.letter = letter;
      }
    }
  }
  return christmas;
}

/** The presents the save has taken back for Krampus's Horns (0-12). */
export const presentsFound = (save: Save) => save.christmas?.presents ?? 0;

/** The presents taken back past the first twelve, for Krampus's Mask (0-12, HOR-9177). */
export const maskPresents = (save: Save) => save.christmas?.mask ?? 0;

/** The presents taken back past the Mask's twelve, for Krampus's Lash (0-12, HOR-9184). */
export const lashPresents = (save: Save) => save.christmas?.lash ?? 0;

/** The presents taken back past the Lash's twelve, for Krampus's Hide (0-12, HOR-9188). */
export const hidePresents = (save: Save) => save.christmas?.hide ?? 0;

/** Every present the save has taken back (0-48): the first twelve, then the Mask's, the Lash's and the Hide's. */
export const presentsTotal = (save: Save) => presentsFound(save) + maskPresents(save) + lashPresents(save) + hidePresents(save);

/**
 * One more present taken back from Krampus: towards the Horns' twelve, then the Mask's (HOR-9177), then the Lash's
 * (HOR-9184), then the Hide's (HOR-9188). The round it went to and that round's count after it; null once all four are
 * back, when nothing changes.
 */
export function takePresent(save: Save): { round: 'horns' | 'mask' | 'lash' | 'hide'; found: number } | null {
  const first = presentsFound(save);
  if (first < PRESENTS_WANTED) {
    save.christmas = { ...save.christmas, presents: first + 1 };
    return { round: 'horns', found: first + 1 };
  }
  const more = maskPresents(save);
  if (more < PRESENTS_WANTED) {
    save.christmas = { ...save.christmas!, mask: more + 1 };
    return { round: 'mask', found: more + 1 };
  }
  const lash = lashPresents(save);
  if (lash < PRESENTS_WANTED) {
    save.christmas = { ...save.christmas!, lash: lash + 1 };
    return { round: 'lash', found: lash + 1 };
  }
  const hide = hidePresents(save);
  if (hide >= PRESENTS_WANTED) return null;
  save.christmas = { ...save.christmas!, hide: hide + 1 };
  return { round: 'hide', found: hide + 1 };
}

/** Whether the tree has given Krampus's Horns: the quest done. */
export const hornsGiven = (save: Save) => !!save.christmas?.given;

/** Whether the tree owes them: all twelve presents taken back, the Horns not given yet. */
export const hornsOwed = (save: Save) => presentsFound(save) >= PRESENTS_WANTED && !hornsGiven(save);

/** Whether the tree has given Krampus's Mask (HOR-9177). */
export const maskGiven = (save: Save) => !!save.christmas?.maskGiven;

/** Whether the tree owes it: twelve more presents taken back, the Mask not given yet. */
export const maskOwed = (save: Save) => maskPresents(save) >= PRESENTS_WANTED && !maskGiven(save);

/** Whether the tree has given Krampus's Lash (HOR-9184). */
export const lashGiven = (save: Save) => !!save.christmas?.lashGiven;

/** Whether the tree owes them: twelve more past the Mask's taken back, the Lash not given yet. */
export const lashOwed = (save: Save) => lashPresents(save) >= PRESENTS_WANTED && !lashGiven(save);

/** Whether the tree has given Krampus's Hide (HOR-9188). */
export const hideGiven = (save: Save) => !!save.christmas?.hideGiven;

/** Whether the tree owes it: twelve more past the Lash's taken back, the Hide not given yet. */
export const hideOwed = (save: Save) => hidePresents(save) >= PRESENTS_WANTED && !hideGiven(save);

/** Whether the save may write its letter to Diablo (HOR-9204): the Hide given, no letter yet. The event's dates are the caller's. */
export const letterOpen = (save: Save) => hideGiven(save) && !save.christmas?.letter;

/** `cls`'s hero puts them on or takes them off; nothing before they're granted. */
export function wearWings(save: Save, cls: ClassName, on: boolean) {
  const light = save.light;
  if (!light?.wings) return;
  const { [cls]: _, ...rest } = light.worn ?? {};
  const worn: Partial<Record<ClassName, true>> = on ? { ...rest, [cls]: true } : rest;
  if (Object.keys(worn).length) light.worn = worn;
  else delete light.worn;
}
