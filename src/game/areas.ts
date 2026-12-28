/**
 * Which D2 area's sound environment plays under the music. The acts' zones are D2 area names (Blood Moor, Far Oasis,
 * Kurast Bazaar), so tools/extract-audio.ts keys each levels.txt area's ambience by areaKey(name) and the game looks
 * the zone up by the same key: a zone an act adds later finds its ambience by itself.
 */

/**
 * The lair each act boss is fought in, by the boss's name, as levels.txt names it; it keeps its own environment once
 * the boss has come. Duriel's chamber hums like the Maggot Lair where the Tomb moaned.
 */
const LAIRS: Record<string, string> = {
  andariel: 'Catacombs Level 4',
  duriel: "Duriel's Lair",
  mephisto: 'Durance of Hate Level 3',
  diablo: 'Chaos Sanctuary',
  baal: 'Worldstone Chamber',
};

/**
 * A D2 area name as a lookup key: lower case, single-spaced, without a leading "The", so the acts' "Chaos Sanctuary"
 * finds "The Chaos Sanctuary". The extractor also files a multi-level area under its name without " level 1", so
 * "Catacombs" and "Worldstone Keep" find their first level.
 */
export function areaKey(name: string) {
  return name.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^the /, '');
}

/** The area whose ambience plays: the act boss's lair once it has come, else the phase's zone. */
export function ambienceArea(zone: string, boss: string | null) {
  return (boss && LAIRS[boss.toLowerCase()]) || zone;
}

/**
 * D2's day turns an area's ambience to its night (soundenviron.txt Night Ambience and Night Event, HOR-4949) from its
 * dusk to its dawn: from 180° of the day's angle (lighting.ts, HOR-4919: sunset) until 340° (the morning).
 */
export const NIGHT_SOUNDS: readonly [number, number] = [180, 340];
export function nightSounds(angle: number) {
  const a = ((angle % 360) + 360) % 360;
  return a >= NIGHT_SOUNDS[0] && a < NIGHT_SOUNDS[1];
}

/**
 * The track that plays (HOR-4949): an act's own (act1–act5) gives way to the area's song, its sound environment's
 * soundenviron.txt Song (the Catacombs' monastery, Kurast's, the ice caves'); a boss's, the camp's, Tristram's and the
 * side areas' stay as they are.
 */
export function areaTrack(track: string | null, song: string | undefined) {
  return track && song && /^act\d$/.test(track) ? song : track;
}
