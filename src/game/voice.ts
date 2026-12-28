/**
 * The hero's own D2 voice (HOR-177): the lines each class recorded (d2speech.mpq, and d2xtalk.mpq for the expansion's)
 * at the moments D2 has them. tools/extract-audio.ts files them as voice.<class>.<moment>; audio.ts speaks them.
 */

/**
 * Each moment the hero speaks at → the sounds.txt entries D2 plays there for class `c`, each with the rest of its group
 * (Group Size): the game picks one of them at random, as D2 does. A class without a line just stays silent.
 */
export const VOICE_LINES = {
  // "I can't carry any more", "I'm overburdened": an item the inventory has no room for. The Assassin's are named apart.
  inventoryFull: (c: string) => [`${c}_cantcarry_1`, `${c}_cant_carry`],
  // "Impossible", "I can't": gear the class can't use at all.
  impossible: (c: string) => [`${c}_impossible_1`],
  // Into the act's first wilderness, the Blood Moor and the Bloody Foothills. D2 has none for Acts II to IV.
  act1Enter: (c: string) => [`${c}_act1_find_wilderness`],
  act5Enter: (c: string) => [`${c}_act5_find_wilderness`],
  // The act boss falling: Andariel, Diablo and Baal. D2's heroes say nothing over Duriel or Mephisto.
  act1Boss: (c: string) => [`${c}_act1_complete_andariel`],
  act4Boss: (c: string) => [`${c}_act4_kill_diablo`],
  act5Boss: (c: string) => [`${c}_act5_defeat_baal`],
};

export type VoiceMoment = keyof typeof VOICE_LINES;

/** The audio.json key of a class's line for `moment` (voice.sorceress.inventoryFull). */
export function voiceKey(cls: string, moment: VoiceMoment) {
  return `voice.${cls}.${moment}`;
}

/** The moment act `index` (0 to 4) comes into view, or its boss falls, if D2 has a line for it. */
export function actMoment(index: number, at: 'Enter' | 'Boss'): VoiceMoment | null {
  const moment = `act${index + 1}${at}`;
  return moment in VOICE_LINES ? (moment as VoiceMoment) : null;
}

/**
 * Least time between two of a moment's lines, in seconds: walking over a full inventory's worth of loot, or clicking
 * at gear again and again, says it once in a while rather than every time. An act's lines come once a run anyway.
 */
export const VOICE_COOLDOWNS: Partial<Record<VoiceMoment, number>> = {
  inventoryFull: 12,
  impossible: 4,
};

/** Silence after a line before the next may start, in seconds. */
export const VOICE_GAP = 0.3;

/** One hero's voice: a line at a time, and each moment's not again until its cooldown is past. */
export class Voice {
  /** When the line speaking ends. */
  private until = -Infinity;
  private last = new Map<VoiceMoment, number>();

  /** Whether `moment`'s line may start at `now` (seconds, any clock that only goes forward). */
  free(moment: VoiceMoment, now: number) {
    const since = now - (this.last.get(moment) ?? -Infinity);
    return now >= this.until + VOICE_GAP && since >= (VOICE_COOLDOWNS[moment] ?? 0);
  }

  /** A line for `moment` started at `now` and lasts `length` seconds. */
  spoke(moment: VoiceMoment, now: number, length: number) {
    this.until = now + length;
    this.last.set(moment, now);
  }
}
