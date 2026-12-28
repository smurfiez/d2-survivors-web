// The Siege's boon cards as the level-up screen shows them (HOR-8155): each a ChoiceView (upgrades.ts), so the
// level-up's own screen draws them (hud.ts showLevelUp: three cards, 1-3 or a click, Reroll, Skip and Banish, its
// grace and its keys), in D2's item colours, each card's line in D2's item words: "+25% to Fire Skill Damage", "+3 to
// Teleport". The icon is the skill's or passive's own, another class's included (ui.ts ICONS is every class's).
import { fcrCard, fcrGain } from '../fcr.ts';
import { ALL_SKILLS, CLASS_PASSIVES, ROSTER } from '../classes/index.ts';
import type { ClassName } from '../classes/kit.ts';
import type { HeldBoons } from '../hud.ts';
import type { ChoiceView } from '../upgrades.ts';
import type { Element, PassiveId, Player, SkillId } from '../types.ts';
import { BOON_RARITIES, boonKey, FCR_BREAKPOINTS, ownerClass, type Boon, type BoonCard, type BoonRarity, type BoonState } from './boons.ts';

/** D2's words for an item's colour. */
const RARITY_WORD: Record<BoonRarity, string> = { normal: 'Normal', magic: 'Magic', rare: 'Rare', unique: 'Unique' };

/** A damage boon's name, D2's line's own words. */
const DAMAGE_TITLE: Record<Element, string> = {
  fire: 'Fire Skill Damage',
  cold: 'Cold Skill Damage',
  lightning: 'Lightning Skill Damage',
  poison: 'Poison Skill Damage',
  magic: 'Magic Skill Damage',
  physical: 'Enhanced Damage',
};

/** A damage boon's D2 line, each whole as items.ts words it. */
const DAMAGE_LINE: Record<Element, (v: number) => string> = {
  fire: (v) => `+${v}% to Fire Skill Damage`,
  cold: (v) => `+${v}% to Cold Skill Damage`,
  lightning: (v) => `+${v}% to Lightning Skill Damage`,
  poison: (v) => `+${v}% to Poison Skill Damage`,
  magic: (v) => `+${v}% to Magic Skill Damage`,
  physical: (v) => `+${v}% Enhanced Damage`,
};

/** A damage boon's icon: the type's mastery where a class has one, else a skill of the type. */
const DAMAGE_ICON: Record<Element, SkillId | PassiveId> = {
  fire: 'fireMastery',
  cold: 'coldMastery',
  lightning: 'lightningMastery',
  poison: 'poisonNova',
  magic: 'magicArrow',
  physical: 'swordMastery',
} as Record<Element, SkillId | PassiveId>;

/** Banish's hint on the boon screen: a boon banished is gone for the run. */
export const BOON_BANISH_HINT = 'Pick a card to banish its boon until this run ends';

/** What a boon card's hint says of every boon: nothing of it banks. */
export const BOON_LASTS = 'Lasts this run';

const className = (cls: ClassName) => ROSTER.find((entry) => entry.id === cls)?.name ?? cls;

/**
 * A boon's D2 item line at `value`, whole as the game's other lines show theirs: "+25% to Fire Skill Damage", "+25%
 * Enhanced Damage", "+3 to Teleport". A Faster Cast Rate card's number is her next breakpoint less her pool, a fraction
 * when mana's Faster Cast Rate is in it (HOR-9271: "+24.7499999999996602% Faster Cast Rate"); the run holds it exact.
 */
export function boonLine(card: Pick<BoonCard, 'boon'>, exact: number): string {
  const { boon } = card;
  const value = Math.round(exact);
  switch (boon.kind) {
    case 'damage':
      return DAMAGE_LINE[boon.element](value);
    case 'fcr':
      return `+${value}% Faster Cast Rate`;
    case 'skill':
      return `+${value} to ${ALL_SKILLS[boon.id].name}`;
    case 'passive':
      return `+${value} to ${(CLASS_PASSIVES as Record<string, { name: string }>)[boon.id].name}`;
  }
}

/** A boon's name on its card: the skill's or passive's, else its line's words. */
export function boonTitle(card: Pick<BoonCard, 'boon'>): string {
  const { boon } = card;
  switch (boon.kind) {
    case 'damage':
      return DAMAGE_TITLE[boon.element];
    case 'fcr':
      return 'Faster Cast Rate';
    case 'skill':
      return ALL_SKILLS[boon.id].name;
    case 'passive':
      return (CLASS_PASSIVES as Record<string, { name: string }>)[boon.id].name;
  }
}

/**
 * A boon card as the level-up screen draws it: its name in its colour, under it the colour's word and whose class's
 * it is, its D2 line, and what she holds of it already. A Faster Cast Rate card says the breakpoint it reaches and what
 * it adds for her as she is, as the level-up's card does (fcr.ts fcrCard).
 */
export function boonView(card: BoonCard, state: BoonState, player?: Player): ChoiceView {
  const { boon, rarity, value } = card;
  const key = boonKey(boon);
  const held = state.held[key] ?? 0;
  const percent = boon.kind === 'damage' || boon.kind === 'fcr';
  const owner = boon.kind === 'skill' || boon.kind === 'passive' ? className(boon.cls) : null;
  const subtitle = owner ? `${RARITY_WORD[rarity]} · ${owner}` : RARITY_WORD[rarity];
  let text = boonLine(card, value);
  const hints = [BOON_LASTS];
  if (boon.kind === 'fcr') {
    const at = (player?.fcr ?? 0) + value;
    if (FCR_BREAKPOINTS[state.cls].includes(Math.round(at))) hints.unshift(`Breakpoint ${Math.round(at)}%`);
    if (player) text = fcrCard(text, fcrGain(player, value));
  }
  if (held > 0) hints.push(percent ? `Held +${Math.round(held)}%` : `Held +${Math.round(held)}`);
  // What the skill or passive does, in the card's hover box (HOR-8824): at the run's levels once picked.
  const lent = lentOf(boon, held + value, player);
  return {
    key: `boon:${key}`,
    icon: boon.kind === 'damage' ? DAMAGE_ICON[boon.element] : boon.kind === 'fcr' ? ('fcr' as PassiveId) : boon.id,
    title: boonTitle(card),
    subtitle,
    brief: RARITY_WORD[rarity],
    text,
    hint: hints.join(' · '),
    rarity,
    ...(lent && { lent }),
  };
}

/**
 * What a skill or passive boon at run levels `level` does, for D2's hover box (d2hud.ts lentLines): a skill's with her
 * +all skills on top, as gearSkills.ts casts an oskill's (gearCasts); a passive's at its levels alone. Null for a damage
 * or Faster Cast Rate boon, whose line says it all.
 */
function lentOf(boon: Boon, level: number, player?: Player): ChoiceView['lent'] | null {
  if (boon.kind === 'skill') return { id: boon.id, level, bonus: Math.max(0, player?.allSkills ?? 0) };
  if (boon.kind === 'passive') return { id: boon.id, level, bonus: 0 };
  return null;
}

/** The boon a held key names (boons.ts boonKey's inverse), or null for one this build doesn't know. */
function boonOfKey(key: string): Boon | null {
  const [kind, id] = key.split(':');
  if (kind === 'fcr') return { kind: 'fcr' };
  if (kind === 'damage' && Object.hasOwn(DAMAGE_TITLE, id)) return { kind: 'damage', element: id as Element };
  const cls = ownerClass(id);
  if (kind === 'skill' && cls && Object.hasOwn(ALL_SKILLS, id)) return { kind: 'skill', id: id as SkillId, cls };
  if (kind === 'passive' && cls && Object.hasOwn(CLASS_PASSIVES, id)) return { kind: 'passive', id: id as PassiveId, cls };
  return null;
}

/**
 * The boons the run holds, as the boon screen lists them in the skill tree's place (HOR-8726, the owner: the boons
 * "are not from the hero", so no tree of hers): each in the order first picked, its icon, its name in the best colour
 * it was picked in and its D2 line at the total ("+40% to Fire Skill Damage", "+5 to Teleport"), and a skill's or
 * passive's what it does at the levels held, for its hover box, as a card's (HOR-8937: lentOf, `player` her +all skills).
 */
export function heldBoons(state: BoonState, player?: Player): HeldBoons {
  const best = new Map<string, BoonRarity>();
  for (const pick of state.picks) {
    const was = best.get(pick.key);
    if (!was || BOON_RARITIES.indexOf(pick.rarity) > BOON_RARITIES.indexOf(was)) best.set(pick.key, pick.rarity);
  }
  const rows: HeldBoons['rows'] = [];
  for (const [key, rarity] of best) {
    const value = state.held[key] ?? 0;
    const boon = boonOfKey(key);
    if (!boon || !value) continue;
    const card = { boon };
    const icon = boon.kind === 'damage' ? DAMAGE_ICON[boon.element] : boon.kind === 'fcr' ? 'fcr' : boon.id;
    const lent = lentOf(boon, value, player);
    rows.push({ key: `boon:${key}`, icon, title: boonTitle(card), line: boonLine(card, value), rarity, ...(lent && { lent }) });
  }
  return { level: state.level, rows };
}
