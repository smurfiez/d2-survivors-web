// What Charsi's Forge page shows for the item on her anvil (HOR-6256, docs/reference/items.md#charsis-forge): each of its
// lines as its box words it, the ones a temper can raise lit with how many tempers each holds, the rest in D2's grey
// (the owner, 4 Nov: "highlight which mods are eligible. so users don't push for ineligible mods"), the next temper's
// chance, the essences the hero has, and which services the Forge takes it for. Pure: d2screens.ts draws it.
import { forgeable, itemCapLines, itemTemperLines, itemTempers, temperedItem } from './forge.ts';
import { describeStats, statMods, type ItemStat } from './itemStats.ts';
import { describeItem, runewordAutoStats, upgradedBase, type Item, type ItemLine, type Mod } from './items.ts';
import type { ClassName } from './classes/kit.ts';
import { CLEAN_COST, HELLFORGE_COST, TEMPER_COST, UNDO_COST, heldByLine, hellforgeDone, hellforged, hellforgeOpen, lineOwner, temperCap, temperChance, temperFull, temperMost, temperRefused, upgradeCost, upgradeTakes } from '../leaderboard/forge.ts';
import { baseTier, baseUp } from '../leaderboard/baseChains.ts';

/** One of the item's lines on the anvil: as its box words it, whether a temper can raise it, and its tempers. */
export interface AnvilLine {
  text: string;
  lit: boolean;
  held: number;
  /** A lit line's key (leaderboard/forge.ts temperLines), which a temper's answer names. */
  key?: string;
}

export interface AnvilView {
  /** The item as it lies, its tempers on it: its box (items.ts describeItem) words them raised. */
  item: Item;
  lines: AnvilLine[];
  /** Its tempers in all, and the next one's chance. */
  held: number;
  chance: number;
  /** Its own cap (HOR-7782: 2 a temper line, at most 10), where Temper stops and the Hellforge opens. */
  cap: number;
  /**
   * The lines that give it its cap (itemCapLines: its temper lines, a crafted item's sockets and Cannot Be Frozen too), and
   * the most it holds as it stands (its cap, twice it after a god tier).
   */
  lineCount: number;
  most: number;
  /** The Burning Essences of Terror the hero has, and what each service costs. */
  essences: number;
  /** Temper: shut with no line to raise, or `full` at its cap (HOR-7782), where only the Hellforge raises it. */
  temper: { open: boolean; cost: number; full: boolean; magic: boolean };
  /** Undo last temper (HOR-7782): open right after a temper took, its words the line that temper raised. */
  undo: { open: boolean; cost: number; line: string | null };
  clean: { open: boolean; cost: number };
  /**
   * The Hellforge: `used` while the item holds its doubling (HOR-6667, leaderboard/forge.ts hellforgeDone), till a
   * Clean (HOR-9247). One it failed on reads as any other (HOR-9247): shut under its cap, open at it (HOR-9015).
   */
  /**
   * `doubled`: each tempered line as a god tier would leave it, its tempers doubled (HOR-8204: "double every temper"
   * read as the stat doubled, +3 to All Skills to +6, where a base +1 and 2 tempers make +5); none while it's shut.
   */
  hellforge: { open: boolean; cost: number; used: boolean; doubled: string[] };
  /**
   * Upgrade: the base it would go to (null at its elite, or with none), its price, whether its rarity keeps its base (a
   * unique, a set item), and the elite it already sits on (HOR-6655), or null.
   */
  upgrade: { open: boolean; cost: number; to: string | null; kept: boolean; elite: string | null };
}

/** The base `item` sits on now when it's its chain's elite, the top Upgrade reaches (HOR-6655), or null. */
export function eliteBase(item: Pick<Item, 'base' | 'forge'>): string | null {
  const base = upgradedBase(item);
  return baseTier(base) === 2 ? base : null;
}

/** Upgrade's refusal of an item it can't take, by its rarity first, then its chain's top (HOR-6655); null where it can. */
const UPGRADE_KEPT = "Uniques and set items can't be upgraded";
const NO_UPGRADE = 'No stronger base for this item';
export function upgradeRefusal(item: Pick<Item, 'base' | 'forge' | 'rarity'>): string | null {
  if (!upgradeTakes(item.rarity)) return UPGRADE_KEPT;
  if (upgradeCost(item.base, item.forge, item.rarity) !== null) return null;
  // "No stronger base" alone read as no base anywhere being stronger: an elite's chain stops there, as D2's cube does.
  const elite = eliteBase(item);
  return elite ? `Already on its elite base: ${elite}` : NO_UPGRADE;
}

/**
 * A runeword's automagic `mods` worded with its own D2 stats of the same kind, as its box sums them (HOR-9161), or null
 * when it has none of them or they word as more than one line: an automagic stat that makes one of the mods, its
 * min/max other half, and the alike stats.
 */
function runewordSum(item: Item, mods: Mod[], clvl: number): string | null {
  if (item.rarity !== 'runeword' || !item.stats) return null;
  const kinds = new Set(mods.map((mod) => mod.stat));
  const auto = runewordAutoStats(item);
  const hit = auto.filter((s) => statMods([s]).some((mod) => kinds.has(mod.stat)));
  const half = (stat: string) => (stat.includes('max') ? stat.replace('max', 'min') : stat.replace('min', 'max'));
  const own = auto.filter((s) => hit.includes(s) || hit.some((h) => h.stat === half(s.stat)));
  const same = (s: ItemStat) => s.level === undefined && own.some((o) => o.stat === s.stat && o.param === s.param);
  const alike = item.stats.filter(same);
  if (!alike.length) return null;
  // One line only: a whole its box splits (an auric shield's All Resistances beside Spirit's own three) keeps its own
  // words, the one line the owner gave it (HOR-6788).
  const lines = describeStats([...own, ...alike], clvl);
  return lines.length === 1 ? lines[0].text : null;
}

/** The words of the item's lines at `places` of its D2 stats (`stats`) or its mods, raised by their tempers. */
function lineText(item: Item, places: number[], stats: boolean, cls: ClassName | undefined, clvl: number): string {
  if (stats) {
    // Its alike stats elsewhere in the list summed into it, as its box sums them (HOR-7104: Infinity's two Ber runes'
    // Crushing Blow read "40%" in its box and "24%" here for a tempered one, so no box line matched it).
    const own = places.map((i) => item.stats![i]);
    const alike = (s: ItemStat) => s.level === undefined && own.some((o) => o.level === undefined && o.stat === s.stat && o.param === s.param);
    const others = item.stats!.filter((s, i) => !places.includes(i) && alike(s));
    // A runeword's automagic of the same stat too (HOR-9161): Phoenix's +396% Enhanced Damage and its Paladin shield's
    // +40% read "+436%" in its box, so neither line here matched it and the box line showed grey, as no temper's.
    return describeStats([...own, ...others, ...runewordAutoStats(item).filter(alike)], clvl).map((line) => line.text).join(', ');
  }
  // Its alike mods elsewhere in the list summed into it, as its box sums them (HOR-7117: a rare quiver's two Enhanced
  // Damage mods read "+41%" and "+128%" here and "+169%" in its box, so its box line showed no tempers).
  const own = places.map((i) => item.mods[i]);
  const alike = item.mods.filter((mod, i) => !places.includes(i) && !mod.implicit && own.some((o) => o.stat === mod.stat));
  const mods = [...own, ...alike];
  // A runeword's automagic line worded with its own alike stats, as its box sums them (HOR-9161): the shield's +40%
  // Enhanced Damage beside Phoenix's +396% reads its box's "+436%".
  const summed = runewordSum(item, mods, clvl);
  if (summed) return summed;
  // Its jewels' lines of the same stats summed into it, as its box sums them (HOR-6794: a rare's tempered Fire Resist
  // read +43% in its box beside a jewel's +15%, and +28% here, so no box line matched it).
  const kinds = new Set(mods.map((mod) => mod.stat));
  const socketed = item.socketed?.map((jewel) => ({ ...jewel, mods: jewel.mods.filter((mod) => kinds.has(mod.stat)) }));
  const lone: Item = { ...item, mods, stats: undefined, sockets: undefined, socketed, forge: undefined, rarity: item.rarity === 'normal' ? 'magic' : item.rarity };
  return describeItem(lone, cls, clvl).lines.filter((line) => !line.implicit).map((line) => line.text).join(', ');
}

/**
 * The anvil's view of `item` for hero `cls` at level `clvl`, with `essences` to spend: its lines in its lists' order (a
 * unique's, set item's or runeword's D2 stats, then its automagic and StaffMods; another item's mods), the ones a
 * temper raises lit. A line that words to nothing (a stat the game reads nothing of) is left out.
 */
export function anvilView(item: Item, essences: number, cls?: ClassName, clvl = 1): AnvilView {
  const tempered = temperedItem(item);
  // A magic item's lines aren't lit: Temper never takes it (HOR-6743).
  const magic = temperRefused(item.rarity as Parameters<typeof temperRefused>[0]);
  const lines = magic ? [] : itemTemperLines(item);
  const lit = new Map<number, { key: string; at: number[] }>();
  for (const line of lines) lit.set(Number(line.key.slice(1)) + (line.key[0] === 's' ? 0 : 1e6), line);
  // Its tempers by line: one held on one of a whole's four counts on the whole (HOR-6788, heldByLine).
  const t = heldByLine(lines, item.forge);
  const out: AnvilLine[] = [];
  // Each line once, over all its places: a range's two ends, a whole's four (All Resistances, HOR-6788).
  const walk = (count: number, stats: boolean, own: (i: number) => boolean, from: Item = tempered) => {
    const covered = new Set<number>();
    for (let i = 0; i < count; i++) {
      if (covered.has(i) || !own(i)) continue;
      const line = lit.get(i + (stats ? 0 : 1e6));
      const places = line?.at ?? [i];
      places.forEach((k) => covered.add(k));
      const text = lineText(from, places, stats, cls, clvl);
      if (text) out.push({ text, lit: !!line, held: line ? (t[line.key] ?? 0) : 0, ...(line && { key: line.key }) });
    }
  };
  if (item.stats) walk(item.stats.length, true, () => true);
  // A stats item's mods that are lines (its automagic and StaffMods), keyed by their place among themselves: an auric
  // shield's all-resistances automagic is one line of four (HOR-6788).
  const mods = item.stats ? tempered.mods.filter((mod) => mod.auto || mod.staff) : tempered.mods;
  // An automagic its D2 stat line holds (HOR-9415) is in that line's words already (lineText): no line of its own.
  const joined = new Set(lines.flatMap((line) => line.mods ?? []));
  if (item.stats) walk(mods.length, false, (i) => !joined.has(i), { ...tempered, mods });
  else walk(mods.length, false, (i) => !mods[i].implicit);
  const held = itemTempers(item);
  const open = forgeable(item);
  // Its cap by its temper lines (HOR-7782), a magic item's too, whose lines aren't lit; a summed line's rolls each (HOR-8275);
  // a crafted item's socket line and Cannot Be Frozen beside them (HOR-9024, itemCapLines).
  const count = itemCapLines(item);
  // As counted before HOR-9415, for the doubling it holds: a brick tempered back to that cap holds none (hellforgeDone).
  const oldCount = itemCapLines(item, true);
  const last = item.forgeLast && (item.forge?.t?.[item.forgeLast] ?? 0) > 0 ? item.forgeLast : null;
  return {
    item,
    lines: out,
    held,
    chance: temperChance(held),
    cap: temperCap(count),
    lineCount: count,
    most: temperMost(item.forge, count, oldCount),
    essences,
    temper: { open: open && lines.length > 0 && !temperFull(item.forge, count), cost: TEMPER_COST, full: temperFull(item.forge, count), magic },
    // The line the last temper sits on, though it took on a part of it before HOR-8275 made them one.
    undo: { open: open && !!last, cost: UNDO_COST, line: last ? (out.find((l) => l.key === lineOwner(lines, last))?.text ?? null) : null },
    clean: { open: open && held > 0, cost: CLEAN_COST },
    // `used`: closed by the doubling it holds (HOR-9015), till a Clean (HOR-9247); a failed one waits for its cap again.
    hellforge: (() => {
      const shut = !forgeable(item) || !hellforgeOpen(item.forge, count, oldCount);
      // Its lines after a god tier, the tempered ones: doubled it's done, so this view has no Hellforge of its own to word.
      const after = shut ? [] : anvilView({ ...item, forge: hellforged(item.forge, 'god') }, essences, cls, clvl).lines;
      const doubled = out.flatMap((line) => (line.held > 0 && line.key ? (after.find((a) => a.key === line.key)?.text ?? []) : []));
      return { open: !shut, cost: HELLFORGE_COST, used: hellforgeDone(item.forge, count, oldCount), doubled };
    })(),
    upgrade: (() => {
      const cost = open ? upgradeCost(item.base, item.forge, item.rarity) : null;
      return { open: cost !== null, cost: cost ?? 0, to: cost === null ? null : baseUp(item.base, (item.forge?.up ?? 0) + 1), kept: !upgradeTakes(item.rarity), elite: cost === null ? eliteBase(item) : null };
    })(),
  };
}

/** The lines D2 words as one where an item's four alike stats are equal, and the stats' own lines in them. */
export const MERGED_LINES: [whole: RegExp, part: RegExp][] = [
  [/^All Resistances/, /^(Fire|Cold|Lightning|Poison) Resist/],
  [/to all Attributes$/, /to (Strength|Dexterity|Vitality|Energy)$/],
];

/**
 * How many tempers each of the item's box lines holds, by its words (the owner, 5 Nov: "improved mods could use some
 * color or highlight and how many times has been improved", on the anvil and in every hover): D2's one line for four
 * alike stats holds its parts' most.
 */
export function tempersOn(view: Pick<AnvilView, 'lines'>): (line: string | Pick<ItemLine, 'text' | 'added'>) => number {
  const held = new Map<string, number>();
  // Two lines in the same words (a runeword's alike stats, summed in its box, HOR-7104) hold both's tempers; a part of
  // a longer line holds that line's, the most of them where several lines share it, never their sum, unless a tempered
  // line in those very words holds its own.
  for (const line of view.lines) {
    if (!line.held) continue;
    held.set(line.text, (held.get(line.text) ?? 0) + line.held);
  }
  for (const line of view.lines) {
    if (!line.held) continue;
    for (const part of line.text.split(', ')) if (part !== line.text && !view.lines.some((l) => l.held && l.text === part)) held.set(part, Math.max(held.get(part) ?? 0, line.held));
  }
  return (line) => {
    // A line its set or its sockets add holds none, whatever its words (HOR-6794).
    if (typeof line !== 'string' && line.added) return 0;
    const text = typeof line === 'string' ? line : line.text;
    if (held.has(text)) return held.get(text)!;
    const group = MERGED_LINES.find(([whole]) => whole.test(text));
    return group ? Math.max(0, ...[...held].filter(([part]) => group[1].test(part)).map(([, n]) => n)) : 0;
  };
}

/** How the anvil draws one of its item's box lines: the colour, and the tempers after its words (temperMark). */
export interface AnvilMark {
  color: 'white' | 'orange' | 'blue' | 'grey';
  tempers: number;
}

/**
 * How the anvil's box (d2screens.ts) marks each of its item's box lines (items.ts describeItem's), by its words, as the
 * anvil's lines (`view`) word them: the one the temper keyed `raised` raised in white, a tempered one in D2's crafted
 * orange with its tempers, one a temper can raise in blue, the rest grey. D2's one line for four alike resistances or
 * attributes (MERGED_LINES) as any of its parts. Null for a line that keeps its own colour: a base's, a set's or a gold
 * one, or a red one. A line its set or its sockets add (ItemLine.added) is grey whatever its words (HOR-6794).
 */
export function anvilMark(view: Pick<AnvilView, 'lines'>, raised: string | null = null): (line: ItemLine) => AnvilMark | null {
  const lit = new Set<string>();
  const last = new Set<string>();
  for (const line of view.lines) {
    for (const part of [line.text, ...line.text.split(', ')]) {
      if (line.lit) lit.add(part);
      if (line.key && line.key === raised) last.add(part);
    }
  }
  const among = (set: Set<string>, text: string) => {
    if (set.has(text)) return true;
    const group = MERGED_LINES.find(([whole]) => whole.test(text));
    return !!group && [...set].some((part) => group[1].test(part));
  };
  const heldOn = tempersOn(view);
  return (line) => {
    if (line.implicit || line.tone === 'set' || line.tone === 'gold' || line.unusable) return null;
    // One its set or its sockets add is grey whatever its words, never a temper's blue or orange (HOR-6794).
    if (line.added) return { color: 'grey', tempers: 0 };
    const tempers = heldOn(line);
    return { color: among(last, line.text) ? 'white' : tempers ? 'orange' : among(lit, line.text) ? 'blue' : 'grey', tempers };
  };
}

/** The tempers on `item`'s box lines read by hero `cls` at `clvl`, or none for an item never tempered. */
export function itemTempersOn(item: Item, cls?: ClassName, clvl = 1): ReturnType<typeof tempersOn> {
  return itemTempers(item) ? tempersOn(anvilView(item, 0, cls, clvl)) : () => 0;
}

/** A tempered line's mark after its words (HOR-6256): "×3". */
export const temperMark = (n: number) => `×${n}`;
