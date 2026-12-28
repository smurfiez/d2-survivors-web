// HOR-6551: a minion raised before its look's standing art is in (a revive handed a monster bank's set that holds only
// the modes still asked for) is drawn as the placeholder disc, scaled up to its radius. Once a real frame arrives it is
// drawn at its own scale, never left a giant at the placeholder's.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

void SKILLS;

const stand: Anim = { frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9 };

function world() {
  return {
    time: 0,
    layer: new Container(),
    art: { projectiles: { default: Texture.EMPTY } },
    player: { x: 300, y: 0, radius: 10 },
    grid: { query: (_x: number, _y: number, _r: number, _each: (e: Enemy) => void) => {} },
  } as unknown as World;
}

/** A minion whose look has no art yet, then gets its standing frames, as the bank fills them in. */
function raisedBeforeItsArt(scale?: number) {
  const w = world();
  const anims: MinionDef['anims'] = {};
  const def: MinionDef = { group: 'revive', anims, life: 10, speed: 0, radius: 20, damage: 1, attackRate: 1, reach: 10, scale };
  const m = spawnMinion(w, def, 0, 0);
  const placeholder = m.sprite.scale.x;
  anims!.NU = stand;
  w.time += 0.05;
  updateMinions(w, 0.05);
  return { placeholder, drawn: m.sprite.scale.x, texture: m.sprite.texture };
}

describe("a minion whose art arrives after it rises (HOR-6551)", () => {
  test('it waits as the placeholder disc, its radius wide', () => {
    expect(raisedBeforeItsArt().placeholder).toBe(5);
  });

  test('its real frame is drawn at its own size, not the placeholder\'s', () => {
    const { drawn, texture } = raisedBeforeItsArt();
    expect(texture).toBe(Texture.WHITE);
    expect(drawn).toBe(1);
  });

  test("a champion's revive keeps its own scale (1.35)", () => {
    expect(raisedBeforeItsArt(1.35).drawn).toBeCloseTo(1.35);
  });
});
