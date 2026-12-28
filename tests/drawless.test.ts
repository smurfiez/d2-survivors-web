// A page that's never drawn (HOR-8012, src/game/drawless.ts): a replay's leaves out what only the drawing needs, Pixi's
// bookkeeping for a render that never comes and the cosmetics, and what plays is the same with the cut or without.
import { Container, Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { castFor, castWorld, build, dummy } from './castWorld.ts';
import { plainFields, sumStates } from '../src/game/checksum.ts';
import { COSMETIC_SHEETS, cosmeticCount, spawnCosmetic, updateCosmetics } from '../src/game/cosmetics.ts';
import { bgrOf, drawAgain, isDrawless, stopDrawing } from '../src/game/drawless.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import type { World } from '../src/game/types.ts';

afterEach(() => drawAgain());

/** What a render group holds for its next render: every container listed as moved or changed. */
function queued(root: Container) {
  const group = root.renderGroup as unknown as { childrenToUpdate: Record<string, { index: number }>; childrenRenderablesToUpdate: { index: number } };
  return Object.values(group.childrenToUpdate).reduce((n, q) => n + q.index, 0) + group.childrenRenderablesToUpdate.index;
}

/** A layer of sprites moved, tinted, retextured and some destroyed, as a replay's ticks do, never rendered. */
function churn(root: Container) {
  const sprites = Array.from({ length: 50 }, () => root.addChild(new Sprite(Texture.WHITE)));
  for (let t = 0; t < 10; t++) {
    for (const [i, s] of sprites.entries()) {
      s.position.set(i + t, t);
      s.tint = t % 2 ? 0xff6060 : 0xffffff;
      s.texture = t % 2 ? Texture.EMPTY : Texture.WHITE;
    }
  }
  for (const s of sprites.slice(0, 25)) s.destroy();
  return sprites;
}

describe("Pixi's bookkeeping on a page never drawn", () => {
  test("a render group's queue keeps every container a page showed until a render; never drawn, it keeps none", () => {
    const drawn = new Container({ isRenderGroup: true });
    churn(drawn);
    expect(queued(drawn)).toBeGreaterThanOrEqual(50);
    stopDrawing();
    expect(isDrawless()).toBe(true);
    const never = new Container({ isRenderGroup: true });
    const sprites = churn(never);
    expect(queued(never)).toBe(0);
    // What's set is kept, for what plays to read: where it stands, its texture, its tint, its end.
    expect(sprites[30].x).toBe(39);
    expect(sprites[30].y).toBe(9);
    expect(sprites[30].texture).toBe(Texture.EMPTY);
    expect(sprites[30].tint).toBe(0xff6060);
    expect(sprites[0].destroyed).toBe(true);
    expect(never.children).toEqual(sprites.slice(25));
  });

  test('a plain tint is kept as Pixi keeps it; any other goes to Pixi', () => {
    const values = [0, 0xffffff, 0xff6060, 0x6060ff, 0x123456, 0x00ff00, 0xabcdef, 0x010203];
    const pixi = values.map((v) => {
      const c = new Container();
      c.tint = v;
      return [(c as unknown as { localColor: number }).localColor, c.tint];
    });
    stopDrawing();
    const cut = values.map((v) => {
      const c = new Container();
      c.tint = v;
      return [(c as unknown as { localColor: number }).localColor, c.tint];
    });
    expect(cut).toEqual(pixi);
    expect(values.map(bgrOf)).toEqual(pixi.map(([bgr]) => bgr));
    const named = new Container();
    named.tint = 'red';
    expect(named.tint).toBe(0xff0000);
  });

  test('removeChild takes the child out as Pixi does, its events and all', () => {
    stopDrawing();
    const layer = new Container({ isRenderGroup: true });
    const kids = Array.from({ length: 6 }, () => layer.addChild(new Container()));
    const heard: string[] = [];
    layer.on('childRemoved', (_c, _p, index) => heard.push(`childRemoved ${index}`));
    kids[2].on('removed', () => heard.push('removed'));
    expect(layer.removeChild(kids[2])).toBe(kids[2]);
    expect(kids[2].parent).toBeNull();
    expect(layer.children).toEqual([kids[0], kids[1], kids[3], kids[4], kids[5]]);
    expect(heard).toEqual(['childRemoved 2', 'removed']);
    // Not its child: nothing happens. Several at once: each.
    expect(layer.removeChild(kids[2])).toBe(kids[2]);
    layer.removeChild(kids[0], kids[5]);
    expect(layer.children).toEqual([kids[1], kids[3], kids[4]]);
    kids[3].destroy();
    expect(layer.children).toEqual([kids[1], kids[4]]);
  });

  test('drawAgain puts back what Pixi had', () => {
    stopDrawing();
    drawAgain();
    expect(isDrawless()).toBe(false);
    const drawn = new Container({ isRenderGroup: true });
    churn(drawn);
    expect(queued(drawn)).toBeGreaterThanOrEqual(50);
  });
});

/** A D2 overlay of 8 frames at 25 a second, as the extract would give. */
const sheet = () =>
  ({ frames: [Array.from({ length: 8 }, () => new Texture({ source: Texture.EMPTY.source }))], directions: 1, framesPerDirection: 8, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: null, explosion: null, overlay: null, light: null }) as unknown as MissileAnim;

/** The state the checksum reads of every system, and each monster's life, place and end, as one line. */
function systems(world: World) {
  const out: string[] = [];
  plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, sumStates(world), 4);
  for (const e of world.enemies) out.push(`${e.life} ${e.x} ${e.y} ${e.dead}`);
  return out.join(',');
}

/** A Sorceress's fire and cold on a pack, the cosmetics' sheets in, for `seconds`: the systems' state every frame. */
function fought(drawless: boolean) {
  if (drawless) stopDrawing();
  useSimRandom(new SimRandom(5));
  const pack = [dummy(0, 120), dummy(40, 140), dummy(-40, 150), dummy(20, 100)];
  for (const [i, e] of pack.entries()) Object.assign(e, { life: 30000 + i * 8000, maxLife: 30000 + i * 8000, summoned: true, type: { ...e.type, bleed: 1 } });
  const world = castWorld('sorceress', pack);
  for (const name of COSMETIC_SHEETS) world.art.missiles[name] = sheet();
  const frames: string[] = [];
  let shown = 0;
  castFor(world, build({ fireBolt: 20, iceBolt: 20, fireBall: 20 }), 4, (w) => {
    frames.push(systems(w));
    updateCosmetics(w, 1 / 30);
    shown = Math.max(shown, cosmeticCount(w));
  });
  drawAgain();
  return { frames, shown, dead: pack.filter((e) => e.dead).length };
}

describe('what plays, drawn or never drawn', () => {
  test('cosmetics never play on a page never drawn, as with no art', () => {
    const world = castWorld('sorceress');
    for (const name of COSMETIC_SHEETS) world.art.missiles[name] = sheet();
    expect(spawnCosmetic(world, 'hit', 'fire_hit', 0, 0)).not.toBeNull();
    stopDrawing();
    expect(spawnCosmetic(world, 'hit', 'fire_hit', 0, 0)).toBeNull();
  });

  test('a fight hashes the same on every frame, its cosmetics drawn or not', () => {
    const drawn = fought(false);
    const never = fought(true);
    expect(drawn.shown).toBeGreaterThan(0);
    expect(never.shown).toBe(0);
    expect(drawn.dead).toBeGreaterThan(0);
    expect(new Set(drawn.frames).size).toBeGreaterThan(10);
    expect(never.frames).toEqual(drawn.frames);
    expect(never.dead).toBe(drawn.dead);
  });
});
