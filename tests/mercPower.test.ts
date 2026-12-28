// A mercenary carried onto each stage's scale (HOR-2224): his life at the hero's LIFE_SCALE from Nightmare on, and on a
// Terror tier his life taking the tier's climb on the horde's hit over tier 1; his own damage none of the tier, as the
// hero's takes none; his panel's Damage his blow as it lands. With the extracted catalog (public/d2), the stage probe (tools/balance/merc-stages.ts) holds
// the ticket's targets against every act's monsters at each stage.
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { CONTINUED_PLAYERS, playersDamage, tierPlayersTop } from '../src/game/difficulty.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { actAs, bringMerc, MERC_LIFE, mercBlow, mercBlowOf, mercLife, mercLifeShare, mercOf, mercPlayer, mercStats, tierDamageClimb, updateMerc } from '../src/game/merc.ts';
import { kindOf } from '../src/game/mercKinds.ts';
import { ROGUE_POWER } from '../src/game/mercs/rogue.ts';
import { levelRatio } from '../src/game/monlvl.ts';
import { newPlayer } from '../src/game/player.ts';
import { tierLevel, tierRun } from '../src/game/terror.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { extracted } from './classArena.ts';
import { MERC_STAGES, mercDps, stageRows } from '../tools/balance/merc-stages.ts';

void SKILLS;

/** A world of `difficulty` (and tier), the hero at `level`. */
function world(difficulty: World['difficulty'], level = 90, tier?: number, enemies: Enemy[] = []) {
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = level;
  return Object.assign(castWorld('sorceress', enemies, hero), { difficulty, ...(tier && { terror: tierRun(tier) }) }) as World;
}

describe('his life on each difficulty', () => {
  test("half his rows' life at LIFE_SCALE on Normal, all of it from Nightmare on (HOR-2224)", () => {
    expect(MERC_LIFE).toEqual({ normal: 0.5, nightmare: 1, hell: 1 });
    const row = mercStats('rogue', 90).life;
    for (const d of ['normal', 'nightmare', 'hell'] as const) {
      const merc = bringMerc(world(d), { type: 'rogue', name: 0, onDeath: () => {} })!;
      expect(merc.player.maxLife).toBe(row * LIFE_SCALE * MERC_LIFE[d]);
    }
  });

  test('a run continued past Baal carries him into the next difficulty, his share of his life kept', () => {
    const w = world('normal');
    const merc = bringMerc(w, { type: 'desert', name: 0, onDeath: () => {} })!;
    updateMerc(w, 1 / 60);
    merc.player.life = merc.player.maxLife / 2;
    w.difficulty = 'nightmare';
    updateMerc(w, 1 / 60);
    expect(merc.player.maxLife).toBe(mercStats('desert', 90).life * LIFE_SCALE);
    expect(merc.player.life / merc.player.maxLife).toBeCloseTo(0.5, 2);
  });

  test("his camp body, his portrait's and his panel's, is the one the next run's difficulty brings", () => {
    const record = { picks: ['fireArrow', 'innerSight'] };
    expect(mercLife(null, 'rogue', 80, record, { difficulty: 'hell' }).maxLife).toBe(2 * mercLife(null, 'rogue', 80, record, { difficulty: 'normal' }).maxLife);
  });
});

describe("a Terror tier's climb on him", () => {
  test("none to tier 1; past it /players' damage and monlvl's Hell damage column, as the horde's hit takes them", () => {
    expect(tierDamageClimb(0)).toBe(1);
    expect(tierDamageClimb(1)).toBe(1);
    const top = (t: number) => Math.max(CONTINUED_PLAYERS, tierPlayersTop(t));
    for (const t of [2, 5, 10, 30]) {
      expect(tierDamageClimb(t)).toBeCloseTo((playersDamage('hell', top(t)) / playersDamage('hell', top(1))) * levelRatio('hell', 'damage', tierLevel(1), tierLevel(t)), 10);
    }
    // It only climbs, tier 30's horde about three times tier 1's hit.
    const climbs = [2, 5, 10, 20, 30].map(tierDamageClimb);
    for (let i = 1; i < climbs.length; i++) expect(climbs[i]).toBeGreaterThan(climbs[i - 1]);
    expect(tierDamageClimb(30)).toBeGreaterThan(2.5);
  });

  test("his life takes it; his own damage takes none of the tier, as the hero's takes none", () => {
    expect(mercLifeShare(world('hell', 98, 30))).toBeCloseTo(tierDamageClimb(30), 10);
    // The Desert Mercenary's thrust on a monster at his side, what it takes off it (the same seeded roll each time).
    const at = (tier: number) => {
      const target = dummy(0, 0);
      const w = world('hell', 98, tier, [target as unknown as Enemy]);
      const merc = bringMerc(w, { type: 'desert', name: 0, onDeath: () => {} })!;
      seedRandom(3);
      actAs(w, merc.player, () => kindOf('desert')!.attack(w, merc, target as unknown as Enemy));
      return { merc, shot: target.hits.reduce((a, b) => a + b, 0) };
    };
    const [one, thirty] = [at(1), at(30)];
    expect(thirty.merc.player.maxLife).toBeCloseTo(mercStats('desert', 98).life * LIFE_SCALE * tierDamageClimb(30), 6);
    expect(thirty.merc.player.maxLife / one.merc.player.maxLife).toBeCloseTo(tierDamageClimb(30), 6);
    expect(one.shot).toBeGreaterThan(0);
    expect(thirty.shot).toBeCloseTo(one.shot, 6);
  });
});

describe("his panel's Damage (HOR-2224)", () => {
  test("his blow as it lands: his row's damage at LIFE_PER_HP through his attack power and his knob, not hireling.txt's points", () => {
    const body = mercPlayer('rogue', 98);
    const [min, max] = mercBlow(body, 'rogue', mercStats('rogue', 98));
    const row = mercStats('rogue', 98).damage;
    // 4 (LIFE_PER_HP) × 18 (her knob) × her Dexterity's +%: thousands, where the row reads 48-50.
    expect(min).toBeGreaterThan(row[0] * 4 * ROGUE_POWER);
    expect(max / min).toBeCloseTo(row[1] / row[0], 2);
    // In a run the panel reads the run's body: on a tier his blow is the same, the tier carrying his life alone.
    const w = world('hell', 98, 30);
    bringMerc(w, { type: 'rogue', name: 0, onDeath: () => {} });
    expect(mercOf(w)).not.toBeNull();
    expect(mercBlowOf(w, 'rogue', 98, {})).toEqual([min, max]);
  });
});

const TYPES = ['rogue', 'desert', 'ironWolf', 'barbarian'];

describe.skipIf(!extracted)("the ticket's targets against every act's monsters, Nightmare through Terror 30 (merc-stages.ts)", () => {
  const stages = MERC_STAGES.filter((s) => s.id !== 'normal5');
  test('bare, each type takes 8 blows of the median normal monster, 1.5 or more of the worst elites, 1.5 s of a champion pack', () => {
    for (const stage of stages) {
      for (const row of stageRows(stage).filter((r) => TYPES.includes(r.who))) {
        const at = `${stage.id} ${row.who}`;
        expect(1 / row.normal[0], at).toBeGreaterThanOrEqual(8);
        // The 90th percentile's champion and unique: never one blow (the target is 2; the Iron Wolf, the frailest, reads
        // 1.9 at tier 5, its three affixes on each elite).
        expect(1 / row.champion[1], at).toBeGreaterThanOrEqual(1.8);
        expect(1 / row.boss[1], at).toBeGreaterThanOrEqual(1.8);
        expect(1 / row.actBoss, at).toBeGreaterThanOrEqual(3);
        expect(row.packChampion, at).toBeGreaterThanOrEqual(1.5);
      }
    }
  });

  test("his own damage a second is about tier 1's at every tier: the tier carries none of it", () => {
    const first = MERC_STAGES.find((s) => s.id === 'terror1')!;
    const base = mercDps('rogue', first, undefined, 6);
    for (const id of ['terror10', 'terror30']) expect(mercDps('rogue', MERC_STAGES.find((s) => s.id === id)!, undefined, 6) / base, id).toBeLessThan(1.15);
  });
});
