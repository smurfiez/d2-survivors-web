// D2's Quest Log for Cain's quests (HOR-1637, Cain part 6; docs/design/2026-10-21-cain-challenges.md §12): what its
// panel shows a hero, from the save's record (quests.ts CainRecord) and the run being played. Pure, for the tests;
// questLogPanel.ts draws it on D2's art.
//
// - Its tabs I-IV are the tiers, Normal, Nightmare, Hell and Terror, each with its six quests in D2's 3×2 grid; tab V
//   stays dark. Before Cain is free the log holds only the Search for Cain: one quest on each of tabs I-III.
// - Each quest wears the icon of the D2 quest nearest it (QUEST_ICONS), in D2's frames: not begun, under way, done,
//   and lit while its reward is owed. One whose reward was just handed over plays D2's completing once.
// - Under the grid, for the quest picked: its name, its condition, its state in D2's words ("Quest completed.", "Return
//   to Deckard Cain for your reward." or its progress) and its reward, whose gift reads in blue once used.
// - Tab V, dark until the save's first Worldstone Shard, holds the Shattered Light (HOR-3194, quests.ts SHATTERED_LIGHT):
//   the shards found, then what's left to do once all ten are, then done.
import { CLASS_TREES } from './classes/trees.ts';
import type { ClassName } from './classes/kit.ts';
import type { HoverLine } from './cardLayout.ts';
import { LIFE_SCALE } from './life.ts';
import type { Save } from './meta.ts';
import { QUEST_ITEMS } from './questItems.ts';
import { affixOf } from './terrorAffixes.ts';
import {
  NAMED_QUESTS,
  QUEST_GIFTS,
  QUEST_IDS,
  QUEST_NUMBERS,
  questDef,
  searchStep,
  hornsGiven,
  maskGiven,
  maskPresents,
  lashGiven,
  lashPresents,
  hideGiven,
  hidePresents,
  PRESENTS_WANTED,
  presentsFound,
  SHATTERED_LIGHT,
  shardsFound,
  STOLEN_PRESENTS,
  TOME_ATTRIBUTES,
  wingsGranted,
  type CainRecord,
  type QuestId,
  type QuestMark,
  type QuestTier,
  type SearchStep,
  type TreeShare,
} from './quests.ts';
import type { TextColor } from './ui.ts';

/** The log's tabs, I-IV: the tiers, each named in its hover. D2's fifth tab (Act V) has no tier and stays dark. */
export const QUEST_TABS: readonly { tier: QuestTier; name: string }[] = [
  { tier: 'normal', name: 'Normal' },
  { tier: 'nightmare', name: 'Nightmare' },
  { tier: 'hell', name: 'Hell' },
  { tier: 'terror', name: 'Terror' },
];

/**
 * Each quest's icon, the D2 quest nearest it (town.json questLog icons, a<act>q<n>): the Search for Cain's own; Act I
 * by Name the Den of Evil's, D2's count of a lair's monsters; the cows the Arcane Sanctuary's, the level behind a
 * portal; Andariel, Duriel, Mephisto, Diablo, the Council, the Ancients and Baal their D2 quests'; the build quests
 * Radament's Lair's, D2's Book of Skill, and Six Evolutions the Horadric Staff's, the cube that transmutes; Pindleskin
 * the Betrayal of Harrogath's, Nihlathak's; Every Act Khalim's Will's, gathered from across an act; Three in a Row the
 * Forgotten Tower's, its levels one after another; No Potions the Golden Bird's, whose reward is the Potion of Life;
 * Terror 10 the Siege on Harrogath's, Terror 15 Hell's Forge's.
 */
export const QUEST_ICONS: Readonly<Record<QuestId, string>> = {
  N1: 'a1q4',
  N2: 'a1q1',
  N3: 'a2q4',
  N4: 'a1q6',
  N5: 'a2q6',
  N6: 'a2q1',
  M1: 'a1q4',
  M2: 'a3q5',
  M3: 'a2q6',
  M4: 'a3q6',
  M5: 'a4q2',
  M6: 'a2q2',
  H1: 'a1q4',
  H2: 'a5q4',
  H3: 'a5q5',
  H4: 'a2q1',
  H5: 'a4q2',
  H6: 'a5q6',
  T1: 'a2q4',
  T2: 'a3q2',
  T3: 'a5q1',
  T4: 'a1q5',
  T5: 'a3q4',
  T6: 'a4q3',
};

/**
 * An icon's state, as D2 draws it: not begun, under way, done with its reward owed (lit, the first of its completing
 * frames), and done.
 */
export type QuestIconState = 'new' | 'underway' | 'owed' | 'done';

/** Each state's frame in D2's icon sheets (27 frames: 0-23 its completing, lit through fire; 24 done, 25 under way, 26 not begun). */
export const ICON_FRAMES: Readonly<Record<QuestIconState, number>> = { owed: 0, done: 24, underway: 25, new: 26 };

/** The completing's frames, played once for a reward just handed over (0 to 24). */
export const COMPLETING_FRAMES = 24;

/** D2's lines: a quest done, and its reward owed (`qstsComplete`; ours as D2's `qstsa1q15` reads). */
export const QUEST_COMPLETED = 'Quest completed.';
export const RETURN_TO_CAIN = 'Return to Deckard Cain for your reward.';
/** Akara's ring for the Search for Cain (D2's `qstsa1q46b`). */
export const TALK_TO_AKARA = 'Talk to Akara for a reward.';

/**
 * The Search for Cain's steps, D2's lines where they hold here (qstsa1q42, qstsa1q44) and ours in D2's words where our
 * run differs; then D2's qstsa1q45 once he's free.
 */
export const SEARCH_LINES: Readonly<Record<SearchStep, string>> = {
  tree: 'Slay Treehead WoodFist at the Tree of Inifuss, and recover the Scroll.',
  akara: 'Take the Scroll of Inifuss to Akara.',
  stones: 'Touch the Cairn Stones where Rakanishu falls, and enter the portal to Tristram.',
  cain: 'Find and rescue Deckard Cain.',
};
export const CAIN_RESCUED = 'Cain has been rescued and is now at the Rogue Encampment.';

/** Each quest's condition, in a line or two (quests.ts QuestRun has them; the numbers are QUEST_NUMBERS'). */
export function questCondition(id: QuestId): string {
  const n = QUEST_NUMBERS;
  // One Tree's share as a whole percent (HOR-2543).
  const share = Math.round(n.oneTree * 100);
  switch (id) {
    case 'N1':
    case 'M1':
    case 'H1':
      return SEARCH_LINES.cain;
    case 'N2':
      return "Slay all ten of Act I's named monsters in one Act I.";
    case 'N3':
      return 'Slay the Cow King in the Moo Moo Farm.';
    case 'N4':
      return 'Slay Andariel before she weakens.';
    case 'N5':
      return 'Slay Duriel with none of his blows landing.';
    case 'N6':
      return `Slay Mephisto with skills of one tree dealing at least ${share}% of the damage he takes.`;
    case 'M2':
      return 'Slay all six of the High Council in one Act III.';
    case 'M3':
      return `Slay Duriel within ${n.duriel} seconds of his coming.`;
    case 'M4':
      return 'Slay Mephisto with none of his blows or missiles landing.';
    case 'M5':
      return 'Slay the three seal bosses, then Diablo before he weakens.';
    case 'M6':
      // From any trees (HOR-3413): a chain of evolutions holds side by side only so far, and four players who kept to
      // one tree read the line as six of it.
      return `Hold ${n.evolutions} evolved skills, from any of your trees, as an act boss falls.`;
    case 'H2':
      return 'Slay Pindleskin before Nihlathak comes.';
    case 'H3':
      return `Slay Talic, Madawc and Korlic within ${n.ancients} seconds of their awakening.`;
    case 'H4':
      return `Slay Baal with skills of one tree dealing at least ${share}% of the damage he takes.`;
    case 'H5':
      return 'Slay Diablo with none of his blows, missiles or novas landing.';
    case 'H6':
      return `Slay Baal within ${n.baal} seconds of his coming.`;
    case 'T1':
      return "Clear the Cow tier, behind one of The Siege's red portals.";
    case 'T2':
      return 'Clear a tier in each of the five acts.';
    case 'T3':
      return `Clear tier ${n.terror10} or higher.`;
    case 'T4':
      return `Clear ${n.row} tiers in a row without losing one.`;
    case 'T5':
      // The tier's affix, not an empty belt (HOR-3349: players took the belt off at Terror 1, where it never rolls).
      return `Clear a tier with No Potions in the Belt among its affixes (from tier ${affixOf('nobelt')!.from}).`;
    case 'T6':
      return `Clear tier ${n.terror20} or higher.`;
  }
}

const ACT_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
const ATTRIBUTE_NAMES: Record<(typeof TOME_ATTRIBUTES)[keyof typeof TOME_ATTRIBUTES], string> = { strength: 'Strength', dexterity: 'Dexterity', vitality: 'Vitality', energy: 'Energy' };

/** A line of the log's, in one of D2's colours. */
export interface QuestLogLine {
  text: string;
  color: TextColor;
}

/** The Shattered Light's id in the log (HOR-3194): not one of Cain's. */
export const LIGHT_QUEST = 'light';
/** The Stolen Presents' id in the log (HOR-9089): not one of Cain's either. */
export const PRESENTS_QUEST = 'presents';

/** One quest as the log shows it. */
export interface QuestEntryView {
  id: QuestId | typeof LIGHT_QUEST | typeof PRESENTS_QUEST;
  /** Its icon's sheet (QUEST_ICONS) and the state its frame shows. */
  icon: string;
  state: QuestIconState;
  /** Its reward was just handed over: its icon plays D2's completing once, as the log opens. */
  fresh: boolean;
  name: string;
  condition: string;
  /** "Quest completed.", the reward owed, or its progress; null with nothing to say. */
  status: string | null;
  /** Its reward's line ("Reward: Lam Esen's Tome" in gold), or once used its gift in blue ("+5 to Strength"). */
  reward: QuestLogLine;
  /** The reward's item box on hover: the item and its one line. Empty once used. */
  box: HoverLine[];
}

export interface QuestTabView {
  name: string;
  /** Dark, and not to be opened: Terror's before Cain is free. */
  open: boolean;
  /** Its quests in the grid's order, left to right and down. */
  quests: QuestEntryView[];
}

export interface QuestLogView {
  tabs: QuestTabView[];
  /** The tab it opens on, and the quest picked on it. */
  tab: number;
  quest: number;
}

/** What the run being played knows of a quest's progress (quests.ts QuestRun), or null outside a run. */
export interface QuestLogRun {
  namedLeft(id: QuestId): number | null;
  /** The tier the hero is in Tristram on (HOR-1634), if she's there: that tier's Search for Cain is at Cain himself. */
  tristram?: QuestTier | null;
  /**
   * One Tree quest `id`'s share in its boss fight (quests.ts QuestRun.oneTreeShareFor, HOR-2543): live from his
   * coming, then as he fell; null outside it.
   */
  oneTree?(id: QuestId): TreeShare | null;
  /**
   * The evolutions Six Evolutions counts as held by the build played now (quests.ts evolutionsHeld, HOR-5910): its
   * Quest Log line says how many of QUEST_NUMBERS.evolutions, where players with four read the quest as broken.
   */
  evolutions?(): number;
}

/** What `cls`'s quest `id` is at: its mark, as the record has it. */
const markOf = (cain: CainRecord | undefined, cls: ClassName, id: QuestId): QuestMark | null => cain?.quests?.[cls]?.[id] ?? null;

/**
 * The One Tree quests' progress in their boss fight (HOR-2543): the tree dealing the most of his damage and its share,
 * "Cold Skills: 82% of the damage", the Paladin's auras by their trees as his Combat Skills by theirs.
 */
function oneTreeProgress(cls: ClassName, share: TreeShare): string {
  const name = CLASS_TREES[cls].trees[share.tree - 1]?.name ?? 'Skills';
  // Floored, so it never reads 75% short of the 75% it needs.
  return `${name}: ${Math.floor(share.share * 100)}% of the damage`;
}

/**
 * Its progress while under way, and whether it has begun: the named left in the act played, Terror's tallies, One
 * Tree's build, Six Evolutions' evolutions held.
 */
function progressOf(save: Save, cls: ClassName, id: QuestId, run: QuestLogRun | null): { text: string; begun: boolean } | null {
  if (id === 'N6' || id === 'H4') {
    const share = run?.oneTree?.(id) ?? null;
    return share ? { text: oneTreeProgress(cls, share), begun: true } : null;
  }
  if (id === 'M6') {
    const held = run?.evolutions?.();
    return held === undefined ? null : { text: `Evolutions held: ${held} of ${QUEST_NUMBERS.evolutions}`, begun: held > 0 };
  }
  const named = NAMED_QUESTS[id];
  if (named) {
    const left = run?.namedLeft(id) ?? null;
    return left === null ? null : { text: `Named monsters left: ${left}`, begun: left < named.names.length };
  }
  const tally = save.cain?.terror?.[cls];
  if (id === 'T2' && tally?.acts) {
    const acts = ACT_NUMERALS.filter((_, act) => tally.acts & (1 << act));
    return { text: `Acts: ${acts.join(', ')}`, begun: true };
  }
  if (id === 'T4' && tally?.row) return { text: `Tiers in a row: ${tally.row}`, begun: true };
  return null;
}

/** What a used reward gave, in blue, by its mark: the Book's tree, the Tome's attribute, the Potion's life... */
function giftLine(cls: ClassName, id: QuestId, mark: QuestMark): string | null {
  const reward = questDef(id).reward;
  if (mark === 'o' || mark === 'g' || reward === 'ring') return null;
  switch (reward) {
    case 'potion':
      return `+${QUEST_GIFTS.potion * LIFE_SCALE} to Life`;
    case 'scroll':
      return `All Resistances +${QUEST_GIFTS.scroll}`;
    case 'horadric':
      return `+${QUEST_GIFTS.horadric} to All Skills`;
    case 'book': {
      const tree = CLASS_TREES[cls].trees[Number(mark) - 1];
      return tree ? `+${QUEST_GIFTS.book} to ${tree.name}` : null;
    }
    case 'tome': {
      const attribute = TOME_ATTRIBUTES[mark as keyof typeof TOME_ATTRIBUTES];
      return attribute ? `+${QUEST_GIFTS.tome} to ${ATTRIBUTE_NAMES[attribute]}` : null;
    }
    case 'malus':
      return 'Charsi imbued an item';
    case 'token':
      return 'Your Books and Tomes can be read again';
  }
}

/** A quest's reward line and its item's box: the item and its one line (questItems.ts), Akara's ring its kind. */
function rewardOf(cls: ClassName, id: QuestId, mark: QuestMark | null): { reward: QuestLogLine; box: HoverLine[] } {
  const def = questDef(id);
  const gift = mark && giftLine(cls, id, mark);
  if (gift) return { reward: { text: gift, color: 'blue' }, box: [] };
  if (def.reward === 'ring') {
    const rare = def.tier !== 'normal';
    return { reward: { text: "Reward: Akara's Ring", color: 'gold' }, box: [{ text: rare ? 'Rare Ring' : 'Magic Ring', color: rare ? 'yellow' : 'blue' }] };
  }
  const item = QUEST_ITEMS[def.reward];
  return { reward: { text: `Reward: ${item.name}`, color: 'gold' }, box: [{ text: item.name, color: 'gold' }, { text: item.lines[0], color: 'white' }] };
}

/** One quest of `cls`'s as the log shows it. */
export function questEntry(save: Save, cls: ClassName, id: QuestId, run: QuestLogRun | null = null, fresh = false): QuestEntryView {
  const def = questDef(id);
  const mark = markOf(save.cain, cls, id);
  const search = def.reward === 'ring';
  const { reward, box } = rewardOf(cls, id, mark);
  let state: QuestIconState;
  let status: string | null = null;
  let condition = questCondition(id);
  if (mark) {
    state = mark === 'o' ? 'owed' : 'done';
    status = mark === 'o' ? (search ? TALK_TO_AKARA : RETURN_TO_CAIN) : QUEST_COMPLETED;
    if (search) condition = CAIN_RESCUED;
  } else if (search) {
    // Not done: the step it's at, from the chain (quests.ts searchStep).
    const step = searchStep(save, cls, !!run?.tristram && run.tristram === def.tier);
    condition = SEARCH_LINES[step];
    state = step === 'tree' ? 'new' : 'underway';
  } else {
    const progress = progressOf(save, cls, id, run);
    status = progress?.text ?? null;
    state = progress?.begun ? 'underway' : 'new';
  }
  return { id, icon: QUEST_ICONS[id], state, fresh: fresh && state === 'done', name: def.name, condition, status, reward, box };
}

/**
 * The Shattered Light as the log shows it (HOR-3194): under way with the shards found, its line saying others lie
 * scattered; with all ten, where to bring them; done once Tyrael has spoken, its reward his wings. Null before the
 * first shard: its tab is dark.
 */
export function lightEntry(save: Save): QuestEntryView | null {
  const shards = shardsFound(save);
  if (shards < 1) return null;
  const done = wingsGranted(save) && shards >= 10;
  return {
    id: LIGHT_QUEST,
    icon: SHATTERED_LIGHT.icon,
    state: done ? 'done' : 'underway',
    fresh: false,
    name: SHATTERED_LIGHT.name,
    condition: shards >= 10 ? SHATTERED_LIGHT.gathered : SHATTERED_LIGHT.seeking,
    status: done ? QUEST_COMPLETED : `Shards found: ${shards} of 10`,
    reward: done ? { text: `Reward: ${SHATTERED_LIGHT.reward}`, color: 'gold' } : { text: '', color: 'gold' },
    box: [],
  };
}

/**
 * The Stolen Presents as the log shows it (HOR-9089): under way with the presents taken back from Krampus, its line
 * saying to fell him; with all twelve, to bring them to the tree; then, the Horns given, under way again for the twelve
 * more and Krampus's Mask (HOR-9177), its reward the Horns till the Mask is given; then under way for twelve more again
 * and Krampus's Lash (HOR-9184), its reward the Mask; then for Krampus's Hide (HOR-9188), its reward the Lash, done
 * once the Hide is given too, its reward the Hide. Null before the first present.
 */
export function presentsEntry(save: Save): QuestEntryView | null {
  const presents = presentsFound(save);
  if (presents < 1) return null;
  const horns = hornsGiven(save);
  const mask = horns && maskGiven(save);
  const lash = mask && lashGiven(save);
  const done = lash && hideGiven(save);
  const round = !horns
    ? { found: presents, seeking: STOLEN_PRESENTS.seeking, gathered: STOLEN_PRESENTS.gathered }
    : !mask
      ? { found: maskPresents(save), seeking: STOLEN_PRESENTS.seekingMask, gathered: STOLEN_PRESENTS.gatheredMask }
      : !lash
        ? { found: lashPresents(save), seeking: STOLEN_PRESENTS.seekingLash, gathered: STOLEN_PRESENTS.gatheredLash }
        : { found: hidePresents(save), seeking: STOLEN_PRESENTS.seekingHide, gathered: STOLEN_PRESENTS.gatheredHide };
  const condition = round.found >= PRESENTS_WANTED ? round.gathered : round.seeking;
  const status = done ? QUEST_COMPLETED : horns ? `More presents taken back: ${round.found} of ${PRESENTS_WANTED}` : `Presents taken back: ${presents} of ${PRESENTS_WANTED}`;
  const reward = done ? STOLEN_PRESENTS.rewardHide : lash ? STOLEN_PRESENTS.rewardLash : mask ? STOLEN_PRESENTS.rewardMask : STOLEN_PRESENTS.reward;
  return {
    id: PRESENTS_QUEST,
    icon: STOLEN_PRESENTS.icon,
    state: done ? 'done' : 'underway',
    fresh: false,
    name: STOLEN_PRESENTS.name,
    condition,
    status,
    reward: horns ? { text: `Reward: ${reward}`, color: 'gold' } : { text: '', color: 'gold' },
    box: [],
  };
}

export interface QuestLogOptions {
  /** The run being played, for its progress. */
  run?: QuestLogRun | null;
  /** The tab to open on (the run's tier), else the first with a reward owed or just handed over. */
  tab?: number | null;
  /** Quests whose rewards were just handed over: their icons play D2's completing once. */
  fresh?: ReadonlySet<QuestId>;
}

/**
 * The Quest Log for `cls`: four tabs of six quests once Cain is free; before, the Search for Cain alone on each of the
 * first three, Terror's dark. It opens on `tab` (the run's tier) or the first tab with a reward owed or just handed
 * over, else the first, and on that tab's first such quest, else its first not done.
 */
export function questLogView(save: Save, cls: ClassName, { run = null, tab = null, fresh = new Set() }: QuestLogOptions = {}): QuestLogView {
  const free = !!save.cain;
  const tabs = QUEST_TABS.map(({ tier, name }): QuestTabView => {
    const ids = QUEST_IDS.filter((id) => questDef(id).tier === tier && (free || questDef(id).reward === 'ring'));
    return { name, open: ids.length > 0, quests: ids.map((id) => questEntry(save, cls, id, run, fresh.has(id))) };
  });
  // Tab V, D2's Act V tab: the Shattered Light, once its first shard is found (HOR-3194), and the Stolen Presents beside
  // it once the first present is (HOR-9089), the tab named for the first of them.
  const special = [lightEntry(save), presentsEntry(save)].filter((q): q is QuestEntryView => !!q);
  if (special.length) tabs.push({ name: special[0].name, open: true, quests: special });
  const notable = (q: QuestEntryView) => q.state === 'owed' || q.fresh;
  let at = tab !== null && tabs[tab]?.open ? tab : tabs.findIndex((t) => t.quests.some(notable));
  if (at < 0) at = 0;
  const quests = tabs[at].quests;
  let quest = quests.findIndex(notable);
  if (quest < 0) quest = quests.findIndex((q) => q.state !== 'done');
  return { tabs, tab: at, quest: Math.max(0, quest) };
}

/** The log's tab for a run on `difficulty`, or on a Terror tier: Normal 0, Nightmare 1, Hell 2, Terror 3. */
export const tabOfRun = (difficulty: 'normal' | 'nightmare' | 'hell', tier: number | null | undefined) => (tier ? 3 : { normal: 0, nightmare: 1, hell: 2 }[difficulty]);

/** The gold line a quest's completion puts up in a run (hud.banner). */
export const completedLine = (id: QuestId) => `Quest completed: ${questDef(id).name}`;

/**
 * The notice key of that line: the quest's name's, so two quests completed at one fall both show, and the Search for
 * Cain completing on the run's tier and every easier one at once (quests.ts QuestRun.cainFreed) is one line, not three
 * (HOR-8027).
 */
export const completedKey = (id: QuestId) => `quest-${questDef(id).name}`;

/**
 * A record for looking at Cain and the log in a dev build (Game.ts `?cain`, HOR-1637; no dev build's run counts, so
 * none can earn one): `free`, Cain freed and nothing done; `log`, for each of `classes`, a spread of every state on
 * the tabs, a reward owed, given and used of each kind there is, and Terror's tallies under way.
 */
export function devCainRecord(classes: readonly ClassName[], mode: 'free' | 'log'): CainRecord {
  const record: CainRecord = { freed: classes[0] };
  if (mode === 'free') return record;
  const marks: Partial<Record<QuestId, QuestMark>> = { N1: 'g', N3: 'v', N4: 'u', N5: 'g', N6: 'o', M1: 'o', M2: 'o', M3: 'g', M6: '2', H2: 'u', H6: 'o', T1: 'o' };
  record.quests = Object.fromEntries(classes.map((cls) => [cls, { ...marks }]));
  record.terror = Object.fromEntries(classes.map((cls) => [cls, { row: 2, acts: 0b01101 }]));
  return record;
}
