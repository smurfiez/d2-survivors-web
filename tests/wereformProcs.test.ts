// HOR-2107: a gear proc casts whatever form the Druid is in, as D2's do. Windhammer's "33% Chance to cast level 22
// Twister on striking" (uniqueitems.txt 1.14d) never fired from a Werebear's blows: the proc rolled, but Twister, cast
// through the Druid's own kit, waited for him to be himself as his own Twister did then. A proc is the item's, not his:
// it casts in a form at the item's level and never counts as one of his spells. Since HOR-3151 his own spells cast
// from a form too.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld, dummy, type Dummy } from './castWorld.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { isGearCast, rollProcs } from '../src/game/gearHooks.ts';
import type { SkillState, World } from '../src/game/types.ts';

const DT = 1 / 60;
/** Windhammer's and Shadow Killer's procs, on striking (uniqueitems.txt 1.14d: 33% level 22 Twister, 33% level 8 Frost Nova). */
const WINDHAMMER = { 'proc:hit:twister:22': 33 };
const SHADOW_KILLER = { 'proc:hit:frostNova:8': 33 };

/** Rings of monsters that never die round him, each hit logged with what dealt it (World.source). */
function horde(world: World) {
  const dealt = new Map<string, number>();
  for (const r of [40, 70, 110]) {
    for (let i = 0; i < 12; i++) {
      const e: Dummy = dummy(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r);
      let life = e.maxLife;
      Object.defineProperty(e, 'life', {
        get: () => life,
        set: (v: number) => {
          if (v < life) {
            const by = world.source ?? 'other';
            dealt.set(by, (dealt.get(by) ?? 0) + (life - v));
          }
          life = v;
        },
        configurable: true,
      });
      world.enemies.push(e);
    }
  }
  return dealt;
}

/**
 * Plays a Druid with `learned` and `gear` for 30 s in a horde: what each source dealt (his paws and claws as their form skill's)
 * and the gear's missiles flown. `proc` rolls the gear's procs every frame as if he struck, for a Druid with no blows.
 */
function play(learned: Learned, gear: Record<string, number>, o: { proc?: boolean } = {}) {
  const world = castWorld('druid', []);
  const dealt = horde(world);
  syncPassives(world.player, learned.passives);
  world.player.gearSkills = gear;
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor('druid')!.update!;
  const homes = world.enemies.map((e) => [e.x, e.y] as const);
  const missiles = new Set<unknown>();
  for (let t = 0; t < 30; t += DT) {
    world.enemies.forEach((e, i) => ([e.x, e.y] = homes[i]));
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update(world, DT);
    updateGearSkills(world, DT);
    for (const p of world.projectiles) if (isGearCast(p.source)) missiles.add(p);
    if (o.proc) rollProcs(world, 'hit');
    world.time += DT;
    runTimers(world);
  }
  return { dealt, gearMissiles: missiles.size };
}

const by = (dealt: Map<string, number>, source: string) => dealt.get(source) ?? 0;

describe('a gear proc casts in a wereform (HOR-2107)', () => {
  test("Windhammer's Twister flies and hurts from a Werebear's blows and a Werewolf's", () => {
    for (const form of ['wearbear', 'wearwolf'] as const) {
      const { dealt, gearMissiles } = play(build({ [form]: 8 }), WINDHAMMER);
      expect(by(dealt, form), `${form}'s blows`).toBeGreaterThan(0);
      expect(gearMissiles, `twisters from the ${form}`).toBeGreaterThan(10);
      expect(by(dealt, 'gear twister'), `twister damage from the ${form}`).toBeGreaterThan(0);
    }
  });

  test('as from a human Druid', () => {
    const { dealt, gearMissiles } = play(build({}), WINDHAMMER, { proc: true });
    expect(gearMissiles).toBeGreaterThan(10);
    expect(by(dealt, 'gear twister')).toBeGreaterThan(0);
  });

  test("another class's proc (Shadow Killer's Frost Nova) casts from a Werebear", () => {
    const { dealt } = play(build({ wearbear: 8 }), SHADOW_KILLER);
    expect(by(dealt, 'wearbear')).toBeGreaterThan(0);
    expect(by(dealt, 'gear frostNova')).toBeGreaterThan(0);
  });

  test('a proc never turns him back: his paws and claws land as often with Windhammer as without', () => {
    for (const form of ['wearbear', 'wearwolf'] as const) {
      const bare = play(build({ [form]: 8 }), {});
      const worn = play(build({ [form]: 8 }), WINDHAMMER);
      expect(by(worn.dealt, form), form).toBeGreaterThan(by(bare.dealt, form) * 0.9);
    }
  });

  test("a proc of a spell he holds is the item's: his own Twister fires beside it from the form (HOR-3151), and his paws as often", () => {
    const bare = play(build({ wearbear: 8, twister: 2 }), {});
    const worn = play(build({ wearbear: 8, twister: 2 }), WINDHAMMER);
    expect(by(worn.dealt, 'wearbear')).toBeGreaterThan(by(bare.dealt, 'wearbear') * 0.9);
    expect(by(bare.dealt, 'twister')).toBeGreaterThan(0);
    expect(by(worn.dealt, 'twister')).toBeGreaterThan(0);
    expect(by(worn.dealt, 'gear twister')).toBeGreaterThan(0);
  });
});
