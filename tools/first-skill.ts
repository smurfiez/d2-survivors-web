/**
 * The skill each class started a run with before HOR-420, for the tools that open the game with ?class= and wait for it
 * to play (the perf runs, after-baal.ts): `?first=` (config.ts) takes the run's first card as it, so no card holds the
 * run, and their runs stay what they measured before.
 */
export const FIRST_SKILL: Record<string, string> = {
  amazon: 'magicArrow',
  assassin: 'fireTrauma',
  barbarian: 'doubleSwing',
  druid: 'firestorm',
  necromancer: 'raiseSkeleton',
  paladin: 'blessedHammer',
  sorceress: 'fireBolt',
};

/** `first=<skill>` for `cls`'s query, or nothing for a class it doesn't know. */
export const firstQuery = (cls: string) => (FIRST_SKILL[cls] ? `&first=${FIRST_SKILL[cls]}` : '');
