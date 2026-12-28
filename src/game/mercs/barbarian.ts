// The Barbarian (HOR-1685, docs/design/2026-10-21-mercenaries.md §2, §5.1, §6.2): Qual-Kehk's man, sent to Kashya
// once a hero reaches Act V. Melee, the most Strength of the four (the Desert Mercenary has more life), a tank: he
// keeps at the hero's side, steps in and swings.
//
//  - His numbers are hireling.txt's 1hs-Normal rows (version 100), from level 28. His picks are the Barbarian's own
//    skills: Bash and Stun (his 1.14 template), and D2R 2.4's Battle Cry, Frenzy, Taunt and Iron Skin, each on the
//    curve and Chance the design names (Frenzy on Bash's, the others on Stun's).
//  - Two looks, both monstats' 0A: act5hire2 with one sword, act5hire1 with a sword in each hand once Frenzy is a pick.
//    Frenzy swings both, right then left; his other blows are the right hand's. The doll's rules (HOR-1682) keep his
//    left hand to a second one-handed sword, and none beside a two-hander.
//  - Bash, Stun and Frenzy land as his swing does (classes/barbarian.ts hirelingBlows); Battle Cry and Taunt are the
//    class's own casts, cast again as their cooldown runs out. Taunt calls a monster out to him: it comes at him and
//    goes for him, even with the hero nearer (Enemy.tauntedBy). Iron Skin is his defense while it's a pick.
import { LIFE_PER_HP } from '../bestiary.ts';
import { attackPower } from '../combat.ts';
import { battleCryAmp, battleCryTime, FRENZY_STACKS, hirelingBlows, ironSkin } from '../classes/barbarian.ts';
import { schedule } from '../effects.ts';
import { REQ_LEVELS } from '../classes/reqLevels.ts';
import { gameLevel } from '../gearHooks.ts';
import { defineMerc, row, type MercCaster } from '../mercKinds.ts';
import { SKILLS } from '../skills.ts';
import type { MercType } from '../hire.ts';
import type { Player, World } from '../types.ts';

/**
 * The knob his own damage goes through (§3.2's MERC_POWER). At 1, D2's own numbers, it was about 0.3% of a build's boss
 * damage here; the ladder's merc columns set it so each type adds a like share to any build (HOR-1686, docs/balance/2026-10-21-mercenaries.md).
 */
export const BARBARIAN_POWER = 8;

/**
 * The knob of his multiplier pick (§3.2): the share of the Barbarian's Battle Cry curse his cast lays. 0.4 kept him inside
 * the design's budget at Normal to Terror 4 (HOR-1686), beside his own damage; deep in Terror his own damage fades and
 * the curse is what he brings. The whole of it, the class's skill with no cut of ours, on his hireling.txt level (the
 * owner, 26 Nov: "make them relevant and interesting/alternative choices"): the median build's boss damage +43% to +52%
 * at Terror 300 and 700 (HOR-8680, docs/balance/2026-11-26-merc-roles.md).
 */
export const BATTLE_CRY_SHARE = 1;

/** Iron Skin's maximum here: a passive's 5. */
const IRON_SKIN_MAX = 5;

/**
 * His swing: act5hire2's A1 is 16 frames at 25 a second (his blow on frame 5), act5hire1's 17 (Frenzy's two swords on
 * frames 6 and 13). The engine lands a swing halfway.
 */
const ONE_SWORD = 16 / 25;
const TWO_SWORDS = 17 / 25;
/** Frenzy's left-hand blow follows the right's by act5hire1's frames 6 to 13. */
const LEFT_AFTER = 7 / 25;

/** Frenzy's stacks on him: how many, and the world time they run out. */
const frenzied = new WeakMap<Player, { stacks: number; until: number }>();

/** His stacks now: run out, they're gone (each of his blows looks). */
function stacksOf(world: World, merc: MercCaster) {
  const f = frenzied.get(merc.player);
  if (f && f.until <= world.time) f.stacks = 0;
  return f?.stacks ?? 0;
}

/** Each stack quickens his swings a tenth, as the hero's Frenzy (classes/barbarian.ts FRENZY_STACKS). */
const haste = (merc: MercCaster) => 1 + 0.1 * (frenzied.get(merc.player)?.stacks ?? 0);

/** His sword's blow: his own damage in D2's points, at LIFE_PER_HP as the hero's Attack (attack.ts attackHit), through his Strength. */
const ownBlow = (merc: MercCaster) => ((merc.stats.damage[0] + merc.stats.damage[1]) / 2) * LIFE_PER_HP;

/** A warcry he casts again once its cooldown has run (the class's own cooldown, at his level of it). */
const cry = (id: 'battleCry' | 'taunt') => ({
  maxLevel: SKILLS[id].maxLevel,
  curveOf: 'stun',
  aimed: false,
  art: ['barbarian', id] as ['barbarian', typeof id],
  lasts: (d2Level: number) => SKILLS[id].cooldown(gameLevel(d2Level, SKILLS[id].maxLevel)),
  // His Battle Cry is BATTLE_CRY_SHARE of hers, round him; his Taunt calls monsters to him (HOR-2969).
  describe: (level: number) =>
    id === 'battleCry'
      ? `Monsters around him, bosses too, take ${Math.round(battleCryAmp(level) * BATTLE_CRY_SHARE * 100)}% more damage for ${battleCryTime(level).toFixed(1)}s`
      : 'Enrages the toughest monster near him to charge him, not the hero, its blows weaker',
  cast(world: World, merc: MercCaster, level: number) {
    stacksOf(world, merc);
    world.element = 'physical';
    world.source = `merc.${id}`;
    world.synergy = BARBARIAN_POWER;
    if (id === 'battleCry') hirelingBlows.battleCry(world, level, BATTLE_CRY_SHARE);
    else SKILLS[id].cast(world, level);
  },
});

defineMerc({
  type: 'barbarian' satisfies MercType,
  cls: 'barbarian',
  // 1hs-Normal (hireling.txt, version 100, Difficulty 1): Skill1 Bash, Skill2 Stun.
  rows: [
    row(28, [288, 18], [180, 10], [101, 15], [63, 10], [16, 20, 6], [56, 7], [['bash', [15, 0, 4, 10]], ['stun', [15, 0, 3, 8]]]),
    row(58, [828, 27], [480, 35], [158, 15], [101, 10], [39, 43, 8], [109, 7], [['bash', [50, 0, 14, 10]], ['stun', [50, 0, 11, 8]]]),
    row(80, [1422, 45], [1250, 50], [200, 15], [129, 10], [61, 65, 8], [148, 4], [['bash', [75, 0, 21, 0]], ['stun', [75, 0, 17, 0]]]),
  ],
  regen: 10,
  power: BARBARIAN_POWER,
  // The guard's, as monsounds.txt gives him.
  sound: 'act2hire',
  // A sword takes all of Strength's and none of Dexterity's (weapons.txt StrBonus 100, DexBonus 0).
  weapon: { bonus: { str: 1, dex: 0 }, type: 'swor' },
  melee: true,
  // At her side, a stride behind, as D2's melee merc keeps.
  behind: 36,
  range: 240,
  // act5hire2, one sword; act5hire1, a sword in each hand, for Frenzy.
  look: (picks) => (picks.includes('frenzy') ? 1 : 0),
  attackTime: (merc) => (merc.picks.includes('frenzy') ? TWO_SWORDS : ONE_SWORD) / haste(merc),
  attack(world, merc, target) {
    world.element = 'physical';
    world.source = 'merc.attack';
    world.synergy = BARBARIAN_POWER;
    stacksOf(world, merc);
    hirelingBlows.attack(world, target, ownBlow(merc) * attackPower(world, 'physical'));
  },
  // Iron Skin, his defense while it's a pick (D2R 2.4's passive on him), on his row's.
  body(player, stats, picks) {
    // On Stun's curve, open at its D2 required level.
    const skin = stats.skills.find((s) => s.id === 'stun');
    // His gear's +to All Skills a level each (HOR-2706), as on what he casts.
    if (skin && picks.includes('ironSkin') && stats.level >= REQ_LEVELS.ironSkin) player.damageReduced = (player.damageReduced ?? 0) + ironSkin(gameLevel(skin.d2Level, IRON_SKIN_MAX) + player.allSkills);
  },
  skills: {
    bash: {
      maxLevel: SKILLS.bash.maxLevel,
      aimed: true,
      art: ['barbarian', 'bash'],
      cast(world, merc, level, _d2, target) {
        stacksOf(world, merc);
        world.element = 'physical';
        world.source = 'merc.bash';
        world.synergy = BARBARIAN_POWER;
        if (target) hirelingBlows.bash(world, target, level);
      },
    },
    stun: {
      maxLevel: SKILLS.stun.maxLevel,
      aimed: true,
      art: ['barbarian', 'stun'],
      cast(world, merc, level, _d2, target) {
        stacksOf(world, merc);
        world.element = 'physical';
        world.source = 'merc.stun';
        world.synergy = BARBARIAN_POWER;
        if (target) hirelingBlows.stun(world, target, level);
      },
    },
    // Both swords: the right hand's blow, then the left's as act5hire1's swing comes round; each hit stacks.
    frenzy: {
      maxLevel: SKILLS.frenzy.maxLevel,
      curveOf: 'bash',
      aimed: true,
      art: ['barbarian', 'frenzy'],
      describe: () => `Swings both his swords at his monster, each hit making his swings faster, up to ${FRENZY_STACKS.max} times`,
      cast(world, merc, level, _d2, target) {
        if (!target) return;
        const hit = (left: boolean) => {
          if (target.dead) return;
          world.element = 'physical';
          world.source = 'merc.frenzy';
          world.synergy = BARBARIAN_POWER;
          hirelingBlows.frenzy(world, target, level, left);
          frenzied.set(merc.player, { stacks: Math.min(FRENZY_STACKS.max, stacksOf(world, merc) + 1), until: world.time + FRENZY_STACKS.time });
        };
        hit(false);
        schedule(world, LEFT_AFTER / haste(merc), () => hit(true));
      },
    },
    battleCry: cry('battleCry'),
    taunt: cry('taunt'),
    // Iron Skin is no cast: his body() lays it while it's a pick.
  },
  // Iron Skin's on his Defense, not hers (HOR-2969).
  notes: { ironSkin: () => "Improves his Defense, not the hero's, so physical hits hurt him less" },
});
