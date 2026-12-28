// The glow a hero restarted from level 99 wears for good (HOR-2278, docs/design/2026-10-22-one-hero.md): D2's full-set
// glow. In D2 1.14 a complete set's bonus (sets.txt, the property `state` with the parameter fullsetgeneric: Aldur's,
// Immortal King's, Tal Rasha's, Griswold's, M'avina's) gives the state fullsetgeneric (states.txt), which draws only its
// overlay1: overlay.txt's aura_fanatic, AuraFanatic.dcc, 20 frames of one direction at 25 a second, drawn before the
// unit (behind it) and added (Trans 3), with no light and no palette shift: its gold is the sprite's own browns and
// golds, brightened by the blend. The extractor takes it with the shared overlays (tools/extract-missiles.ts); Game.ts
// renderGlow draws it on the hero as a riding overlay (classes/upkeep.ts RidingOverlay). Sets are deferred (HOR-174):
// when they come, a full set would show the same glow, and whether the two share it is that ticket's call.

/** overlay.txt's row for D2's full-set glow (states.txt fullsetgeneric's overlay1). */
export const GLOW_OVERLAY = 'aura_fanatic';

/**
 * How strong it's drawn (HOR-2278, the user's review, 22 Oct: D2's full strength read as too loud on a hero who wears
 * it for good): its opacity over D2's additive blend (was 1), and its size against D2's sprite (was 1), smaller round
 * her and softer, D2's art and speed kept.
 */
export const GLOW_ALPHA = 0.55;
export const GLOW_SCALE = 0.8;

/** The camp's hover box over a hero who wears it, in gold under her name and level (HOR-2278). */
export const RESTARTED_AT_99 = 'Restarted at 99';
