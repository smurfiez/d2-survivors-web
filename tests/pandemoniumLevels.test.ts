// A Pandemonium level's tier (HOR-6176, src/game/acts/pandemonium.ts; step 4 of HOR-2136's ubers), played by the
// Director on a stub world as diabloClone.test.ts plays it: its own monsters, then its uber as the tenth wave, an act
// boss sized as his act's own boss at D2's level 110 at the least, his life times D2's ratio; no doom ever takes him;
// and slain, he drops his organ and none of an act boss's items.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

const spawned = vi.hoisted(() => [] as { kind: string; o: Record<string, unknown> }[]);
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    spawned.push({ kind, o });
    const e = monster(kind, kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
const laid = vi.hoisted(() => [] as { base: string; type: string }[]);
const dropped = vi.hoisted(() => ({ items: 0 }));
vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
  dropItem: () => {
    dropped.items++;
    return { level: 1 };
  },
  dropEssence: () => false,
  // And Charsi's Burning Essence of Terror (HOR-6256), its own roll too.
  dropTerrorEssences: () => 0,
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: (_world: unknown, item: { base: string; type: string }) => void laid.push(item),
  updatePickups: () => 0,
}));

// The Furnace's Pit Lords as D2's tables have them (monstats.txt megademon6, and Act IV's megademon2 whose resistances the
// level gives them), for what the Director reads of them; anything else as the module has it.
const PIT_LORDS: Record<string, Record<string, number>> = {
  megademon6: { physical: 50, magic: 145, fire: 145, lightning: 145, cold: 145, poison: 145 },
  megademon2: { physical: 50, fire: 120, lightning: 75, cold: 50, poison: 75 },
};
vi.mock('../src/game/bestiary.ts', async (actual) => {
  const real = await actual<typeof import('../src/game/bestiary.ts')>();
  return { ...real, monsterType: (id: string) => (PIT_LORDS[id] ? { ...real.monsterType(id), immune: [], resists: PIT_LORDS[id] } : real.monsterType(id)) };
});

const { Director } = await import('../src/game/stage.ts');
const { damageEnemy } = await import('../src/game/combat.ts');
const { UBERS } = await import('../src/game/acts/pandemonium.ts');

const LIFE = 1e9;

function monster(kind: string, rank: Enemy['rank'], x: number, y: number, name: string | null): Enemy {
  return {
    kind,
    type: { id: kind, level: 1, immune: [], name: 'Zombie', art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank,
    name,
    mods: [],
    x,
    y,
    radius: 10,
    life: LIFE,
    maxLife: LIFE,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
  } as unknown as Enemy;
}

/** Matron's Den as a Hell Terror tier's run of Act I, its clock at the level's start. */
function den(tierNo = 10): World {
  return {
    difficulty: 'hell',
    element: null,
    time: 0,
    act: UBERS.matron.act,
    actStart: 0,
    pastBaal: 2,
    terror: { tier: tierNo, level: 85 + tierNo, act: 0, affixes: [], uber: 'matron' },
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'barbarian' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {}, missiles: {} },
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true, warm() {} },
  } as unknown as World;
}

/** Plays the tier till `until`, felling all but its act boss as they come, as a hero would. */
function play(w: World, director: InstanceType<typeof Director>, until: (w: World) => boolean, upTo = 900) {
  while (w.time < upTo && !until(w)) {
    w.time += 0.1;
    director.update(w, 0.1);
    for (const e of w.enemies) {
      if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss') continue;
      e.dead = true;
      w.kills++;
    }
    w.events.length = 0;
  }
}

describe("Matron's Den", () => {
  test('sends its own monsters, then Lilith as the tenth wave, sized as Andariel at level 110, her life times D2\'s ratio', { timeout: 60000 }, () => {
    spawned.length = 0;
    const w = den();
    const director = new Director(w);
    director.ready(w);
    play(w, director, (w) => !!w.actBoss);
    const lilith = w.actBoss!;
    expect(lilith).toBeTruthy();
    const at = spawned.find((s) => s.o.rank === 'actBoss')!;
    expect(at.kind).toBe('uberandariel');
    expect(at.o).toMatchObject({ name: 'Lilith', sizedAs: 'andariel', tierLevel: 110 });
    expect(lilith.life).toBeCloseTo(LIFE * UBERS.matron.life);
    expect(lilith.organ).toBe('dhn');
    // The field is the level's own (and its champions'), nothing of Act I's.
    const field = spawned.filter((s) => s.o.rank !== 'actBoss' && s.kind !== 'barrel' && s.kind !== 'urn').map((s) => s.kind);
    expect(field.length).toBeGreaterThan(0);
    expect(field.every((kind) => UBERS.matron.monsters.includes(kind))).toBe(true);
    // No doom ever takes her: past an act boss's grace on Hell (100 s) and well into its ebb, she stands at her full life.
    play(w, director, () => false, w.time + 200);
    expect(lilith.doom).toBeUndefined();
    expect(lilith.life).toBeCloseTo(LIFE * UBERS.matron.life);
  });
});

// HOR-6202 (the owner, 4 Nov: "Ok to sorc fix on Furnace"): a quarter of the Furnace's waves are Pit Lords, and a hero
// whose side couldn't hurt them (a Sorceress of spells) never brought Izual: they never fell, filled the field to its cap
// and left the ninth wave no room. Now they resist as Act IV's Pit Lord, and a level sends no kind she can't hurt.
describe('the Furnace of Pain', () => {
  /** The Furnace at Terror 10, her side having dealt `elements` alone. */
  function furnace(elements: string[]): World {
    const w = den();
    Object.assign(w, { act: UBERS.furnace.act, terror: { ...w.terror!, uber: 'furnace' } });
    w.dealt = { elements: Object.fromEntries(elements.map((e) => [e, [{ lowerResist: 0, pierce: 0 }]])), curse: {}, aura: {} };
    return w;
  }
  /** Plays it, felling all but the Pit Lords, which stand. */
  function playFurnace(w: World, director: InstanceType<typeof Director>, upTo: number) {
    while (w.time < upTo && !w.actBoss) {
      w.time += 0.1;
      director.update(w, 0.1);
      for (const e of w.enemies) {
        if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss') continue;
        if (e.kind === 'megademon6') continue;
        e.dead = true;
        w.kills++;
      }
      w.events.length = 0;
    }
  }

  test("sends no Pit Lord to a Sorceress of fire, who can't hurt them, and Izual comes; one whose side can is sent them", { timeout: 120000 }, () => {
    const fire = furnace(['fire']);
    const director = new Director(fire);
    director.ready(fire);
    playFurnace(fire, director, 900);
    expect(fire.actBoss?.kind).toBe('uberizual');
    expect(fire.enemies.some((e) => e.kind === 'megademon6')).toBe(false);
    // Her mercenary's blows hurt them: they come as ever and hold the line, and her ten minutes pass without him here,
    // where nothing fells them.
    const blows = furnace(['fire', 'physical']);
    const held = new Director(blows);
    held.ready(blows);
    playFurnace(blows, held, 600);
    expect(blows.enemies.some((e) => e.kind === 'megademon6')).toBe(true);
    expect(blows.actBoss ?? null).toBeNull();
  });
});

describe('an uber slain', () => {
  test('drops his organ, every time, and none of an act boss\'s items', () => {
    laid.length = 0;
    dropped.items = 0;
    const w = den(30);
    const izual = { ...monster('uberizual', 'actBoss', 0, 0, 'Izual'), organ: 'mbr', life: 1, maxLife: 1 } as Enemy;
    damageEnemy({ ...w, act: UBERS.furnace.act, terror: { ...w.terror!, uber: 'furnace' } } as World, izual, Infinity);
    expect(laid.filter((i) => i.base === 'mbr')).toHaveLength(1);
    expect(dropped.items).toBe(0);
  });
});
