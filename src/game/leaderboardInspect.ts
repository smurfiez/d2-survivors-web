// A leaderboard run's hero, inspected (HOR-2716, docs/design/2026-10-24-leaderboards.md#in-the-game): D2's character
// screen, read only. Her stats panel from the run's rows, her name and level in its header; her worn gear on the paper
// doll in D2's item boxes (the save's own items, read back with readItem, so a box reads as the game words it in either
// language); her build on her class's skill tree behind the inventory's Skill Tree button, T and I swapping them as
// D2's keys do (d2hud.ts inspectBuild); her marks on the stats panel. Her mercenary, when the run carries him, on D2's
// hireling panel behind the Mercenary button and O, as his own panel reads in the game (inspectMerc). Her weapon set put
// away, when the record carries it (HOR-9007), behind the inventory's II tab and W, as her own screen swaps them
// (inspectGear's `set`, Game.ts swapWeaponSet). Nothing can be picked up or moved.
import type { StoredRun } from '../leaderboard/api.ts';
import type { CharacterActions, CharacterView } from './character.ts';
import { charmTotalsLines, readItem, type EquipSlot, type Item, type Wearer } from './items.ts';
import { pickAbout, type MercPanelView, type MercView } from './mercView.ts';
import type { HirelingType } from './hirelingArt.ts';
import { className, FLAG_SHORT, notRanked, WHY_SHORT } from './leaderboardView.ts';
import { MERC_HIRE_LEVEL, xpForLevel } from '../leaderboard/rules.ts';
import { unpackItem } from '../leaderboard/pack.ts';

/**
 * Whether the run carries her weapon set put away (HOR-9007, record.ts HeroRecord.swap): a record from before weapon
 * swap (HOR-5670), or with that set empty, has none, and its II tab shows greyed.
 */
export const inspectHoldsSwap = (run: Pick<StoredRun, 'hero'>) => !!run.hero?.swap?.length;

/**
 * The run's worn gear, each item as this build reads it; one it can't is left off (its slot shows empty). Set II
 * (HOR-9007) puts her weapon set put away in her hands in place of the one she wore, the rest of her gear the same. Set
 * I is the set she wore as the run ended: the record keeps which of D2's two it was nowhere.
 */
export function inspectGear(run: Pick<StoredRun, 'hero'>, set: 1 | 2 = 1): Partial<Record<EquipSlot, Item>> {
  const worn: Partial<Record<EquipSlot, Item>> = {};
  const second = set === 2 && inspectHoldsSwap(run);
  const hands = second ? (run.hero.swap ?? []) : [];
  for (const g of [...run.hero.gear.filter((g) => !second || (g.slot !== 'weapon' && g.slot !== 'shield')), ...hands]) {
    const item = readItem(unpackItem(g.item));
    if (item) worn[g.slot as EquipSlot] = item;
  }
  return worn;
}

/** Her marks and notes, red and grey, over her build. */
export function buildMarks(run: Pick<StoredRun, 'flags' | 'notes' | 'unverified' | 'mode'>): NonNullable<CharacterView['inspect']>['marks'] {
  return [
    // A Hardcore hero's (HOR-3541), in D2's red as its character screen marks one.
    ...(run.mode === 'hc' ? [{ text: 'Hardcore', color: 'red' as const }] : []),
    ...run.flags.map((f) => ({ text: FLAG_SHORT[f], color: 'red' as const })),
    // Unverified (HOR-3060): not on the main board, and why.
    ...(run.unverified ? [{ text: notRanked(run.mode === 'hc'), color: 'red' as const }, ...run.unverified.map((w) => ({ text: WHY_SHORT[w], color: 'red' as const }))] : []),
    ...(run.notes.includes('imported') ? [{ text: "This hero's save was imported", color: 'grey' as const }] : []),
  ];
}

/**
 * The character screen's view of the run's hero, from `base` (the playing hero's, for its item art and the rest), her
 * weapon set `set` in her hands (HOR-9007): set I where the record carries no set put away.
 */
export function inspectView(run: StoredRun, base: CharacterView, set: 1 | 2 = 1): CharacterView {
  const { hero } = run;
  const two = inspectHoldsSwap(run);
  const shown = two ? set : 1;
  return {
    ...base,
    className: className(hero.class),
    stats: hero.stats.map((s) => ({ label: s.label, value: s.value })),
    skills: [],
    preview: undefined,
    points: undefined,
    cls: hero.class,
    level: hero.level,
    equipped: inspectGear(run, shown),
    inventory: [],
    // Her Charms window (HOR-1367), a version 3 record's; one from before charms shows none.
    ...inspectCharms(run),
    stash: null,
    held: null,
    wearer: undefined,
    // Her items' boxes say nothing of the viewer's Uniques tab (HOR-3143).
    collection: undefined,
    inspect: {
      name: run.name ?? className(hero.class),
      level: hero.level,
      xp: Math.floor(hero.xp),
      xpToNext: hero.level >= 99 ? 0 : xpForLevel(hero.level),
      marks: buildMarks(run),
      // The inventory's I / II tabs (HOR-9007): the set shown lit, II greyed on a record without a set put away.
      weaponSet: { set: shown, two },
      // Each with the modifier she ran with (HOR-3048), a version 3 record's.
      build: { skills: hero.skills.map(({ id, level, mod }) => ({ id, level, ...(mod && { mod }) })), passives: hero.passives.map(({ id, level, mod }) => ({ id, level, ...(mod && { mod }) })) },
    },
  };
}

/**
 * A run's Charms window (HOR-1367), read back as the game reads items (one it can't is left off), each on its cell, and
 * what its charms gave; none (no window on her screen) for a record without one.
 */
export function inspectCharms(run: Pick<StoredRun, 'hero'>): Pick<CharacterView, 'charms' | 'charmLines'> {
  const charms = run.hero.charms;
  if (!charms) return { charms: undefined, charmLines: undefined };
  const placed = charms.flatMap(({ at: [x, y], item: packed }) => {
    const item = readItem(unpackItem(packed));
    return item ? [{ item: { ...item, at: { x, y } }, x, y }] : [];
  });
  return { charms: placed, charmLines: charmTotalsLines(placed.map((p) => p.item), run.hero.class, run.hero.level) };
}

/** The screen's actions for a hero that isn't the player's: nothing moves, nothing sells; `close` goes back. */
export function inspectActions(close: () => void): CharacterActions {
  const none = () => {};
  return { equip: none, unequip: none, sell: none, pickUp: none, putDown: none, wear: none, release: () => false, close };
}

/**
 * The run's mercenary as his panel reads him (mercView.ts MercView), from the record: his type, name, level, picks and
 * numbers as they stood, his gear read back as the game reads it (one it can't is left off). His Strength and
 * Dexterity are his panel's, his gear's in them: what his items' boxes read against. Null when the run carries none.
 */
export function inspectMerc(run: Pick<StoredRun, 'merc'>): { view: MercView; wearer: Wearer } | null {
  const merc = run.merc;
  if (!merc) return null;
  const worn: MercView['worn'] = {};
  for (const g of merc.gear) {
    const item = readItem(unpackItem(g.item));
    if (item) worn[g.slot as keyof MercView['worn']] = item;
  }
  const s = merc.stats;
  const wearer: Wearer = { level: merc.level, strength: s.strength, dexterity: s.dexterity };
  const view: MercView = {
    type: merc.type as HirelingType,
    typeName: merc.typeName,
    name: merc.name,
    level: merc.level,
    joins: MERC_HIRE_LEVEL[merc.type],
    base: wearer,
    stats: { strength: s.strength, dexterity: s.dexterity, damage: s.damage, defense: s.defense, life: s.life, lifeMax: s.lifeMax, resist: { ...s.resist } },
    picks: merc.picks.map((p) => {
      const id = p.id as MercView['picks'][number]['id'];
      const about = pickAbout(merc.type as HirelingType, id, p.level);
      return { id, level: p.level, opensAt: p.opensAt, ...(about && { about }) };
    }),
    worn,
    dead: merc.dead,
  };
  return { view, wearer };
}

/** His panel, read only: the hero's level and experience are his, his two picks and none to choose, his portrait. */
export function inspectMercPanel(run: Pick<StoredRun, 'hero'>, view: MercView, portrait?: string): MercPanelView {
  const { hero } = run;
  return {
    merc: view,
    heroLevel: hero.level,
    experience: Math.floor(hero.xp),
    next: hero.level >= 99 ? 0 : xpForLevel(hero.level),
    pool: view.picks.map((p) => p.id),
    canPick: () => false,
    levelOf: (id) => view.picks.find((p) => p.id === id) ?? { id, level: 0, opensAt: 1 },
    choose: null,
    ...(portrait && { portrait }),
  };
}
