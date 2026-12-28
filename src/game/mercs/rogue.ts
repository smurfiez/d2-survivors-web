// The Rogue Scout (HOR-1680): Kashya's archers, ranged and in an element, hanging back behind the hero. Her bow is her
// attack (monstats' roguehire, D2's long bow look); her 1.14 Normal template is Fire Arrow and Inner Sight. Her other
// picks (design §2, her panel's, HOR-1682) are the Amazon's too (HOR-2971): Cold Arrow on the Ice - Normal rows' curve,
// the same numbers as Fire Arrow's, Exploding Arrow on Fire Arrow's and Freezing Arrow on Cold Arrow's.
import { SimMath } from '../simMath.ts';
import { attackPower } from '../combat.ts';
import { LIFE_PER_HP } from '../bestiary.ts';
import { INNER_SIGHT, innerSightAround } from '../classes/amazon.ts';
import { SKILLS } from '../skills.ts';
import { fire } from '../strikes.ts';
import { defineMerc, row, type MercSkill } from '../mercKinds.ts';
import type { SkillId } from '../types.ts';
import type { MercType } from '../hire.ts';

/**
 * The knob of the Rogue's multiplier pick (§3.2): the share of the Amazon's Inner Sight her cast lays (INNER_SIGHT a
 * level). 0.3 kept her inside the design's budget at Normal to Terror 4 (HOR-1686), where her own damage still counted;
 * deep in Terror her own damage fades and Inner Sight is what she brings. The whole of it, D2's skill with no cut of
 * ours, on her hireling.txt level (the owner, 26 Nov: "make them relevant and interesting/alternative choices"): the
 * median build's boss damage +58% at Terror 300 and 700, the best pick for the builds Infinity does little for (HOR-8680,
 * docs/balance/2026-11-26-merc-roles.md).
 */
export const SIGHT_SHARE = 1;

/**
 * The knob her own damage goes through (§3.2's MERC_POWER). At 1, D2's own numbers, it was about 0.3% of a build's boss
 * damage here; the ladder's merc columns set it so each type adds a like share to any build (HOR-1686, docs/balance/2026-10-21-mercenaries.md).
 */
export const ROGUE_POWER = 18;

const D2_FPS = 25;
/** Inner Sight's state's overlay over a monster (overlay.txt innersight, the Amazon's art: lent with her pick). */
const INNER_SIGHT_OVERLAY = 'innersight';
const ARROW_SPEED = 560;
const ARROW_LIFE = 1.6;
/** Her own arrow's art, the bow's plain shot (attack.ts's). */
const ARROW = 'multipleshotarrow';

/** One of the Amazon's arrows, from her, at her level and power, on `curveOf`'s row curve when her rows don't list it. */
function arrow(id: SkillId, curveOf?: string): MercSkill {
  return {
    maxLevel: SKILLS[id].maxLevel,
    ...(curveOf && { curveOf }),
    aimed: true,
    art: ['amazon', id],
    cast(world, _merc, level) {
      world.element = SKILLS[id].element;
      world.source = `merc.${id}`;
      world.synergy = ROGUE_POWER;
      SKILLS[id].cast(world, level);
    },
  };
}

defineMerc({
  type: 'rogue' satisfies MercType,
  cls: 'amazon',
  // Fire - Normal (hireling.txt, version 100, Difficulty 1): Skill1 Inner Sight, Skill2 Fire Arrow; and Ice - Normal's
  // Cold Arrow, its Skill2 on the same Chance and levels, whose stats match Fire's.
  rows: [
    row(3, [45, 9], [15, 8], [35, 10], [45, 16], [1, 3, 2], [0, 8], [['innerSight', [10, 0, 1, 10]], ['fireArrow', [25, 5, 1, 10]], ['coldArrow', [25, 5, 1, 10]]]),
    row(36, [342, 18], [279, 15], [77, 10], [111, 16], [9, 11, 4], [66, 7], [['innerSight', [10, 0, 12, 10]], ['fireArrow', [67, 0, 12, 10]], ['coldArrow', [67, 0, 12, 10]]]),
    row(67, [900, 30], [744, 22], [116, 10], [173, 16], [25, 27, 6], [121, 5], [['innerSight', [10, 0, 22, 10]], ['fireArrow', [67, 0, 22, 10]], ['coldArrow', [67, 0, 22, 10]]]),
  ],
  regen: 4,
  power: ROGUE_POWER,
  sound: 'act1hire',
  // A bow takes all of Dexterity's and none of Strength's (weapons.txt DexBonus 100, StrBonus 0).
  weapon: { bonus: { str: 0, dex: 1 }, type: 'bow' },
  behind: 64,
  range: 420,
  // D2's Rogue draws about 0.8 s a shot with her long bow (her A1 at 25 fps).
  attackTime: 0.8,
  // Her bow's shot: her own damage in D2's points, at LIFE_PER_HP as the hero's Attack (attack.ts attackHit).
  attack(world, merc, target) {
    world.element = 'physical';
    world.source = 'merc.attack';
    world.synergy = ROGUE_POWER;
    const { player, stats } = merc;
    const damage = ((stats.damage[0] + stats.damage[1]) / 2) * LIFE_PER_HP * attackPower(world, 'physical');
    fire(world, 'attack', player.x, player.y, SimMath.atan2(target.y - player.y, target.x - player.x), ARROW_SPEED, { damage, life: ARROW_LIFE, radius: 5, missile: ARROW });
  },
  skills: {
    // The Amazon's arrows, from her, at her level.
    fireArrow: arrow('fireArrow'),
    coldArrow: arrow('coldArrow'),
    explodingArrow: arrow('explodingArrow', 'fireArrow'),
    freezingArrow: arrow('freezingArrow', 'coldArrow'),
    // D2's Inner Sight, a cast: the Amazon's lowered guard round her, at SIGHT_SHARE of its strength. It lasts 8 s and 4
    // more a level on the monsters it lands on (skills.txt ln34: Param3 200 frames, Param4 100 a level), and D2's AI rolls
    // it on any attack, its state being theirs, not hers (HOR-8980: held back until it ran out, over two minutes deep in
    // Terror, she cast it once while the horde round her died in seconds). Each monster it holds shows D2's overlay.
    innerSight: {
      maxLevel: 5,
      aimed: false,
      missiles: [INNER_SIGHT_OVERLAY],
      // Her share of the Amazon's, round her (HOR-2969): the hero's text is the whole of it, round the hero.
      describe: (level) => `Monsters near her take ${Math.round(INNER_SIGHT * level * SIGHT_SHARE * 100)}% more damage, marked over their heads`,
      cast(world, merc, level, d2Level) {
        world.source = 'merc.innerSight';
        innerSightAround(world, merc.player.x, merc.player.y, level * SIGHT_SHARE, (200 + 100 * (d2Level - 1)) / D2_FPS, INNER_SIGHT_OVERLAY);
      },
    },
  },
});
