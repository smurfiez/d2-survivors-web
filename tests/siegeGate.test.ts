// The Siege's gate (HOR-8245; the endgame economy's rule, siege/siege.ts SIEGE_RULES.gateFalls): the waves' field
// standing at its cap 60 s in a row ends the run alive. stage.ts counted it once a second from the field as it stood
// before that second's batch, so a single kill in the second left it one under its cap and the count started over: the
// gate fell only after 60 s with no kill at all, and a hero killing 10 a minute stood for ever, her tier climbing without
// end (12 of 18 live heroes' runs past 40 minutes, the field at 150 for 20-30 of them). Read after the second's batch
// has come in, the field a trickle of kills leaves is full again; a hero who keeps up, whose kills free more room than a
// batch fills, starts it over. The Director plays a Siege run's act here with the extracted catalog (skipped without it,
// as in CI): each frame the hero fells as many as her kill rate gives.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Container, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

// Every mode loads at once, as a stand-in animation.
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (): Promise<Anim> => ({ frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 }),
  unloadAnim: () => {},
  packedPageBytes: () => 0,
}));
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    const look = bestiary.monsterType(kind).look ?? undefined;
    const e = {
      kind,
      look,
      anims: look ? world.monsters.anims(look) : null,
      type: { id: kind, look: null, minions: [], party: [1, 1], melee: [], ranged: [] },
      rank: kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'),
      name: o.name ?? null,
      mods: [],
      x,
      y,
      life: 100,
      maxLife: 100,
      born: world.time,
      dead: false,
      retiring: false,
      sprite: { destroy() {}, alpha: 1, position: { set() {} } },
    } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
  dress: () => {},
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: () => {},
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const bestiary = await import('../src/game/bestiary.ts');
const { MonsterBank } = await import('../src/game/monsterBank.ts');
const { useMonsterData, useDifficulty, monsterData } = await import('../src/game/bestiary.ts');
const { Director } = await import('../src/game/stage.ts');
const { SIEGE_RULES } = await import('../src/game/siege/siege.ts');
const { fieldOf, waveBatch } = await import('../src/game/terrorWaves.ts');
type Waves = import('../src/game/terrorWaves.ts').Waves;

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

const sheets = async (url: string) => {
  const look = /sprites\/monsters\/([^/]+)\.json/.exec(String(url))?.[1];
  const modes = look ? Object.keys(monsterData()?.index[look] ?? {}) : [];
  return look ? new Response(JSON.stringify(Object.fromEntries(modes.map((mode) => [mode, { pages: [`sprites/monsters/${look}-${mode}.png`] }])))) : new Response(null, { status: 404 });
};
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
beforeEach(() => vi.stubGlobal('fetch', sheets));

/** A run of The Siege at Terror `tier`, Act I. */
function siegeRun(tier: number): World {
  const stage = new Container();
  return {
    stage,
    layer: stage,
    difficulty: 'hell',
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    terror: { tier, level: 86, affixes: [] },
    siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: tier },
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'barbarian' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    missiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {}, missiles: {} },
    monsters: new MonsterBank({ missiles: {} } as never),
  } as unknown as World;
}

const wavesOf = (director: InstanceType<typeof Director>) => (director as unknown as { waves: Waves }).waves;

/**
 * Plays `seconds` of a Siege act at Terror `tier`, the hero felling `perSecond` monsters a second (spread over the
 * second's frames). The most seconds in a row the Director's gate count reached, and the waves as they ended.
 */
async function play(tier: number, seconds: number, perSecond: (w: World, waves: Waves) => number) {
  useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  useDifficulty('hell', true);
  const w = siegeRun(tier);
  const director = new Director(w);
  director.nextAct(w, 0);
  while (!director.ready(w)) await settle();
  const dt = 0.1;
  let owed = 0;
  let most = 0;
  let full = 0;
  for (let frame = 0; w.time < seconds && !w.actBoss; frame++) {
    w.time += dt;
    director.update(w, dt);
    most = Math.max(most, director.fieldFull);
    const waves = wavesOf(director);
    if (w.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length >= fieldOf(waves)) full++;
    owed += perSecond(w, waves) * dt;
    for (const e of w.enemies) {
      if (owed < 1) break;
      if (e.dead || e.retiring || e.rank === 'breakable' || e.rank === 'actBoss') continue;
      e.dead = true;
      w.kills++;
      owed--;
    }
    owed = Math.min(owed, 1);
    w.enemies = w.enemies.filter((e) => !e.dead);
    if (frame % 10 === 0) await settle();
  }
  return { most, waves: wavesOf(director), fullFrames: full };
}

// Each plays 150 s of an act with the real catalog: 7-9 s alone on a Windows PC, more beside the whole suite.
describe.skipIf(!extracted)("The Siege's gate (HOR-8245)", { timeout: 60_000 }, () => {
  test('falls on a hero who still kills a trickle, slower than the waves come: the count runs past a kill', async () => {
    // Terror 300: a wave's batch is 55 a second. Three a second is a hero long past her wall.
    const { most } = await play(300, 150, () => 3);
    expect(most).toBeGreaterThanOrEqual(SIEGE_RULES.gateFalls);
  });

  test("never counts for a hero who keeps up: her kills free more room each second than a batch fills", async () => {
    const { most, waves } = await play(300, 150, (_w, waves) => waveBatch(waves.size) * 2);
    expect(waves.wave).toBeGreaterThan(0);
    expect(most).toBeLessThan(SIEGE_RULES.gateFalls);
  });

  test('stands still with no kill as before: the gate falls', async () => {
    const { most } = await play(300, 150, () => 0);
    expect(most).toBeGreaterThanOrEqual(SIEGE_RULES.gateFalls);
  });
});
