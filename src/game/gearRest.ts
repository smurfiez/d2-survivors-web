// GEAR SKILLS RESTED (HOR-4539): a skill the hero's gear casts on its own (another class's from an oskill, as Enigma's
// Teleport, or a charge's) shows on the skill strip's last row (d2hud.ts), and a right-click or a finger's long press
// rests it as one of her own skills rests (HOR-373): it casts nothing until taken up again (gearSkills.ts). Kept in the
// save by class, not in the run, so a rested Teleport stays rested run after run and through a change of armour.
import type { ClassName } from './classes/kit.ts';
import type { Save } from './meta.ts';

/** The skills `cls`'s gear casts that the player rested, by skill id. */
export function gearRested(save: Pick<Save, 'gearRested'>, cls: ClassName): readonly string[] {
  return save.gearRested?.[cls] ?? [];
}

/** Rests `id` from `cls`'s gear, or takes it up again; true if it's rested now. */
export function toggleGearRest(save: Pick<Save, 'gearRested'>, cls: ClassName, id: string): boolean {
  const was = gearRested(save, cls);
  const rested = !was.includes(id);
  const now = rested ? [...was, id] : was.filter((r) => r !== id);
  const { [cls]: _, ...rest } = save.gearRested ?? {};
  if (now.length) save.gearRested = { ...rest, [cls]: now };
  else if (Object.keys(rest).length) save.gearRested = rest;
  else delete save.gearRested;
  return rested;
}

/** Save.gearRested as it makes sense: a known class's list of skill ids, each once; the rest dropped. */
export function readGearRested(raw: unknown, classes: readonly string[]): Save['gearRested'] | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const read: NonNullable<Save['gearRested']> = {};
  for (const [cls, list] of Object.entries(raw)) {
    if (!classes.includes(cls) || !Array.isArray(list)) continue;
    const ids = [...new Set(list.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length < 64))];
    if (ids.length) read[cls as ClassName] = ids;
  }
  return Object.keys(read).length ? read : undefined;
}
