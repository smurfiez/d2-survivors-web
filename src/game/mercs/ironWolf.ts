// The Iron Wolf (HOR-1684, docs/design/2026-10-21-mercenaries.md §2, §6.3): Asheara's man, hireling.txt's Eastern
// Sorceror, a caster in every element, hanging back behind the hero.
//
//  - His numbers are hireling.txt's Fire - Normal rows (his 1.14 Normal template's sub-type): he joins at 15.
//  - His picks are two of eleven Sorceress skills, cast from him as hers are (SKILLS), at his level, with his power. A
//    1.14 skill levels on its own hireling.txt curve; one D2R 2.4 added takes the one the design names (Fire Bolt and
//    Enchant Fire Ball's, Chilling Armor Frozen Armor's, Static Field Lightning's), and Ice Blast, never cast in 1.14,
//    Glacial Spike's. Each rolls its Chance once a cast, in the file's order (merc.ts mercPicks).
//  - He casts in his SC at his Faster Cast Rate (fcr.ts castShare); his plain attack is his sword's swing (A1), for
//    which he walks up to his monster as D2's does. His shield gives him its Defense and resistances, never a block
//    (combat.ts blockHit: D2's hirelings don't block).
//  - Enchant goes on the hero: D2's fire on every attack she makes (skills.txt Enchant, items.ts enchantAdds) for its
//    D2 length, recast as it runs out. Frozen Armor and Chilling Armor go on himself (sorceress.ts keeps armors by wearer).
import { ATTACK_REACH } from '../attack.ts';
import { LIFE_PER_HP } from '../bestiary.ts';
import { attackPower, damageEnemy, enemiesWithin, power } from '../combat.ts';
import { castShare } from '../fcr.ts';
import { enchantFire, gameLevel, GEAR_PASSIVES } from '../gearHooks.ts';
import { enchantAdds } from '../items.ts';
import { SKILLS } from '../skills.ts';
import { strike } from '../strikes.ts';
import { d2SkillDamage } from '../classes/d2Damage.ts';
import { kitFor, type SkillId } from '../classes/index.ts';
import { EVOLVED_ARMOR_TIME, frozenArmorTime, infernoReach, staticFieldDamage, staticRadius, staticShare } from '../classes/sorceress.ts';
import { DIFFICULTY } from '../difficulty.ts';
import { spawnMissile } from '../effects.ts';
import { defineMerc, row, type MercCaster, type MercSkill, type SkillColumns } from '../mercKinds.ts';
import type { MercType } from '../hire.ts';
import type { Player, World } from '../types.ts';

/**
 * The knob his own damage goes through (§3.2's MERC_POWER). At 1, D2's own numbers, it was about 0.3% of a build's boss
 * damage here; the ladder's merc columns set it so each type adds a like share to any build (HOR-1686, docs/balance/2026-10-21-mercenaries.md).
 */
export const IRON_WOLF_POWER = 50;

/**
 * The knob of his multiplier pick (§3.2, as the Rogue's SIGHT_SHARE): the share of D2's Enchant fire he lays on the
 * hero's attacks. 0.3 kept the weapon builds inside the design's budget at Nightmare (HOR-1686: the whole gave the Zealot
 * and Smiter +78% there). Deep in Terror the whole of it, D2's skill with no cut of ours (the owner, 26 Nov: "make them
 * relevant and interesting/alternative choices"), makes him the weapon builds' merc: the best pick on kills for the
 * Zealot, Smiter, Frenzy, Throw and Fury builds at Terror 300 (HOR-8680, docs/balance/2026-11-26-merc-roles.md).
 */
export const ENCHANT_SHARE = 1;

/**
 * The knob of his Static Field (HOR-8680): the share of the field's take he lays on an elite or a boss. D2 1.14d's Static
 * Field takes its share of every monster's life alike, bosses too, down to the difficulty's floor (half of a monster's
 * life in Hell and the Terror tiers); the Sorceress's own takes a third of it from them, her build's balance. His takes
 * D2's whole: a share of a life, not damage, it holds at any tier where his own damage fades (the owner, 26 Nov: "measure
 * the impact of your changes").
 */
export const STATIC_ELITE_SHARE = 1;

const D2_FPS = 25;
/** act3hire's SC: 18 frames at D2's 25 a second. */
const CAST_FRAMES = 18;
/** act3hire's A1, his sword's swing: 15 frames. */
const SWING_FRAMES = 15;

/** skills.txt Enchant: fire 16-20 and 3, 7, 11, 15, 19 / 5, 9, 13, 17, 21 more a level, HitShift 7 (gearHooks.ts enchantFire). */
const ENCHANT_MIN = [16, [3, 7, 11, 15, 19], 7] as const;
const ENCHANT_MAX = [20, [5, 9, 13, 17, 21], 7] as const;

/** His Enchant in his panel's words (HOR-2969): the fire it lays on the hero's attacks, not the hero's own Enchant. */
function enchantText(_level: number, d2Level?: number) {
  if (d2Level === undefined) return "Adds fire damage to the hero's attacks, not to spells";
  const [min, max] = [ENCHANT_MIN, ENCHANT_MAX].map(([base, per, shift]) => Math.round(d2SkillDamage(base, per, shift, d2Level) * ENCHANT_SHARE));
  return `Adds ${min}-${max} fire damage to the hero's attacks, not to spells`;
}

/** The Enchant he laid on the hero: its fire, and until when (upkeep puts it on her and takes it off). */
const enchants = new WeakMap<Player, { fire: number; until: number }>();

/** When the Enchant the run's Iron Wolf laid on the hero runs out (HOR-8235, the HUD's buff row), -Infinity for none. Read, never made. */
export function mercEnchantEnds(world: World): number {
  const merc = world.merc?.player;
  return (merc && enchants.get(merc)?.until) ?? -Infinity;
}

/** A row's seven 1.14 skills at their levels there: each sub-type's Skill1-3, Fire's, Cold's and Lightning's. */
function skills(inferno: number, fireBall: number, glacialSpike: number, frozenArmor: number, iceBlast: number, chargedBolt: number, lightning: number): [string, SkillColumns][] {
  return [
    ['inferno', [60, 0, inferno, 10]],
    ['fireBall', [30, 0, fireBall, 10]],
    ['glacialSpike', [60, 0, glacialSpike, 5]],
    ['frozenArmor', [1000, 0, frozenArmor, 10]],
    ['iceBlast', [240, 0, iceBlast, 10]],
    ['chargedBolt', [60, 0, chargedBolt, 5]],
    ['lightning', [30, 0, lightning, 10]],
  ];
}

/** One of the Sorceress's skills, cast from him as she casts it, at his level and power. */
function spell(id: SkillId, aimed: boolean, curveOf?: string): MercSkill {
  return {
    maxLevel: SKILLS[id].maxLevel,
    ...(curveOf && { curveOf }),
    aimed,
    art: ['sorceress', id],
    cast(world, _merc, level) {
      world.element = SKILLS[id].element;
      world.source = `merc.${id}`;
      world.synergy = IRON_WOLF_POWER;
      SKILLS[id].cast(world, level);
    },
  };
}

/** His level here of pick `id`, from his stats' D2 level for its curve, and his gear's +to All Skills (HOR-2706). */
function levelOf(merc: MercCaster, id: string, curve = id) {
  const s = merc.stats.skills.find((each) => each.id === curve);
  return (s ? gameLevel(s.d2Level, SKILLS[id as SkillId].maxLevel) : 1) + merc.player.allSkills;
}

/**
 * Whether `hero`'s gear casts a skill of the Sorceress's (a proc's or a charge's, Player.gearSkills' `proc:<when>:<id>`
 * and `charge:<id>`), for which gearSkills.ts runs her frame already. Read here, not through gearSkills.ts: loading
 * that with his module would hook gear's procs into every hit wherever a merc is imported (the ladder's arena).
 */
function gearCastsHers(hero: Player) {
  const hers = kitFor('sorceress')?.skills ?? {};
  return Object.entries(hero.gearSkills ?? {}).some(([stat, value]) => {
    const [kind, a, b] = stat.split(':');
    const id = kind === 'proc' ? b : kind === 'charge' ? a : undefined;
    return !!value && !!id && Object.hasOwn(hers, id);
  });
}

/**
 * The Sorceress's own frame (her frozen monsters held, her armors' overlays) for his casts, when nothing else runs it:
 * a hero of another class whose gear casts none of hers.
 */
export function sorceressUpkeep(world: World, dt: number) {
  const hero = world.player;
  if (hero.cls === 'sorceress' || gearCastsHers(hero)) return;
  kitFor('sorceress')?.update?.(world, dt);
}

defineMerc({
  type: 'ironWolf' satisfies MercType,
  cls: 'sorceress',
  // Fire - Normal (hireling.txt, version 100, Difficulty 1, Id 15), with every 1.14 skill of the Eastern Sorceror's
  // Normal rows at their levels for the picks' curves.
  rows: [
    row(15, [160, 9], [80, 5], [49, 10], [40, 8], [1, 7, 4], [25, 7], skills(6, 4, 1, 2, 6, 4, 3)),
    row(49, [466, 18], [250, 13], [92, 10], [74, 8], [18, 24, 4], [85, 7], skills(17, 15, 7, 13, 17, 10, 14)),
    row(79, [1006, 27], [640, 25], [130, 10], [104, 8], [33, 39, 4], [138, 7], skills(27, 25, 12, 23, 27, 15, 24)),
  ],
  regen: 4,
  power: IRON_WOLF_POWER,
  sound: 'act3hire',
  // A sword: all of Strength's bonus, none of Dexterity's (weapons.txt StrBonus 100, DexBonus 0).
  weapon: { bonus: { str: 1, dex: 0 }, type: 'swor' },
  behind: 64,
  range: 420,
  attackTime: SWING_FRAMES / D2_FPS,
  swing: (merc, action) =>
    action === 'attack' ? { time: SWING_FRAMES / D2_FPS, mode: 'A1' } : { time: (CAST_FRAMES / D2_FPS) * castShare(merc.player), mode: 'SC' },
  // His sword walks him in; Inferno and Static Field reach so far round him; his other spells fly from where he stands.
  reach(merc, action) {
    if (action === 'attack') return ATTACK_REACH;
    if (action === 'staticField') return staticRadius(levelOf(merc, action, 'lightning')) - merc.player.radius;
    if (action === 'inferno') return infernoReach(levelOf(merc, action)) - merc.player.radius;
    return Infinity;
  },
  upkeep(world, merc, _standing, dt) {
    sorceressUpkeep(world, dt);
    // The Enchant he laid on the hero while it lasts, and gone as it runs out.
    const hero = world.player;
    const laid = enchants.get(merc.player);
    const fire = laid && world.time < laid.until ? laid.fire : 0;
    if ((hero.enchantFire ?? 0) !== fire) enchantAdds(hero, fire);
  },
  // His sword's swing: his own damage in D2's points, at LIFE_PER_HP as the hero's Attack, through his Strength.
  attack(world, merc, target) {
    world.element = 'physical';
    world.source = 'merc.attack';
    world.synergy = IRON_WOLF_POWER;
    const [min, max] = merc.stats.damage;
    strike(world, target, ((min + max) / 2) * LIFE_PER_HP * attackPower(world, 'physical'));
  },
  // His pool (§2), each D2R addition with the curve it takes.
  skills: {
    fireBolt: spell('fireBolt', true, 'fireBall'),
    fireBall: spell('fireBall', true),
    inferno: spell('inferno', true),
    // D2's Enchant on the hero (upkeep lays it): ENCHANT_SHARE of its fire at his D2 level, for D2's length.
    enchant: {
      maxLevel: 5,
      curveOf: 'fireBall',
      aimed: false,
      lasts: (d2Level) => GEAR_PASSIVES.enchant(d2Level),
      describe: enchantText,
      cast(world, merc, _level, d2Level) {
        enchants.set(merc.player, { fire: enchantFire(d2Level) * ENCHANT_SHARE, until: world.time + GEAR_PASSIVES.enchant(d2Level) });
      },
    },
    glacialSpike: spell('glacialSpike', true),
    iceBlast: spell('iceBlast', true, 'glacialSpike'),
    // The armors go on himself (sorceress.ts keeps them by wearer), recast once they've run out.
    frozenArmor: {
      ...spell('frozenArmor', false),
      lasts: (d2Level) => frozenArmorTime(gameLevel(d2Level, SKILLS.frozenArmor.maxLevel)),
      describe: () => 'Armors him, not the hero. His melee attackers freeze, and some blows and missiles miss him',
    },
    chillingArmor: {
      ...spell('chillingArmor', false, 'frozenArmor'),
      lasts: () => EVOLVED_ARMOR_TIME,
      describe: () => 'Armors him, not the hero. His melee attackers take cold and a chill, ranged ones an ice bolt, and some blows miss him',
    },
    chargedBolt: spell('chargedBolt', true),
    lightning: spell('lightning', true),
    // D2's Static Field from him (STATIC_ELITE_SHARE): the Sorceress's share and reach at his level, on elites and bosses
    // alike, never below the difficulty's floor (sorceress.ts staticFieldDamage).
    staticField: {
      ...spell('staticField', true, 'lightning'),
      describe: (level) => `Monsters within ${staticRadius(level)} lose ${Math.round(staticShare(level) * 100)}% of their life, elites and bosses too.`,
      cast(world, merc, level) {
        world.element = 'lightning';
        world.source = 'merc.staticField';
        world.synergy = IRON_WOLF_POWER;
        const { x, y } = merc.player;
        const minimum = 5 * power(world, 'lightning');
        const floor = DIFFICULTY[world.difficulty].staticFieldMin;
        for (const e of enemiesWithin(world, x, y, staticRadius(level))) {
          const damage = staticFieldDamage(e, staticShare(level) * (e.rank === 'normal' ? 1 : STATIC_ELITE_SHARE), minimum, floor);
          if (damage <= 0) continue;
          damageEnemy(world, e, damage, 0, floor);
          spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
        }
        spawnMissile(world, 'light_cast_1', x, y, { follow: merc.player });
      },
    },
  },
});
