// Terror's released caps (HOR-5902, src/game/terrorCaps.ts): each of D2's defensive caps lets through half of what D2's
// does in a Terror tier run, and a point of Vitality gives twice its life, the same at every tier; Normal to Hell keep
// D2's.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import { heroResistance, physicalTaken, resistCap, takeHit } from '../src/game/combat.ts';
import { energyShieldShare } from '../src/game/classes/sorceress.ts';
import { keepTerrorVitality, lifePerVitality } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { TERROR_CAPS, terrorCaps } from '../src/game/terrorCaps.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { heroNumbers, heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

const tier = (n: number) => ({ terror: { tier: n } }) as unknown as Pick<World, 'terror'>;

afterEach(() => vi.restoreAllMocks());

describe("Terror's caps (HOR-5902)", () => {
  test('a Terror tier run plays them, at every tier alike; no run outside one', () => {
    expect(terrorCaps(tier(1))).toBe(true);
    expect(terrorCaps(tier(9999))).toBe(true);
    expect(terrorCaps({ terror: undefined } as Pick<World, 'terror'>)).toBe(false);
    expect(terrorCaps(null)).toBe(false);
  });

  test("Damage Reduced: D2's 50% at most outside Terror, 75% in it", () => {
    expect(physicalTaken({ damageReduced: 108 })).toBe(0.5);
    expect(physicalTaken({ damageReduced: 108 }, 0, true)).toBe(0.25);
    // Under the old cap nothing moves: only what she holds past it counts.
    expect(physicalTaken({ damageReduced: 20 }, 0, true)).toBe(physicalTaken({ damageReduced: 20 }));
  });

  test('max resistance: 75% (95% hard) outside Terror, 87.5% (97.5% hard) in it', () => {
    const p = { resist: { lightning: 276, fire: 40 } };
    expect(heroResistance(p, 'lightning', -100)).toBe(75);
    expect(heroResistance(p, 'lightning', -100, true)).toBe(TERROR_CAPS.maxResist);
    expect(heroResistance(p, 'fire', -100, true)).toBe(-60);
    const raised = { resist: { cold: 200 }, maxResist: { cold: 20 } };
    expect(resistCap(raised, 'cold')).toBe(95);
    expect(resistCap(raised, 'cold', true)).toBe(TERROR_CAPS.hardMaxResist);
  });

  test("a hit in a Terror tier takes Terror's caps, one outside takes D2's", () => {
    const hit = (terror: boolean) => {
      const w = castWorld('paladin');
      if (terror) w.terror = { tier: 150 } as World['terror'];
      w.player.damageReduced = 100;
      w.player.resist = { lightning: 300 };
      w.player.maxLife = w.player.life = 100_000;
      takeHit(w, 10_000, true);
      takeHit(w, 10_000, false, 'lightning');
      return 100_000 - w.player.life;
    };
    // 50% of the blow and 25% of the bolt (75% resist), then 25% and 12.5% (87.5%).
    expect(hit(false)).toBeCloseTo(5_000 + 2_500, 6);
    expect(hit(true)).toBeCloseTo(2_500 + 1_250, 6);
  });

  test("Energy Shield's top: D2's 95% of a hit, 97.5% in Terror; under it the same", () => {
    expect(energyShieldShare(20)).toBeCloseTo(0.95, 10);
    expect(energyShieldShare(20, true)).toBeCloseTo(0.975, 10);
    expect(energyShieldShare(5, true)).toBe(energyShieldShare(5));
  });

  test('Vitality: twice its life in Terror, lent, and gone as she leaves it', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const before = p.maxLife;
    keepTerrorVitality(p, 400, true);
    expect(p.maxLife - before).toBe(400 * lifePerVitality('barbarian') * (TERROR_CAPS.vitality - 1));
    // Read again with the same points, nothing more.
    keepTerrorVitality(p, 400, true);
    expect(p.maxLife - before).toBe(400 * lifePerVitality('barbarian'));
    keepTerrorVitality(p, 400, false);
    expect(p.maxLife).toBe(before);
  });

  test("Dodge at its curve's top: D2's 65%, Terror's 82.5%", () => {
    const slipped = (terror: boolean) => {
      const w = castWorld('amazon');
      if (terror) w.terror = { tier: 50 } as World['terror'];
      syncPassives(w.player, { dodge: 20 });
      drawFrom(Math.random).mockReturnValue(0.8);
      return w.player.avoidHit!(w, 100);
    };
    expect(slipped(false)).toBe(false);
    expect(slipped(true)).toBe(true);
  });

  test("the character screen shows a Terror tier's caps", () => {
    const p = newPlayer('assassin', {} as HeroView);
    p.damageReduced = 108;
    p.resist = { fire: 200 };
    const sheet = { attributes: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, start: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, gear: [], gold: 0, resistPenalty: () => -100 };
    const row = (terror: boolean, label: string) => heroStats(p, { ...sheet, terror }).find((s) => s.label === label)!;
    expect(row(false, 'Damage Reduced').value).toBe('50%');
    expect(row(true, 'Damage Reduced').value).toBe('75%');
    expect(row(false, 'Fire Resistance').value).toBe('75%');
    expect(row(true, 'Fire Resistance').value).toBe('88%');
  });

  test("past the cap, the screen says what she holds in all, in the camp and in a tier (HOR-9016)", () => {
    const p = newPlayer('assassin', {} as HeroView);
    p.damageReduced = 70;
    const sheet = { attributes: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, start: { strength: 20, dexterity: 20, vitality: 20, energy: 25 }, gear: [], gold: 0, resistPenalty: () => 0 };
    const camp = heroNumbers(p, { skills: [], passives: {} }, sheet);
    const tier = heroNumbers(p, { skills: [], passives: {} }, { ...sheet, terror: true });
    const row = (n: typeof camp) => n.stats.find((s) => s.label === 'Damage Reduced')!;
    const page = (n: typeof camp) => n.pages!.flatMap((pg) => pg.lines).find((l) => 'label' in l && l.label === 'Damage Reduced') as { value: string };
    // The camp: D2's 50%, its hover the 70% she holds and Terror's 75%.
    expect(row(camp).value).toBe('50%');
    expect(row(camp).hint).toContain('70% before the cap: 20% over it');
    expect(row(camp).hint!.some((h) => h.includes('75% in Terror'))).toBe(true);
    expect(page(camp).value).toBe('50% / max 50% / 70% in all');
    // A tier: all 70 count.
    expect(row(tier).value).toBe('70%');
    expect(row(tier).hint!.some((h) => h.includes('before the cap'))).toBe(false);
    expect(page(tier).value).toBe('70% / max 75%');
  });
});
