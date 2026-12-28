import { FARM_LENGTH, FARM_NAME } from './acts/cows.ts';
import { ACT_LENGTH, ACTS, type ActDef } from './acts/index.ts';
import { UBERS, type UberLevel } from './acts/pandemonium.ts';

/**
 * Which D2 area each stretch of an act looks like (HOR-146): its floor (tools/extract-tiles.ts, by area id) and its
 * scattered scenery (tools/extract-scenery.ts, by set name). Each act phase's zone names its D2 area; a zone that
 * stands for more than one of D2's areas on the way (the Dark Wood runs on into the Black Marsh, Tamoe Highland up to
 * the Monastery Gate) splits its time evenly between them. Neighbouring areas that share a floor and a set don't
 * change at all; the others blend from one look to the next (Game.ts).
 */
export interface Area {
  /** The D2 area's name, for the HUD. */
  name: string;
  /** Floor tiles by tiles.json area id. */
  floor: string;
  /** Scattered scenery by scenery.json set name; null stands bare (the Arcane Sanctuary's floating floor). */
  scenery: string | null;
  /** A floor to show while `floor` isn't extracted yet (an extraction from before it was added): Game.floorOf. */
  standIn?: string;
}

const area = (name: string, floor: string, scenery: string | null): Area => ({ name, floor, scenery });

/**
 * The Moo Moo Farm (HOR-215, acts/cows.ts): levels.txt LevelType 2, "Act 1 - Wilderness", the Blood Moor's own, so it
 * keeps Act I's wilderness scenery. Its floor is tools/extract-tiles.ts's moo-moo-farm; until an extraction has that,
 * the Cold Plains' trodden grass stands in.
 */
export const FARM_AREA: Area = { name: FARM_NAME, floor: 'moo-moo-farm', scenery: 'moor', standIn: 'cold-plains' };

/** The farm as one stretch, on the way out of act `act` (0-based); nothing in it changes look. */
export function farmStretch(act: number): Stretch {
  return { area: FARM_AREA, start: 0, end: FARM_LENGTH, act, index: -1 };
}

/**
 * The Pandemonium levels (HOR-6176, acts/pandemonium.ts), by their levels.txt LevelType: Matron's Den's Act 1 - Crypt
 * floor (tools/extract-tiles.ts matrons-den; the Catacombs' stands in for an extraction without it) among the
 * Catacombs' scenery, the Forgotten Sands' Act 2 - Desert, the desert's own, and the Furnace of Pain's Act 5 - Lava,
 * whose tiles are the Chaos Sanctuary's slabs and the River of Flame's lava scenery.
 */
export const UBER_AREAS: Record<UberLevel, Area> = {
  matron: { name: UBERS.matron.name, floor: 'matrons-den', scenery: 'catacombs', standIn: 'catacombs' },
  sands: area(UBERS.sands.name, 'desert', 'desert'),
  furnace: area(UBERS.furnace.name, 'chaos-sanctuary', 'lava'),
};

/** A Pandemonium level as one stretch of its uber's act, which never changes look, as the farm's. */
export function uberStretch(level: UberLevel): Stretch {
  return { area: UBER_AREAS[level], start: 0, end: Infinity, act: UBERS[level].act, index: -1 };
}

/** Tools of the Trade's run (HOR-8111, craftRun.ts) as one stretch of Act IV that never changes look: the River of Flame. */
export function craftStretch(): Stretch {
  return { area: ZONES['River of Flame'] as Area, start: 0, end: Infinity, act: 3, index: -1 };
}

/**
 * The training ground (HOR-3185, trainingGround.ts) as one stretch of Act V that never changes look: the Arreat Summit,
 * D2's plateau where the Ancients test a hero's worth.
 */
export function trainingStretch(): Stretch {
  return { area: ZONES['Arreat Summit'] as Area, start: 0, end: Infinity, act: 4, index: -1 };
}

/** By act phase zone (acts/act*.ts): the area, or the areas it walks through in turn. */
const ZONES: Record<string, Area | Area[]> = {
  'Blood Moor': area('Blood Moor', 'blood-moor', 'moor'),
  'Cold Plains': area('Cold Plains', 'cold-plains', 'plains'),
  'Stony Field': area('Stony Field', 'stony-field', 'stony'),
  'Dark Wood': [area('Dark Wood', 'dark-wood', 'wood'), area('Black Marsh', 'black-marsh', 'marsh')],
  'Tamoe Highland': [area('Tamoe Highland', 'tamoe-highland', 'highland'), area('Monastery Gate', 'monastery', 'monastery')],
  Catacombs: area('Catacombs', 'catacombs', 'catacombs'),

  'Rocky Waste': area('Rocky Waste', 'rocky-waste', 'desert'),
  'Dry Hills': area('Dry Hills', 'desert', 'hills'),
  'Far Oasis': area('Far Oasis', 'desert', 'oasis'),
  'Lost City': area('Lost City', 'lost-city', 'lost-city'),
  'Valley of Snakes': area('Valley of Snakes', 'desert', 'desert'),
  'Claw Viper Temple': area('Claw Viper Temple', 'tomb', 'tomb'),
  'Arcane Sanctuary': area('Arcane Sanctuary', 'arcane', null),
  "Tal Rasha's Tomb": area("Tal Rasha's Tomb", 'tomb', 'tomb'),

  'Spider Forest': area('Spider Forest', 'spider-forest', 'jungle'),
  'Great Marsh': area('Great Marsh', 'great-marsh', 'great-marsh'),
  'Flayer Jungle': area('Flayer Jungle', 'flayer-jungle', 'jungle'),
  'Lower Kurast': area('Lower Kurast', 'lower-kurast', 'kurast'),
  'Kurast Bazaar': area('Kurast Bazaar', 'kurast', 'kurast'),
  'Upper Kurast': area('Upper Kurast', 'kurast', 'kurast'),
  'Kurast Causeway': area('Kurast Causeway', 'causeway', 'kurast'),
  Travincal: area('Travincal', 'kurast', 'kurast'),
  'Durance of Hate': area('Durance of Hate', 'durance', 'durance'),

  'Outer Steppes': area('Outer Steppes', 'outer-steppes', 'steppes'),
  'Plains of Despair': area('Plains of Despair', 'plains-of-despair', 'steppes'),
  'City of the Damned': area('City of the Damned', 'city-of-the-damned', 'steppes'),
  'River of Flame': area('River of Flame', 'river-of-flame', 'lava'),
  'Chaos Sanctuary': area('Chaos Sanctuary', 'chaos-sanctuary', 'chaos'),

  'Bloody Foothills': area('Bloody Foothills', 'bloody-foothills', 'siege'),
  'Frigid Highlands': area('Frigid Highlands', 'frigid-highlands', 'snowfield'),
  'Arreat Plateau': area('Arreat Plateau', 'arreat-plateau', 'snowfield'),
  'Crystalline Passage': area('Crystalline Passage', 'crystalline-passage', 'ice'),
  'Frozen River': area('Frozen River', 'frozen-river', 'ice'),
  "Nihlathak's Temple": area("Nihlathak's Temple", 'nihlathak-temple', 'temple'),
  'Halls of Vaught': area('Halls of Vaught', 'nihlathak-temple', 'temple'),
  'Glacial Trail': area('Glacial Trail', 'glacial-trail', 'snowfield'),
  'Frozen Tundra': area('Frozen Tundra', 'frigid-highlands', 'snowfield'),
  "Ancients' Way": area("Ancients' Way", 'glacial-trail', 'snowfield'),
  'Arreat Summit': area('Arreat Summit', 'arreat-summit', 'summit'),
  'Worldstone Keep': area('Worldstone Keep', 'worldstone-keep', 'keep'),
  'Throne of Destruction': area('Throne of Destruction', 'worldstone-keep', 'keep'),
};

/**
 * The scenery sets of D2's Act I wilderness, the Blood Moor to Tamoe Highland, where its dirt paths run (HOR-4918,
 * paths.ts); the Moo Moo Farm's is the Blood Moor's. Each set's paths join its own rooms.
 */
export const PATH_SETS = new Set(['moor', 'plains', 'stony', 'wood', 'marsh', 'highland']);

/** The set whose paths area floor `floor` shows, or null if it shows none (an area outside Act I's wilds and the farm). */
export function pathSetOf(floor: string): string | null {
  for (const a of [FARM_AREA, ...Object.values(ZONES).flat()]) if (a.floor === floor && a.scenery && PATH_SETS.has(a.scenery)) return a.scenery;
  return null;
}

/** A stretch of an act in one area: act-time seconds [start, end). */
export interface Stretch {
  area: Area;
  start: number;
  end: number;
  /** Its act (0-based) and place in the act, which tells two stretches of one area apart. */
  act: number;
  index: number;
}

const stretchesOf = new Map<ActDef, Stretch[]>();

/** An act's stretches in order: its phases' zones run together, then split between the areas a zone walks through. */
export function actStretches(index: number): Stretch[] {
  const act = ACTS[index];
  let stretches = stretchesOf.get(act);
  if (stretches) return stretches;
  const runs: { zone: string; start: number; end: number }[] = [];
  let start = 0;
  for (const phase of act.phases) {
    const end = phase.until * 60;
    const zone = phase.zone ?? act.zone;
    const last = runs[runs.length - 1];
    if (last && last.zone === zone) last.end = end;
    else runs.push({ zone, start, end });
    start = end;
  }
  stretches = [];
  for (const run of runs) {
    const areas = [ZONES[run.zone] ?? area(run.zone, '', null)].flat();
    // The act's last zone runs on through the boss fight: split it by the act's length instead.
    const length = (Number.isFinite(run.end) ? run.end : Math.max(ACT_LENGTH, run.start + 60)) - run.start;
    areas.forEach((a, i) => {
      const from = run.start + (length * i) / areas.length;
      const to = i === areas.length - 1 ? run.end : run.start + (length * (i + 1)) / areas.length;
      stretches!.push({ area: a, start: from, end: to, act: index, index: stretches!.length });
    });
  }
  stretchesOf.set(act, stretches);
  return stretches;
}

/** The stretch the act is in `actTime` seconds in. */
export function stretchAt(act: number, actTime: number): Stretch {
  const stretches = actStretches(act);
  return stretches.find((s) => actTime < s.end) ?? stretches[stretches.length - 1];
}

/** The next stretch that looks different, in this act or (from its last) the next one's first, if any. */
export function nextLook(current: Stretch): Stretch | null {
  const stretches = actStretches(current.act);
  for (const s of stretches.slice(current.index + 1)) if (!sameLook(s.area, current.area)) return s;
  if (current.act + 1 < ACTS.length && current.index === stretches.length - 1) return actStretches(current.act + 1)[0];
  return null;
}

export function sameLook(a: Area, b: Area) {
  return a.floor === b.floor && a.scenery === b.scenery;
}
