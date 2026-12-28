// A batch's sub-hashes (HOR-8019, after HOR-8070's parts and fineCheck.ts's numbers): a hash of each field the checksum's
// `heroes` and `build` parts hash, so a replay that parts there names the field. The parts say only "heroes, build", and
// the finer numbers sum a field's numbers and count a string by its length: on 17 Nov a player's honest Assassin parted in
// those two parts alone, every number the same, so a string, a flag or a key was apart and nothing could say which.
// The run's end batch also hashes the systems one by one, the floor by kind, the side and the clock's act, so a world
// that changes on the win screen after the last tick (a player's rAb2x) names its field too.
//
// Read alone, as the checksum is (checksum.ts plainFields): nothing here makes state, so a page that takes a batch
// plays on as one that doesn't, and its replay reads the same at the batch's tick. Moderation reads it; never a player.
import { plainFields, sumStates, type SumBeside } from './checksum.ts';
import type { World } from './types.ts';

/** FNV-1a as checksum.ts's (numbers as float64 bits, strings by their UTF-16 units and length): one field's hash. */
function hashOf(value: unknown, depth: number): number {
  let h = 0x811c9dc5;
  const view = new DataView(new ArrayBuffer(8));
  const num = (v: number | boolean | undefined | null) => {
    view.setFloat64(0, typeof v === 'number' ? v : v ? 1 : 0);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193) >>> 0;
  };
  const str = (s: string | undefined | null) => {
    const t = s ?? '';
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ (t.charCodeAt(i) & 0xff), 0x01000193) >>> 0;
    num(t.length);
  };
  plainFields({ num, str }, value, depth);
  return h >>> 0;
}

/** A sub-hash's key: its group, a dot, the field (online/src/batchCheck.ts SUB_KEY holds the same form). */
const keyOf = (group: string, field: string) => `${group}.${field.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40)}`;

/**
 * Each top-level field of `value` (an object) hashed `depth` levels down, as plainFields walks it: the keys it skips
 * (drawing, art, references) are skipped here by hashing each field through it, which leaves them out alike.
 */
function fieldsOf(out: Record<string, number>, group: string, value: unknown, depth: number) {
  if (!value || typeof value !== 'object') return;
  // plainFields of a one-key record: that field alone, under the same rules (a skipped key hashes as an empty record).
  for (const key of Object.keys(value as object).sort()) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === 'function') continue;
    const h = hashOf({ [key]: v }, depth + 1);
    // A skipped key (SKIP, DRAWN, `__`) hashes as the empty record's: left out.
    if (h === EMPTY) continue;
    out[keyOf(group, key)] = h;
  }
}

/** The empty record's hash: what a field plainFields skips comes to. */
const EMPTY = hashOf({}, 1);

/**
 * The sub-hashes of `world` (HOR-8019): `h.` each field of the hero (two levels down, as the `heroes` part), and her
 * afflictions, shield and belt; `b.` each field of her build and growth (as the `build` part), and `b.skillIds`, her
 * skills' ids and levels without their cooldowns (an evolution, a respec, which change no number). With `end` (the run's
 * end batch) also `sy.` each system's state, `fl.` the floor's pickups by kind, `al.` her mercenary and summons, and
 * `c.act`/`c.actStart`.
 */
export function subHashes(world: World, beside: SumBeside, end = false): Record<string, number> {
  const out: Record<string, number> = {};
  fieldsOf(out, 'h', world.player, 1);
  out['h._afflictions'] = hashOf(world.afflictions, 2);
  out['h._shield'] = hashOf(world.shield ? { mana: world.shield.mana, max: world.shield.max } : null, 1);
  out['h._belt'] = hashOf(world.belt ? { rows: world.belt.rows, columns: world.belt.columns } : null, 2);
  const g = beside.growth;
  if (g) fieldsOf(out, 'b', { xp: Math.floor(g.xp), growthLevel: g.level, pendingLevelUps: g.pendingLevelUps, pendingChests: g.pendingChests.length }, 1);
  const b = beside.build;
  if (b) {
    fieldsOf(out, 'b', { level: b.level, skills: b.skills, passives: b.passives, banished: b.banished, attributes: b.attributes, trees: b.trees, rerolls: b.rerolls, skips: b.skips, banishes: b.banishes, slots: b.slots, unspent: b.unspent, history: b.history }, 3);
    out['b.skillIds'] = hashOf(b.skills.map((s) => ({ id: s.id, level: s.level })), 2);
  }
  if (end) {
    for (const [name, state] of sumStates(world)) if (state !== undefined) out[keyOf('sy', name)] = hashOf(state, 3);
    const kinds = new Map<string, unknown[]>();
    for (const k of world.pickups) kinds.set(String(k.kind), [...(kinds.get(String(k.kind)) ?? []), { x: k.x, y: k.y, value: k.value, dead: k.dead }]);
    for (const [kind, list] of kinds) out[keyOf('fl', kind)] = hashOf(list, 2);
    out['al.merc'] = hashOf(world.merc ? { standing: world.merc.standing, player: world.merc.player } : null, 3);
    out['al.summons'] = hashOf(beside.allies ?? [], 2);
    out['c.act'] = hashOf(world.act, 0);
    out['c.actStart'] = hashOf(world.actStart, 0);
  }
  return out;
}
