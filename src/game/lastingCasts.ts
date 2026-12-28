// The gear casts AUTO SWAP swaps to set II for (HOR-6746; the owner, 8 Dec: "All lasting casts", autoSwap.ts): those
// whose work keeps going once set I is back on, by what each leaves and how the page reads it. Set II's charges and
// "+N to <skill>" lines cast only while it's worn; once it's off, another class's kit stops running (gearSkills.ts
// updateGearSkills), so only what runs without it lasts:
//  - buffs on her: the gear's passives (GEAR_PASSIVES' charges: Enchant, Venom, Fade, Burst of Speed, Bone Armor,
//    Cyclone Armor) run out on their own clock (gearSkills.ts holdPassives), the Barbarian's warcries and Shout and the
//    Paladin's Holy Shield in their class's upkeep, which runs every frame once cast (classes/upkeep.ts everyFrame), and
//    the Sorceress's armors, which her hit check reads by their end (sorceress.ts armorHit).
//  - curses on monsters: Battle Cry's in afflictions.ts, the Necromancer's run out through his windDown.
//  - minions, which fight on whoever raised them (minions.ts updateMinions, HOR-7679; the Valkyrie on companions.ts'
//    own frame), and the Barbarian's Grim Ward, which stands its time in his upkeep.
// Left out, as they don't last once set II is off: the Assassin's traps and Blade Shield, the Sorceress's Hydra, Solar
// Creeper's and Carrion Vine's vines (they stand frozen, their kit's update gone), a Druid's spirit or form (gone with the
// item: druid.ts putAway), a damage spell or a stun (done as it's cast), and a curse or buff with nothing that reads its
// end: Howl, Taunt, Cloak of Shadows. Conversion's monster is left out too: its end runs in the Paladin's update alone.
import { cursedWith } from './afflictions.ts';
import { enemiesWithin } from './combat.ts';
import { gearPassiveEnds } from './gearSkills.ts';
import { minionsStanding } from './minions.ts';
import { valkyriesStanding } from './classes/amazon.ts';
import { BATTLE_CRY_REACH, gearWarcryEnds, wardsOf } from './classes/barbarian.ts';
import { TARGET_RANGE } from './classes/kit.ts';
import { holyShieldEnds } from './classes/paladin.ts';
import { armorEnds } from './classes/sorceress.ts';
import type { CastView } from './autoSwap.ts';
import type { EnemyRank, World } from './types.ts';

/** How the page reads what a lasting cast leaves: when a buff ends, a curse's key and the reach it's cast in, minions standing. */
export type Lasting =
  | { kind: 'buff'; ends: (world: World) => number }
  /** `spares`: ranks it never holds (a steering curse on an act boss); `one`: it marks one monster and the pack comes to it, so it's wanted while none in reach bears it. */
  | { kind: 'curse'; key: string; reach: number; spares?: readonly EnemyRank[]; one?: true }
  | { kind: 'summon'; up: (world: World) => number };

const passive = (id: string): Lasting => ({ kind: 'buff', ends: (world) => gearPassiveEnds(world, id) });
const armor: Lasting = { kind: 'buff', ends: (world) => armorEnds(world, world.player) };
const minions = (...groups: string[]): Lasting => ({ kind: 'summon', up: (world) => minionsStanding(world, groups) });
// The Necromancer's: cast at a monster within his TARGET_RANGE or CURSE_RANGE (necromancer.ts curseWith), each its
// overlay's key on the monsters it lands on.
// His steering curses hold no act boss (necromancer.ts SWAYED).
const hex = (key: string, reach = TARGET_RANGE, steers = false): Lasting => ({ kind: 'curse', key, reach, ...(steers && { spares: ['actBoss'] as const }) });
const NECRO_CURSE_RANGE = 300;

/** The lasting casts, by skill (or gear passive) id. */
export const LASTING: Readonly<Record<string, Lasting>> = {
  // Buffs on her.
  battleOrders: { kind: 'buff', ends: (world) => gearWarcryEnds(world).battleOrders },
  battleCommand: { kind: 'buff', ends: (world) => gearWarcryEnds(world).battleCommand },
  shout: { kind: 'buff', ends: (world) => gearWarcryEnds(world).shout },
  holyShield: { kind: 'buff', ends: holyShieldEnds },
  frozenArmor: armor,
  shiverArmor: armor,
  chillingArmor: armor,
  enchant: passive('enchant'),
  venom: passive('venom'),
  fade: passive('fade'),
  quickness: passive('quickness'),
  boneArmor: passive('boneArmor'),
  cycloneArmor: passive('cycloneArmor'),
  // Curses on monsters.
  battleCry: { kind: 'curse', key: 'battlecry', reach: BATTLE_CRY_REACH },
  amplifyDamage: hex('curseamplifydamage'),
  weaken: hex('curseweaken'),
  dimVision: hex('cursedimvision', TARGET_RANGE, true),
  ironMaiden: hex('curseironmaiden'),
  terror: hex('curseterror', NECRO_CURSE_RANGE, true),
  lifeTap: hex('cursereversevampire'),
  decrepify: hex('cursedecrepify'),
  confuse: hex('curseconfuse', NECRO_CURSE_RANGE, true),
  attract: { kind: 'curse', key: 'curseattract', reach: NECRO_CURSE_RANGE, spares: ['actBoss'], one: true },
  // Minions.
  valkyrie: { kind: 'summon', up: (world) => valkyriesStanding(world).length },
  shadowWarrior: minions('shadow'),
  shadowMaster: minions('shadow'),
  raven: minions('raven'),
  plaguePoppy: minions('creeper'),
  summonSpiritWolf: minions('spiritWolf'),
  summonFenris: minions('direWolf'),
  summonGrizzly: minions('grizzly'),
  raiseSkeleton: minions('skeleton'),
  raiseSkeletalMage: minions('mage'),
  clayGolem: minions('golem'),
  bloodGolem: minions('golem'),
  ironGolem: minions('golem'),
  fireGolem: minions('golem'),
  revive: minions('revive'),
  grimWard: { kind: 'summon', up: (world) => wardsOf(world).length },
};

/** What `id`'s cast has left now, for autoSwap.ts nextSwap: a buff's seconds left, a curse missing in reach, minions standing. */
export function readLasting(world: World, id: string): Pick<CastView & { kind: 'buff' }, 'kind' | 'left'> | Pick<CastView & { kind: 'curse' }, 'kind' | 'missing'> | Pick<CastView & { kind: 'summon' }, 'kind' | 'up'> {
  const l = LASTING[id];
  if (l.kind === 'buff') return { kind: 'buff', left: l.ends(world) - world.time };
  if (l.kind === 'summon') return { kind: 'summon', up: l.up(world) };
  const { player } = world;
  const held = enemiesWithin(world, player.x, player.y, l.reach).filter((e) => e.rank !== 'breakable' && !l.spares?.includes(e.rank));
  const missing = l.one ? held.length > 0 && !held.some((e) => cursedWith(world, e, l.key)) : held.some((e) => !cursedWith(world, e, l.key));
  return { kind: 'curse', missing };
}
