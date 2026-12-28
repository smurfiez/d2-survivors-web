// Uber Tristram (HOR-6185, step 5 of HOR-2136's ubers; the design on HOR-2136, 3 Nov): D2's Pandemonium Finale as a
// Terror tier's run, which an organ set opens (pandemonium.ts finaleOffer). The Director plays it (stage.ts), on D2's
// own map of Tristram (Game.ts lays it, World.finaleAt its gibbet's spot), with none of a tier's field, waves or events:
//  - The three Prime Evils come where the gibbet stands, as D2 spawns them (acts/pandemonium.ts PRIMES): each a tier
//    act boss's numbers of his own act at D2's level 110 at the least (pandemonium.ts uberLevel), his life times D2's
//    ratio, in a super unique's rank, so no doom takes him and none of their deaths alone clears anything. They hold
//    their ground wherever she goes (stage.ts holding).
//  - Each raises his minions on his AI's tick, by D2's own rules (PRIME_MINIONS): what stands near the hero, or near
//    him, is counted as D2's AIUTIL_TargetCallback_Ubers counts it, the other two Prime Evils telling whether he's
//    alone. Minions give no experience, and the pit lords a demon hole spawns drop nothing.
//  - Each one's fall is said (combat.ts, `primeSlain`); with the last, the tier is cleared where he fell, the Hellfire
//    Torch and a Standard of Heroes on the ground (Game.ts primeFell).
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { ACTS } from './acts/index.ts';
import { PRIME_MINIONS, PRIMES, type PrimeDef } from './acts/pandemonium.ts';
import { bossArrives, diabloArrives } from './audio.ts';
import { monsterType } from './bestiary.ts';
import { spawnEnemy } from './enemies.ts';
import { artIn, emptyDemand, demandType, type Demand } from './monsterBank.ts';
import { uberLevel } from './pandemonium.ts';
import { fieldRadius } from './reach.ts';
import type { Enemy, World } from './types.ts';

/** How long the three wait for their art, as an act boss waits for his (stage.ts BOSS_ART_WAIT's desktop's). */
const ART_WAIT = 15;
/** How far apart they stand round the gibbet, so their art doesn't pile into one heap. */
const SPREAD = 40;
/** How far from the hero a minion raised by her comes: D2's four subtiles' reach (sub_6FC68D70's 4), and a little. */
const BY_HER = [50, 110];

/** `e` is a minion of theirs: no experience (a demon hole's brood drops nothing either, enemies.ts broodOf). */
export function markMinion(e: Enemy) {
  e.xp = 0;
  e.uberMinion = true;
}

/** What they need: their looks, what they raise, the demon hole's pit lords, and their taunts. */
export function primesDemand(): Demand {
  const demand = emptyDemand();
  for (const prime of PRIMES) demandType(demand, prime.monster, { leads: 'alone' });
  for (const kind of [...new Set([...PRIME_MINIONS.mephisto, ...PRIME_MINIONS.baal, PRIME_MINIONS.hole, PRIME_MINIONS.pitLord])]) demandType(demand, kind, { leads: 'alone' });
  return demand;
}

/** Whether `kind`'s art is in to draw it, or it has none to wait for (enemies.ts loaded's rule). */
function drawn(world: World, kind: string) {
  return artIn(world, monsterType(kind).look);
}

/** What stands within `radius` of `at`, as D2's callback counts it. */
interface Near {
  mephisto: number;
  diablo: number;
  baal: number;
  holes: number;
  pitLords: number;
  baalMinions: number;
  others: number;
}

function countNear(world: World, at: { x: number; y: number }, radius: number): Near {
  const near: Near = { mephisto: 0, diablo: 0, baal: 0, holes: 0, pitLords: 0, baalMinions: 0, others: 0 };
  for (const e of world.enemies) {
    if (e.dead || e.rank === 'breakable' || SimMath.hypot(e.x - at.x, e.y - at.y) > radius) continue;
    if (e.kind === PRIMES[0].monster || (e.prime && e.name === PRIMES[0].name)) near.mephisto++;
    else if (e.kind === PRIMES[1].monster || (e.prime && e.name === PRIMES[1].name)) near.diablo++;
    else if (e.kind === PRIMES[2].monster || (e.prime && e.name === PRIMES[2].name)) near.baal++;
    else if (e.kind === PRIME_MINIONS.hole) near.holes++;
    else if (e.kind === PRIME_MINIONS.pitLord) near.pitLords++;
    else if (PRIME_MINIONS.baal.includes(e.kind) || e.kind === 'willowisp8') near.baalMinions++;
    else near.others++;
  }
  return near;
}

/** A spot `range` from `at`, on open ground where Tristram's walls are. */
function spotBy(world: World, at: { x: number; y: number }, range: readonly number[], random: () => number) {
  const angle = random() * Math.PI * 2;
  const d = range[0] + random() * (range[1] - range[0]);
  const x = at.x + SimMath.cos(angle) * d;
  const y = at.y + SimMath.sin(angle) * d * 0.7;
  return world.walls ? world.walls.nearestOpen(x, y) : { x, y };
}

/** The Prime Evils' fight, as the Director plays it each frame of Uber Tristram's run. */
export class UberTristram {
  /** When it began waiting for their art, or null before the map's spot is known. */
  private since: number | null = null;
  private readonly ticks = new Map<Enemy, number>();
  private readonly random: () => number;

  constructor(random: () => number = simRandom) {
    this.random = random;
  }

  update(world: World, dt: number) {
    if (!world.primes) return this.come(world);
    const radius = fieldRadius(world.view);
    for (const e of world.primes) {
      if (e.dead) continue;
      const def = PRIMES.find((p) => p.name === e.name)!;
      const tick = (this.ticks.get(e) ?? def.tick) - dt;
      if (tick > 0) {
        this.ticks.set(e, tick);
        continue;
      }
      this.ticks.set(e, def.tick);
      this.raise(world, e, def, radius);
    }
  }

  /** They come where the gibbet stands once their art is in, or ART_WAIT has passed. */
  private come(world: World) {
    const at = world.finaleAt;
    if (!at) return;
    this.since ??= world.time;
    if (world.time - this.since < ART_WAIT && !PRIMES.every((p) => drawn(world, p.monster))) return;
    const tier = world.terror?.tier ?? 1;
    world.primes = PRIMES.map((def, i) => {
      const angle = (i / PRIMES.length) * Math.PI * 2;
      const spot = world.walls ? world.walls.nearestOpen(at.x + SimMath.cos(angle) * SPREAD, at.y + SimMath.sin(angle) * SPREAD * 0.7) : { x: at.x + SimMath.cos(angle) * SPREAD, y: at.y + SimMath.sin(angle) * SPREAD * 0.7 };
      const e = spawnEnemy(world, def.monster, spot.x, spot.y, { rank: 'boss', name: def.name, superUnique: true, statsAs: 'actBoss', sizedAs: ACTS[def.act].boss.monster, tierLevel: uberLevel(tier), balanceAct: def.act });
      // His act boss's life as the act fights him (Mephisto's 0.6, acts/act3.ts), times D2's ratio.
      e.life = e.maxLife *= def.life * (ACTS[def.act].boss.life ?? 1);
      e.prime = true;
      return e;
    });
    for (const def of PRIMES) world.events.push({ type: 'banner', text: `${def.name} has come`, key: `prime-${def.name}` });
    diabloArrives();
    bossArrives('Mephisto');
  }

  /** One AI tick of `e`'s: his minion, if D2's rule raises one now. */
  private raise(world: World, e: Enemy, def: PrimeDef, radius: number) {
    const hero = world.player;
    const target = hero.life > 0 ? hero : e;
    const near = countNear(world, target, radius);
    const self = target === e ? near : countNear(world, e, radius);
    const roll = () => this.random() * 100;
    if (def === PRIMES[0]) {
      const alone = near.diablo === 0 && near.baal === 0 && self.diablo === 0 && self.baal === 0;
      if ((alone && near.others < 30) || near.others < 15) this.minion(world, PRIME_MINIONS.mephisto[Math.floor(this.random() * PRIME_MINIONS.mephisto.length)], target, BY_HER, true);
    } else if (def === PRIMES[1]) {
      const alone = near.mephisto === 0 && near.baal === 0 && self.mephisto === 0 && self.baal === 0;
      if ((alone && near.pitLords < 10 && near.holes < 2 && roll() < 33) || (near.pitLords < 4 && near.holes === 0 && roll() < 15)) this.minion(world, PRIME_MINIONS.hole, target, BY_HER, false);
    } else {
      const alone = near.mephisto === 0 && near.diablo === 0 && self.mephisto === 0 && self.diablo === 0;
      if ((alone && near.baalMinions < 15 && roll() < 45) || (near.baalMinions < 7 && roll() < 30)) this.minion(world, PRIME_MINIONS.baal[Math.floor(this.random() * PRIME_MINIONS.baal.length)], e, [10, 30], false);
    }
  }

  /** One minion of `kind` `range` from `at`: Mephisto's skeletons climb out of the ground (`rise`). */
  private minion(world: World, kind: string, at: { x: number; y: number }, range: readonly number[], rise: boolean) {
    if (!drawn(world, kind)) return;
    const spot = spotBy(world, at, range, this.random);
    markMinion(spawnEnemy(world, kind, spot.x, spot.y, rise ? { rise: true } : {}));
  }
}

/** Whether all three have fallen to her (none a doom's, as none ebbs): the tier is cleared. */
export const primesSlain = (world: Pick<World, 'primes'>) => !!world.primes?.length && world.primes.every((e) => e.dead && e.life <= 0);
