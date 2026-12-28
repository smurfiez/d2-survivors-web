// HOR-3409: a Terror tier's boss waits for every champion and unique her side can hurt (terrorWaves.ts elitesStanding,
// combat.ts canHurt). What it can hurt is read from what it dealt this run (damageEnemy notes each element, noteLowering
// each curse and aura), after what breaks an immunity here: a curse's and an aura's lowering, Lower Resist and gear's
// -% to Enemy Resistance, each at a fifth on an immune (HOR-2408). Played by class, through damageEnemy itself.
import { describe, expect, test } from 'vitest';
import { attackPower, canHurt, damageEnemy, dealAs, noteLowering } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Element, Enemy, Player, World } from '../src/game/types.ts';

/** A champion of D2's `resists` (110 an immune of Hell's), with life enough that no hit here kills it. */
function champion(resists: Partial<Record<Element, number>> = {}): Enemy {
  return {
    kind: 'fallen1',
    type: { id: 'fallen1', level: 80, immune: [], resists, name: 'Fallen', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank: 'champion',
    mods: [],
    x: 0,
    y: 0,
    radius: 10,
    life: 1e9,
    maxLife: 1e9,
    resist: 1,
    xp: 0,
    dead: false,
    hitFlash: 0,
    chilledFor: 0,
    sprite: { tint: 0 },
  } as unknown as Enemy;
}

/** A run of `cls` in Hell, nothing dealt yet. */
function hero(cls: ClassName, gear: (p: Player) => void = () => {}): World {
  const player = newPlayer(cls, {} as HeroView);
  gear(player);
  return { time: 0, difficulty: 'hell', element: null, source: null, player, enemies: [], kills: 0, events: [] } as unknown as World;
}

/** Her side's hit of `element` from `source` on a monster she can hurt (a plain one: what she deals isn't what it takes). */
function deal(world: World, element: Element, source: string) {
  world.source = source;
  dealAs(world, element, () => damageEnemy(world, champion(), 1));
  world.source = null;
}

const FIRE_IMMUNE = { fire: 110 };
const PHYSICAL_IMMUNE = { physical: 110 };

describe("what her side can hurt (combat.ts canHurt, HOR-3409)", () => {
  test('nothing dealt yet hurts nothing', () => {
    expect(canHurt(hero('sorceress'), champion())).toBe(false);
  });

  test("a fire Sorceress can't hurt a fire immune champion, and can hurt the rest", () => {
    const w = hero('sorceress');
    deal(w, 'fire', 'fireBall');
    // Dealt on an immune too: what she deals, not what it took.
    w.source = 'fireBall';
    dealAs(w, 'fire', () => damageEnemy(w, champion(FIRE_IMMUNE), 1));
    expect(canHurt(w, champion(FIRE_IMMUNE))).toBe(false);
    expect(canHurt(w, champion())).toBe(true);
    expect(canHurt(w, champion({ cold: 110, physical: 110 }))).toBe(true);
  });

  test("the same Sorceress hurts it under a Conviction, her mercenary's or her gear's: -100 at a fifth takes 110 to 90", () => {
    const w = hero('sorceress');
    deal(w, 'fire', 'fireBall');
    noteLowering(w, 'aura', { fire: 100, cold: 100, lightning: 100 });
    expect(canHurt(w, champion(FIRE_IMMUNE))).toBe(true);
    // A weaker one leaves a 150 immune at 130.
    expect(canHurt(w, champion({ fire: 150 }))).toBe(false);
  });

  test("and with gear's -% to Enemy Fire Resistance: -60 at a fifth takes 110 to 98, -20 only to 106", () => {
    const strong = hero('sorceress', (p) => (p.pierce = { fire: 60 }));
    deal(strong, 'fire', 'fireBall');
    expect(canHurt(strong, champion(FIRE_IMMUNE))).toBe(true);
    const weak = hero('sorceress', (p) => (p.pierce = { fire: 20 }));
    deal(weak, 'fire', 'fireBall');
    expect(canHurt(weak, champion(FIRE_IMMUNE))).toBe(false);
  });

  test("a Necromancer's Lower Resist breaks it for his poison at a fifth, and Amplify Damage a physical immune for his skeletons", () => {
    const w = hero('necromancer', (p) => (p.lowerResist = 62));
    deal(w, 'poison', 'poisonNova');
    // 110 less a fifth of 62: 98.
    expect(canHurt(w, champion({ poison: 110 }))).toBe(true);
    expect(canHurt(w, champion({ poison: 125 }))).toBe(false);
    // His skeletons' blows, physical: not a physical immune's, till Amplify Damage's -100 lands at a fifth.
    deal(w, 'physical', 'skeletons');
    expect(canHurt(w, champion({ poison: 125, ...PHYSICAL_IMMUNE }))).toBe(false);
    noteLowering(w, 'curse', { physical: 100 });
    expect(canHurt(w, champion({ poison: 125, ...PHYSICAL_IMMUNE }))).toBe(true);
  });

  test("a caster's physical immunes: a lightning Sorceress hurts them, and her summons' or mercenary's element counts as hers", () => {
    const w = hero('sorceress');
    deal(w, 'lightning', 'chainLightning');
    expect(canHurt(w, champion(PHYSICAL_IMMUNE))).toBe(true);
    expect(canHurt(w, champion({ lightning: 110 }))).toBe(false);
    // Her mercenary's cold (a Desert Mercenary's Holy Freeze) hurts the lightning immune.
    deal(w, 'cold', 'merc');
    expect(canHurt(w, champion({ lightning: 110 }))).toBe(true);
  });

  test("a Druid whose summons alone deal physical can't hurt a physical immune, and can once his fire does", () => {
    const w = hero('druid');
    deal(w, 'physical', 'wolves');
    expect(canHurt(w, champion(PHYSICAL_IMMUNE))).toBe(false);
    deal(w, 'fire', 'fissure');
    expect(canHurt(w, champion(PHYSICAL_IMMUNE))).toBe(true);
  });

  test("a Barbarian's blows hurt a physical immune with his weapon's added elements, and not without", () => {
    const plain = hero('barbarian');
    plain.source = 'attack';
    attackPower(plain, 'physical');
    plain.source = null;
    deal(plain, 'physical', 'attack');
    expect(canHurt(plain, champion(PHYSICAL_IMMUNE))).toBe(false);
    // A Lightsabre's lightning and magic ride every blow (Player.weaponElements).
    const geared = hero('barbarian', (p) => (p.weaponElements = { lightning: 0.2, magic: 0.1 }));
    geared.source = 'attack';
    attackPower(geared, 'physical');
    geared.source = null;
    deal(geared, 'physical', 'attack');
    expect(canHurt(geared, champion(PHYSICAL_IMMUNE))).toBe(true);
    expect(canHurt(geared, champion({ ...PHYSICAL_IMMUNE, lightning: 110, magic: 110 }))).toBe(false);
  });

  test("damage of no element (a monster fighting another) isn't noted as hers", () => {
    const w = hero('sorceress');
    damageEnemy(w, champion(), 1);
    expect(w.dealt?.elements ?? {}).toEqual({});
    expect(canHurt(w, champion())).toBe(false);
  });
});
