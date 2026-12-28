// One NaN blacked out the whole field (HOR-1398): a Whirlwind aimed at a monster that wasn't in the frame's grid yet
// averaged an empty pack, its length NaN, and the hero whirled to NaN. The camera follows her, so every frame drew
// nothing; her sprite's frame, the monsters chasing her and the axes she threw went NaN after her, and each threw as it
// drew. Every frame since HOR-1250 goes on past a system that throws, but nothing put her back. Whatever a frame's
// systems leave non-finite, where the draw reads it (where the hero, a monster, a projectile or a missile stands and
// faces, and the frame the hero's action shows), is put right here before the draw, and named for the frame's guard.
import type { Enemy, World } from './types.ts';
import { SimMath } from './simMath.ts';

const ok = Number.isFinite;

/** Where the hero last stood and faced, and the life she had, with every number finite, by world. */
const lastGood = new WeakMap<World, { x: number; y: number; facingX: number; facingY: number; life: number }>();

/** The hits that came out NaN since the frame's last check, by world: what dealt each (noteNaN). */
const dropped = new WeakMap<World, Set<string>>();

/**
 * A hit that came out NaN, dropped where it would have landed (HOR-5930: combat.ts damageEnemy, takeHit), named by
 * what dealt it so the frame's guard says where it came from. Landed, one NaN left a monster that never dies, and the
 * hero's life at NaN, which never falls to 0 either, through Life Tap's heal off that monster or a NaN blow on her.
 */
export function noteNaN(world: World, what: string) {
  let notes = dropped.get(world);
  if (!notes) dropped.set(world, (notes = new Set()));
  notes.add(what);
}

/** How far from the hero a monster put right comes back: out of her reach, in sight. */
const PUT_BACK = 160;

/**
 * Puts right what the frame's systems left non-finite (HOR-1398): the hero back where she last stood and faced, an
 * action of hers that can't be drawn dropped, her stride and animation clock started over, her life back to what it
 * last was (HOR-5930); a monster back beside her (its frame and facing too), a projectile or a missile let go. Returns
 * what it put right and the NaN hits dropped since (noteNaN), for the frame's guard to note (empty on a sound frame,
 * which changes nothing).
 */
export function keepFinite(world: World): string[] {
  const fixed: string[] = [];
  const { player } = world;
  const good = lastGood.get(world);
  const notes = dropped.get(world);
  if (notes?.size) {
    fixed.push(...notes);
    notes.clear();
  }
  if (!ok(player.life)) {
    fixed.push(`hero life (${player.life} of ${player.maxLife})`);
    player.life = good?.life ?? player.maxLife;
  }
  if (!ok(player.x) || !ok(player.y)) {
    fixed.push(`hero position (${player.x}, ${player.y})`);
    player.x = good?.x ?? 0;
    player.y = good?.y ?? 0;
  }
  if (!ok(player.facingX) || !ok(player.facingY)) {
    fixed.push('hero facing');
    player.facingX = good?.facingX ?? 1;
    player.facingY = good?.facingY ?? 0;
  }
  const action = player.action;
  if (action && (!ok(action.time) || !ok(action.duration))) {
    fixed.push(`hero action (${action.mode}, ${action.time} of ${action.duration} s)`);
    player.action = null;
  }
  if (!ok(player.stride)) {
    fixed.push('hero stride');
    player.stride = 0;
  }
  if (!ok(player.animTime)) {
    fixed.push('hero animation time');
    player.animTime = 0;
  }
  const now = { x: player.x, y: player.y, facingX: player.facingX, facingY: player.facingY, life: player.life };
  if (good) Object.assign(good, now);
  else lastGood.set(world, now);

  let monsters = 0;
  for (const [i, e] of world.enemies.entries()) if (!e.dead && putRight(world, e, i)) monsters++;
  if (monsters) fixed.push(`${monsters} monster${monsters > 1 ? 's' : ''}`);

  let projectiles = 0;
  for (const p of world.projectiles) {
    if (p.dead || (ok(p.x) && ok(p.y) && ok(p.vx) && ok(p.vy) && ok(p.age))) continue;
    projectiles++;
    // Spent, as one whose life is out: updateProjectiles lets it go next frame, without its onExpire.
    Object.assign(p, { x: player.x, y: player.y, vx: 0, vy: 0, age: 0, life: 0, onExpire: null });
  }
  if (projectiles) fixed.push(`${projectiles} projectile${projectiles > 1 ? 's' : ''}`);

  let missiles = 0;
  for (const m of world.missiles) {
    // A missile that lasts till it's taken down (an act's portal, portal.ts) has an endless duration, not a NaN one.
    if (m.dead || (ok(m.x) && ok(m.y) && ok(m.vx) && ok(m.vy) && ok(m.time) && !Number.isNaN(m.duration) && ok(m.direction))) continue;
    missiles++;
    // Over, as one whose time is up: updateMissiles lets it go next frame.
    Object.assign(m, { x: player.x, y: player.y, vx: 0, vy: 0, direction: 0, time: 0, duration: 0 });
  }
  if (missiles) fixed.push(`${missiles} missile${missiles > 1 ? 's' : ''}`);
  return fixed;
}

/** A monster with a non-finite place, facing or frame, put back beside the hero; true if it was. */
function putRight(world: World, e: Enemy, i: number) {
  let wrong = false;
  if (!ok(e.x) || !ok(e.y)) {
    // Somewhere round her, by its place in the list: no draw from the run's random numbers, so a seeded run's stay.
    const angle = (i * 2.399963) % (Math.PI * 2);
    e.x = world.player.x + SimMath.cos(angle) * PUT_BACK;
    e.y = world.player.y + SimMath.sin(angle) * PUT_BACK * 0.75;
    wrong = true;
  }
  if (!ok(e.direction)) {
    e.direction = 0;
    wrong = true;
  }
  if (!ok(e.frame) || !ok(e.animTime) || !ok(e.modeTime)) {
    e.frame = 0;
    e.animTime = 0;
    e.modeTime = 0;
    wrong = true;
  }
  return wrong;
}
