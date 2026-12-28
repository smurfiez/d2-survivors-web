// D2 lifts a building's roof while the hero stands inside it (HOR-1311): its roof tiles aren't drawn until she's out
// again, where a faded roof over a faded wall (HOR-1258) still left only a fifth of her showing. Its walls keep their
// fade. A roof tile lies over its cell (tools/presets.ts: a piece's x, y is its cell's centre), so she's inside a
// building while she stands on one of its roof's cells.

/** The isometric cell (160 × 80) a world point is on: cell (u, v) is centred on ((u - v) * 80, (u + v) * 40). */
export function cellOf(x: number, y: number) {
  return { u: Math.round((x / 80 + y / 40) / 2), v: Math.round((y / 40 - x / 80) / 2) };
}

/** Which buildings' roofs to lift: those with a roof piece on the hero's cell. `building` names a piece's building. */
export function liftedRoofs<T extends { x: number; y: number }>(roofs: Iterable<T>, hero: { x: number; y: number }, building: (piece: T) => string | undefined) {
  const at = cellOf(hero.x, hero.y);
  const lifted = new Set<string>();
  for (const piece of roofs) {
    const id = building(piece);
    if (id === undefined || lifted.has(id)) continue;
    const cell = cellOf(piece.x, piece.y);
    if (cell.u === at.u && cell.v === at.v) lifted.add(id);
  }
  return lifted;
}

/**
 * A map's roof pieces as buildings (the camp's one DS1 holds them all): those whose cells touch, side or corner, are one
 * roof. Each piece's building, by its index.
 */
export function roofBuildings(roofs: readonly { x: number; y: number }[]): string[] {
  const cells = roofs.map((r) => cellOf(r.x, r.y));
  const index = new Map<string, number[]>();
  cells.forEach((c, i) => {
    const key = `${c.u},${c.v}`;
    index.set(key, [...(index.get(key) ?? []), i]);
  });
  const out: string[] = new Array(roofs.length);
  let next = 0;
  for (let i = 0; i < roofs.length; i++) {
    if (out[i] !== undefined) continue;
    const id = String(next++);
    const queue = [i];
    out[i] = id;
    for (let j = queue.shift(); j !== undefined; j = queue.shift()) {
      const { u, v } = cells[j];
      for (let du = -1; du <= 1; du++) {
        for (let dv = -1; dv <= 1; dv++) {
          for (const k of index.get(`${u + du},${v + dv}`) ?? []) {
            if (out[k] !== undefined) continue;
            out[k] = id;
            queue.push(k);
          }
        }
      }
    }
  }
  return out;
}
