// The Diablo Clone (HOR-406, src/game/clone.ts; step 2 of HOR-2136's ubers): a Stone of Jordan sold with Terror open
// calls him, once a Stone and one waiting a hero, D2's two lines saying so; the save keeps him till he's slain, and its
// Stones go on the chase ledger as it's first read; and in her next tier he comes in the first super unique's place,
// an act boss's numbers in a super unique's rank, never the Cow tier's King. The Director is played on a stub world, as
// cowKingDoom.test.ts plays it.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

const spawned: { kind: string; o: Record<string, unknown> }[] = [];
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    spawned.push({ kind, o });
    const e = monster(kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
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

const { Director } = await import('../src/game/stage.ts');
const { CLONE_LEVEL, CLONE_LIFE, CLONE_NAME, cloneFor, cloneLevel, cloneSlain, isSoj, readClones, readSojSold, sojSold, sojUncounted, startSojLedger, soldLine, UNCOUNTED_LINE, WALKS_LINE } = await import('../src/game/clone.ts');
const { loadSave } = await import('../src/game/meta.ts');
const { tierBossLevel } = await import('../src/game/terror.ts');
const { CLASS_TREES } = await import('../src/game/classes/trees.ts');

const LIFE = 1e9;
const CLASSES = Object.keys(CLASS_TREES) as (keyof typeof CLASS_TREES)[];

function monster(rank: Enemy['rank'], x: number, y: number, name: string | null): Enemy {
  return {
    kind: 'zombie1',
    type: { id: 'zombie1', level: 1, immune: [], name: 'Zombie', art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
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

/** A Hell Terror tier's world of Act I, its clock at the act's start, the Clone waiting on its hero or not. */
function tier(clone: boolean, tierNo = 10): World {
  return {
    difficulty: 'hell',
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    terror: { tier: tierNo, level: 85 + tierNo, act: 0, affixes: [] },
    ...(clone && { clone: { soj: 'soj00001mhj2k000' } }),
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
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true },
  } as unknown as World;
}

/** A Stone of Jordan as the game makes one, or another unique. */
const stone = (id: string, name = 'The Stone of Jordan') => ({ id, base: 'Ring', type: 'ring' as const, rarity: 'unique' as const, name, level: 50, mods: [] });

/** A save whose `cls` has Terror open. */
function terrorSave(cls = 'sorceress' as const) {
  const save = loadSave(cls);
  save.terror = { [cls]: { open: 5, best: 4, cleared: 4, offers: [], waves: true } };
  return save;
}

describe('a Stone of Jordan sold', () => {
  test("calls him for a hero with Terror open, in D2's two lines; one waiting, another Stone only counts", () => {
    const save = terrorSave();
    expect(sojSold(save, 'sorceress', stone('soj00001mhj2k000'))).toEqual([soldLine(1), WALKS_LINE]);
    expect(soldLine(1)).toBe('1 Stones of Jordan Sold to Merchants');
    expect(WALKS_LINE).toBe('Diablo Walks the Earth');
    expect(cloneFor(save, 'sorceress')).toEqual({ soj: 'soj00001mhj2k000' });
    expect(sojSold(save, 'sorceress', stone('soj00002mhj2k000'))).toEqual([soldLine(2)]);
    expect(cloneFor(save, 'sorceress')).toEqual({ soj: 'soj00001mhj2k000' });
    // Bought back and sold again: no one comes, nothing counts.
    expect(sojSold(save, 'sorceress', stone('soj00001mhj2k000'))).toBeNull();
    // Slain, he waits no more; the next Stone calls him again.
    cloneSlain(save, 'sorceress');
    expect(cloneFor(save, 'sorceress')).toBeNull();
    expect(sojSold(save, 'sorceress', stone('soj00003mhj2k000'))).toEqual([soldLine(3), WALKS_LINE]);
  });

  test('calls no one without the tiers, nor for another item', () => {
    const save = terrorSave();
    expect(sojSold(save, 'amazon', stone('soj00004mhj2k000'))).toBeNull();
    expect(sojSold(save, 'sorceress', stone('ring0001mhj2k000', "Nagelring"))).toBeNull();
    expect(save.clones).toBeUndefined();
    expect(isSoj(stone('x'))).toBe(true);
  });

  test("with no Terror tier open, the sale says the Stone counted for nothing, and why (HOR-9525); the rule's unchanged", () => {
    const save = terrorSave();
    expect(UNCOUNTED_LINE).toBe("This Stone of Jordan doesn't count: your hero has no Terror tier open");
    expect(sojUncounted(save, 'amazon', stone('soj00005mhj2k000'))).toEqual([UNCOUNTED_LINE]);
    // Nothing counted, nothing called.
    expect(save.sojSold).toBeUndefined();
    expect(save.clones).toBeUndefined();
    // A hero with Terror open counts it (sojSold's lines), and another item says nothing.
    expect(sojUncounted(save, 'sorceress', stone('soj00006mhj2k000'))).toBeNull();
    expect(sojUncounted(save, 'amazon', stone('ring0002mhj2k000', 'Nagelring'))).toBeNull();
  });

  test("the save reads back the Clones waiting and the Stones sold; anything else of theirs is dropped", () => {
    expect(readClones({ sorceress: { soj: 'soj00001mhj2k000' }, druid: { soj: 3 }, nobody: { soj: 'x' } }, CLASSES)).toEqual({ sorceress: { soj: 'soj00001mhj2k000' } });
    expect(readClones('x', CLASSES)).toBeUndefined();
    expect(readSojSold(['a1', 'a1', 7, 'b2'])).toEqual(['a1', 'b2']);
    expect(readSojSold([])).toBeUndefined();
  });

  test("the Stones a save holds go on the chase ledger as finds the first time it's read, never an edited save's", () => {
    const save = loadSave('sorceress');
    delete save.sojLedger;
    delete save.chase;
    save.inventoryByClass = { sorceress: [{ ...stone('soj00005mhj2k000'), at: { x: 0, y: 0 } }, { ...stone('ring0002mhj2k000', 'Nagelring'), at: { x: 1, y: 0 } }] };
    startSojLedger(save);
    expect(save.chase).toEqual({ f: [['soj00005mhj2k000', 'soj']] });
    expect(save.sojLedger).toBe(true);
    // Once: a Stone come since is a find of play's.
    save.inventoryByClass.sorceress!.push({ ...stone('soj00006mhj2k000'), at: { x: 2, y: 0 } });
    startSojLedger(save);
    expect(save.chase).toEqual({ f: [['soj00005mhj2k000', 'soj']] });
    const edited = loadSave('sorceress');
    delete edited.sojLedger;
    delete edited.chase;
    edited.leaderboard = { ...edited.leaderboard, edited: true } as typeof edited.leaderboard;
    edited.inventoryByClass = { sorceress: [{ ...stone('soj00007mhj2k000'), at: { x: 0, y: 0 } }] };
    startSojLedger(edited);
    expect(edited.chase).toBeUndefined();
    expect(edited.sojLedger).toBe(true);
  });
});

/** Plays the tier till `until`, felling all but the Clone as it comes, as a hero would. */
function play(w: World, until: (w: World) => boolean) {
  const director = new Director(w);
  director.ready(w);
  const events: World['events'] = [];
  while (w.time < 400 && !until(w)) {
    w.time += 0.1;
    director.update(w, 0.1);
    for (const e of w.enemies) {
      if (e.dead || e.rank === 'breakable' || e.clone) continue;
      e.dead = true;
      w.kills++;
    }
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

describe('in her next tier', () => {
  test("he comes in the first super unique's place, a tier's act boss's numbers in a super unique's rank, at D2's 110 at the least", () => {
    spawned.length = 0;
    const w = tier(true);
    const events = play(w, (w) => w.enemies.some((e) => e.clone));
    const clone = w.enemies.find((e) => e.clone)!;
    expect(clone).toBeDefined();
    const at = spawned.find((s) => s.o.name === CLONE_NAME)!;
    expect(['diabloclone', 'diablo']).toContain(at.kind);
    expect(at.o).toMatchObject({ rank: 'boss', statsAs: 'actBoss', sizedAs: 'andariel', tierLevel: CLONE_LEVEL });
    expect(clone.life).toBe(LIFE * CLONE_LIFE);
    expect(w.clone?.met).toBe(true);
    expect(events.filter((e) => e.type === 'cloneCame')).toHaveLength(1);
    expect(events.some((e) => e.type === 'banner' && e.text === 'Diablo approaches')).toBe(true);
    // Corpsefire, Act I's first, never came: the rest of the act's super uniques do.
    expect(spawned.some((s) => s.o.name === 'Corpsefire')).toBe(false);
    play(w, () => spawned.some((s) => s.o.name === 'Bishibosh'));
    expect(spawned.filter((s) => s.o.name === CLONE_NAME)).toHaveLength(1);
  });

  test("past Terror 22 his level is the tier boss's; without a Stone, Corpsefire comes as ever", () => {
    expect(cloneLevel(10)).toBe(CLONE_LEVEL);
    expect(cloneLevel(40)).toBe(tierBossLevel(40));
    spawned.length = 0;
    const w = tier(false);
    play(w, () => spawned.some((s) => s.o.name === 'Corpsefire'));
    expect(spawned.some((s) => s.o.name === CLONE_NAME)).toBe(false);
  });
});
