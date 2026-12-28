/**
 * Where the four pieces of a Bone Prison (monstats boneprison1–4) stand round what they cage (HOR-920).
 *
 * D2 raises them a subtile off on each diagonal of its floor: D2Game's sub_6FC6A810 (D2MOO MonsterSpawn.cpp, called by
 * DiabPrison's SKILLS_SrvDo104) spawns boneprison1 to 4 at (+1, +1), (+1, -1), (-1, -1) and (-1, +1) subtiles from the
 * target. On screen that's one in front, one to the right, one behind and one to the left; each piece's art hangs off
 * its spot towards the rest, so together they close a ring. Stood further apart, or round the wrong way, the tusks
 * scattered wide of the hero.
 */
const SUBTILE_OFFSETS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

/** A subtile along either floor axis: 16 px across the screen and 8 down (sprites.ts SUBTILE_AXIS). */
const AXIS = 16;

/** The spots, in order boneprison1 to 4, round (x, y); `spread` times D2's apart, for one larger than a hero. */
export function prisonSpots(x: number, y: number, spread = 1): { x: number; y: number }[] {
  const step = AXIS * spread;
  return SUBTILE_OFFSETS.map(([fx, fy]) => ({ x: x + (fx - fy) * step, y: y + ((fx + fy) * step) / 2 }));
}
