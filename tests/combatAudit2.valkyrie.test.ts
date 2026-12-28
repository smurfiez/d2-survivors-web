// The 2026-10-19 combat audit's checks on the Amazon's Valkyrie (docs/audits/2026-10-19-combat.md), as
// tests/combatAudit2.test.ts pins the rest: a plain test for what main does, a `test.fails` for D2's rule. She's only
// summoned once her art is in (amazon.ts loadLooks), so her sheets load here as one blank frame each.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { valkyrieHit, valkyriesOut } from '../src/game/classes/amazon.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { drawFrom } from './random.ts';

vi.mock('pixi.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('pixi.js')>();
  // Her gold (amazon.ts gilded) is a filter, which wants a canvas.
  return { ...real, ColorMatrixFilter: class { matrix: number[] = []; } };
});
vi.mock('../src/game/classes/art.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/game/classes/art.ts')>();
  const sheet = { file: 'blank.png', directions: 1, framesPerDirection: 1, frameWidth: 1, frameHeight: 1, originX: 0, originY: 0 };
  return { ...real, classManifest: () => Promise.resolve({ amazon: { '1HT-NU': sheet, '1HT-RN': sheet, '1HT-A1': sheet, 'BOW-NU': sheet }, valkyrie: { DT: sheet } }) };
});
vi.mock('../src/game/sprites.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/game/sprites.ts')>();
  return { ...real, loadAnim: () => Promise.resolve({ frames: [[Texture.EMPTY]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5 }) };
});

afterEach(() => vi.restoreAllMocks());

/** Her first four thrusts at card level 8 on a monster of 1e7 life, the hero with `plus` from gear and `crushing` Crushing Blow. */
async function thrusts(plus: number, crushing: number) {
  const player = newPlayer('amazon', {} as HeroView);
  player.allSkills = plus;
  strikeStats(player).crushingBlow = crushing;
  const e = dummy(60, 0);
  const w = castWorld('amazon', [e], player);
  const learned = build({ valkyrie: 8 });
  // The first try starts her art loading; she comes once it's in.
  castFor(w, learned, 0.05);
  await new Promise((resolve) => setTimeout(resolve, 10));
  drawFrom(() => 0.5);
  castFor(w, learned, 4);
  vi.restoreAllMocks();
  return { hits: e.hits.slice(0, 4), shown: shownDamage(player, learned, { id: 'valkyrie', level: 8 })!.min, card: valkyrieHit({ player, synergy: 1 }, 8) };
}

describe("Gear's +skills on the Valkyrie (amazon.ts: valkyrieHit at f.valkyrieLevel, worked out in her ally timer)", () => {
  // HOR-1033: fixed. With +3 from gear she thrust for her card's 85, and the screen showed 112.
  test('D2: soft points raise her damage as hard points do: the shown thrust lands', async () => {
    const { hits, shown, card } = await thrusts(3, 0);
    expect(hits.length).toBe(4);
    expect(shown).toBeGreaterThan(card * 1.3);
    for (const hit of hits) expect(hit).toBeCloseTo(shown, 6);
  });
});

describe("The hero's on-hit gear on the Valkyrie's thrusts (strikes.ts strike: Crushing Blow, Life Stolen, Open Wounds, procs)", () => {
  // HOR-1035: fixed. With the hero's 100% Crushing Blow each thrust took a quarter of the monster's life left.
  test("D2: her blows are her own unit's (SUnitDmg.cpp's events run on the attacker, the Valkyrie), with none of her owner's item stats", async () => {
    const { hits, card } = await thrusts(0, 1);
    expect(hits.length).toBe(4);
    for (const hit of hits) expect(hit).toBeCloseTo(card, 6);
  });

  test("nor the hero's Life Stolen", async () => {
    const player = newPlayer('amazon', {} as HeroView);
    strikeStats(player).lifeLeech = 1;
    player.life = 1;
    const e = dummy(60, 0);
    // A zombie's monstats Drain: all of the hero's leech works on it.
    e.type = { ...e.type, drain: 100 };
    const w = castWorld('amazon', [e], player);
    castFor(w, build({ valkyrie: 8 }), 0.05);
    await new Promise((resolve) => setTimeout(resolve, 10));
    castFor(w, build({ valkyrie: 8 }), 4);
    expect(e.hits.length).toBeGreaterThan(0);
    expect(player.life).toBeLessThanOrEqual(1 + player.maxLife * 0.01);
  });

  /** Her first thrust at card level 8, Math.random at `roll`, the hero with `set` done to her strike stats and passives. */
  async function firstThrust(roll: number, set: (player: ReturnType<typeof newPlayer>) => void) {
    const player = newPlayer('amazon', {} as HeroView);
    set(player);
    const e = dummy(60, 0);
    const w = castWorld('amazon', [e], player);
    castFor(w, build({ valkyrie: 8 }), 0.05);
    await new Promise((resolve) => setTimeout(resolve, 10));
    drawFrom(Math.random).mockReturnValue(roll);
    castFor(w, build({ valkyrie: 8 }), 4);
    vi.restoreAllMocks();
    return { hit: e.hits[0], card: valkyrieHit({ player, synergy: 1 }, 8) };
  }

  test('her critical strike stays (Critical Strike\'s card: "her attacks (and the Valkyrie\'s)")', async () => {
    // Critical Strike at its 5 is 68% (amazon.ts CRIT_CHANCE): a roll under it doubles her thrust, one over it doesn't.
    const crits = await firstThrust(0.3, (p) => (p.passiveLevels = { criticalStrike: 5 }));
    expect(crits.hit).toBeCloseTo(crits.card * 2, 6);
    const misses = await firstThrust(0.9, (p) => (p.passiveLevels = { criticalStrike: 5 }));
    expect(misses.hit).toBeCloseTo(misses.card, 6);
  });

  // HOR-4161: fixed. Her thrusts rolled the hero's whole crit chance, gear's Deadly Strike and Attack Rating with it.
  test("D2: nor the hero's gear crits, Deadly Strike or Attack Rating", async () => {
    const { hit, card } = await firstThrust(0, (p) => Object.assign(strikeStats(p), { crit: 1, deadly: 1, undeadCrit: 1, demonCrit: 1 }));
    expect(hit).toBeCloseTo(card, 6);
  });
});

// HOR-5655: a player saw two of Shieldmaidens' three. Since HOR-5200 monsters hit them, and the cast brought them back
// only once none was left.
describe("Shieldmaidens' three Valkyries", () => {
  test('one that falls comes back on the next cast, the others staying', async () => {
    const player = newPlayer('amazon', {} as HeroView);
    player.skillMods = { valkyrie: 'shieldmaidens' };
    const w = castWorld('amazon', [], player);
    const before = new Set(w.layer.children);
    // The first try starts her art loading (when no test before has); they come once it's in.
    castFor(w, build({ valkyrie: 8 }), 0.05);
    await new Promise((resolve) => setTimeout(resolve, 10));
    castFor(w, build({ valkyrie: 8 }), 2.5);
    expect(valkyriesOut(w)).toBe(3);
    const maidens = w.layer.children.filter((c) => !before.has(c));
    expect(maidens.length).toBe(3);
    // Spent, she falls as companions.ts spawnAlly drops her: her sprite gone.
    maidens[0].destroy();
    castFor(w, build({ valkyrie: 8 }), 2.5);
    expect(valkyriesOut(w)).toBe(3);
    for (const stayed of maidens.slice(1)) expect(stayed.destroyed).toBe(false);
  });
});
