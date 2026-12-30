// Training ground presets (QoL suite #5): three ready-made setups (a boss at her best tier, a cow crowd, a fire-immune
// crowd) and three slots of her own, kept in this browser's localStorage and never in a save. Pure state & storage:
// Game.ts and the HUD apply a preset through setDummies / setTrainingTier, and cycle a dummy's immunity in one click.
import { DUMMY_COUNTS, DUMMY_KINDS, nextOf, trainingTiers, TRAINING_TIERS, type DummyCount, type DummyKind } from './trainingGround.ts';

export interface TrainingPreset {
  name: string;
  count: DummyCount;
  kind: DummyKind;
  tier: number;
  undying: boolean;
  builtin?: boolean;
}

/** How many saved slots she has. */
export const TRAINING_PRESET_SLOTS = 3;

/** localStorage key for the saved slots (client-only preference, never part of Save). */
export const STORAGE_KEY = 'd2s:trainingPresets';

/** What a kind is immune to, in the dummy order (trainingGround.ts DUMMY_KINDS): Hell Bovine none, then one per element. */
const IMMUNITY_LABELS: Record<DummyKind, string> = {
  hellbovine: 'None',
  deathmauler1: 'Lightning',
  reanimatedhorde1: 'Cold',
  bloodlord1: 'Fire',
  putriddefiler1: 'Poison',
  deathmauler4: 'Physical',
};

/** The nearest tier in `trainingTiers(open)` to `target` (defaults to `open` itself), for clamping a preset's tier. */
export function nearestTier(openTier: number, target = openTier): number {
  const tiers = trainingTiers(Number.isFinite(openTier) ? openTier : TRAINING_TIERS[0]);
  if (!Number.isFinite(target)) return tiers[0];
  let best = tiers[0];
  for (const tier of tiers) {
    if (Math.abs(tier - target) < Math.abs(best - target)) best = tier;
  }
  return best;
}

/** The three ready presets, their tiers clamped to `trainingTiers(openTier)`. */
export function builtinTrainingPresets(openTier: number): TrainingPreset[] {
  const best = nearestTier(openTier);
  return [
    { name: 'Boss (Best Tier)', count: 'boss', kind: 'hellbovine', tier: best, undying: true, builtin: true },
    {
      name: '50x Cows (T300)',
      count: 50,
      kind: 'hellbovine',
      tier: nearestTier(openTier, Math.min(300, openTier)),
      undying: true,
      builtin: true,
    },
    { name: '10x Fire Immune', count: 10, kind: 'bloodlord1', tier: best, undying: true, builtin: true },
  ];
}

/** The next dummy kind in DUMMY_KINDS, round to the first (hellbovine → deathmauler1 → ... → hellbovine). */
export function cycleDummyKind(current: DummyKind): DummyKind {
  return nextOf(DUMMY_KINDS, current);
}

/** What `kind` is immune to, for the HUD's one-click immunity button. */
export function dummyImmunityLabel(kind: DummyKind): string {
  return IMMUNITY_LABELS[kind] ?? 'None';
}

function isCount(value: unknown): value is DummyCount {
  return (DUMMY_COUNTS as readonly unknown[]).includes(value);
}

function isKind(value: unknown): value is DummyKind {
  return (DUMMY_KINDS as readonly unknown[]).includes(value);
}

function sanitizePreset(value: unknown): TrainingPreset | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (!isCount(raw.count) || !isKind(raw.kind)) return null;
  if (typeof raw.tier !== 'number' || !Number.isInteger(raw.tier) || raw.tier < 1) return null;
  if (typeof raw.undying !== 'boolean') return null;
  const preset: TrainingPreset = { name: raw.name, count: raw.count, kind: raw.kind, tier: raw.tier, undying: raw.undying };
  if (raw.builtin === true) preset.builtin = true;
  return preset;
}

function validSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < TRAINING_PRESET_SLOTS;
}

function readSlots(): unknown[] {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return [];
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSlots(slots: (TrainingPreset | null)[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // No storage (private window, blocked site data): the presets last this page only.
  }
}

/** The three saved slots, invalid or corrupt entries read as null; always length TRAINING_PRESET_SLOTS. */
export function loadTrainingPresets(): (TrainingPreset | null)[] {
  const stored = readSlots();
  return Array.from({ length: TRAINING_PRESET_SLOTS }, (_, slot) => sanitizePreset(stored[slot]));
}

/** Saves `preset` to `slot`, ignoring out-of-range slots and invalid presets. */
export function saveTrainingPreset(slot: number, preset: TrainingPreset): void {
  if (!validSlot(slot)) return;
  const clean = sanitizePreset(preset);
  if (!clean) return;
  const slots = loadTrainingPresets();
  slots[slot] = clean;
  writeSlots(slots);
}

/** Empties `slot`, ignoring out-of-range slots. */
export function clearTrainingPreset(slot: number): void {
  if (!validSlot(slot)) return;
  const slots = loadTrainingPresets();
  slots[slot] = null;
  writeSlots(slots);
}
