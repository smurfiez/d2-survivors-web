// HOR-4954: some monsters die as D2 1.14d's client has them die, by their base monster: an overlay of their own over
// the death, and a Fetish Shaman leaving its Fetish's body (monstats SplEndDeath).
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { playing } from '../src/game/cosmetics.ts';
import { DEATH_OVERLAYS } from '../src/game/monsterDeaths.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { Anim } from '../src/game/sprites.ts';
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

/** A summoned monster (its kill rolls no drop) with a death to play, of a type that dies under `death`. */
function monster(o: { death?: string[]; endDeath?: string } = {}) {
  const e = dummy(120, 0);
  Object.assign(e.type, o);
  return Object.assign(e, { summoned: true, anims: { DT: sheet(8) }, sprite: { destroy() {}, position: { set() {} }, scale: { x: 1, y: 1 } } });
}

function world(e: Enemy, anims: World['monsters']['anims'] = () => null) {
  const w = castWorld('sorceress', [e]);
  for (const name of new Set(Object.values(DEATH_OVERLAYS).flat())) w.art.missiles[name] = sheet();
  Object.assign(w.monsters, { anims });
  return w;
}

const kill = (w: World, e: Enemy) => {
  e.life = 1;
  damageEnemy(w, e, 10);
};

test("the table is D2's, by base monster", () => {
  expect(DEATH_OVERLAYS).toEqual({
    vulture1: ['vulturedemonfeathers'],
    willowisp1: ['willowispdeath'],
    thornhulk1: ['thornedhulk_death'],
    bonefetish1: ['fetishdeath1', 'fetishdeath2'],
    cantor1: ['zakarumpriest_death'],
    frogdemon1: ['frogdemon_death'],
    tentacle1: ['tentacleheadbloodripple'],
    tentaclehead1: ['tentacleheadbloodripple'],
    doomknight1: ['undeadhorrordeath'],
    doomknight2: ['undeadhorrordeath'],
    doomknight3: ['undeadhorrordeath'],
    megademon1: ['megademondeath'],
    venomlord: ['megademondeath'],
  });
});

describe('as one dies', () => {
  test('an Undead Fetish dies under its bones and its cloud; one of no such kind under none', () => {
    const e = monster({ death: DEATH_OVERLAYS.bonefetish1 as string[] });
    const w = world(e);
    kill(w, e);
    expect(playing(w, 'death')).toBe(2);
    const plain = monster();
    const v = world(plain);
    kill(v, plain);
    expect(playing(v, 'death')).toBe(0);
  });

  test("a Fetish Shaman leaves its Fetish's body, once the Fetish's look is in; else its own", () => {
    const fetish = sheet(8) as unknown as Anim;
    const shaman = monster({ endDeath: 'fetish1' });
    const w = world(shaman, () => ({ DT: fetish }));
    kill(w, shaman);
    expect(w.corpses[0].anim).toBe(fetish);
    const alone = monster({ endDeath: 'fetish1' });
    const v = world(alone);
    kill(v, alone);
    expect(v.corpses[0].anim).toBe(alone.anims!.DT);
  });
});
