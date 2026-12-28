import { SimMath } from './simMath.ts';
/**
 * Each class skill's D2 mana cost (HOR-570, overdrive.ts): skills.txt (LoD 1.14) mana, lvlmana, manashift and minmana,
 * by this game's skill id. D2 charges (mana + lvlmana · (level − 1)) · 2^manashift / 256 a cast, never under minmana.
 * Inferno and Arctic Blast cost theirs a frame of channelling: here a cast pays a second of it.
 * The evolutions this game names after uniques (Widowmaker, Lacerator, Zakarum's Hand, Passion, Herald of Zakarum,
 * Exile) are no skills.txt row: they cost what the skill they evolve from does.
 */
type Cost = readonly [mana: number, lvlmana: number, manashift: number, minmana: number];

const COSTS: Record<string, Cost> = {
  magicArrow: [12, -1, 5, 0], fireArrow: [24, 1, 5, 1], coldArrow: [28, 1, 5, 1], explodingArrow: [10, 1, 7, 1],
  multipleShot: [4, 1, 8, 1], guidedArrow: [32, -1, 6, 1], jab: [8, 1, 6, 1], powerStrike: [8, 1, 6, 1],
  poisonJavelin: [16, 1, 6, 1], impale: [3, 0, 8, 1], lightningBolt: [24, 1, 6, 1], valkyrie: [25, 1, 8, 1],
  iceArrow: [16, 1, 6, 1], strafe: [11, 0, 8, 1], fend: [5, 0, 8, 1], chargedStrike: [16, 1, 6, 1],
  lightningStrike: [9, 0, 8, 1], plagueJavelin: [14, 1, 7, 1], lightningFury: [20, 1, 7, 1],
  freezingArrow: [18, 1, 7, 1], immolationArrow: [12, 1, 7, 1], fireTrauma: [24, 1, 5, 1], shockField: [6, 0, 8, 1],
  chargedBoltSentry: [13, 0, 8, 1], bladeSentinel: [7, 0, 8, 1], tigerStrike: [1, 0, 8, 1],
  cobraStrike: [2, 0, 8, 1], fistsOfFire: [2, 0, 8, 1], dragonTalon: [6, 0, 8, 1], psychicHammer: [16, 1, 6, 1],
  cloakOfShadows: [13, 0, 8, 1], shadowWarrior: [54, 1, 7, 1], wakeOfFireSentry: [13, 0, 8, 1],
  infernoSentry: [20, 0, 8, 1], lightningSentry: [20, 0, 8, 1], deathSentry: [20, 0, 8, 1], bladeFury: [8, 1, 5, 0],
  bladeShield: [27, 2, 8, 1], royalStrike: [4, 0, 8, 1], clawsOfThunder: [4, 0, 8, 1], bladesOfIce: [3, 0, 8, 1],
  dragonClaw: [2, 0, 8, 1], dragonTail: [10, 0, 8, 1], dragonFlight: [15, 0, 8, 1], mindBlast: [15, 0, 8, 1],
  shadowMaster: [70, 1, 7, 1], teeth: [6, 1, 7, 1], corpseExplosion: [15, 1, 8, 1], poisonDagger: [12, 1, 6, 1],
  bonePrison: [27, -1, 8, 1], amplifyDamage: [4, 0, 8, 1], weaken: [4, 0, 8, 1], dimVision: [9, 0, 8, 1],
  ironMaiden: [5, 0, 8, 1], terror: [7, 0, 8, 1], lifeTap: [9, 0, 8, 1], raiseSkeleton: [6, 1, 8, 1],
  raiseSkeletalMage: [8, 1, 8, 1], clayGolem: [15, 3, 8, 1], boneSpear: [28, 1, 6, 1], boneSpirit: [24, 1, 7, 1],
  poisonExplosion: [8, 0, 8, 1], poisonNova: [20, 0, 8, 1], decrepify: [11, 0, 8, 1], confuse: [13, 0, 8, 1],
  attract: [17, 0, 8, 1], revive: [45, 0, 8, 1], bloodGolem: [25, 4, 8, 1], ironGolem: [35, 0, 8, 1],
  fireGolem: [50, 10, 8, 1], doubleSwing: [8, -1, 5, 0], bash: [2, 0, 8, 1], stun: [2, 0, 8, 1], leap: [2, 0, 8, 1],
  doubleThrow: [1, 0, 8, 1], whirlwind: [25, 1, 7, 1], howl: [4, 0, 8, 1], taunt: [3, 0, 8, 1], shout: [6, 0, 8, 1],
  battleCry: [5, 0, 8, 1], warCry: [10, 1, 8, 1], grimWard: [4, 0, 8, 1], frenzy: [3, 0, 7, 1],
  concentrate: [2, 0, 8, 1], berserk: [4, 0, 8, 1], leapAttack: [9, 0, 8, 1], battleOrders: [7, 0, 8, 1],
  battleCommand: [11, 0, 8, 1], blessedHammer: [20, 1, 6, 1], holyBolt: [32, 1, 4, 1], zeal: [2, 0, 8, 1],
  charge: [9, 0, 8, 1], holyShield: [35, 0, 8, 1], smite: [2, 0, 8, 1], sacrifice: [0, 0, 8, 0],
  vengeance: [16, 1, 6, 1], conversion: [4, 0, 8, 1], fistOfTheHeavens: [25, 0, 8, 1], fireBolt: [5, 0, 7, 1],
  iceBolt: [3, 0, 8, 1], chargedBolt: [24, 4, 5, 1], nova: [15, 1, 8, 1], blaze: [22, 1, 7, 1],
  staticField: [9, 0, 8, 1], inferno: [36, 1, 2, 0], hydra: [40, 1, 7, 1], lightning: [16, 1, 7, 1],
  teleport: [24, -1, 8, 1], frostNova: [9, 1, 8, 1], iceBlast: [12, 1, 7, 1], frozenArmor: [7, 0, 8, 1],
  fireBall: [10, 1, 7, 1], meteor: [34, 1, 7, 1], frozenOrb: [50, 1, 7, 1], chainLightning: [9, 1, 8, 1],
  thunderStorm: [19, 0, 8, 1], fireWall: [22, 1, 8, 1], glacialSpike: [20, 1, 7, 1], blizzard: [23, 1, 8, 1],
  shiverArmor: [11, 0, 8, 1], chillingArmor: [17, 0, 8, 1], firestorm: [4, 0, 8, 1], arcticBlast: [24, 1, 2, 0],
  eruption: [15, 0, 8, 1], twister: [7, 0, 8, 1], raven: [6, 0, 8, 1], plaguePoppy: [8, 0, 8, 1],
  oakSage: [15, 1, 8, 1], wearwolf: [15, 0, 8, 1], wearbear: [15, 0, 8, 1], moltenBoulder: [20, 1, 7, 1],
  volcano: [25, 0, 8, 1], armageddon: [35, 0, 8, 1], tornado: [10, 0, 8, 1], hurricane: [30, 0, 8, 1],
  summonSpiritWolf: [15, 0, 8, 1], summonFenris: [20, 0, 8, 1], summonGrizzly: [40, 0, 8, 1],
  cycleOfLife: [10, 0, 8, 1], vines: [14, 1, 8, 1], heartOfWolverine: [20, 1, 8, 1], spiritOfBarbs: [25, 1, 8, 1],
  fury: [4, 0, 8, 1], maul: [3, 0, 8, 1], shockWave: [7, 0, 8, 1],
};

/** The evolutions with no skills.txt row of their own, and the skill each evolves from. */
const EVOLVED_FROM: Record<string, string> = {
  seekerArrow: 'guidedArrow',
  whirlingAxes: 'doubleThrow',
  hammerOfZakarum: 'blessedHammer',
  fanaticZeal: 'zeal',
  holyCharge: 'charge',
  exile: 'holyShield',
  rusthandle: 'vengeance',
  almaNegra: 'smite',
  bloodrise: 'sacrifice',
};

/** The skills D2 charges a frame of channelling, and its frames a second: a cast here pays a second of it. */
const CHANNELLED = new Set(['inferno', 'arcticBlast']);
const CHANNEL_FRAMES = 25;

/** D2's mana a cast of skill `id` at D2 skill level `d2` (its hard points and +skills, gearHooks.ts d2Level); 0 for none. */
export function skillMana(id: string, d2: number): number {
  const cost = COSTS[id] ?? COSTS[EVOLVED_FROM[id]];
  if (!cost) return 0;
  const [mana, lvlmana, shift, min] = cost;
  const each = Math.max(min, ((mana + lvlmana * (d2 - 1)) * SimMath.pow(2, shift)) / 256);
  return CHANNELLED.has(id) ? each * CHANNEL_FRAMES : each;
}
