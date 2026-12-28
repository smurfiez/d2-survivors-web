// VIDEO OPTIONS' SKILL EFFECTS (HOR-842): how solid the hero's own skills draw, for builds whose missiles, novas, fires
// and auras bury the field. Its slider runs from full (the default, D2's look) down to a faint MIN, never to nothing.
// Only what the hero's side casts fades: her skills, her gear's, her summons' and sentries' (effects.ts effectAlpha);
// monsters' attacks, items, labels and the HUD always draw in full, so danger still reads. A setting of this browser's,
// kept in localStorage as the volumes are. Effects take it as they're made, so a change shows from the next cast on.
const KEY = 'd2s:skill-effects';

/** The opacity at the slider's far left. */
export const MIN_EFFECT_OPACITY = 0.2;

let slider: number | null = null;

/** Where the slider sits, 0 to 1 (1, full, unless the player moved it). */
export function effectSlider(): number {
  if (slider === null) {
    let saved: number | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      saved = raw === null ? null : Number(raw);
    } catch {
      // No storage: full.
    }
    slider = saved !== null && Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : 1;
  }
  return slider;
}

/** Moves the slider, kept for next time where the browser lets it. */
export function setEffectSlider(value: number) {
  slider = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 1));
  try {
    if (slider === 1) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(slider));
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** The opacity the hero's effects draw at: 1 at full, MIN_EFFECT_OPACITY at the far left. */
export function effectOpacity(): number {
  return MIN_EFFECT_OPACITY + (1 - MIN_EFFECT_OPACITY) * effectSlider();
}

/** Forgets the cached setting, so the next read comes from storage again (tests). */
export function reloadEffectSetting() {
  slider = null;
}
