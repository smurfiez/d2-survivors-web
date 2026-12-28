// HOR-3621: a frame drawing a freed texture ("addressModeU of null") left a report with nothing on who freed it: three
// players' (HOR-3154, HOR-3442, HOR-3602), and the desktop app can't turn ?texturecheck on. Every page now keeps the
// last destroys (freedTextures.ts), and a failed frame's walk names what draws a freed texture, its owner and the calls
// that freed it, in REPORT's diagnostics. A destroy costs a few microseconds more, and a frame nothing.
import { Container, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { explainFreed, latestFrees, RING, watchFrees } from '../src/game/freedTextures.ts';

// Pixi's own destroys, before watchFrees hooks them, to time the hook against.
const pixi = { texture: Texture.prototype.destroy, source: TextureSource.prototype.destroy };

/** Lets a summon's look go as an art bank would, while one still stands: the call a report must name. */
function letValkyrieGo(texture: Texture) {
  texture.destroy(true);
}

describe('REPORT names who freed a texture still drawn (HOR-3621)', () => {
  test('a freed texture a sprite still draws: what it is, what holds it and the calls that freed it', () => {
    const layer = new Container();
    const stage = new Container();
    stage.addChild(layer);
    const sprite = layer.addChild(new Sprite(new Texture({ source: new TextureSource({ label: 'amazon/1HT-NU.png', width: 64, height: 32 }) })));
    watchFrees(() => ({ layer, allies: [{ kind: 'valkyrie', sprite }] }));
    letValkyrieGo(sprite.texture);
    const block = explainFreed(stage)!;
    expect(block).toContain('/0:Container/0:Sprite (world.allies[0].sprite valkyrie) draws freed amazon/1HT-NU.png');
    expect(block).toContain('letValkyrieGo');
    expect(block).toContain('latest frees:');
    // In the report, as its own fact, and a line in its log pointing to it.
    const report = diagnostics.report();
    expect(report).toContain('freed texture: /0:Container/0:Sprite');
    expect(report).toMatch(/error: render: .*draws freed amazon\/1HT-NU.png.*the freed texture fact has more/);
  });

  test("nothing freed on the stage (a mask's, a filter's): the latest frees, newest first", () => {
    const stage = new Container();
    stage.addChild(new Sprite(new Texture({ source: new TextureSource({ label: 'still.png', width: 8, height: 8 }) })));
    new Texture({ source: new TextureSource({ label: 'older.png', width: 4, height: 4 }) }).destroy(true);
    new Texture({ source: new TextureSource({ label: 'newer.png', width: 4, height: 4 }) }).destroy(true);
    const block = explainFreed(stage)!;
    expect(block).toMatch(/^nothing on the stage draws a freed texture/);
    expect(block.indexOf('newer.png')).toBeLessThan(block.indexOf('older.png'));
  });

  test('it keeps RING destroys, the oldest going', () => {
    for (let i = 0; i < RING + 10; i++) new Texture({ source: new TextureSource({ label: `t${i}.png`, width: 2, height: 2 }) }).destroy(true);
    const kept = latestFrees();
    expect(kept).toHaveLength(RING);
    expect(kept[0].what).toContain(`t${RING + 9}.png`);
    expect(kept.at(-1)!.what).toContain('t10.png');
  });

  test('a destroy costs a few microseconds more, and nothing else runs', () => {
    watchFrees();
    const hooked = { texture: Texture.prototype.destroy, source: TextureSource.prototype.destroy };
    const make = (n: number) => Array.from({ length: n }, () => new Texture({ source: new TextureSource({ width: 2, height: 2 }) }));
    const time = (textures: Texture[]) => {
      const start = performance.now();
      for (const texture of textures) texture.destroy(true);
      return ((performance.now() - start) * 1000) / textures.length;
    };
    const use = (destroys: typeof pixi) => {
      Texture.prototype.destroy = destroys.texture;
      TextureSource.prototype.destroy = destroys.source;
    };
    const runs: { hooked: number; plain: number }[] = [];
    for (let round = 0; round < 5; round++) {
      use(pixi);
      const plain = time(make(10000));
      use(hooked);
      runs.push({ hooked: time(make(10000)), plain });
    }
    // The median round, warmed up: each destroy (a texture and its source) costs microseconds more, not more.
    const extra = runs.map((r) => r.hooked - r.plain).sort((a, b) => a - b)[2];
    console.info(`[HOR-3621] destroy: ${runs.map((r) => `${r.plain.toFixed(2)} -> ${r.hooked.toFixed(2)} µs`).join(', ')}`);
    expect(extra).toBeLessThan(10);
  });
});
