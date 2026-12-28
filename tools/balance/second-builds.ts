// Each class's main build and its second builds in the archetype ladder's Node arena (tools/balance/ladder.ts,
// tests/classArena.ts), first built for HOR-4165 and played for HOR-4195 before and after the casters' damage. The builds
// are the live boards' of 28 Oct (20261027.1): the skills, passives and modifiers most held by the heroes whose main
// damage at tiers 11-25 is each skill, in that order; a class's builds share one weapon, so only the build differs. The
// Sorceress's Blizzard and Frozen Orb, the Necromancer's Bone Spear and the Assassin's traps, too rare on the boards to
// read, hold their own tree's skills first (their synergies' sources) and the class's main skills after. The Amazon's
// two builds are the ladder's. Each plays Nightmare, Hell and tiers 10, 25 and 50: a tier run (World.terror, the class's
// share in) with Terror 1's hero and gear and the horde at the ladder's Terror 1 life by the tier's rise in monster life
// (leaderboard/rules.ts tierLifeScale). Seeded (hordeArena.ts inHorde): the same inputs give the same numbers.
//
// Run it a place and a class a process (between tools/heavy-lock.sh acquire and release on the owner's Mac), each kept
// in tools/harness/reports/second-builds.json under SECOND_BUILDS_LABEL (the code it played: 'before', 'after'), then
// the report:
//   for s in nightmare hell t10 t25 t50; do for c in sorceress necromancer druid assassin paladin barbarian amazon; do
//     SECOND_BUILDS=$s SECOND_BUILDS_CLASS=$c SECOND_BUILDS_LABEL=before npx vitest run tests/secondBuildsRun.test.ts; done; done
//   SECOND_BUILDS=report npx vitest run tests/secondBuildsRun.test.ts --silent=false
// It prints each build's kills a minute, and its kills, damage and boss damage as multiples of its class's main build,
// by label. Its hero stands still while the horde walks in: it measures what a change does, not the live boards' gaps.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { PassiveId, SkillId } from '../../src/game/classes/index.ts';
import type { ClassName } from '../../src/game/classes/kit.ts';
import type { EquipSlot } from '../../src/game/items.ts';
import { tierLifeScale } from '../../src/leaderboard/rules.ts';
import { tierRun } from '../../src/game/terror.ts';
import { terror } from '../../tests/classArena.ts';
import { newProbe } from '../../tests/hordeArena.ts';
import { HORDE_COUNT, STAGES, heroAt, learnedAt, type Archetype, type Stage } from './ladder.ts';

type Gear = Partial<Record<EquipSlot, [string, string]>>;

interface Build {
  cls: ClassName;
  /** Its main damage source on the boards: the skill whose heroes it stands for. */
  skill: SkillId;
  /** The class's main build, which the others are measured against. */
  main?: true;
  skills: SkillId[];
  passives: PassiveId[];
  mods: Record<string, string>;
  /** Its own weapon, where its class's builds don't share one (the Amazon's). */
  weapons?: Gear;
}

const WEAPONS: Record<ClassName, Gear> = {
  warlock: {},
  amazon: {},
  sorceress: { weapon: ["Eschuta's Temper", 'Eldritch Orb'], shield: ['Lidless Wall', 'Grim Shield'] },
  necromancer: { weapon: ['Boneshade', 'Lich Wand'], shield: ['Homunculus', 'Hierophant Trophy'] },
  druid: { weapon: ['Stormlash', 'Scourge'], shield: ['Stormshield', 'Monarch'] },
  assassin: { weapon: ["Firelizard's Talons", 'Feral Claws'], shield: ["Bartuc's Cut-Throat", 'Greater Talons'] },
  paladin: { weapon: ["Heaven's Light", 'Mighty Scepter'], shield: ['Herald of Zakarum', 'Gilded Shield'] },
  barbarian: { weapon: ['Azurewrath', 'Phase Blade'], shield: ['Death Cleaver', 'Berserker Axe'] },
};

const SORC_PASSIVES: PassiveId[] = ['energyShield', 'lightningMastery', 'warmth', 'fcr', 'replenish', 'coldMastery', 'fireMastery', 'enchant', 'vitality', 'frw'];
const DRUID_PASSIVES: PassiveId[] = ['shapeShifting', 'feralRage', 'spiritKeeper', 'cycloneArmor', 'fcr', 'replenish', 'fireClaws', 'hunger', 'vitality', 'ravenlore'];
const ASSASSIN_PASSIVES: PassiveId[] = ['vitality', 'frw', 'clawMastery', 'weaponBlock', 'quickness', 'fade', 'venom', 'fcr', 'telekinesis', 'replenish'];

export const BUILDS: Build[] = [
  {
    cls: 'sorceress',
    skill: 'staticField',
    main: true,
    skills: ['staticField', 'chainLightning', 'lightning', 'blizzard', 'meteor', 'thunderStorm', 'frozenOrb', 'fireBall', 'hydra', 'fireWall'],
    passives: SORC_PASSIVES,
    mods: { thunderStorm: 'wrath', staticField: 'wider', blizzard: 'hailstorm', chainLightning: 'stormChain', lightning: 'thunderbolt', meteor: 'shower' },
  },
  {
    cls: 'sorceress',
    skill: 'meteor',
    skills: ['meteor', 'chainLightning', 'thunderStorm', 'staticField', 'blizzard', 'lightning', 'frozenOrb', 'hydra', 'fireBall', 'glacialSpike'],
    passives: SORC_PASSIVES,
    mods: { meteor: 'shower', staticField: 'bane', thunderStorm: 'wrath', chainLightning: 'stormChain', blizzard: 'hailstorm' },
  },
  {
    cls: 'sorceress',
    skill: 'chainLightning',
    skills: ['chainLightning', 'thunderStorm', 'lightning', 'blizzard', 'frozenOrb', 'staticField', 'meteor', 'hydra', 'glacialSpike', 'chargedBolt'],
    passives: SORC_PASSIVES,
    mods: { chainLightning: 'stormChain', meteor: 'comet', blizzard: 'hailstorm', staticField: 'bane', thunderStorm: 'wrath', frozenOrb: 'shatter' },
  },
  {
    cls: 'sorceress',
    skill: 'lightning',
    skills: ['lightning', 'chainLightning', 'thunderStorm', 'blizzard', 'frozenOrb', 'staticField', 'meteor', 'hydra', 'chargedBolt', 'nova'],
    passives: SORC_PASSIVES,
    mods: { thunderStorm: 'wrath', meteor: 'comet', staticField: 'bane', chainLightning: 'tether', blizzard: 'hailstorm', lightning: 'fork' },
  },
  {
    cls: 'sorceress',
    skill: 'blizzard',
    skills: ['blizzard', 'glacialSpike', 'frostNova', 'iceBolt', 'chainLightning', 'meteor', 'thunderStorm', 'staticField', 'hydra', 'lightning'],
    passives: SORC_PASSIVES,
    mods: { blizzard: 'hailstorm', frozenOrb: 'shatter', staticField: 'bane', chainLightning: 'stormChain', thunderStorm: 'wrath', meteor: 'shower' },
  },
  {
    cls: 'sorceress',
    skill: 'frozenOrb',
    skills: ['frozenOrb', 'glacialSpike', 'frostNova', 'iceBlast', 'chainLightning', 'meteor', 'thunderStorm', 'staticField', 'hydra', 'lightning'],
    passives: SORC_PASSIVES,
    mods: { frozenOrb: 'shatter', blizzard: 'hailstorm', staticField: 'bane', chainLightning: 'stormChain', thunderStorm: 'wrath', meteor: 'shower' },
  },
  {
    cls: 'necromancer',
    skill: 'corpseExplosion',
    main: true,
    skills: ['corpseExplosion', 'lifeTap', 'boneSpirit', 'revive', 'decrepify', 'raiseSkeletalMage', 'boneSpear', 'fireGolem', 'bonePrison', 'attract'],
    passives: ['boneArmor', 'fcr', 'lowerResist', 'boneWall', 'telekinesis', 'frw', 'vitality', 'skeletonMastery', 'summonResist', 'golemMastery'],
    mods: { corpseExplosion: 'chain', boneSpear: 'impaler', boneSpirit: 'reaper', revive: 'legion', attract: 'sacrifice', raiseSkeletalMage: 'legion' },
  },
  {
    cls: 'necromancer',
    skill: 'boneSpirit',
    skills: ['boneSpirit', 'boneSpear', 'decrepify', 'lifeTap', 'poisonNova', 'revive', 'attract', 'raiseSkeletalMage', 'bonePrison', 'teeth'],
    passives: ['fcr', 'frw', 'telekinesis', 'boneArmor', 'boneWall', 'lowerResist', 'vitality', 'golemMastery', 'skeletonMastery', 'summonResist'],
    mods: { poisonNova: 'plagueWave', decrepify: 'contagion', attract: 'sacrifice', revive: 'legion', boneSpear: 'boomerang', boneSpirit: 'restless' },
  },
  {
    cls: 'necromancer',
    skill: 'boneSpear',
    skills: ['boneSpear', 'boneSpirit', 'teeth', 'bonePrison', 'corpseExplosion', 'decrepify', 'lifeTap', 'revive', 'raiseSkeletalMage', 'attract'],
    passives: ['fcr', 'frw', 'telekinesis', 'boneArmor', 'boneWall', 'lowerResist', 'vitality', 'golemMastery', 'skeletonMastery', 'summonResist'],
    mods: { boneSpear: 'impaler', boneSpirit: 'reaper', corpseExplosion: 'chain', revive: 'legion', attract: 'sacrifice' },
  },
  {
    cls: 'druid',
    skill: 'shockWave',
    main: true,
    skills: ['shockWave', 'spiritOfBarbs', 'volcano', 'vines', 'fury', 'moltenBoulder', 'summonGrizzly', 'hurricane', 'armageddon', 'tornado'],
    passives: DRUID_PASSIVES,
    mods: { shockWave: 'earthquake', spiritOfBarbs: 'thornNova', summonGrizzly: 'wildPack', hurricane: 'galeForce', tornado: 'maelstrom' },
  },
  {
    cls: 'druid',
    skill: 'fury',
    skills: ['fury', 'spiritOfBarbs', 'moltenBoulder', 'volcano', 'armageddon', 'vines', 'arcticBlast', 'summonGrizzly', 'tornado', 'hurricane'],
    passives: DRUID_PASSIVES,
    mods: { spiritOfBarbs: 'thornNova', fury: 'lacerate', armageddon: 'wrath', moltenBoulder: 'magmaCore', tornado: 'eyeOfTheStorm' },
  },
  {
    cls: 'druid',
    skill: 'armageddon',
    skills: ['armageddon', 'moltenBoulder', 'spiritOfBarbs', 'volcano', 'hurricane', 'fury', 'tornado', 'vines', 'firestorm', 'shockWave'],
    passives: DRUID_PASSIVES,
    mods: { moltenBoulder: 'magmaCore', armageddon: 'wrath', hurricane: 'eyeWall', spiritOfBarbs: 'thornNova', fury: 'stormFangs' },
  },
  {
    cls: 'druid',
    skill: 'hurricane',
    skills: ['hurricane', 'moltenBoulder', 'volcano', 'armageddon', 'tornado', 'vines', 'fury', 'shockWave', 'summonGrizzly', 'spiritOfBarbs'],
    passives: DRUID_PASSIVES,
    mods: { hurricane: 'galeForce', armageddon: 'wrath', moltenBoulder: 'magmaCore', volcano: 'caldera', tornado: 'eyeOfTheStorm' },
  },
  {
    cls: 'assassin',
    skill: 'royalStrike',
    main: true,
    skills: ['royalStrike', 'bladesOfIce', 'dragonFlight', 'cobraStrike', 'clawsOfThunder', 'cloakOfShadows', 'bladeShield', 'shadowMaster', 'dragonTail', 'mindBlast'],
    passives: ASSASSIN_PASSIVES,
    mods: { royalStrike: 'tempest', bladesOfIce: 'shards', dragonFlight: 'hunter', clawsOfThunder: 'chain', cobraStrike: 'spit', dragonTail: 'wideTail' },
  },
  {
    cls: 'assassin',
    skill: 'bladeFury',
    skills: ['bladeFury', 'royalStrike', 'dragonFlight', 'bladeShield', 'bladesOfIce', 'shadowMaster', 'mindBlast', 'cloakOfShadows', 'clawsOfThunder', 'deathSentry'],
    passives: ASSASSIN_PASSIVES,
    mods: { royalStrike: 'ember', bladeFury: 'bullseye', mindBlast: 'compel', dragonFlight: 'hunter', bladesOfIce: 'deepCold', shadowMaster: 'legion' },
  },
  {
    cls: 'assassin',
    skill: 'bladesOfIce',
    skills: ['bladesOfIce', 'bladeShield', 'dragonFlight', 'royalStrike', 'shadowMaster', 'deathSentry', 'cobraStrike', 'infernoSentry', 'mindBlast', 'dragonTail'],
    passives: ASSASSIN_PASSIVES,
    mods: { royalStrike: 'ember', bladesOfIce: 'shards', deathSentry: 'chainBlast', cobraStrike: 'fang', shadowMaster: 'legion', dragonFlight: 'hunter' },
  },
  {
    cls: 'assassin',
    skill: 'lightningSentry',
    skills: ['lightningSentry', 'deathSentry', 'chargedBoltSentry', 'shockField', 'infernoSentry', 'wakeOfFireSentry', 'fireTrauma', 'royalStrike', 'shadowMaster', 'mindBlast'],
    passives: ASSASSIN_PASSIVES,
    mods: { deathSentry: 'chainBlast', lightningSentry: 'fork', royalStrike: 'tempest', shadowMaster: 'legion' },
  },
  {
    cls: 'paladin',
    skill: 'fanaticZeal',
    main: true,
    skills: ['fanaticZeal', 'holyCharge', 'almaNegra', 'rusthandle', 'zeal', 'charge', 'sacrifice', 'smite', 'holyShield', 'vengeance'],
    passives: ['might', 'fanaticism', 'vigor', 'conviction', 'holyShock', 'concentration', 'holyFire', 'resistFire', 'resistLightning', 'salvation'],
    mods: { holyCharge: 'lance', almaNegra: 'wideWave', rusthandle: 'cascade', fanaticZeal: 'sweep', zeal: 'holyEdge', charge: 'arrival' },
  },
  {
    cls: 'paladin',
    skill: 'hammerOfZakarum',
    skills: ['hammerOfZakarum', 'holyCharge', 'almaNegra', 'blessedHammer', 'charge', 'rusthandle', 'zeal', 'fanaticZeal', 'exile', 'bloodrise'],
    passives: ['concentration', 'vigor', 'fanaticism', 'might', 'blessedAim', 'conviction', 'salvation', 'defiance', 'redemption', 'holyShock'],
    mods: { holyCharge: 'lance', almaNegra: 'wideWave', hammerOfZakarum: 'hammerfall', fanaticZeal: 'sweep' },
  },
  {
    cls: 'barbarian',
    skill: 'whirlingAxes',
    main: true,
    skills: ['whirlingAxes', 'frenzy', 'battleCry', 'battleCommand', 'berserk', 'whirlwind', 'doubleThrow', 'doubleSwing', 'warCry', 'concentrate'],
    passives: ['throwingMastery', 'increasedSpeed', 'naturalResistance', 'vitality', 'findItem', 'ironSkin', 'increasedStamina', 'fcr', 'axeMastery', 'frw'],
    mods: { whirlingAxes: 'bullseye', battleCry: 'contagion', whirlwind: 'cyclone', doubleThrow: 'venom' },
  },
  {
    cls: 'barbarian',
    skill: 'whirlwind',
    skills: ['whirlwind', 'battleCry', 'battleCommand', 'frenzy', 'berserk', 'stun', 'concentrate', 'doubleSwing', 'warCry', 'taunt'],
    passives: ['vitality', 'ironSkin', 'findItem', 'axeMastery', 'naturalResistance', 'fcr', 'increasedSpeed', 'increasedStamina', 'swordMastery', 'frw'],
    mods: { whirlwind: 'cyclone', berserk: 'gore', frenzy: 'roundSwing', battleCry: 'contagion', battleCommand: 'bloodlust', stun: 'concussion' },
  },
  {
    cls: 'amazon',
    skill: 'lightningFury',
    main: true,
    skills: ['lightningFury', 'lightningStrike', 'plagueJavelin', 'valkyrie', 'lightningBolt', 'chargedStrike', 'powerStrike', 'poisonJavelin', 'impale', 'jab'],
    passives: ['penetrate', 'innerSight', 'criticalStrike', 'avoid', 'dodge', 'evade', 'pierce', 'vitality', 'fcr', 'frw'],
    mods: {},
    weapons: { weapon: ['Thunderstroke', 'Matriarchal Javelin'] },
  },
  {
    cls: 'amazon',
    skill: 'strafe',
    skills: ['strafe', 'seekerArrow', 'freezingArrow', 'multipleShot', 'guidedArrow', 'valkyrie', 'iceArrow', 'coldArrow', 'magicArrow', 'fireArrow'],
    passives: ['criticalStrike', 'pierce', 'penetrate', 'dodge', 'slowMissiles', 'avoid', 'evade', 'vitality', 'fcr', 'frw'],
    mods: {},
    weapons: { weapon: ['Windforce', 'Hydra Bow'] },
  },
];

const TERROR1 = STAGES.find((s) => s.id === 'terror1')!;
/** Tier `tier`: Terror 1's hero, level and gear, its horde's life by the tier's rise in monster life. */
const tierStage = (tier: number): Stage => ({ ...TERROR1, name: `Terror ${tier}`, life: Math.round(TERROR1.life * tierLifeScale(tier)) });

/** Where it plays: the ladder's Nightmare and Hell, and three tiers as tier runs. */
export const PLACES = {
  nightmare: { stage: STAGES.find((s) => s.id === 'nightmare')! },
  hell: { stage: STAGES.find((s) => s.id === 'hell')! },
  t10: { stage: tierStage(10), tier: 10 },
  t25: { stage: tierStage(25), tier: 25 },
  t50: { stage: tierStage(50), tier: 50 },
} satisfies Record<string, { stage: Stage; tier?: number }>;
export type Place = keyof typeof PLACES;

const archetypeOf = (b: Build): Archetype => {
  const weapons = b.weapons ?? WEAPONS[b.cls];
  return {
    cls: b.cls,
    id: b.skill,
    name: b.skill,
    why: '',
    skills: b.skills,
    passives: b.passives,
    // Every class's builds alike: the Paladin's and the Barbarian's Strength, the casters' Energy, the Assassin's and the
    // Druid's (both fight in melee and cast) Strength, the Amazon's Dexterity.
    stat: b.cls === 'sorceress' || b.cls === 'necromancer' ? 'energy' : b.cls === 'amazon' ? 'dexterity' : 'strength',
    caster: b.cls === 'sorceress' || b.cls === 'necromancer',
    weapons: { normal: weapons, nightmare: weapons, hell: weapons, terror: weapons },
  };
};

export interface Played {
  cls: ClassName;
  skill: string;
  main: boolean;
  place: Place;
  /** The code it played (SECOND_BUILDS_LABEL): 'before', 'after'. */
  label: string;
  /** The horde's life lost, monsters slain and the act boss's life lost a second, every act's mean. */
  horde: number;
  kills: number;
  boss: number;
  /** Its own skill's share of what the horde took. */
  own: number;
  /** What dealt the most of it, each source's share, the top five. */
  parts: Record<string, number>;
}

/** `b` at `place`, every act alike, as a tier run at a tier. */
function play(b: Build, place: Place, label: string): Played {
  const { stage, tier } = PLACES[place] as { stage: Stage; tier?: number };
  const a = archetypeOf(b);
  const learned = learnedAt(a, stage);
  const hero = () => Object.assign(heroAt(a, stage, learned), { skillMods: b.mods });
  const sum = { horde: 0, kills: 0, boss: 0 };
  const probe = newProbe();
  for (const act of stage.acts) {
    const r = terror(b.cls, learned, hero, { act, difficulty: stage.difficulty, life: stage.life, players: stage.players, count: HORDE_COUNT, seconds: 20, probe, ...(tier && { terror: tierRun(tier) }) });
    sum.horde += r.horde.horde;
    sum.kills += r.horde.kills;
    sum.boss += r.boss;
  }
  const taken = Object.values(probe.sources).reduce((n, s) => n + s.taken, 0) || 1;
  const n = stage.acts.length;
  return { cls: b.cls, skill: b.skill, main: !!b.main, place, label, horde: sum.horde / n, kills: sum.kills / n, boss: sum.boss / n, own: Object.entries(probe.sources).reduce((n, [id, s]) => n + (id === b.skill || id.startsWith(`${b.skill} `) ? s.taken : 0), 0) / taken,
    parts: Object.fromEntries(Object.entries(probe.sources).sort((x, y) => y[1].taken - x[1].taken).slice(0, 5).map(([id, s]) => [id, Math.round((s.taken / taken) * 100) / 100])),
  };
}

/** `cls`'s builds at one place: a place and a class a process, as every build everywhere in one runs out of memory. */
export function playSecondBuilds(place: Place, cls: ClassName, label: string): Played[] {
  return BUILDS.filter((b) => b.cls === cls).map((b) => play(b, place, label));
}

const REPORT = 'tools/harness/reports/second-builds.json';

/** Keeps `rows` beside those of other places, classes and labels, in place of their own. */
export function keepRows(rows: Played[]) {
  const kept: Played[] = existsSync(REPORT) ? JSON.parse(readFileSync(REPORT, 'utf8')) : [];
  const same = (a: Played, b: Played) => a.cls === b.cls && a.place === b.place && a.label === b.label;
  mkdirSync('tools/harness/reports', { recursive: true });
  writeFileSync(REPORT, JSON.stringify([...kept.filter((k) => !rows.some((r) => same(k, r))), ...rows], null, 1));
}

/** The rows kept: each build's kills a minute, and its damage and kills as multiples of its class's main build. */
export function secondBuildsReport(rows: Played[] = JSON.parse(readFileSync(REPORT, 'utf8'))) {
  const lines = ['| Class | Build | Place | Label | Kills a minute | × main | Damage × main | Boss × main | Its skill |', '|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const main = rows.find((m) => m.cls === r.cls && m.main && m.place === r.place && m.label === r.label)!;
    lines.push(`| ${r.cls} | ${r.skill} | ${r.place} | ${r.label} | ${Math.round(r.kills * 60)} | ${(r.kills / main.kills).toFixed(2)} | ${(r.horde / main.horde).toFixed(2)} | ${(r.boss / main.boss).toFixed(2)} | ${Math.round(r.own * 100)}% |`);
  }
  return lines.join('\n');
}
