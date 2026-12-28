// The Desert Mercenary (HOR-1683, docs/design/2026-10-21-mercenaries.md §2, §6.3): Greiz's men from Lut Gholein, sent
// to Kashya's camp once Andariel falls. A melee spearman with the Amazon's Jab and one of the Paladin's auras.
//
//  - His rows are hireling.txt's Combat - Normal (version 100, Difficulty 1), his 1.14 Normal template: Jab and Prayer.
//    Every Normal sub-type shares their stats; their second skill is the aura, on one curve for all three. Thorns, Holy
//    Freeze and Might are Nightmare's in 1.14 and every difficulty's in D2R 2.4: here they're picks from the start, on
//    that same Normal curve (§2), so his aura is our 2, 4 and 5 at levels 30, 60 and 90 whichever it is.
//  - His attack is his own thrust. Jab replaces it at its Chance (70% at hire, 4 more a level: every attack from 17).
//  - His aura is always on while he stands, D2's (MercSkill.always): a source centred on him (classes/paladin.ts
//    addAuraSource) that lifts the hero and her summons within its D2 radius (minions.ts, HOR-3581) or strikes round
//    him, never stacking with her own. It goes as he falls.
import { attackPower } from '../combat.ts';
import { LIFE_PER_HP } from '../bestiary.ts';
import { addAuraSource, blessedAim, gearAuraArt, mightDamage, prayerRegen, removeAuraSource, thornsShare, type AuraSource } from '../classes/paladin.ts';
import { REQ_LEVELS } from '../classes/reqLevels.ts';
import { spawnMissile } from '../effects.ts';
import { gameLevel } from '../gearHooks.ts';
import { missileDirection } from '../missiles.ts';
import { SKILLS } from '../skills.ts';
import { strike } from '../strikes.ts';
import { defineMerc, row, type MercCaster, type MercSkill } from '../mercKinds.ts';
import type { MercType } from '../hire.ts';
import type { World } from '../types.ts';

/** His six auras (§2): at most one of them a merc, as D2 gives him one. */
export const DESERT_AURAS = ['prayer', 'defiance', 'blessedAim', 'thorns', 'holyFreeze', 'might'] as const;
type DesertAura = (typeof DESERT_AURAS)[number];
const isAura = (id: string): id is DesertAura => (DESERT_AURAS as readonly string[]).includes(id);

/**
 * The knob of each aura from him (§3.2, §3.6: a pick that keeps a standing hero alive takes its own): levels added to
 * the one his curve gives, never below level 1, so he bears his aura from his hire as every pick (HOR-3973). D2's
 * curve (0) but Prayer's: two levels off, as each type's AFK arms found Prayer alone of the picks keeping a standing
 * hero up past the split (HOR-1686, docs/balance/2026-10-21-mercenaries.md).
 */
export const AURA_OFFSET: Record<DesertAura, number> = { prayer: -2, defiance: 0, blessedAim: 0, thorns: 0, holyFreeze: 0, might: 0 };

/**
 * The knob his own damage goes through (§3.2's MERC_POWER). At 1, D2's own numbers, it was about 0.3% of a build's boss
 * damage here; the ladder's merc columns set it so each type adds a like share to any build (HOR-1686, docs/balance/2026-10-21-mercenaries.md).
 */
export const DESERT_POWER = 25;

/** The art his aura draws on him and strikes with, for a hero of another class to load (classes/art.ts borrow). */
export const desertAuraArt = (picks: readonly string[] | undefined) => (picks ?? []).filter(isAura).flatMap(gearAuraArt);

/**
 * His aura now: his pick's, once open at his level, its curve's D2 level onto this game's 5 past its knob (at least 1),
 * and his gear's +to All Skills a level each (HOR-2706, merc.ts mercPicks); null with none.
 */
export function desertAura(merc: Pick<MercCaster, 'picks' | 'stats'> & { player?: Pick<MercCaster['player'], 'allSkills'> }): { id: DesertAura; level: number } | null {
  const id = merc.picks.find(isAura);
  const curve = merc.stats.skills.find((s) => s.id === 'aura');
  if (!id || !curve || merc.stats.level < REQ_LEVELS[id]) return null;
  return { id, level: Math.max(1, gameLevel(curve.d2Level, 5) + AURA_OFFSET[id]) + (merc.player?.allSkills ?? 0) };
}

/** The aura borne by each run's Desert Mercenary, as the Paladin's upkeep runs it. */
const borne = new WeakMap<World, AuraSource>();

/** An aura of his: always on, never cast (his upkeep bears it), on the rows' aura curve, in his panel's `describe` words. */
const aura = (describe: (level: number) => string): MercSkill => ({ maxLevel: 5, curveOf: 'aura', aimed: false, always: true, describe, cast: () => {} });

const pct = (share: number) => Math.round(share * 100);

defineMerc({
  type: 'desert' satisfies MercType,
  cls: 'amazon',
  // Combat - Normal (hireling.txt, version 100, Difficulty 1): Skill1 Jab, Skill2 his aura (Prayer's curve).
  rows: [
    row(9, [120, 15], [45, 11], [57, 14], [40, 12], [7, 14, 4], [18, 8], [['jab', [70, 4, 3, 10]], ['aura', [10, 0, 3, 7]]]),
    row(43, [630, 25], [419, 19], [117, 14], [91, 12], [24, 31, 6], [86, 7], [['jab', [104, 4, 14, 10]], ['aura', [10, 0, 11, 7]]]),
    row(75, [1430, 40], [1027, 28], [173, 14], [139, 12], [48, 55, 8], [142, 4], [['jab', [136, 4, 24, 10]], ['aura', [10, 0, 18, 0]]]),
  ],
  regen: 4,
  power: DESERT_POWER,
  sound: 'act2hire',
  // A polearm takes all of Strength's and none of Dexterity's (weapons.txt StrBonus 100, DexBonus 0).
  weapon: { bonus: { str: 1, dex: 0 }, type: 'pole' },
  // D2's melee merc keeps close by the hero and steps in to strike.
  behind: 32,
  range: 260,
  melee: true,
  // His thrust: his A1's 16 frames at D2's 20 a second for a hireling's swing.
  attackTime: 0.8,
  // His own thrust: his damage in D2's points, at LIFE_PER_HP as the hero's Attack (attack.ts attackHit).
  attack(world, merc, target) {
    world.element = 'physical';
    world.source = 'merc.attack';
    world.synergy = DESERT_POWER;
    const { player, stats } = merc;
    strike(world, target, ((stats.damage[0] + stats.damage[1]) / 2) * LIFE_PER_HP * attackPower(world, 'physical'));
    const blood = world.art.missiles.blood1;
    if (blood) spawnMissile(world, 'blood1', target.x, target.y, { direction: missileDirection(target.x - player.x, target.y - player.y, blood.directions) });
  },
  skills: {
    // The Amazon's Jab, from him at his level: its thrusts at the nearest monster in his reach.
    jab: {
      maxLevel: SKILLS.jab.maxLevel,
      aimed: true,
      art: ['amazon', 'jab'],
      cast(world, _merc, level) {
        world.element = 'physical';
        world.source = 'merc.jab';
        world.synergy = DESERT_POWER;
        SKILLS.jab.cast(world, level);
      },
    },
    // His auras lift the hero and her summons only within their radius round him (HOR-3581), and Holy Freeze not at
    // all (HOR-2969): the Paladin's text is his own, wherever he stands, and names his skills.
    prayer: aura((l) => `Heals the hero and summons ${Math.round(prayerRegen(l))} life a second while near him`),
    defiance: aura(() => 'Adds Defense to the hero and summons while near him, so physical hits deal less damage'),
    blessedAim: aura((l) => `Gives the hero +${pct(blessedAim(l))}% chance of a critical strike (double damage) while near him`),
    thorns: aura((l) => `Monsters that strike the hero or summons in melee while near him take back ${pct(thornsShare(l))}% of the blow`),
    holyFreeze: aura(() => "Slows monsters around him by half, chills them and strikes them with cold. It adds no cold to the hero's attacks"),
    might: aura((l) => `Adds +${pct(mightDamage(l))}% physical damage to the hero and summons while near him`),
  },
  aura: desertAura,
  // His aura on the field while he stands, at his level; off while he waits to join or lies dead.
  upkeep(world, merc, standing) {
    const now = standing ? desertAura(merc) : null;
    let source = borne.get(world);
    if (source && source.id !== now?.id) {
      removeAuraSource(world, source);
      borne.delete(world);
      source = undefined;
    }
    if (!now) return;
    if (source) {
      source.level = now.level;
      source.centre = merc.player;
      return;
    }
    // Holy Freeze strikes with his own power, as he casts it.
    source = { centre: merc.player, id: now.id, level: now.level, caster: { player: merc.player, synergy: DESERT_POWER } };
    addAuraSource(world, source);
    borne.set(world, source);
  },
});
