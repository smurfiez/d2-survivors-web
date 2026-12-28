// A batch's finer numbers (HOR-8019, after HOR-8070): inside the checksum's parts that parted on the unexplained
// refusals, what a replay that parts can name to the field. The monsters by their life, place, modes and afflictions;
// the hero's mana, shield and the rest of her fields and ailments, each as a sum; her mercenary and her summons; and each
// system's state the checksum hashes (checksum.ts sumState), as a sum of its numbers. A refusal says only those that
// differ ("m.cursed 3 sent, 2 replayed"), beside the parts (online/src/batchCheck.ts differsLine).
//
// Read alone, as the checksum is: nothing here makes state (no lazy map, no entry for a monster that has none), so a page
// that takes a batch plays on exactly as one that doesn't, and the replay reads it the same way at the batch's tick
// (the gearCasts lesson: a HUD read that made a gear skill's state parted honest pages from their replays). Moderation
// reads it; a player never sees it.
import { afflictionCounts } from './afflictions.ts';
import { plainFields, sumStates } from './checksum.ts';
import { runIdOf } from './runIds.ts';
import type { World } from './types.ts';

/** The monsters' modes counted (types.ts EnemyMode), each its own number. */
const MODES = ['walk', 'idle', 'attack', 'cast', 'hit', 'rise'] as const;

/**
 * The plain numbers of `value`, `depth` levels down, as the checksum walks them (plainFields: its keys, a nested thing's
 * size, a string's length), summed: what tells a system's state from another's and by how much. Not finite, a number
 * adds nothing.
 */
export function sumOf(value: unknown, depth: number): number {
  let s = 0;
  plainFields(
    {
      num: (v) => {
        const n = typeof v === 'number' ? v : v ? 1 : 0;
        if (Number.isFinite(n)) s += n;
      },
      str: (t) => {
        s += (t ?? '').length;
      },
    },
    value,
    depth,
  );
  return s;
}

const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);

/**
 * The world's finer numbers, keyed `m.` (the monsters), `h.` (the hero), `merc.`, `a.` (her summons, `allies` as the
 * checksum reads them: Game.ts worldSum) and `s.` (each system's state the checksum hashes; one never set this run is
 * left out, as the checksum leaves it). A number that is 0 is left out too (batchCheck.ts reads one missing as 0): most
 * of a batch's counts are, and each costs its key's bytes.
 */
export function fineNumbers(world: World, allies: readonly unknown[]): Record<string, number> {
  const fine: Record<string, number> = {};
  // The monsters.
  let life = 0;
  let x = 0;
  let y = 0;
  let dead = 0;
  let aura = 0;
  let chilled = 0;
  let modeTime = 0;
  let cd = 0;
  let skillCd = 0;
  let speed = 0;
  let might = 0;
  let taken = 0;
  const modes: Record<string, number> = {};
  for (const e of world.enemies) {
    life += num(e.life);
    x += num(e.x);
    y += num(e.y);
    if (e.dead) dead++;
    if (e.aura) aura++;
    if (num(e.chilledFor) > 0) chilled++;
    modeTime += num(e.modeTime);
    cd += num(e.attackCooldown);
    skillCd += num(e.skillCooldown);
    speed += num(e.speed);
    might += num(e.might);
    taken += num(e.damageTaken, 1);
    modes[e.mode] = (modes[e.mode] ?? 0) + 1;
  }
  Object.assign(fine, { 'm.life': life, 'm.x': x, 'm.y': y, 'm.dead': dead });
  for (const mode of MODES) fine[`m.${mode}`] = modes[mode] ?? 0;
  const ails = afflictionCounts(world);
  Object.assign(fine, {
    'm.cursed': ails.cursed,
    'm.slowed': ails.slowed,
    'm.chilled': chilled,
    'm.frozen': ails.frozen,
    'm.blind': ails.blind,
    'm.fleeing': ails.fleeing,
    'm.poisoned': ails.poisoned,
    'm.aura': aura,
    'm.modeTime': modeTime,
    'm.cd': cd,
    'm.skillCd': skillCd,
    'm.speed': speed,
    'm.might': might,
    'm.taken': taken,
  });
  // The hero beside what the batch's plain numbers say (her life, place): her mana pool, her Energy Shield, every other
  // field of hers and what afflicts her, as the checksum's 'heroes' reads them.
  fine['h.mana'] = world.mana ? num(world.mana.mana, -1) : -1;
  fine['h.shield'] = world.shield ? num(world.shield.mana, -1) : -1;
  fine['h.fields'] = sumOf(world.player, 2);
  fine['h.ails'] = sumOf(world.afflictions, 2);
  // Her mercenary, as the checksum's 'allies' reads him.
  const merc = world.merc;
  if (merc) {
    fine['merc.life'] = num(merc.player.life);
    fine['merc.x'] = num(merc.player.x);
    fine['merc.y'] = num(merc.player.y);
    fine['merc.fields'] = sumOf(merc.player, 2);
  }
  // Her summons and their bodies.
  let aLife = 0;
  let aX = 0;
  let aY = 0;
  for (const a of allies as { life?: unknown; x?: unknown; y?: unknown }[]) {
    aLife += num(a.life);
    aX += num(a.x);
    aY += num(a.y);
  }
  Object.assign(fine, { 'a.n': allies.length, 'a.life': aLife, 'a.x': aX, 'a.y': aY });
  // Each system's state, as the checksum's 'systems' reads it.
  for (const [name, state] of sumStates(world)) if (state !== undefined) fine[`s.${name}`] = sumOf(state, 3);
  for (const key of Object.keys(fine)) if (Object.is(fine[key], 0)) delete fine[key];
  return fine;
}

/**
 * The floor at a checked batch (HOR-8849): its pickups by kind, those already taken (`dead`, still in the list till it's
 * swept), and the items lying on it, each by its run id (runIds.ts: the same on every machine, where an item's own id is
 * the clock's and the browser's) and its name. On 1 Dec a player's refused run parted at a boss's fall with every number
 * the same but the floor, one pickup short on the page, and nothing said which. The items are left out past
 * FLOOR_ITEMS_MOST (a floor that full is rare; the kinds still say it). Read alone, as the checksum is: an item that never
 * entered the run is 0, never given an id here.
 */
export interface FloorCheck {
  kinds: Record<string, number>;
  dead: number;
  items?: [number, string][];
}

/** The most items a batch's floor names (about 7 KB at most); past them it names none. */
export const FLOOR_ITEMS_MOST = 200;
/** An item's name as the floor says it: its first 40 characters. */
export const FLOOR_NAME_MOST = 40;

export function floorCheck(world: Pick<World, 'pickups' | 'runIds'>): FloorCheck {
  const kinds: Record<string, number> = {};
  let dead = 0;
  const items: [number, string][] = [];
  for (const k of world.pickups) {
    if (k.dead) {
      dead++;
      continue;
    }
    kinds[k.kind] = (kinds[k.kind] ?? 0) + 1;
    if (k.item) items.push([runIdOf(world, k.item) ?? 0, String(k.item.name || k.item.base || '').slice(0, FLOOR_NAME_MOST)]);
  }
  return { kinds, dead, ...(items.length <= FLOOR_ITEMS_MOST && { items }) };
}
