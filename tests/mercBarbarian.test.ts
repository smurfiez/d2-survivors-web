// The Barbarian mercenary (HOR-1685): hireling.txt's 1hs-Normal rows at his level, his six picks on their curves,
// his two looks, opening at Act V for 900 gold, and in the horde: stepping in, Frenzy's two swords, Taunt's pull.
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { HIRE_LEVEL, HIRE_PRICE, hire, hireable, reachAct, TEMPLATE, type HireSave } from '../src/game/hire.ts';
import { actAs, bringMerc, MERC_LIFE, mercPicks, mercPlayer, mercSkillKits, mercSkillLevel, mercStats, updateMerc } from '../src/game/merc.ts';
import { kindOf } from '../src/game/mercKinds.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import { updateAfflictions } from '../src/game/afflictions.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { castWorld, dummy } from './castWorld.ts';
import { holding, inHorde } from './hordeArena.ts';
import { seedRandom } from './random.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A hire with no gear to hand back (HOR-2347): one handed back here would be a mistake. */
const noGear = () => {
  throw new Error('gear handed back');
};

describe("hireling.txt's Barbarian (1hs-Normal, version 100)", () => {
  test("his life at 30, 60 and 90 is the design's, the most of the four", () => {
    expect([30, 60, 90].map((l) => mercStats('barbarian', l).life)).toEqual([324, 882, 1872]);
    expect(mercStats('barbarian', 30).damage).toEqual([17, 21]);
    expect(mercStats('barbarian', 60).resist).toBe(112);
  });
  test('he joins at 28, D2 has no Barbarian below it, and stops at 98', () => {
    expect(HIRE_LEVEL.barbarian).toBe(28);
    expect(mercStats('barbarian', 1).level).toBe(28);
    expect(mercStats('barbarian', 120).level).toBe(98);
  });
  test("Bash and Stun (his template) follow their LvlPerLvl, then this game's scale", () => {
    expect(TEMPLATE.barbarian).toEqual(['bash', 'stun']);
    const d2 = [30, 60, 90].map((l) => mercStats('barbarian', l).skills.map((s) => s.d2Level));
    expect(d2).toEqual([
      [4, 3],
      [14, 11],
      [21, 17],
    ]);
    expect([4, 14, 21].map((l) => mercSkillLevel('barbarian', 'bash', l))).toEqual([2, 6, 8]);
    expect([3, 11, 17].map((l) => mercSkillLevel('barbarian', 'stun', l))).toEqual([1, 4, 7]);
  });
  test("D2R's picks take the curve and Chance the design names: Frenzy Bash's, Battle Cry, Taunt and Iron Skin Stun's", () => {
    const at60 = mercStats('barbarian', 60);
    const picks = mercPicks('barbarian', ['taunt', 'frenzy'], at60);
    // In the order D2's AI rolls them: Bash's curve before Stun's.
    expect(picks.map((p) => p.id)).toEqual(['frenzy', 'taunt']);
    expect(picks.map((p) => [p.d2Level, p.chance])).toEqual(at60.skills.map((s) => [s.d2Level, s.chance]));
    // Frenzy is an evolution here, 1 of 1; Battle Cry and Taunt are of 8.
    expect(picks.map((p) => p.level)).toEqual([1, 4]);
    expect(mercPicks('barbarian', ['battleCry', 'bash'], at60).map((p) => p.id)).toEqual(['bash', 'battleCry']);
  });
  test('his body: life at LIFE_SCALE, a sword on Strength, the guard’s sounds; Iron Skin raises his defense', () => {
    const p = mercPlayer('barbarian', 60);
    expect(p.maxLife).toBe(882 * 2 * MERC_LIFE.normal);
    expect(p.weaponBonus).toEqual({ str: 1, dex: 0 });
    expect(p.strDamage).toBeCloseTo(mercStats('barbarian', 60).strength / 100);
    expect(p.mastery.physical).toBeCloseTo(1 + mercStats('barbarian', 60).strength / 100);
    expect(p.hireling).toBe('act2hire');
    const skin = mercPlayer('barbarian', 60, ['ironSkin', 'bash']);
    expect(skin.damageReduced!).toBeGreaterThan(p.damageReduced!);
    // A passive, never rolled as an attack.
    expect(mercPicks('barbarian', ['ironSkin', 'bash'], mercStats('barbarian', 60)).map((p) => p.id)).toEqual(['bash']);
  });
  test('two looks: act5hire2 with one sword, act5hire1 with two once Frenzy is a pick', () => {
    const kind = kindOf('barbarian')!;
    expect(kind.look?.(['bash', 'stun'])).toBe(0);
    expect(kind.look?.(['frenzy', 'battleCry'])).toBe(1);
    expect(mercSkillKits('barbarian').map(([, id]) => id).sort()).toEqual(['bash', 'battleCry', 'frenzy', 'stun', 'taunt']);
  });
});

describe('hired at Kashya once Act V is reached', () => {
  test('he opens with Act V, for 900 gold', () => {
    const save: HireSave = { gold: 1000 };
    expect(hireable(save, 'barbarian')).toBe(false);
    reachAct(save, 3);
    expect(hireable(save, 'barbarian')).toBe(false);
    reachAct(save, 4);
    expect(hireable(save, 'barbarian')).toBe(true);
    expect(HIRE_PRICE.barbarian).toBe(900);
    expect(hire(save, 'sorceress', 'barbarian', 5, noGear)).toBe(true);
    expect(save.gold).toBe(100);
    expect(save.mercs?.sorceress?.hired.barbarian?.picks).toEqual(['bash', 'stun']);
  });
});

const DT = 1 / 60;

/** Plays `seconds` of him and the monsters, the hero standing. */
function play(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    updateMerc(world, DT);
    updateAfflictions(world, DT);
    updateEnemies(world, DT);
    runTimers(world);
    world.time += DT;
  }
}

describe('in a run', () => {
  test('he steps in to strike a monster beyond his reach, and his swings land', () => {
    seedRandom(3);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    // On her, within his guard (HOR-2609), but out of his swing from his place behind her.
    const e = dummy(0, 70);
    const world = castWorld('sorceress', [e], hero);
    const barbarian = bringMerc(world, { type: 'barbarian', name: 0, onDeath: () => {} })!;
    play(world, 2);
    expect(Math.hypot(barbarian.player.x - e.x, barbarian.player.y - e.y)).toBeLessThan(e.radius + barbarian.player.radius + 50);
    expect(e.hits.length).toBeGreaterThan(0);
    expect(world.merc?.standing).toBe(true);
  });

  test('Frenzy swings both swords: two blows a swing, and his stacks quicken him', () => {
    seedRandom(1);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 80;
    const e = dummy(30, 0);
    const world = castWorld('sorceress', [e], hero);
    const barbarian = bringMerc(world, { type: 'barbarian', name: 0, picks: ['frenzy', 'taunt'], onDeath: () => {} })!;
    const kind = kindOf('barbarian')!;
    const time = (kind.attackTime as (m: typeof barbarian) => number)(barbarian);
    actAs(world, barbarian.player, () => kind.skills.frenzy!.cast(world, barbarian, 1, 14, e));
    expect(e.hits.length).toBe(1);
    // The left sword's blow follows as his swing comes round.
    for (let t = 0; t < 0.5; t += DT) {
      runTimers(world);
      world.time += DT;
    }
    expect(e.hits.length).toBe(2);
    expect((kind.attackTime as (m: typeof barbarian) => number)(barbarian)).toBeLessThan(time);
  });

  test('Taunt turns a monster onto him though the hero is nearer', () => {
    const walker = (x: number): Enemy => Object.assign(dummy(x, 0), { speed: 120, type: { ...dummy(0, 0).type, behaviour: 'melee' } });
    const run = (taunted: boolean) => {
      seedRandom(2);
      const hero = newPlayer('sorceress', {} as HeroView);
      hero.level = 40;
      const e = walker(60);
      const world = castWorld('sorceress', [e], hero);
      const barbarian = bringMerc(world, { type: 'barbarian', name: 0, picks: ['bash', 'stun'], onDeath: () => {} })!;
      updateMerc(world, DT);
      // He stands off to her left, a monster just to her right.
      barbarian.player.x = -200;
      barbarian.player.y = 0;
      if (taunted) actAs(world, barbarian.player, () => SKILLS.taunt.cast(world, 4));
      expect(e.tauntedBy).toBe(taunted ? barbarian.player : undefined);
      for (let t = 0; t < 1.5; t += DT) {
        // He holds his ground for the test.
        barbarian.player.x = -200;
        barbarian.player.y = 0;
        updateEnemies(world, DT);
        runTimers(world);
        world.time += DT;
      }
      return Math.hypot(e.x - barbarian.player.x, e.y - barbarian.player.y);
    };
    expect(run(true)).toBeLessThan(80);
    expect(run(false)).toBeGreaterThan(180);
  });

  test('in the horde he kills on his own, as an ally', () => {
    seedRandom(5);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    const alone = inHorde('sorceress', holding({}), { player: hero, horde: { count: 20, life: 400 }, seconds: 10, merc: { type: 'barbarian', picks: ['frenzy', 'battleCry'] } });
    expect(alone.kills).toBeGreaterThan(0.5);
  });
});
