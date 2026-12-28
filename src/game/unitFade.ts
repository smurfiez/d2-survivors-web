// VIDEO OPTIONS' SUMMONS and MERCENARY (HOR-8666): how solid the hero's summons and her mercenary draw, for a crowded
// screen where her own skeletons, wolves or hireling hide the monsters around her. Each slider runs as SKILL EFFECTS'
// does (effectOpacity.ts): from full (the default, D2's look) down to a faint MIN_EFFECT_OPACITY, never to nothing, so
// she still sees where they stand. The hero, monsters and loot always draw in full. A setting of this browser's, kept in
// localStorage as the volumes are, read by the sprites as they're drawn each frame: never the world's, so a run and its
// replay go the same whatever it says.
import { MIN_EFFECT_OPACITY } from './effectOpacity.ts';

/** Which of the hero's units a slider fades. */
export type UnitFade = 'summons' | 'merc';

const KEYS: Record<UnitFade, string> = { summons: 'd2s:summons-fade', merc: 'd2s:merc-fade' };

const sliders: Record<UnitFade, number | null> = { summons: null, merc: null };

/** Where `which`'s slider sits, 0 to 1 (1, full, unless the player moved it). */
export function unitSlider(which: UnitFade): number {
  let slider = sliders[which];
  if (slider === null) {
    let saved: number | null = null;
    try {
      const raw = localStorage.getItem(KEYS[which]);
      saved = raw === null ? null : Number(raw);
    } catch {
      // No storage: full.
    }
    slider = saved !== null && Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : 1;
    sliders[which] = slider;
  }
  return slider;
}

/** Moves `which`'s slider, kept for next time where the browser lets it. */
export function setUnitSlider(which: UnitFade, value: number) {
  const slider = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 1));
  sliders[which] = slider;
  try {
    if (slider === 1) localStorage.removeItem(KEYS[which]);
    else localStorage.setItem(KEYS[which], String(slider));
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** The opacity `which` draws at: 1 at full, MIN_EFFECT_OPACITY at the far left. */
export function unitOpacity(which: UnitFade): number {
  return MIN_EFFECT_OPACITY + (1 - MIN_EFFECT_OPACITY) * unitSlider(which);
}

/** The opacity the hero's summons draw at (minions.ts, companions.ts, the Druid's spirits and vines, Hydras, traps). */
export const summonOpacity = () => unitOpacity('summons');

/** The opacity her mercenary draws at (merc.ts). */
export const mercOpacity = () => unitOpacity('merc');

/** Forgets the cached settings, so the next read comes from storage again (tests). */
export function reloadUnitFades() {
  sliders.summons = null;
  sliders.merc = null;
}
