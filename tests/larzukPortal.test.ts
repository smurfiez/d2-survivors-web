// HOR-3375: Larzuk by Baal's portal, as every other act's smith stands by hers, so a full inventory can be sold or
// swapped before his screen: by a Terror tier boss's too (the tier's act's smith), and the Cow tier's King's (Charsi).
// With all ten Worldstone Shards Tyrael stands there as well (HOR-3194): he keeps his side, toward the hero, and Larzuk
// takes the portal's other, a smith's strides from him, both whole on the screen, 4:3 or wide.
import { readFileSync } from 'node:fs';
import { Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';

vi.mock('../src/game/audio.ts', () => ({ play: () => {}, loadSounds: () => {} }));
vi.mock('../src/game/worldText.ts', () => ({ worldLabel: () => new Sprite(Texture.EMPTY) }));

const { BESIDE_APART, floorDistance, inSight, portalSpot, SMITH_STRIDES, smithSpotBeside, STRIDE } = await import('../src/game/actPortal.ts');
const { onSmith, SMITH_REACH, smithFor, SMITHS } = await import('../src/game/smith.ts');
const { onTyrael, TYRAEL_ROOM, tyraelSpot } = await import('../src/game/tyrael.ts');

const game = readFileSync('src/game/Game.ts', 'utf8');

describe('Larzuk by the last boss’s portal', () => {
  test("Act V's smith is Larzuk, by Baal's portal as each act's smith by hers", () => {
    expect(smithFor(4)).toBe('larzuk');
    expect(SMITHS[smithFor(4)!].name).toBe('Larzuk');
    // None on the Secret Cow Level's way back to its act.
    expect(smithFor(0, true)).toBeNull();
  });

  test("Game puts him there after Baal, a tier's boss and the Cow tier's King, and both cast their shadows", () => {
    expect(game).toMatch(/return smithFor\(world\.act, world\.farm && !lastBoss\(world\)\);/);
    expect(game).toMatch(/tyrael \? smithSpotBeside\(clearing\.portal, tyrael, loot, sight\) : smithSpot\(/);
    expect(game).toMatch(/\[clearing\.smith\?\.sprite, clearing\.tyrael\?\.sprite\]/);
  });
});

describe('Larzuk and Tyrael side by side (smithSpotBeside, tyraelSpot)', () => {
  // A desktop's 4:3, wide and wider screens (Game.layout: the nearest edge 300 off).
  const views = [
    { halfW: 400, halfH: 300 },
    { halfW: 640, halfH: 300 },
    { halfW: 650, halfH: 300 },
  ];
  // Baal's drops round where he fell (combat.ts): the chest, the gold and the items.
  const drops = (at: { x: number; y: number }) => [
    { x: at.x, y: at.y + 12 },
    { x: at.x + 16, y: at.y },
    { x: at.x - 16, y: at.y },
    { x: at.x - 28, y: at.y + 12 },
  ];
  const cases = views.flatMap((size) =>
    [-240, -120, 0, 120, 240].flatMap((fx) =>
      [-200, -80, 0, 80, 200].map((fy) => {
        const view = { x: 0, y: 0, ...size };
        const fell = { x: fx, y: fy };
        const loot = drops(fell);
        const portal = portalSpot(fell, loot, view);
        const tyrael = tyraelSpot(portal, view);
        const larzuk = smithSpotBeside(portal, tyrael, loot, view);
        return { view, loot, portal, tyrael, larzuk };
      }),
    ),
  );

  test("a smith's strides from the portal, well apart from Tyrael, never on either, in sight", () => {
    for (const { view, portal, tyrael, larzuk } of cases) {
      expect(floorDistance(larzuk.x - tyrael.x, larzuk.y - tyrael.y)).toBeGreaterThanOrEqual(BESIDE_APART.least * SMITH_STRIDES * STRIDE);
      expect(floorDistance(larzuk.x - portal.x, larzuk.y - portal.y) / STRIDE).toBeCloseTo(SMITH_STRIDES, 5);
      expect(inSight(larzuk, view)).toBe(true);
      // Their bodies apart: a click on one never lands on the other.
      for (let dx = -30; dx <= 30; dx += 5) for (let dy = -112; dy <= 10; dy += 6) expect(onSmith(tyrael.x + dx - larzuk.x, tyrael.y + dy - larzuk.y)).toBe(false);
      expect(onTyrael(larzuk.x - tyrael.x, larzuk.y - tyrael.y)).toBe(false);
    }
  });

  test("Tyrael keeps his place toward the hero, whole on the screen; Larzuk the portal's other side where it fits", () => {
    let across = 0;
    for (const { view, portal, tyrael, larzuk } of cases) {
      expect(tyrael.x).toBeGreaterThanOrEqual(view.x - view.halfW + TYRAEL_ROOM.side);
      expect(tyrael.x).toBeLessThanOrEqual(view.x + view.halfW - TYRAEL_ROOM.side);
      expect(tyrael.y).toBeGreaterThanOrEqual(view.y - view.halfH + TYRAEL_ROOM.above);
      if (Math.sign(larzuk.x - portal.x) !== Math.sign(tyrael.x - portal.x)) across++;
    }
    // Most falls leave room across the portal from him; the rest turn Larzuk up or down the screen instead.
    expect(across / cases.length).toBeGreaterThan(0.5);
    // And nearly all keep the full gap and stay clear of Baal's drops; only a screen's corner gives either up.
    const loose = cases.filter(({ tyrael, larzuk }) => floorDistance(larzuk.x - tyrael.x, larzuk.y - tyrael.y) < BESIDE_APART.wanted * SMITH_STRIDES * STRIDE);
    expect(loose.length / cases.length).toBeLessThan(0.05);
  });

  test("walking up to Tyrael doesn't walk her up to Larzuk, nor walking into the portal", () => {
    for (const { view, portal, tyrael, larzuk } of cases) {
      expect(floorDistance(larzuk.x - tyrael.x, larzuk.y - tyrael.y)).toBeGreaterThan(2 * SMITH_REACH);
      for (let t = 0; t <= 1; t += 0.05) {
        const x = view.x + (portal.x - view.x) * t;
        const y = view.y + (portal.y - view.y) * t;
        expect(floorDistance(larzuk.x - x, larzuk.y - y)).toBeGreaterThan(SMITH_REACH);
      }
    }
  });
});
