// A tick's world in detail for a trace (HOR-7090, trace.ts), pure: no Node module, so a browser's page traces the same
// lines a Node page and a replay do (tools/harness/chaos.ts, HOR-8181).

/**
 * Keys that hold the drawing, the art or back-references: never the simulation's. And a monster's `dressAs`, the art it's
 * dressed as, which a page whose art came late picks later, as the checksum leaves it out (HOR-7724: the art-late audit's
 * only field outside the checksum to part).
 */
const SKIP = new Set(['dressAs', 'sprite', 'sprites', 'shadow', 'container', 'view', 'look', 'anim', 'anims', 'texture', 'world', 'parent', 'target', 'owner', 'source', 'label', 'labels', 'bar', 'glow', 'light', 'lying', 'played']);

/** `value`'s plain fields, `depth` levels down, as path=value lines. */
export function plain(value: unknown, depth = 2, prefix = '', out: string[] = []): string[] {
  if (value === null || value === undefined) return out;
  const t = typeof value;
  if (t === 'number' || t === 'boolean' || t === 'string') {
    // -0 named: the checksum hashes a number's bits, where -0 and 0 differ.
    out.push(`${prefix}=${t === 'number' ? (Object.is(value, -0) ? '-0' : Number(value).toPrecision(17)) : String(value)}`);
    return out;
  }
  if (t !== 'object' || depth < 0) return out;
  if (value instanceof Set) {
    out.push(`${prefix}=set(${[...value].map(String).sort().join(',')})`);
    return out;
  }
  if (value instanceof Map) {
    for (const [k, v] of value) plain(v, depth - 1, `${prefix}.${String(k)}`, out);
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return out;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SKIP.has(k) || typeof v === 'function') continue;
    plain(v, depth - 1, prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

/**
 * The hero, her build, the generator, each monster and each of her side's summons (`allies`: her minions and the
 * summons' bodies, minions.ts minionsOf and summonBodies.ts bodiesOf, which the checksum leaves out), as plain fields:
 * what a trace keeps a tick.
 */
export function detail(game: any, allies: readonly unknown[] = []): { hero: string[]; build: string[]; rng: number; monsters: string[][]; allies?: string[][] } {
  const world = game?.world;
  if (!world) return { hero: [], build: [], rng: 0, monsters: [] };
  // Each one's lines by their path, as the checksum sorts a thing's keys (checksum.ts plainFields): the order a field was
  // first set in isn't the simulation's (HOR-9403: a monster's every field there from its spawn moved them all).
  const hero = plain(world.player, 2).sort();
  const ids = (o: Record<string, { id?: string; name?: string } | null | undefined> | undefined) => Object.entries(o ?? {}).filter(([, i]) => i).map(([slot, i]) => `${slot}:${i!.id}`).sort().join(',');
  const cls = world.player?.cls;
  const build = [
    ...plain({ skills: game.build?.skills, passives: game.build?.passives, attributes: game.build?.attributes }, 3),
    `gearOn=${ids(game.gearOn)}`,
    `equipped=${ids(game.save?.equippedByClass?.[cls])}`,
    `inventory=${(game.save?.inventoryByClass?.[cls] ?? []).map((i: { id: string }) => i.id).sort().join(',')}`,
    `state=${game.state}`,
  ];
  const monsters = (world.enemies ?? []).map((e: unknown) => plain(e, 1).sort());
  return { hero, build, rng: world.random?.state ?? 0, monsters, allies: allies.map((a) => plain(a, 1).sort()) };
}

/**
 * Fields only drawn (the walk cycle's phase, a hit's flash, the sprite's facing, counted in its art's directions): left
 * out of the comparison, as the checksum leaves them.
 */
export const DRAWN = /(^|\.)(animTime|flash|hitFlash|blink|bob|sway|tint|alpha|frameTime|direction|shown|showing|walkFrames)=|(^|\.)stunMarks\./;

/** The first field where two details part: where, and both sides' lines. */
export function firstField(a: ReturnType<typeof detail>, b: ReturnType<typeof detail>, ignore = DRAWN): string | null {
  if (a.rng !== b.rng) return `rng ${a.rng} / ${b.rng}`;
  const lines = (x0: string[], y0: string[], what: string) => {
    const x = x0.filter((l) => !ignore.test(l));
    const y = y0.filter((l) => !ignore.test(l));
    const n = Math.max(x.length, y.length);
    for (let i = 0; i < n; i++) if (x[i] !== y[i]) return `${what}: ${x[i] ?? '(none)'}  /  ${y[i] ?? '(none)'}`;
    return null;
  };
  const hero = lines(a.hero, b.hero, 'hero');
  if (hero) return hero;
  const build = lines(a.build, b.build, 'build');
  if (build) return build;
  if (a.monsters.length !== b.monsters.length) return `monsters ${a.monsters.length} / ${b.monsters.length}`;
  for (let m = 0; m < a.monsters.length; m++) {
    const d = lines(a.monsters[m], b.monsters[m], `monster ${m}`);
    if (d) return d;
  }
  const allies = [a.allies ?? [], b.allies ?? []];
  if (allies[0].length !== allies[1].length) return `allies ${allies[0].length} / ${allies[1].length}`;
  for (let m = 0; m < allies[0].length; m++) {
    const d = lines(allies[0][m], allies[1][m], `ally ${m}`);
    if (d) return d;
  }
  return null;
}

/** One number for a tick's whole detail (drawn fields left out): what a long run's trace keeps, a tick each. */
export function detailHash(game: any, ignore = DRAWN, allies: readonly unknown[] = []): number {
  const d = detail(game, allies);
  let h = 0x811c9dc5;
  const feed = (line: string) => {
    if (ignore.test(line)) return;
    for (let i = 0; i < line.length; i++) h = Math.imul(h ^ line.charCodeAt(i), 0x01000193) >>> 0;
    h = Math.imul(h ^ 10, 0x01000193) >>> 0;
  };
  feed(`rng=${d.rng}`);
  d.hero.forEach(feed);
  d.build.filter((l) => !l.startsWith('state=')).forEach(feed);
  d.monsters.forEach((m, i) => {
    feed(`#${i}`);
    m.forEach(feed);
  });
  d.allies?.forEach((m, i) => {
    feed(`@${i}`);
    m.forEach(feed);
  });
  return h;
}

/** FNV-1a of some lines. */
export function hashLines(lines: string[], ignore = DRAWN) {
  let h = 0x811c9dc5;
  for (const line of lines) {
    if (ignore.test(line)) continue;
    for (let i = 0; i < line.length; i++) h = Math.imul(h ^ line.charCodeAt(i), 0x01000193) >>> 0;
    h = Math.imul(h ^ 10, 0x01000193) >>> 0;
  }
  return h;
}

/** The monsters a full trace has written whole once (lineOf's `born`). */
const traced = new WeakSet<object>();

/**
 * A tick's trace line (trace.ts traceLine's, which reads its switches from the environment): the checksum and its
 * sections, the state and the detail as one number; `floor` each pickup on the floor as one number; `full` the turn and
 * the detail too, each monster as one number with its timing fields in clear, each system's state as one number, and
 * `spelled` those systems' fields in full. Pure, so a browser's page traces the same lines (chaos.ts, HOR-8181).
 */
export function lineOf(game: any, sum: Record<string, number>, turn: unknown, allies: readonly unknown[], states: readonly (readonly [string, unknown])[], { floor: withFloor = false, full = false, spelled = [] as string[] } = {}): string {
  const floor = withFloor && game.world ? { fl: (game.world.pickups as any[]).map((k) => hashLines([`${k.kind} ${k.x} ${k.y} ${k.value} ${k.dead} ${k.item ? (game.world.runIds?.ids.get(k.item) ?? 0) : ''}`]).toString(36)) } : {};
  if (!full) return JSON.stringify({ ...sum, dh: detailHash(game, DRAWN, allies), state: game.state, ...floor });
  const d = detail(game, allies);
  // Each monster as one number and its few fields that time what it does, in clear: enough to name which parted and how.
  const brief = (e: any) => `${e.type?.id} ${e.mode} t=${e.modeTime} f=${e.frame} life=${e.life} ${e.x},${e.y}`;
  const monsters = d.monsters.map((m, i) => [`#${hashLines(m)} ${brief(game.world.enemies[i])}`]);
  // Each monster's every field on the tick it's first traced (born, or the trace's first tick): what a parting at a
  // spawn differs in, which its one number can't say (HOR-8181).
  const born: string[][] = [];
  (game.world.enemies as object[]).forEach((e, i) => {
    if (traced.has(e)) return;
    traced.add(e);
    born.push([`#${i}`, ...d.monsters[i]]);
  });
  const systems = states.map(([name, value]) => `${name}=${hashLines(plain(value, 4))}`);
  const named = spelled.length ? Object.fromEntries(states.filter(([name]) => spelled.includes(name)).map(([name, value]) => [name, plain(value, 4)])) : undefined;
  return JSON.stringify({ ...sum, dh: detailHash(game, DRAWN, allies), state: game.state, turn: JSON.stringify(turn), detail: { ...d, monsters, born, systems, ...(named && { named }) } });
}
