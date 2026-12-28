// The Pandemonium Event's keys and organs (HOR-6157, src/game/pandemonium.ts; step 3 of HOR-2136's ubers): the three
// super uniques hold D2's keys, a Terror tier's to drop at D2's Hell rate raised by the tier's item pay; a key walked
// onto is counted on the save by its id, read back as it makes sense; and the counts' lines for the waypoint.
import { drawFrom } from './random.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';
import { PIT, PIT_KEY_SHARE } from '../src/game/pit.ts';
import { INFERNAL_KEYS } from '../src/game/terrorAffixes.ts';
import { heldLines, held, KEY_COUNT_ODDS, KEY_HOLDERS, keyChance, keyCount, keyOf, pandemoniumCode, pandemoniumItem, readPandemonium, takePandemonium } from '../src/game/pandemonium.ts';
import { loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { tierPay } from '../src/game/terrorAffixes.ts';
import { QUEST_ITEMS } from '../src/game/questItems.ts';

describe("the three's keys", () => {
  test("each held by his event, at D2's Hell rate (treasureclassex.txt, five picks, no NoDrop)", () => {
    expect(keyOf('the-countess')).toBe('pk1');
    expect(keyOf('the-summoner')).toBe('pk2');
    expect(keyOf('nihlathak-boss')).toBe('pk3');
    expect(keyOf('corpsefire')).toBeNull();
    expect(KEY_HOLDERS['the-countess'].chance).toBeCloseTo(0.098, 3);
    expect(KEY_HOLDERS['the-summoner'].chance).toBeCloseTo(0.128, 3);
    expect(KEY_HOLDERS['nihlathak-boss'].chance).toBeCloseTo(0.114, 3);
  });

  test("likelier as a tier's items are, +2% a tier, and never past certain", () => {
    expect(keyChance('pk1', 1)).toBeCloseTo(KEY_HOLDERS['the-countess'].chance * tierPay(1, []).items, 9);
    expect(keyChance('pk1', 50)).toBeCloseTo(KEY_HOLDERS['the-countess'].chance * 2, 9);
    expect(keyChance('pk2', 9999)).toBe(1);
  });

  test("they're D2's items: their names, sizes and codes", () => {
    const key = pandemoniumItem('pk1', 'key00001mhj2k000');
    expect(key).toMatchObject({ base: 'pk1', type: 'quest', name: 'Key of Terror' });
    expect(QUEST_ITEMS.terrorKey.size).toEqual([1, 2]);
    expect(pandemoniumItem('bey', 'eye00001mhj2k000').name).toBe("Baal's Eye");
    expect(pandemoniumCode(key)).toBe('pk1');
    expect(pandemoniumCode({ type: 'quest', base: 'std' })).toBeNull();
  });
});

describe('the save', () => {
  test('a key walked onto is counted by its id, once, and the lines say what it holds', () => {
    const save = loadSave('sorceress');
    expect(heldLines(save)).toEqual([]);
    expect(takePandemonium(save, pandemoniumItem('pk1', 'key00001mhj2k000'))).toBe('pk1');
    expect(takePandemonium(save, pandemoniumItem('pk1', 'key00001mhj2k000'))).toBe('pk1');
    takePandemonium(save, pandemoniumItem('pk3', 'key00002mhj2k000'));
    expect(held(save, 'pk1')).toBe(1);
    expect(save.pandemonium).toEqual({ pk1: ['key00001mhj2k000'], pk3: ['key00002mhj2k000'] });
    expect(heldLines(save)).toEqual(['Key of Terror: 1', 'Key of Hate: 0', 'Key of Destruction: 1']);
    takePandemonium(save, pandemoniumItem('dhn', 'horn0001mhj2k000'));
    expect(heldLines(save).slice(3)).toEqual(["Mephisto's Brain: 0", "Diablo's Horn: 1", "Baal's Eye: 0"]);
    expect(takePandemonium(save, { id: 'x', base: 'Ring', type: 'ring', rarity: 'unique', name: 'Nagelring', level: 1, mods: [] })).toBeNull();
  });

  test('read back as it makes sense: known codes, ids in shape, each once', () => {
    expect(readPandemonium({ pk1: ['a1', 'a1', 3], pk9: ['b2'], bey: [] })).toEqual({ pk1: ['a1'] });
    expect(readPandemonium('keys')).toBeUndefined();
  });

  test('kept as the save is stored, and carried by a save code', async () => {
    const save = loadSave('sorceress');
    takePandemonium(save, pandemoniumItem('pk2', 'key00003mhj2k000'));
    takePandemonium(save, pandemoniumItem('bey', 'eye00001mhj2k000'));
    writeSave(save);
    expect(loadSave('sorceress').pandemonium).toEqual({ pk2: ['key00003mhj2k000'], bey: ['eye00001mhj2k000'] });
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.pandemonium).toEqual({ pk2: ['key00003mhj2k000'], bey: ['eye00001mhj2k000'] });
  });
});

// A super unique's fall (combat.ts kill), as eliteDrops.test.ts plays it: what's laid on the floor is looked at.
const laid = vi.hoisted(() => [] as { base: string; type: string }[]);
vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
  dropItem: () => ({ level: 1 }),
  dropEssence: () => false,
  // And Charsi's Burning Essence of Terror (HOR-6256), its own roll too.
  dropTerrorEssences: () => 0,
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  // A tier's elite chest is potions (HOR-8179).
  pitChest: () => {},
  layItem: (_world: unknown, item: { base: string; type: string }) => void laid.push(item),
}));
const { damageEnemy } = await import('../src/game/combat.ts');

const fallWorld = (terror: boolean) =>
  ({
    difficulty: 'hell',
    element: null,
    time: 600,
    act: 4,
    actStart: 300,
    kills: 0,
    remains: [],
    corpses: [],
    pickups: [],
    events: [],
    player: { level: 90, life: 100, maxLife: 100 },
    art: { anims: {} },
    ...(terror && { terror: { tier: 30, level: 115, affixes: [] } }),
  }) as unknown as World;

const nihlathak = () =>
  ({ kind: 'nihlathakboss', type: { level: 1, immune: [], name: 'Nihlathak', art: 'skeleton' }, rank: 'boss', name: 'Nihlathak', key: 'pk3', mods: [], x: 0, y: 0, life: 1, maxLife: 1, resist: 1, xp: 10, leader: null, anims: null, dead: false, sprite: { destroy: () => {} } }) as unknown as Enemy;

describe('his fall', () => {
  // The Pit's rules proven with its switch on (HOR-8852: off in the game since 30 Nov; the switch off, below).
  beforeEach(() => {
    PIT.on = true;
  });
  afterEach(() => {
    PIT.on = false;
  });

  test("with the Pit's switch off (HOR-8852) a tier's holder drops at the tier's whole chance", () => {
    PIT.on = false;
    const whole = keyChance('pk3', 30);
    for (const [roll, n] of [[whole - 1e-6, 1], [whole + 1e-6, 0]] as const) {
      laid.length = 0;
      const random = drawFrom(Math.random).mockReturnValue(roll);
      damageEnemy(fallWorld(true), nihlathak(), Infinity);
      expect(laid.filter((i) => i.base === 'pk3'), `at ${roll}`).toHaveLength(n);
      random.mockRestore();
    }
  });

  test('a drop lays one key, two 16% of the time and three 4% (HOR-6949)', () => {
    expect(keyCount(0)).toBe(1);
    expect(keyCount(0.8 - 1e-9)).toBe(1);
    expect(keyCount(0.8)).toBe(2);
    expect(keyCount(0.96 - 1e-9)).toBe(2);
    expect(keyCount(0.96)).toBe(3);
    expect(keyCount(1 - 1e-9)).toBe(3);
    let mean = 0;
    for (let i = 0; i < 10_000; i++) mean += keyCount((i + 0.5) / 10_000) / 10_000;
    expect(mean).toBeCloseTo(1 + KEY_COUNT_ODDS.two + 2 * KEY_COUNT_ODDS.three, 3);
  });

  test('a drop at the top of the count draw lays three keys', () => {
    laid.length = 0;
    // A tier deep enough for a sure drop, so one draw near 1 passes the key's roll and tops the count's: The Siege's, at
    // a tier's whole chance (the Pit's is half a sure drop there, HOR-8246).
    const world = fallWorld(true);
    world.terror!.tier = 9999;
    Object.assign(world, { siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: 9999 } });
    const random = drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(world, nihlathak(), Infinity);
    expect(laid.filter((i) => i.base === 'pk3')).toHaveLength(3);
    random.mockRestore();
  });

  test("drops his key on its roll in a Terror tier, one drop at most; never in Hell's runs", () => {
    // A tier is the Pit (HOR-8179): its holders at PIT_KEY_SHARE of the tier's chance (the endgame economy, 17 Nov).
    const pitChance = keyChance('pk3', 30, PIT_KEY_SHARE);
    expect(pitChance).toBeCloseTo(keyChance('pk3', 30) / 2, 12);
    laid.length = 0;
    const random = drawFrom(Math.random).mockReturnValue(pitChance - 1e-6);
    damageEnemy(fallWorld(true), nihlathak(), Infinity);
    expect(laid.filter((i) => i.base === 'pk3')).toHaveLength(1);
    laid.length = 0;
    random.mockReturnValue(pitChance + 1e-6);
    damageEnemy(fallWorld(true), nihlathak(), Infinity);
    expect(laid.filter((i) => i.base === 'pk3')).toHaveLength(0);
    random.mockReturnValue(0);
    damageEnemy(fallWorld(false), nihlathak(), Infinity);
    expect(laid.filter((i) => i.base === 'pk3')).toHaveLength(0);
    random.mockRestore();
  });

  test("The Siege's holders at a tier's whole chance, The Infernal Siege's times its bonus; the Cow tier's whole", () => {
    const whole = keyChance('pk3', 30);
    const cases: [string, (w: ReturnType<typeof fallWorld>) => void, number][] = [
      ['siege', (w) => Object.assign(w, { siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: 30 } }), whole],
      ['infernal', (w) => Object.assign(w, { siege: { infernal: true, began: 0, jumps: 0, acts: 0, deepest: 30 } }), keyChance('pk3', 30, INFERNAL_KEYS)],
      ['cow', (w) => Object.assign(w.terror!, { cow: true }), whole],
    ];
    for (const [name, make, chance] of cases) {
      for (const [roll, n] of [[chance - 1e-6, 1], [chance + 1e-6, 0]] as const) {
        laid.length = 0;
        const random = drawFrom(Math.random).mockReturnValue(roll);
        const world = fallWorld(true);
        make(world);
        damageEnemy(world, nihlathak(), Infinity);
        expect(laid.filter((i) => i.base === 'pk3'), `${name} at ${roll}`).toHaveLength(n);
        random.mockRestore();
      }
    }
    expect(keyChance('pk3', 30, INFERNAL_KEYS)).toBeCloseTo(whole * 1.5, 12);
  });

  // HOR-8246: the bonuses come after the chance's cap at 1, so they count at every depth: the Pit's half is half a sure
  // drop past it, and The Infernal Siege's ×1.5 a second drop half the time.
  test("the Pit's half and The Infernal Siege's bonus count past the chance's cap (HOR-8246)", () => {
    expect(keyChance('pk3', 1000)).toBe(1);
    expect(keyChance('pk3', 1000, PIT_KEY_SHARE)).toBeCloseTo(0.5, 12);
    expect(keyChance('pk3', 1000, INFERNAL_KEYS)).toBeCloseTo(1.5, 12);
    expect(keyChance('pk1', 300, INFERNAL_KEYS)).toBeCloseTo(Math.min(1, KEY_HOLDERS['the-countess'].chance * tierPay(300, []).items) * 1.5, 12);
    // Every draw is the roll, so each drop lays one key (keyCount at 0.5): one sure drop, and a second under the bonus's half.
    for (const [roll, drops] of [[0.5 - 1e-6, 2], [0.5 + 1e-6, 1]] as const) {
      laid.length = 0;
      const random = drawFrom(Math.random).mockReturnValue(roll);
      const world = fallWorld(true);
      world.terror!.tier = 1000;
      Object.assign(world, { siege: { infernal: true, began: 0, jumps: 0, acts: 0, deepest: 1000 } });
      damageEnemy(world, nihlathak(), Infinity);
      expect(laid.filter((i) => i.base === 'pk3'), `infernal at ${roll}`).toHaveLength(drops);
      random.mockRestore();
    }
    // The Pit's at Terror 1000: half the time.
    for (const [roll, drops] of [[0.5 - 1e-6, 1], [0.5 + 1e-6, 0]] as const) {
      laid.length = 0;
      const random = drawFrom(Math.random).mockReturnValue(roll);
      const world = fallWorld(true);
      world.terror!.tier = 1000;
      damageEnemy(world, nihlathak(), Infinity);
      expect(laid.filter((i) => i.base === 'pk3'), `pit at ${roll}`).toHaveLength(drops);
      random.mockRestore();
    }
  });
});
