// The character screen's extra pages (HOR-5891), as PlugY adds to D2's: what D2's own page has no box for, behind its
// page arrows. Only what works in this game: every line is a number the hero's combat reads, and the breakpoints are
// the frames her hit recovery and block really play (combat.ts getHitDuration, blockDuration). Faster Cast Rate has no
// frames here, its cooldowns shortening with every point (fcr.ts), so it has no breakpoints.
import { BL_FRAMES, blockChance, blockDuration, getHitDuration, heroResistance, MAX_ABSORB, physicalTaken, reducedCap, reducedTotal, resistCap, resistTotal, weaponBlockChance } from './combat.ts';
import { castShare } from './fcr.ts';
import { LIFE_SCALE, liveRegen } from './life.ts';
import type { HeroSheet, StatView } from './heroStats.ts';
import { gearSkillLines } from './gearSkills.ts';
import { critChance, strikeStats } from './strikes.ts';
import type { Element, Player } from './types.ts';
import type { TextColor } from './ui.ts';

/** One line of a page: a heading, or a stat with its value; `color` its value's (white by default). */
export type PageLine = { heading: string } | { label: string; value: string; color?: TextColor } | { note: string; color?: TextColor };

export interface StatPage {
  title: string;
  lines: PageLine[];
  /** A long page's part, "2/2" after its title (fitPages, HOR-7419); unset on a page that fits whole. */
  part?: { at: number; of: number };
}

/**
 * The pages as the box holds them, `fits` lines a page at the smallest font (HOR-7419): a page with more goes on over
 * pages of its own title, "Offense 1/2" and "Offense 2/2", none ending on a heading that its lines then follow over
 * the page. A well-geared hero's Offense ran past the box's foot, its last lines (Hit Blinds Target, Open Wounds) off it.
 */
export function fitPages(pages: readonly StatPage[], fits: number): StatPage[] {
  const room = Math.max(2, Math.floor(fits));
  return pages.flatMap((page) => {
    if (page.lines.length <= room) return [page];
    const parts: PageLine[][] = [];
    let rest = page.lines;
    while (rest.length > room) {
      let cut = room;
      // A heading never ends a page: it goes over with its first line.
      while (cut > 1 && 'heading' in rest[cut - 1]) cut--;
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    parts.push(rest);
    return parts.map((lines, i) => ({ title: page.title, lines, part: { at: i + 1, of: parts.length } }));
  });
}

/** Which page is open, by its title and part, so a redraw keeps it where a page splitting or joining moved its number. */
export interface PageShown {
  title: string;
  at: number;
}

/** What `page` (1 on, 0 for D2's own) of `pages` is, for keepPage. */
export function pageShown(pages: readonly StatPage[], page: number): PageShown | null {
  const shown = pages[page - 1];
  return shown ? { title: shown.title, at: shown.part?.at ?? 1 } : null;
}

/**
 * The page to show of `pages` (1 on, 0 for D2's own) when `shown` was open at `page` (HOR-7419): the same title and part,
 * else that title's first, where gear put on or off split or joined a page under the open screen and moved the numbers.
 */
export function keepPage(pages: readonly StatPage[], page: number, shown: PageShown | null): number {
  if (page > 0 && shown) {
    const same = pages.findIndex((p) => p.title === shown.title && (p.part?.at ?? 1) === shown.at);
    const title = same >= 0 ? same : pages.findIndex((p) => p.title === shown.title);
    if (title >= 0) return title + 1;
  }
  return page > pages.length ? 0 : page;
}

/** A page's title as its top line and its arrows name it: "Offense", or "Offense 2/2" for a part (fitPages). */
export function pageTitle(page: StatPage, words: (text: string) => string = (text) => text): string {
  return page.part ? `${words(page.title)} ${page.part.at}/${page.part.of}` : words(page.title);
}

const D2_FPS = 25;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const ELEMENTS: [Element, string][] = [
  ['fire', 'Fire'],
  ['cold', 'Cold'],
  ['lightning', 'Lightning'],
  ['poison', 'Poison'],
];
// The +skills' elements, as D2's item lines name them ("+2 to Fire Skills").
const SKILL_ELEMENTS: [Element, string][] = [...ELEMENTS, ['magic', 'Magic'], ['physical', 'Physical']];

/** The frames a get-hit or block of `frames` lasts at `speed`% (its seconds × 25). */
const framesOf = (seconds: number) => Math.round(seconds * D2_FPS);

/**
 * The speeds where `duration` loses a frame, from 0 up to where it stops falling (D2's diminishing returns reach their
 * end near 120 × speed / (120 + speed) = 120), each with the frames it plays from there.
 */
export function breakpoints(duration: (speed: number) => number, most = 1000): { speed: number; frames: number }[] {
  const points: { speed: number; frames: number }[] = [];
  let last = Infinity;
  for (let speed = 0; speed <= most; speed++) {
    const frames = framesOf(duration(speed));
    if (frames < last) points.push({ speed, frames });
    last = frames;
  }
  return points;
}

/** A breakpoint table as lines: her frames now, the speeds that cut one, and the next one up (in green). */
function breakpointLines(title: string, speedName: string, speed: number, duration: (speed: number) => number): PageLine[] {
  const points = breakpoints(duration);
  const now = framesOf(duration(speed));
  const next = points.find((p) => p.speed > speed);
  return [
    { heading: title },
    { label: speedName, value: `${Math.round(speed)}%` },
    { label: 'Frames', value: String(now) },
    { note: `Breakpoints: ${points.map((p) => p.speed).join(' ')}`, color: 'grey' },
    next ? { note: `Next: ${next.speed}% for ${next.frames} frames`, color: 'green' } : { note: 'At the last breakpoint', color: 'gold' },
  ];
}

/** Gear's D2 weapon property `label` from the sheet (items.ts gearProperties), if she has it. */
const gearLine = (sheet: HeroSheet, label: string): PageLine[] => {
  const found = sheet.gear.find((g) => g.label === label);
  return found ? [{ label, value: found.value }] : [];
};

/** The Paladin's auras' Absorb option, by element (HOR-7077, Player.auraAbsorb). */
const AURA_ABSORBS: [Element, string][] = [
  ['fire', 'Fire Absorb from Auras'],
  ['cold', 'Cold Absorb from Auras'],
  ['lightning', 'Lightning Absorb from Auras'],
];

/** `label: value` if `amount` isn't zero. */
const some = (amount: number | undefined, label: string, value: (n: number) => string): PageLine[] => (amount && Math.round(amount * 100) !== 0 ? [{ label, value: value(amount) }] : []);

/**
 * Damage Reduced as the resistances' lines read (HOR-9016): what cuts a physical hit where she is, the cap there (D2's
 * 50%, a Terror tier's 75%), and past it what she holds in all, so the camp's 50% says what a tier counts.
 */
function damageReducedLine(p: Player, terror: boolean): PageLine {
  const shown = Math.round(100 * (1 - physicalTaken(p, 0, terror)));
  const cap = reducedCap(terror);
  const total = reducedTotal(p);
  return { label: 'Damage Reduced', value: total > cap ? `${shown}% / max ${cap}% / ${total}% in all` : `${shown}% / max ${cap}%` };
}

/**
 * Her -% to Enemy Resistance: one line when every element's is the same, or every one's but magic (Charsi's ranks give
 * those five), else a line each.
 */
function enemyResistances(p: Player): PageLine[] {
  const amounts = SKILL_ELEMENTS.map(([element]) => Math.round(p.pierce?.[element] ?? 0));
  const [first] = amounts;
  const magic = SKILL_ELEMENTS.findIndex(([element]) => element === 'magic');
  const others = amounts.filter((_, i) => i !== magic);
  if (first && others.every((n) => n === first)) {
    if (amounts[magic] === first) return [{ label: 'Enemy Resistances', value: `-${first}%` }];
    return [{ label: 'Enemy Resistances but Magic', value: `-${first}%` }, ...(amounts[magic] ? [{ label: 'Enemy Magic Resistance', value: `-${amounts[magic]}%` }] : [])];
  }
  return SKILL_ELEMENTS.flatMap(([, name], i) => (amounts[i] ? [{ label: `Enemy ${name} Resistance`, value: `-${amounts[i]}%` }] : []));
}

/** The "From your gear" block (HOR-9013): a heading and each gear skill at its level, or nothing where the gear has none. */
function fromGear(p: Player, held?: readonly { id: string; level: number }[]): PageLine[] {
  const lines = gearSkillLines(p, held);
  return lines.length ? [{ heading: 'From your gear' }, ...lines.map((line): PageLine => ({ label: line.name, value: line.value.replace('#', String(line.level)) }))] : [];
}

/** The extra pages for the hero `p`, from the same sheet and stats the first page shows (heroStats). */
export function statPages(p: Player, sheet: HeroSheet, stats: StatView[], held?: readonly { id: string; level: number }[]): StatPage[] {
  const strikes = strikeStats(p);
  const penalty = sheet.resistPenalty ?? (() => 0);
  const terror = sheet.terror ?? false;
  const stat = (label: string) => stats.find((s) => s.label === label);

  const offense: PageLine[] = [
    { heading: 'Skills' },
    ...some(p.allSkills, 'All Skills', (n) => `+${n}`),
    ...stats.filter((s) => s.tree).map((s): PageLine => ({ label: s.label, value: s.value })),
    ...SKILL_ELEMENTS.flatMap(([element, name]) => some(p.elementSkills[element], `${name} Skills`, (n) => `+${n}`)),
    ...enemyResistances(p),
    // What the gear's skills work at (HOR-9013, gearSkills.ts gearSkillLines): the item box says D2's level alone.
    ...fromGear(p, held),
    { heading: 'Speed' },
    { label: 'Faster Cast Rate', value: `+${Math.round(p.fcr ?? 0)}%` },
    { label: 'Cooldowns', value: `${pct(castShare(p))} of their time` },
    ...gearLine(sheet, 'Increased Attack Speed'),
    ...(stat('Faster Run/Walk') ? [{ label: 'Faster Run/Walk', value: stat('Faster Run/Walk')!.value }] : []),
    { heading: 'Hits' },
    { label: 'Critical Strike', value: pct(critChance(strikes)) },
    ...gearLine(sheet, 'Deadly Strike'),
    ...gearLine(sheet, 'Crushing Blow'),
    ...gearLine(sheet, 'Open Wounds'),
    ...gearLine(sheet, 'Life Stolen Per Hit'),
    ...gearLine(sheet, 'Mana Stolen Per Hit'),
    ...some(strikes.undead, 'Damage to Undead', (n) => `+${pct(n)}`),
    ...some(strikes.demon, 'Damage to Demons', (n) => `+${pct(n)}`),
    ...some(strikes.pierce, 'Piercing Attack', pct),
    ...some(strikes.freeze, 'Freezes Target', (n) => `+${Math.round(n)}`),
    ...some(strikes.blind, 'Hit Blinds Target', (n) => `+${Math.round(n)}`),
    ...some(strikes.slow, 'Slows Target', pct),
    ...some(strikes.flee, 'Hit Causes Monster to Flee', pct),
    ...some(strikes.targetDefense, 'Target Defense', (n) => `-${pct(n)}`),
    ...(strikes.ignoreDefense > 0 ? [{ label: "Ignore Target's Defense", value: 'Yes' }] : []),
    ...(strikes.preventHeal > 0 ? [{ label: 'Prevent Monster Heal', value: 'Yes' }] : []),
    ...(strikes.knockback > 0 ? [{ label: 'Knockback', value: 'Yes' }] : []),
    ...some(p.lifeAfterKill, 'Life after each Kill', (n) => `+${Math.round(n / LIFE_SCALE)}`),
    ...some(p.lifeAfterDemonKill, 'Life after each Demon Kill', (n) => `+${Math.round(n / LIFE_SCALE)}`),
    ...SKILL_ELEMENTS.flatMap(([element, name]) => some(p.thorns?.[element], element === 'physical' ? 'Attacker Takes Damage' : `Attacker Takes ${name} Damage`, (n) => String(Math.round(n)))),
  ];

  const absorbs = ELEMENTS.slice(0, 3).flatMap(([element, name]): PageLine[] => {
    const a = p.absorb?.[element];
    if (!a) return [];
    const percent = Math.round(Math.min(MAX_ABSORB, a.percent));
    const points = a.flat + Math.floor((a.perLevel * p.level) / 8);
    return [...(percent > 0 ? [{ label: `${name} Absorb`, value: `${percent}%` }] : []), ...(points > 0 ? [{ label: `${name} Absorb`, value: `+${points}` }] : [])];
  });
  // The Paladin's auras' Absorb option (HOR-7077): a share of the element's hit that lands heals him, past gear's cap.
  const auraAbsorbs = AURA_ABSORBS.flatMap(([element, label]) => some(p.auraAbsorb?.[element], label, pct));
  const block = blockChance({ ...p, stillFor: 1 });
  const defense: PageLine[] = [
    { heading: 'Damage' },
    ...(stat('Defense') ? [{ label: 'Defense', value: stat('Defense')!.value }] : []),
    // As the resistances below (HOR-9016): what she holds, its cap where she is, and her total past it.
    damageReducedLine(p, terror),
    ...some(p.magicReduced, 'Magic Damage Reduced by', (n) => String(Math.round(n))),
    ...(p.damageTaken < 1 ? [{ label: 'Damage Taken', value: pct(p.damageTaken) }] : []),
    ...some(1 - (p.missileTaken ?? 1), 'Missile Damage Reduced', pct),
    ...some(1 - (p.meleeTaken ?? 1), 'Melee Damage Reduced', pct),
    ...(block > 0 ? [{ label: 'Chance to Block', value: `${pct(block)} (${pct(blockChance({ ...p, stillFor: 0 }))} running)` }] : []),
    // The Assassin's Weapon Block, apart from the shield's: any weapon or none turns a hit aside (HOR-6793).
    ...some(weaponBlockChance(p), 'Weapon Block', pct),
    { heading: 'Resistances' },
    // As the first page's (heroStats), and what PlugY's adds: the total before the cap, and the cap.
    ...ELEMENTS.map(([element, name]): PageLine => {
      const shown = Math.round(heroResistance(p, element, penalty(element), terror));
      const total = Math.round(resistTotal(p, element, penalty(element)));
      const cap = resistCap(p, element, terror);
      return { label: `${name} Resist`, value: total > cap ? `${shown}% / max ${cap}% / ${total}% in all` : `${shown}% / max ${cap}%`, color: shown < 0 ? 'red' : 'white' };
    }),
    ...absorbs,
    ...auraAbsorbs,
    ...some(p.poisonLengthReduced, 'Poison Length Reduced by', (n) => `${Math.round(n)}%`),
    ...some(p.curseResist, 'Curse Length Reduced by', (n) => `${Math.round(n)}%`),
    ...((p.cannotBeFrozen ?? 0) > 0 ? [{ label: 'Cannot Be Frozen', value: 'Yes' }] : []),
    ...((p.halfFreeze ?? 0) > 0 ? [{ label: 'Half Freeze Duration', value: 'Yes' }] : []),
    { heading: 'Life' },
    { label: 'Replenish Life', value: `${liveRegen(p).toFixed(1)} / s` },
    ...some(p.lifePercent, 'Increase Maximum Life', (n) => `${Math.round(n)}%`),
    ...some(p.potionHealing, 'Potion Healing', (n) => `+${Math.round(n)}%`),
  ];

  const more: PageLine[] = [
    { heading: 'Finds' },
    { label: 'Magic Find', value: `${Math.round(p.magicFind)}%` },
    { label: 'Gold Find', value: `${Math.round((p.goldGain - 1) * 100)}%` },
    ...some(p.addExperience, 'Experience Gained', (n) => `+${Math.round(n)}%`),
    ...some(p.lightRadius, 'Light Radius', (n) => `${n > 0 ? '+' : ''}${Math.round(n)}`),
    ...(p.getHitFrames ? breakpointLines('Hit Recovery', 'Faster Hit Recovery', p.fhr ?? 0, (fhr) => getHitDuration(p.getHitFrames!, fhr)) : []),
    ...(block > 0 || p.skillBlock
      ? breakpointLines('Block', 'Faster Block Rate', p.fasterBlock ?? 0, (fbr) => blockDuration(p.blockFrames ?? BL_FRAMES, fbr, (p.skillBlock ?? 0) > 0))
      : []),
    { heading: 'Casting' },
    { note: 'Faster Cast Rate has no breakpoints here:', color: 'grey' },
    { note: 'every point shortens cooldowns', color: 'grey' },
  ];

  return [
    { title: 'Offense', lines: offense },
    { title: 'Defense', lines: defense },
    { title: 'Finds and Breakpoints', lines: more },
  ];
}
