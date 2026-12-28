// The bodies monsters go for besides the hero's (HOR-5200): her mercenary's (merc.ts, HOR-1680) and each of her
// summons' (minions.ts: the Necromancer's skeletons, mages, golems and revives, the Druid's beasts, the Assassin's
// shadow, the Paladin's converted; companions.ts: the Amazon's Valkyrie and Decoy). D2's monsters go for the nearest of
// the party, and its missiles strike whatever they meet; till HOR-5200 only he was ever struck here, her summons only
// body-blocking the horde and taking a chip of its blows off whatever pressed on them.
//
// A summon's body is a Player of its own, as his is, so a monster goes for it as for him (enemies.ts mercAim): world.player
// is the body while it chases, swings and shoots, and its blows and missiles land there (combat.ts takeHit), taking
// none of her afflictions (Player.hireling). What lands on it goes to the summon by its own rules (Player.summoned). It
// is her shape with none of her own ways of meeting a blow (her dodge, block, armors, answers to a blow), as the
// monsters' AI reads a Player.
import { CONTINUED_PLAYERS, playersDamage, tierPlayersTop } from './difficulty.ts';
import { levelRatio } from './monlvl.ts';
import { tierLevel } from './terror.ts';
import type { Blow, Element, Enemy, Player, World } from './types.ts';

/**
 * What a blow does to a summon: `amount` before anything of the summon's own takes from it, `by` the monster it came
 * from when known (a melee blow's striker, a missile's shooter). Runs with the hero in world.player, as what it sends
 * back (Thorns, Iron Maiden) is hers.
 */
export type Struck = (world: World, amount: number, physical: boolean, element: Element | null, by: Enemy | null, kind: Blow['kind'] | null) => void;

const lists = new WeakMap<World, Player[]>();
/** The monster whose blow or missile is landing on each body: the last to go for it or meet it. */
const strikers = new WeakMap<Player, Enemy | null>();

/** The summons' bodies standing in `world`. */
export const bodiesOf = (world: World): readonly Player[] => lists.get(world) ?? [];

/**
 * A body at `at` that monsters go for and missiles strike, `radius` wide, for a summon of the hero now in world.player;
 * `struck` is what a blow does to it. `sound` names its cries, as Player.hireling names his.
 */
export function standBody(world: World, at: { x: number; y: number }, radius: number, sound: string, struck: Struck): Player {
  const hero = world.player;
  const body: Player = {
    ...hero,
    x: at.x,
    y: at.y,
    radius,
    hireling: sound || 'summon',
    action: null,
    avoidHit: undefined,
    absorbHit: undefined,
    onStruck: undefined,
    onMeleeHit: undefined,
    onBlock: undefined,
    meleeTaken: undefined,
    missileTaken: undefined,
    owner: undefined,
  };
  body.summoned = (w, amount, physical, element, kind) => {
    const { player, ally, source } = w;
    w.player = hero;
    w.ally = true;
    try {
      struck(w, amount, physical, element, strikers.get(body) ?? null, kind);
    } finally {
      w.player = player;
      w.ally = ally;
      w.source = source;
    }
  };
  let list = lists.get(world);
  if (!list) lists.set(world, (list = []));
  list.push(body);
  return body;
}

/** Takes `body` off the field: no monster goes for it, no missile meets it. */
export function dropBody(world: World, body: Player) {
  const list = lists.get(world);
  const i = list?.indexOf(body) ?? -1;
  if (list && i >= 0) list.splice(i, 1);
}

/**
 * The nearest to `e` of her mercenary's body (`merc`, when he stands) and her summons', when nearer than the hero `d`
 * away; null for her.
 */
// Both run for every monster that aims and every monster missile's every move, each tick: plain loops, no closure or
// list made for each call (HOR-8382), in the order they always went (him first, then her summons as they came).
export function nearestBody(world: World, e: Enemy, d: number, merc: Player | null): Player | null {
  let best: Player | null = null;
  let bestD = d * d;
  if (merc) {
    const dd = (merc.x - e.x) ** 2 + (merc.y - e.y) ** 2;
    if (dd < bestD) {
      best = merc;
      bestD = dd;
    }
  }
  const bodies = lists.get(world);
  if (bodies) {
    for (const p of bodies) {
      const dd = (p.x - e.x) ** 2 + (p.y - e.y) ** 2;
      if (dd < bestD) {
        best = p;
        bestD = dd;
      }
    }
  }
  if (best) strikers.set(best, e);
  return best;
}

/** The body, her mercenary's (`merc`) or a summon's, that a missile `radius` wide at (x, y) from `by` meets; null for none. */
export function bodyMet(world: World, x: number, y: number, radius: number, merc: Player | null, by: Enemy | null): Player | null {
  let met: Player | null = null;
  if (merc && (merc.x - x) ** 2 + (merc.y - y) ** 2 <= (radius + merc.radius) ** 2) met = merc;
  else {
    const bodies = lists.get(world);
    if (bodies) {
      for (const p of bodies) {
        if ((p.x - x) ** 2 + (p.y - y) ** 2 <= (radius + p.radius) ** 2) {
          met = p;
          break;
        }
      }
    }
  }
  if (met) strikers.set(met, by);
  return met;
}

/**
 * A summon's life on a Terror tier over the tier's own (HOR-5200): the climb the tier puts on the horde's hit
 * (tierDamageClimb), as his life takes it, so a tier's monsters take as many blows to fell it as tier 1's. About 3 times
 * at tier 30, 12 at 100, 35 at 200; none below tier 2. A revived or converted monster's life is the run's already.
 */
export const summonClimb = (world: Pick<World, 'terror'>) => tierDamageClimb(world.terror?.tier ?? 0);

/**
 * The Terror tier whose strength a monster turned to the hero's side holds at most (HOR-8672, the owner, 26 Nov: a
 * summon's blows grow with its summoner, never the tier): Revive's revived monsters and Conversion's converted one.
 * They kept their own tier's blow and life, D2's rule, where D2's monster levels stop near 99 and D2S's tiers never do,
 * so the deeper the Necromancer went the harder his dead hit, with nothing of his. Measured on the two deepest live
 * Necromancers standing on a full field: capped at T300 they deal as before to T1200 and x0.63-0.83 at T2400, their
 * damage growing from T1200 to T2400 as the other classes' does (x2.2-2.7 against x3.4); capped at tier 1 they fell to
 * x0.2-0.5 from T1200 on, the summoner left with nothing at depth.
 */
export const TURNED_CEILING_TIER = 300;

/**
 * What a monster turned at its tier keeps of its own blow and life (HOR-8672): all of them up to TURNED_CEILING_TIER;
 * past it, the blow it would have there, and the life it would have there grown by the summon's climb as every summon's
 * is (summonClimb), so the tier's monsters fell it in as many blows as there. Raised as ever by its skill's own levels.
 */
export function turnedShare(world: Pick<World, 'terror'>): { blow: number; life: number } {
  const tier = world.terror?.tier ?? 0;
  if (tier <= TURNED_CEILING_TIER) return { blow: 1, life: 1 };
  const climb = tierDamageClimb(tier) / tierDamageClimb(TURNED_CEILING_TIER);
  return { blow: 1 / climb, life: levelRatio('hell', 'hp', tierLevel(tier), tierLevel(TURNED_CEILING_TIER)) * climb };
}

/**
 * The climb a Terror tier puts on its horde's hit over tier 1's (HOR-2224), which a mercenary's row (merc.ts, at most
 * D2's 98) and a summon's never follow: /players one more a tier from tier 2 (difficulty.ts tierPlayersTop) and
 * monlvl.txt's Hell damage column at 85 + the tier (terror.ts tierLevel). Tier 1 and below none; tier 10 about 1.5,
 * tier 30 about 3. His life takes it (merc.ts mercLifeShare), and her summons' (summonClimb).
 */
export function tierDamageClimb(tier: number): number {
  if (tier <= 1) return 1;
  const [from, to] = [Math.max(CONTINUED_PLAYERS, tierPlayersTop(1)), Math.max(CONTINUED_PLAYERS, tierPlayersTop(tier))];
  return (playersDamage('hell', to) / playersDamage('hell', from)) * levelRatio('hell', 'damage', tierLevel(1), tierLevel(tier));
}
