// What monsters have left on the hero, for the HUD's debuff row (HOR-1722): one D2 skill icon each, the seconds left
// under it, and a hover (a tap on a phone) that names it and says what it does. D2 1.14 draws no state icons; the icon
// is the D2 skill that casts the same state (a curse its own, Holy Freeze and Conviction the Paladin's auras), or the
// nearest one for an element's: Poison Nova for poison, Frost Nova for a chill, Glacial Spike for a freeze, Clay Golem
// for a web's slow (D2's "slowed" state, which the golem's blow casts too) and Warmth, D2's mana skill, for Mana Burn.
// The hero keeps her green and blue tints and the curse over her head (playerAfflictions.ts).
import { AMPLIFY_RESIST, DECREPIFY_RESIST } from './playerAfflictions.ts';
import type { Afflictions } from './types.ts';

/** Under a Holy Freeze's slow, for a hero who can't be frozen (HOR-2991). */
const NOT_STOPPED = "Cannot Be Frozen doesn't stop an aura";

export type DebuffId = 'poison' | 'chill' | 'frozen' | 'amplify' | 'decrepify' | 'conviction' | 'holyFreeze' | 'webbed' | 'manaBurn';

export interface DebuffView {
  id: DebuffId;
  /** The D2 skill whose icon it wears (ui.json skillIcons, by D2's name). */
  icon: string;
  /** Its name, in D2's words where D2 has one. */
  name: string;
  /** What it does to her, the line under its name. */
  effect: string;
  /** Why a stat of hers doesn't stop it, a line under that, where players read it as the stat failing. */
  note?: string;
  /** Seconds left. */
  left: number;
}

/**
 * The hero's debuffs on now, the one that lasts longest first; none, an empty row. Asked every frame: a line is made
 * only for a debuff that's on, and most frames she carries none.
 */
export function heroDebuffs(a: Afflictions, poisonTaken = 1, cannotBeFrozen = false): DebuffView[] {
  const out: DebuffView[] = [];
  const add = (id: DebuffId, left: number, icon: string, name: string, effect: string, note?: string) => out.push({ id, icon, name, effect, left, ...(note ? { note } : {}) });
  // What she takes a second: the dose after her Damage Reduced and Poison Resist (`poisonTaken`, Game.ts), as her life falls.
  if (a.poison.left > 0) add('poison', a.poison.left, 'Poison Nova', 'Poisoned', `${Math.max(1, Math.round(a.poison.dps * poisonTaken))} poison damage a second`);
  if (a.frozen > 0) add('frozen', a.frozen, 'Glacial Spike', 'Frozen', 'You cannot move');
  // Cannot Be Frozen keeps every chill and freeze off her, so a chill she still carries is Duriel's Holy Freeze, and a
  // Holy Freeze slows her through it, as D2's does. The hover says so: players wearing Raven Frost read the slow as
  // the stat failing (HOR-2991).
  if (a.chill > 0 && cannotBeFrozen) add('chill', a.chill, 'Holy Freeze', 'Holy Freeze', 'Slowed, not frozen', NOT_STOPPED);
  else if (a.chill > 0) add('chill', a.chill, 'Frost Nova', 'Chilled', 'Slowed by the cold');
  if (a.amplify > 0) add('amplify', a.amplify, 'Amplify Damage', 'Amplify Damage', `Damage Reduced -${AMPLIFY_RESIST}%`);
  if (a.decrepify > 0) add('decrepify', a.decrepify, 'Decrepify', 'Decrepify', `Damage Reduced -${DECREPIFY_RESIST}%, and slowed`);
  if (a.conviction && (a.convictionLeft ?? 0) > 0) add('conviction', a.convictionLeft!, 'Conviction', 'Conviction', `-${Math.round(a.conviction)}% to fire, cold and lightning resistance`);
  if (a.holyFreeze && (a.holyFreezeLeft ?? 0) > 0) {
    const slower = Math.round(a.holyFreeze);
    add('holyFreeze', a.holyFreezeLeft!, 'Holy Freeze', 'Holy Freeze', cannotBeFrozen ? `${slower}% slower, not frozen` : `${slower}% slower`, cannotBeFrozen ? NOT_STOPPED : undefined);
  }
  if ((a.webbed ?? 0) > 0) add('webbed', a.webbed!, 'Clay Golem', 'Slowed', 'Caught in a web');
  if ((a.manaBurnShown ?? 0) > 0) add('manaBurn', a.manaBurnShown!, 'Warmth', 'Mana Burn', 'Your skills recharge later');
  return out.length > 1 ? out.sort((x, y) => y.left - x.left) : out;
}

/** The seconds under an icon: whole, rounded up, so it reads 1 until it goes. */
export const debuffSeconds = (left: number) => String(Math.max(1, Math.ceil(left)));
