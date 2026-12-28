// HOR-3430 (desktop, Terror): in Act V monsters walked away as the area changed. As the act moves on to
// an area of other kinds, the monster bank lets go of the kinds the field no longer asks for, and those standing back
// off (monsterBank.ts collect, `retiring`). The pack on the hero kept its kinds for HORDE_STAY (stage.ts) only as far
// as the budget had room, and Act V's big kinds past it walked away mid-fight, their kills lost to a tier's race. Here
// the real Director and bank play a desktop tier's Act V with the extracted catalog (skipped without it, as in CI), the
// hero leaving the newest dozen standing in view: none of them backs off before HORDE_STAY.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Container, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Anim } from '../src/game/sprites.ts';
import type { Enemy, World } from '../src/game/types.ts';

// Every mode loads at once, as a stand-in animation: the bank's held bytes are read from the index.
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/sprites.ts')>()),
  loadPackedAnim: async (): Promise<Anim> => ({ frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 }),
  unloadAnim: () => {},
  packedPageBytes: () => 0,
}));
// A monster wears its kind's look, as the bank counts it (collect backs off one whose look it let go).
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
const { MonsterBank, FIELD_YIELDS } = await import('../src/game/monsterBank.ts');
const { useMonsterData, useDifficulty, monsterData } = await import('../src/game/bestiary.ts');
const { Director, HORDE_STAY } = await import('../src/game/stage.ts');

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

/** What was fetched, at what world time (play's `clock`). */
const fetched: { url: string; at: number }[] = [];
let clock = 0;
// Every sheet's index answers with each mode the index lists; a page is a 404 (the bank's loads are stood in for).
const sheets = async (url: string) => {
  fetched.push({ url: String(url), at: clock });
  const look = /sprites\/monsters\/([^/]+)\.json/.exec(String(url))?.[1];
  const modes = look ? Object.keys(monsterData()?.index[look] ?? {}) : [];
  return look ? new Response(JSON.stringify(Object.fromEntries(modes.map((mode) => [mode, { pages: [`sprites/monsters/${look}-${mode}.png`] }])))) : new Response(null, { status: 404 });
};
const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
beforeEach(() => vi.stubGlobal('fetch', sheets));

/** A tier's run on a desktop at act `act`'s start, its bank the real one. */
function tierRun(act: number): World {
  const bank = new MonsterBank({ missiles: {} } as never);
  const stage = new Container();
  return {
    stage,
    layer: stage,
    difficulty: 'hell',
    element: null,
    time: 0,
    act,
    actStart: 0,
    pastBaal: 2,
    terror: { tier: 1, level: 86, affixes: [] },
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
    monsters: bank,
  } as unknown as World;
}


/**
 * Plays a tier's act `act` for `until` world seconds, a hero felling all but the `keep` newest ordinary monsters, which
 * stand in view by her. Counts those that backed off while in view within HORDE_STAY of their kind's last coming.
 */
async function play(act: number, until: number, keep: number) {
  const w = tierRun(act);
  const director = new Director(w);
  director.nextAct(w, act);
  while (!director.ready(w)) await settle();
  const dt = 0.1;
  const lastCame = new Map<string, number>();
  const known = new Set<Enemy>();
  let early = 0;
  let late = 0;
  const backing = new Set<Enemy>();
  for (let frame = 0; w.time < until; frame++) {
    w.time += dt;
    clock = w.time;
    director.update(w, dt);
    for (const e of w.enemies) {
      if (known.has(e)) continue;
      known.add(e);
      if (e.look) lastCame.set(e.look, w.time);
    }
    const ordinary = w.enemies.filter((e) => !e.dead && !e.retiring && e.rank === 'normal').sort((a, b) => b.born - a.born);
    const stay = new Set(ordinary.slice(0, keep));
    for (const e of w.enemies) {
      if (e.retiring && !backing.has(e)) {
        backing.add(e);
        const since = w.time - (lastCame.get(e.look!) ?? 0);
        if (since < HORDE_STAY - 1) early++;
        else late++;
      }
      if (e.dead || e.retiring || e.rank === 'breakable' || e.rank === 'actBoss') continue;
      if (stay.has(e)) {
        e.x = w.player.x + 100;
        e.y = w.player.y;
        continue;
      }
      e.dead = true;
      w.kills++;
    }
    w.enemies = w.enemies.filter((e) => !e.dead);
    if (frame % 10 === 0) await settle();
  }
  return { early, late, kills: w.kills };
}

const useCatalog = () => {
  useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  useDifficulty('hell', true);
};

describe.skipIf(!extracted)("a tier's Act V: the pack on the hero fights on as the area changes (HOR-3430)", () => {
  test('on a desktop', () => {
    expect(FIELD_YIELDS).toBe(false);
  });

  test("Act V's areas: none of the pack she's fighting in view backs off before HORDE_STAY", async () => {
    useCatalog();
    const { early, late, kills } = await play(4, 240, 12);
    if (process.env.GAP) console.log(`GAP early ${early}, late ${late}, kills ${kills}`);
    expect(kills).toBeGreaterThan(500);
    expect(early).toBe(0);
    useMonsterData(null);
  }, 120_000);
});
