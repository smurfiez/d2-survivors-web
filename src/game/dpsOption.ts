// The HUD's damage a second (HOR-2583, d2hud.ts damageRows): OFF, SIMPLE (the damage a second in all) or DETAILED (by
// skill as well), under the run's rows at the top right. Options' SHOW DAMAGE, L, the pad's right stick click and a tap
// on the run's clock step through them. A setting of this browser's, kept in localStorage as SHOW ITEMS is
// (showItems.ts). OFF by default.
const KEY = 'd2s:show-damage';

export const DPS_MODES = ['off', 'simple', 'detailed'] as const;
export type DpsMode = (typeof DPS_MODES)[number];

/** Each mode's word on Options' line: SHOW DAMAGE: OFF. */
export const DPS_MODE_NAMES: Record<DpsMode, string> = { off: 'OFF', simple: 'SIMPLE', detailed: 'DETAILED' };

let mode: DpsMode | null = null;

/** How the HUD shows the damage a second. */
export function dpsOption(): DpsMode {
  if (mode === null) {
    try {
      const kept = localStorage.getItem(KEY);
      mode = (DPS_MODES as readonly string[]).includes(kept ?? '') ? (kept as DpsMode) : 'off';
    } catch {
      mode = 'off';
    }
  }
  return mode;
}

/** Sets it, kept for next time where the browser lets it. */
export function setDpsOption(value: DpsMode) {
  mode = value;
  try {
    if (value === 'off') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** The next mode: OFF, SIMPLE, DETAILED, then OFF again. */
export function nextDpsMode(value: DpsMode = dpsOption()): DpsMode {
  return DPS_MODES[(DPS_MODES.indexOf(value) + 1) % DPS_MODES.length];
}
