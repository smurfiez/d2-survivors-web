// HOR-4953: a monster dying chilled can shatter into ice as D2's do, a Cold Enchanted champion or unique always; no body
// is drawn, but its corpse still lies there for the Necromancer, Corpse Explosion and the corpse eaters.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { damageEnemy, isShattered } from '../src/game/combat.ts';
import { COSMETIC_SHEETS, playing, SHATTER_CHANCE, SHATTER_ICE, shatters } from '../src/game/cosmetics.ts';
import { fresh } from '../src/game/effects.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { Enemy, World } from '../src/game/types.ts';

const sheet = (directions = 1) =>
  ({
    frames: Array.from({ length: directions }, () => Array.from({ length: 4 }, () => new Texture({ source: Texture.EMPTY.source }))),
    directions,
    framesPerDirection: 4,
    anchorX: 0.5,
    anchorY: 0.5,
    fps: 25,
    blend: 'add',
    loop: null,
    explosion: null,
    overlay: null,
    light: null,
  }) as unknown as MissileAnim;

/** A monster of `height` with a death to play, summoned so its kill rolls no drop (whose label wants a canvas). */
function monster(o: { height?: number; chilled?: boolean; rank?: Enemy['rank']; mods?: string[]; deadCol?: true } = {}) {
  const e = dummy(120, 0);
  Object.assign(e.type, { height: o.height, deadCol: o.deadCol });
  return Object.assign(e, {
    summoned: true,
    rank: o.rank ?? 'normal',
    mods: o.mods ?? [],
    chilledFor: o.chilled ? 2 : 0,
    anims: { DT: sheet(8) },
    sprite: { destroy() {}, position: { set() {} }, scale: { x: 1, y: 1 } },
  });
}

function world(enemies: Enemy[], art = true) {
  const w = castWorld('necromancer', enemies);
  // A Cold Enchanted unique's death nova finds no missile of its own here.
  Object.assign(w.monsters, { missileInfo: () => null });
  if (art) for (const name of COSMETIC_SHEETS) w.art.missiles[name] = sheet();
  return w;
}

const kill = (w: World, e: Enemy) => {
  e.life = 1;
  w.element = 'cold';
  damageEnemy(w, e, 10);
};

describe('who shatters', () => {
  test('about a fifth of the monsters dying chilled', () => {
    let shattered = 0;
    for (let i = 0; i < 1500; i++) {
      const e = monster({ chilled: true, height: 2 });
      kill(world([e]), e);
      if (isShattered(e)) shattered++;
    }
    expect(shattered / 1500).toBeGreaterThan(SHATTER_CHANCE - 0.04);
    expect(shattered / 1500).toBeLessThan(SHATTER_CHANCE + 0.04);
  });

  test('never one dying unchilled, one whose body blocks the way, nor a prop', () => {
    for (let i = 0; i < 200; i++) {
      const w = world([]);
      expect(shatters(w, monster())).toBe(false);
      expect(shatters(w, monster({ chilled: true, deadCol: true }))).toBe(false);
      expect(shatters(w, monster({ chilled: true, rank: 'breakable' }))).toBe(false);
    }
  });

  test("a Cold Enchanted champion or unique always, chilled or not; a minion's Cold Enchanted as any", () => {
    const w = world([]);
    expect(shatters(w, monster({ rank: 'boss', mods: ['cold'] }))).toBe(true);
    expect(shatters(w, monster({ rank: 'champion', mods: ['cold'] }))).toBe(true);
    expect(shatters(w, monster({ mods: ['cold'] }))).toBe(false);
  });
});

describe('as it shatters', () => {
  /** A Cold Enchanted unique of `height` killed by cold: it always shatters. */
  function shattered(height?: number, art = true) {
    const e = monster({ height, rank: 'boss', mods: ['cold'] });
    const w = world([e], art);
    kill(w, e);
    return { e, w };
  }

  test("carries no mark of it on the monster: drawn only, so nothing that hashes the dead one reads it (HOR-7457)", () => {
    // By the cosmetic generator and whether the ice's art is in: on the monster, it parted a live game from its replay
    // wherever something still held the dead one (a Bone Prison's cage).
    const { e } = shattered(3);
    expect(isShattered(e)).toBe(true);
    expect(Object.keys(e)).not.toContain('shattered');
  });

  test("it bursts into its Height's ice with the smoke, and shows no hit", () => {
    const { e, w } = shattered(3);
    expect(isShattered(e)).toBe(true);
    expect(playing(w, 'shatter')).toBe(2);
    expect(playing(w, 'hit')).toBe(0);
    const shown = w.layer.children.flatMap((s) => Object.entries(w.art.missiles).filter(([, a]) => a.frames[0].includes((s as unknown as { texture: Texture }).texture)).map(([n]) => n));
    expect(shown.sort()).toEqual(['icebreaklarge', 'icebreaksmoke']);
    // D2's Height 4 is the smoke alone, and 0 the Glacial Spike.
    expect(SHATTER_ICE[4]).toBe('icebreaksmoke');
    expect(playing(shattered(4).w, 'shatter')).toBe(1);
    expect(SHATTER_ICE[0]).toBe('monglacialspike');
  });

  test('no body is drawn, but its corpse lies there to raise, explode or eat', () => {
    // One of the horde, dying chilled till it shatters: an elite's corpse is no Necromancer's to raise.
    let w = world([]);
    for (let i = 0; i < 200; i++) {
      const e = monster({ chilled: true, height: 2 });
      w = world([e]);
      kill(w, e);
      if (isShattered(e)) break;
    }
    expect(w.corpses).toHaveLength(1);
    const [body] = w.corpses;
    expect(body.sprite.visible).toBe(false);
    expect(fresh(body)).toBe(true);
    expect(w.remains.map((r) => r.corpse)).toEqual([body]);
  });

  test('without the ice in, it dies as any, its body drawn', () => {
    const { e, w } = shattered(2, false);
    expect(isShattered(e)).toBe(false);
    expect(w.corpses[0].sprite.visible).toBe(true);
  });
});

