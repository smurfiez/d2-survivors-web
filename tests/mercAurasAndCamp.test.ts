// QoL suite Wave 1 (w1-hud-merc): camp FRW (#1), mercenary active auras (HOR-8232, #4) and the HUD revive countdown's
// reviveLeft boundaries.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CAMP_MIN_SPEED, CAMP_SPEED_MULT, campMoveSpeed } from '../src/game/camp.ts';
import { gameLevel } from '../src/game/gearHooks.ts';
import type { Item, Mod } from '../src/game/items.ts';
import { bringMerc, mercActiveAuras, mercStatus, updateMerc, type MercAuraInfo } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { castWorld } from './castWorld.ts';

const item = (base: string, type: Item['type'], mods: Mod[]): Item => ({ id: base, base, type, rarity: 'magic', name: base, level: 1, mods });

/** Insight's "Level 17 Meditation Aura When Equipped", on a polearm. */
const insight = item('Thresher', 'weapon', [{ stat: 'aura:meditation', value: 17 }]);
/** Infinity's "Level 12 Conviction Aura When Equipped", on a polearm. */
const infinity = item('Thresher', 'weapon', [{ stat: 'aura:conviction', value: 12 }]);

/** A level-90 hero and a world with no monsters, ready for bringMerc. */
function world(level = 90) {
  const hero = newPlayer('amazon', {} as HeroView);
  hero.level = level;
  return castWorld('amazon', [], hero);
}

describe('camp Faster Run/Walk (QoL #1)', () => {
  test('the constants and the multiplier', () => {
    expect(CAMP_SPEED_MULT).toBe(1.5);
    expect(CAMP_MIN_SPEED).toBe(240);
    expect(campMoveSpeed(200)).toBe(300);
    expect(campMoveSpeed(160)).toBe(240);
  });

  test('the floor keeps a slow hero moving in camp', () => {
    expect(campMoveSpeed(0)).toBe(240);
    expect(campMoveSpeed(100)).toBe(240);
    expect(campMoveSpeed(159.9)).toBe(240);
    expect(campMoveSpeed(240)).toBe(360);
  });
});

describe('mercenary active auras (HOR-8232)', () => {
  test('a Desert Mercenary bears his hired aura and his Insight and Infinity gear auras', () => {
    const withInsight = mercActiveAuras('desert', 90, ['jab', 'might'], { weapon: insight });
    expect(withInsight).toEqual<MercAuraInfo[]>([
      { id: 'might', name: 'Might', level: 5, d2Level: 18, source: 'hired' },
      { id: 'meditation', name: 'Meditation', level: gameLevel(17, 5), d2Level: 17, source: 'gear' },
    ]);

    const withInfinity = mercActiveAuras('desert', 90, ['jab', 'holyFreeze'], { weapon: infinity });
    expect(withInfinity).toContainEqual<MercAuraInfo>({
      id: 'conviction',
      name: 'Conviction',
      level: gameLevel(12, 5),
      d2Level: 12,
      source: 'gear',
    });
    expect(withInfinity[0]).toMatchObject<Partial<MercAuraInfo>>({ id: 'holyFreeze', name: 'Holy Freeze', source: 'hired' });
  });

  test('a non-Desert mercenary has only the auras his gear grants', () => {
    const auras = mercActiveAuras('rogue', 90, ['fireArrow', 'innerSight'], { weapon: infinity });
    expect(auras).toEqual<MercAuraInfo[]>([
      { id: 'conviction', name: 'Conviction', level: gameLevel(12, 5), d2Level: 12, source: 'gear' },
    ]);
  });

  test('an aura both the hire and his gear grant is listed once, by its higher level', () => {
    const mightArmour = item('Quilted Armor', 'body', [{ stat: 'aura:might', value: 24 }]);
    const auras = mercActiveAuras('desert', 90, ['jab', 'might'], { body: mightArmour });
    expect(auras).toEqual<MercAuraInfo[]>([
      { id: 'might', name: 'Might', level: gameLevel(24, 5), d2Level: 24, source: 'gear' },
    ]);
  });
});

describe('the portrait countdown’s reviveLeft (QoL #4)', () => {
  const fallen = (seconds: number) => {
    const w = world();
    const merc = bringMerc(w, { type: 'desert', name: 0, picks: ['jab', 'prayer'], onDeath: () => {} })!;
    merc.player.life = 0;
    updateMerc(w, 0);
    if (seconds > 0) updateMerc(w, seconds);
    return mercStatus(w)!;
  };

  test('whole seconds left from the fall (0s -> 30, 15.1s -> 15, 29.9s -> 1)', () => {
    expect(fallen(0)).toMatchObject({ dead: true, reviveLeft: 30 });
    expect(fallen(15.1)).toMatchObject({ dead: true, reviveLeft: 15 });
    expect(fallen(29.9)).toMatchObject({ dead: true, reviveLeft: 1 });
  });

  test('an alive mercenary has hpText and his aura lines, and no reviveLeft', () => {
    const w = world();
    const merc = bringMerc(w, { type: 'desert', name: 0, picks: ['jab', 'prayer'], worn: { weapon: insight }, onDeath: () => {} })!;
    const status = mercStatus(w)!;
    expect(status.dead).toBe(false);
    expect(status.reviveLeft).toBeUndefined();
    expect(status.hpText).toBe(`${Math.ceil(merc.player.life)} / ${Math.ceil(merc.player.maxLife)}`);
    expect(status.auraLines).toEqual(['Lv 18 Prayer', 'Lv 17 Meditation (Gear)']);
  });

  test('countdown updates leave the HUD bitmap canvas alone and invalidate its cache after fallback text', () => {
    const src = readFileSync('src/game/mercPortrait.ts', 'utf8');
    expect(src).toContain('this.countdown.dataset.countdownText = countdownText;');
    expect(src).toMatch(/if \(!this\.countdown\.querySelector\('canvas'\)\)/);
    expect(src).toContain("this.countdown.dataset.countdown = '';");
  });
});
