// Cain's quests 2/8 (HOR-1634): the Search for Cain. The Scroll's drop rule, Akara's translation, the Cairn Stones,
// Tristram's clock and length, the gibbet's credit, and Akara's ring with its room rule
// (docs/design/2026-10-21-cain-challenges.md §1; docs/reference/quests.md).
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { INVENTORY, put, roomFor } from '../src/game/itemGrid.ts';
import { wirtsLeg, type Item } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { questItem, searchItem } from '../src/game/questItems.ts';
import { QUESTS, QuestRun, questsReported, searchStep, type QuestId } from '../src/game/quests.ts';
import { questEntry, SEARCH_LINES } from '../src/game/questLog.ts';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  // The Director's props at its start: stood in for, so no art is needed.
  spawnEnemy: () => ({ dead: true }),
}));

const { ACTS, sideName, stageOf } = await import('../src/game/acts/index.ts');
const { TRISTRAM, TRISTRAM_LENGTH, TRISTRAM_NAME, tristramStretch } = await import('../src/game/acts/tristram.ts');
const { Director } = await import('../src/game/stage.ts');
const search = await import('../src/game/cainSearch.ts');
const { akaraRing, akaraWord, CairnStones, campSearch, Gibbet, giveRings, markAsked, owedRings, RAKANISHU, SearchWatch, searchOpen, STONE_RING, STONES, stonesAt, stonesFor, translate, TREEHEAD, treeFor, useKey } = search;

const KEY = 'd2-survivors/save/v1';

/** An empty save of this version. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 9,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

const CLS: ClassName = 'sorceress';

/** `item` into `cls`'s inventory where it fits. */
function carry(save: Save, item: Item, cls: ClassName = CLS) {
  const bag = (save.inventoryByClass[cls] ??= []);
  put(bag, item, roomFor(bag, item, INVENTORY)!);
  return item;
}

/** `cls`'s Search for Cain done on these quests, with `mark`. */
function freed(save: Save, ids: QuestId[], mark: 'o' | 'g' = 'g', cls: ClassName = CLS) {
  save.cain ??= { freed: cls };
  const marks = ((save.cain.quests ??= {})[cls] ??= {});
  for (const id of ids) marks[id] = mark;
}

/** A bag filled with Wirt's Legs (1×3 each) and Potions of Life (1×1), so nothing more fits. */
function fill(save: Save, cls: ClassName = CLS) {
  const bag = (save.inventoryByClass[cls] ??= []);
  for (const make of [wirtsLeg, () => questItem('N4')]) {
    for (let i = 0; i < 40; i++) {
      const item = make();
      const cell = roomFor(bag, item, INVENTORY);
      if (!cell) break;
      put(bag, item, cell);
    }
  }
  const ring = akaraRing('N1', cls);
  expect(roomFor(save.inventoryByClass[cls]!, ring, INVENTORY)).toBeNull();
}

describe('the Scroll of Inifuss where Treehead falls', () => {
  test('for a hero with neither the Scroll nor the Key, on a difficulty she has not freed Cain on', () => {
    const save = emptySave();
    expect(treeFor(save, CLS, 'normal')).toBe(true);
    // One carried, or in her personal tab, and no second comes.
    const scroll = carry(save, searchItem('inifuss'));
    expect(treeFor(save, CLS, 'normal')).toBe(false);
    save.inventoryByClass[CLS] = [];
    save.stashTabs[CLS] = [{ ...searchItem('key'), at: { x: 0, y: 0 } }];
    expect(treeFor(save, CLS, 'normal')).toBe(false);
    expect(scroll.name).toBe('Scroll of Inifuss');
  });

  test('not where the class has freed Cain there or harder: a harder rescue closes the easier ones', () => {
    const save = emptySave();
    freed(save, ['N1']);
    expect(treeFor(save, CLS, 'normal')).toBe(false);
    expect(treeFor(save, CLS, 'nightmare')).toBe(true);
    // The quest engine marks every easier one with a harder rescue (below): Hell's is all three.
    freed(save, ['N1', 'M1', 'H1']);
    for (const d of ['normal', 'nightmare', 'hell'] as Difficulty[]) expect(searchOpen(save, CLS, d)).toBe(false);
    // Another class's rescue is no one else's.
    expect(treeFor(save, 'amazon', 'normal')).toBe(true);
  });

  const named = (name: string, life = 0): Enemy => ({ name, dead: false, life, x: 100, y: 50 }) as unknown as Enemy;

  test("his fall, watched as Griswold's: slain he leaves the Tree; backed off, nothing; once an Act I", () => {
    const trees: number[][] = [];
    const stones: number[][] = [];
    const watch = new SearchWatch({ tree: () => true, stones: () => true }, (x, y) => trees.push([x, y]), (x, y) => stones.push([x, y]));
    const world = { act: 0 } as World;
    const treehead = named(TREEHEAD);
    world.boss = treehead;
    watch.update(world);
    // Another super unique comes before he falls: he's still watched.
    world.boss = named('Griswold', 10);
    watch.update(world);
    treehead.dead = true;
    watch.update(world);
    expect(trees).toEqual([[100, 50]]);
    // Rakanishu backs off unfought (dead, but with his life): no stones, and the Key waits.
    const rakanishu = named(RAKANISHU, 50);
    world.boss = rakanishu;
    watch.update(world);
    rakanishu.dead = true;
    watch.update(world);
    expect(stones).toEqual([]);
    // A second Treehead the same Act I (there is none, but) leaves nothing more.
    world.boss = named(TREEHEAD);
    world.boss.dead = true;
    watch.update(world);
    expect(trees).toHaveLength(1);
  });

  test("the one the Search waits on holds his ground until he falls, past the field's two minutes (HOR-2094)", () => {
    const watch = new SearchWatch({ tree: () => true, stones: () => false }, () => {}, () => {});
    const world = { act: 0 } as World;
    const treehead = named(TREEHEAD, 6072);
    world.boss = treehead;
    watch.update(world);
    expect(treehead.questHeld).toBe(true);
    // Rakanishu, with no Key carried (stones() false), is the field's to send off as before.
    const rakanishu = named(RAKANISHU, 500);
    world.boss = rakanishu;
    watch.update(world);
    expect(rakanishu.questHeld).toBeFalsy();
  });

  test('never in the Cow tier, the farm or Tristram, nor where the run says no (a run that does not count)', () => {
    // A Terror tier of Act I plays it (HOR-2230, tests/searchInTerror.test.ts); its farm, the Cow tier, never.
    for (const where of [{ farm: true, terror: { cow: true } }, { farm: true }, { act: 1 }]) {
      const trees: number[] = [];
      const watch = new SearchWatch({ tree: () => true, stones: () => true }, () => trees.push(1), () => {});
      const world = { act: 0, ...where } as unknown as World;
      world.boss = named(TREEHEAD);
      watch.update(world);
      world.boss.dead = true;
      watch.update(world);
      expect(trees, JSON.stringify(where)).toEqual([]);
    }
    const trees: number[] = [];
    const watch = new SearchWatch({ tree: () => false, stones: () => false }, () => trees.push(1), () => {});
    const world = { act: 0 } as World;
    world.boss = named(TREEHEAD);
    watch.update(world);
    world.boss.dead = true;
    watch.update(world);
    expect(trees).toEqual([]);
  });
});

describe('Akara in the camp', () => {
  test('asks the first time she is clicked, then not again on that difficulty; again on a harder one opened', () => {
    const save = emptySave();
    expect(campSearch(save, CLS)).toBe('normal');
    expect(akaraWord(save, CLS)).toBe('ask');
    markAsked(save, CLS);
    expect(save.searchAsked).toEqual({ [CLS]: 'normal' });
    expect(akaraWord(save, CLS)).toBeNull();
    // Freed on Normal, Nightmare closed: nothing to ask.
    freed(save, ['N1']);
    expect(campSearch(save, CLS)).toBeNull();
    expect(akaraWord(save, CLS)).toBeNull();
    save.unlocked[CLS] = 'nightmare';
    expect(akaraWord(save, CLS)).toBe('ask');
    // With the Key already hers, the quest is under way: no asking.
    carry(save, searchItem('key'));
    expect(akaraWord(save, CLS)).toBeNull();
  });

  test('translates: she takes the Scroll and gives back the Key in its cell', () => {
    const save = emptySave();
    const scroll = carry(save, searchItem('inifuss'));
    expect(akaraWord(save, CLS)).toBe('translate');
    const at = scroll.at;
    const key = translate(save, CLS)!;
    expect(key.name).toBe('Key to the Cairn Stones');
    expect(key.base).toBe('bkd');
    expect(key.type).toBe('quest');
    expect(save.inventoryByClass[CLS]).toEqual([key]);
    expect(key.at).toEqual(at);
    // She has asked, too, and has nothing more to say.
    expect(akaraWord(save, CLS)).toBeNull();
    expect(translate(save, CLS)).toBeNull();
    // A Scroll left in her personal tab is hers all the same, as the Quest Log says (HOR-2327): the Key comes back
    // in its cell there.
    const other = emptySave();
    other.stashTabs[CLS] = [{ ...searchItem('inifuss'), at: { x: 3, y: 2 } }];
    expect(akaraWord(other, CLS)).toBe('translate');
    const stashed = translate(other, CLS)!;
    expect(other.stashTabs[CLS]).toEqual([stashed]);
    expect(stashed.at).toEqual({ x: 3, y: 2 });
    expect(stonesFor(other, CLS, 'normal')).toBe(true);
  });

  test("the Quest Log's steps (quests.ts searchStep): the Tree, Akara, the stones, then Cain in Tristram", () => {
    const save = emptySave();
    expect(searchStep(save, CLS)).toBe('tree');
    carry(save, searchItem('inifuss'));
    expect(searchStep(save, CLS)).toBe('akara');
    expect(searchStep(save, 'amazon')).toBe('tree');
    translate(save, CLS);
    expect(searchStep(save, CLS)).toBe('stones');
    expect(searchStep(save, CLS, true)).toBe('cain');
    // A Key in her personal tab is still hers.
    save.stashTabs[CLS] = save.inventoryByClass[CLS]!.splice(0);
    expect(searchStep(save, CLS)).toBe('stones');
    // The log's line for each: in Tristram on Normal, Normal's Search is at Cain; Nightmare's still at the stones.
    const run = { namedLeft: () => null, tristram: 'normal' as const };
    expect(questEntry(save, CLS, 'N1', run).condition).toBe(SEARCH_LINES.cain);
    expect(questEntry(save, CLS, 'M1', run).condition).toBe(SEARCH_LINES.stones);
    expect(questEntry(save, CLS, 'N1').condition).toBe(SEARCH_LINES.stones);
    // Done, the log goes by its mark (questLog.ts).
    useKey(save, CLS);
    freed(save, ['N1'], 'o');
    expect(questEntry(save, CLS, 'N1').state).toBe('owed');
    expect(questEntry(save, CLS, 'M1').condition).toBe(SEARCH_LINES.tree);
  });

  test('a save and a code keep what she has asked, and drop what makes no sense', async () => {
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify({ ...emptySave(), searchAsked: { sorceress: 'hell', amazon: 'nightmare', nobody: 'normal', druid: 'purgatory' } }));
    const save = loadSave(CLS);
    expect(save.searchAsked).toEqual({ sorceress: 'hell', amazon: 'nightmare' });
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.searchAsked).toEqual({ sorceress: 'hell', amazon: 'nightmare' });
  });
});

describe('the Cairn Stones where Rakanishu falls', () => {
  test('for a hero with the Key, carried or in her personal tab, on a difficulty still open', () => {
    const save = emptySave();
    expect(stonesFor(save, CLS, 'normal')).toBe(false);
    // In her personal tab the Quest Log sends her to the stones (searchStep), and they rise (HOR-2327).
    save.stashTabs[CLS] = [{ ...searchItem('key'), at: { x: 0, y: 0 } }];
    expect(searchStep(save, CLS)).toBe('stones');
    expect(stonesFor(save, CLS, 'normal')).toBe(true);
    save.stashTabs[CLS] = [];
    carry(save, searchItem('key'));
    expect(stonesFor(save, CLS, 'normal')).toBe(true);
    freed(save, ['N1']);
    expect(stonesFor(save, CLS, 'normal')).toBe(false);
    expect(stonesFor(save, CLS, 'hell')).toBe(true);
  });

  test('five round a sixth; each lights as she walks into it, in any order; the fifth opens the way', () => {
    const stones = new CairnStones(1000, 500);
    expect(stones.spots).toHaveLength(STONES + 1);
    expect(stones.spots[STONES]).toEqual({ x: 1000, y: 500 });
    const lit: number[] = [];
    for (const i of [3, 0, 4, 1, 2]) {
      const s = stones.spots[i];
      expect(stones.done).toBe(false);
      lit.push(stones.touch(s.x + 4, s.y + 2, 10)!);
      // Standing there lights nothing more.
      expect(stones.touch(s.x, s.y, 10)).toBeNull();
    }
    expect(lit).toEqual([3, 0, 4, 1, 2]);
    expect(stones.done).toBe(true);
    // The sixth, in the middle, is no stone to light.
    expect(new CairnStones(0, 0).touch(0, 0, 10)).toBeNull();
  });

  test('they rise in view of her, every stone on the screen, wherever off it he fell (HOR-2326)', () => {
    const hero = { x: 5000, y: -2000 };
    // Where he falls in view, there.
    expect(stonesAt(hero.x + 120, hero.y - 60, hero, 400, 300)).toEqual({ x: hero.x + 120, y: hero.y - 60 });
    // A desktop's D2 frame, a wide monitor, a window taller than wide: felled past the edge, the ring comes in to it.
    for (const [halfW, halfH] of [
      [400, 300],
      [571, 300],
      [300, 666],
    ]) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const fell = { x: hero.x + Math.cos(a) * 1400, y: hero.y + Math.sin(a) * 1400 };
        const at = stonesAt(fell.x, fell.y, hero, halfW, halfH);
        for (const s of new CairnStones(at.x, at.y).spots) {
          expect(Math.abs(s.x - hero.x), `${halfW}×${halfH} at ${a}`).toBeLessThan(halfW);
          // The stone's head (46 high) under the top, its feet over the bottom.
          expect(s.y - 46 - hero.y, `${halfW}×${halfH} at ${a}`).toBeGreaterThan(-halfH);
          expect(s.y - hero.y, `${halfW}×${halfH} at ${a}`).toBeLessThan(halfH);
        }
        // Toward where he fell, not somewhere else on the screen.
        expect((at.x - hero.x) * Math.cos(a)).toBeGreaterThanOrEqual(0);
        expect((at.y - hero.y) * Math.sin(a)).toBeGreaterThanOrEqual(0);
      }
    }
    expect(STONE_RING).toBe(150);
  });
});

/** A world the Director plays on, with nothing drawn (tests/actStartHold.test.ts's). */
function stubWorld(): World {
  return {
    difficulty: 'normal',
    time: 0,
    act: 0,
    actStart: 0,
    kills: 0,
    player: { x: 0, y: 0, level: 20 },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {} },
    actBoss: null,
    monsters: { request() {}, collect() {}, anims: () => null, has: () => false, settled: true },
  } as unknown as World;
}

describe('Tristram', () => {
  test("levels.txt Tristram's monsters, two minutes, its own name, music and look", () => {
    expect(TRISTRAM_LENGTH).toBe(120);
    expect(TRISTRAM.length).toBe(TRISTRAM_LENGTH);
    expect(TRISTRAM.boss).toBeUndefined();
    expect(TRISTRAM.phases[0].monsters.map((m) => (typeof m === 'string' ? m : m.id))).toEqual(['skeleton2', 'goatman2', 'fallenshaman2', 'sk_archer1']);
    expect(stageOf({ act: 0, farm: true, tristram: true })).toBe(TRISTRAM);
    expect(stageOf({ act: 0, farm: true })).not.toBe(TRISTRAM);
    expect(sideName({ tristram: true })).toBe(TRISTRAM_NAME);
    expect(tristramStretch(0).area).toEqual({ name: 'Tristram', floor: 'stony-field', scenery: 'tristram' });
  });

  test("Act I's clock stands still while she's there, and its time running out opens the way back", () => {
    // 220 s into Act I: the act's events before then are past (the Director skips them as a ?t= start does).
    const world = stubWorld();
    world.time = 220;
    const director = new Director(world);
    director.ready(world);
    // Into Tristram at the level of the area she left, its monsters at their whole life.
    director.enterFarm(world, { level: 9, normal: 9, share: 1 }, true);
    expect(world.farm).toBe(true);
    expect(world.tristram).toBe(true);
    expect(stageOf(world)).toBe(TRISTRAM);
    expect(world.farmLevel).toEqual({ level: 9, normal: 9, share: 1 });
    director.ready(world);
    world.events = [];
    world.time += TRISTRAM_LENGTH - 1;
    director.update(world, 1 / 60);
    expect(world.events.filter((e) => e.type === 'actCleared')).toEqual([]);
    world.time += 2;
    director.update(world, 1 / 60);
    expect(world.events.filter((e) => e.type === 'actCleared')).toEqual([{ type: 'actCleared', timeUp: true }]);
    // Back: Act I where she left it, 220 s in, Tristram gone.
    director.leaveFarm(world);
    expect(world.farm).toBeUndefined();
    expect(world.tristram).toBeUndefined();
    expect(stageOf(world)).toBe(ACTS[0]);
    expect(world.time - world.actStart).toBe(220);
  });

  test("the field she leaves stays behind, as D2's areas are apart: none of Act I's monsters comes into Tristram (HOR-2167)", () => {
    const world = stubWorld();
    world.time = 220;
    const director = new Director(world);
    director.ready(world);
    /** A monster standing, its sprite noting it was taken off. */
    const standing = (kind: string, rank = 'normal') => ({ kind, look: kind, rank, dead: false, x: 10, y: 10, sprite: { destroyed: false, destroy() { this.destroyed = true; } } });
    // Rakanishu's Fallen by the stones' portal, a shaman's raisable dead and a body.
    const field = [standing('fallen1'), standing('fallen1'), standing('fallenshaman1', 'champion')];
    world.enemies = field as unknown as Enemy[];
    world.remains = [{ kind: 'fallen1' }] as unknown as World['remains'];
    world.corpses = [{ dead: false, sprite: { destroy() {} } }] as unknown as World['corpses'];
    director.enterFarm(world, { level: 9, normal: 9, share: 1 }, true);
    expect(field.every((e) => e.dead && e.sprite.destroyed)).toBe(true);
    expect(world.remains).toEqual([]);
    expect(world.corpses).toEqual([]);
    // And back out: Tristram's own stay in Tristram.
    const carver = standing('fallen2');
    world.enemies.push(carver as unknown as Enemy);
    director.leaveFarm(world);
    expect(carver.dead && carver.sprite.destroyed).toBe(true);
  });
});

describe("the gibbet's credit", () => {
  test('walked into, it drops open once', () => {
    const gibbet = new Gibbet(0, 0);
    expect(gibbet.touch(200, 0, 10)).toBe(false);
    expect(gibbet.touch(20, 4, 10)).toBe(true);
    expect(gibbet.touch(0, 0, 10)).toBe(false);
    expect(gibbet.under(0, -80)).toBe(true);
    expect(gibbet.under(0, 100)).toBe(false);
  });

  /** A run's quests at `difficulty`, counting or not. */
  function rescue(save: Save, difficulty: Difficulty, counts = true) {
    let writes = 0;
    const quests = new QuestRun({ save, cls: () => CLS, counts: () => counts, build: () => ({ evolutions: 0 }), write: () => void writes++ });
    const world = { time: 0, act: 0, difficulty, farm: true, tristram: true } as World;
    quests.actStarted(world);
    quests.cainFreed(world);
    return { quests, writes };
  }

  test("the first rescue frees Cain for every hero; Normal's marks N1, written at once; the Key is used up", () => {
    const save = emptySave();
    carry(save, searchItem('key'));
    const { quests, writes } = rescue(save, 'normal');
    expect(save.cain?.freed).toBe(CLS);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'o' });
    expect(quests.done).toEqual(['N1']);
    expect(writes).toBeGreaterThan(0);
    expect(useKey(save, CLS)).toBe(true);
    expect(save.inventoryByClass[CLS]).toEqual([]);
    expect(useKey(save, CLS)).toBe(false);
  });

  test("Hell's completes Normal's and Nightmare's too; another class's later rescue leaves the first freer", () => {
    const save = emptySave();
    rescue(save, 'hell');
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'o', M1: 'o', H1: 'o' });
    expect(owedRings(save, CLS)).toEqual(['N1', 'M1', 'H1']);
    let writes = 0;
    const quests = new QuestRun({ save, cls: () => 'amazon', counts: () => true, build: () => ({ evolutions: 0 }), write: () => void writes++ });
    quests.cainFreed({ time: 0, act: 0, difficulty: 'nightmare', farm: true } as World);
    expect(save.cain?.freed).toBe(CLS);
    expect(save.cain?.quests?.amazon).toEqual({ N1: 'o', M1: 'o' });
  });

  test('a run that does not count (?inifuss) credits nothing: it only reports', () => {
    const save = emptySave();
    const before = questsReported().length;
    const { quests } = rescue(save, 'normal', false);
    expect(save.cain).toBeUndefined();
    expect(quests.done).toEqual(['N1']);
    expect(questsReported().slice(before)).toEqual(['N1']);
  });
});

describe("Akara's ring", () => {
  test("D2's: magic at item level 7 on Normal, rare at 28 on Nightmare and 49 on Hell", () => {
    for (const [id, rarity] of [
      ['N1', 'magic'],
      ['M1', 'rare'],
      ['H1', 'rare'],
    ] as const) {
      for (let i = 0; i < 10; i++) {
        const ring = akaraRing(id, CLS);
        expect(ring.type).toBe('ring');
        expect(ring.base).toBe('Ring');
        expect(ring.rarity).toBe(rarity);
        expect(ring.mods.length).toBeGreaterThan(0);
      }
    }
    expect(QUESTS.filter((q) => q.reward === 'ring').map((q) => [q.id, q.ringLevel])).toEqual([
      ['N1', 7],
      ['M1', 28],
      ['H1', 49],
    ]);
  });

  test('she thanks her and gives each ring owed that fits, marked given', () => {
    const save = emptySave();
    freed(save, ['N1', 'M1'], 'o');
    expect(akaraWord(save, CLS)).toBe('ring');
    const rolled: QuestId[] = [];
    const handover = giveRings(save, CLS, (id, cls) => {
      rolled.push(id);
      return akaraRing(id, cls);
    });
    expect(handover.given.map((ring) => ring.rarity)).toEqual(['magic', 'rare']);
    expect(handover.waiting).toEqual([]);
    expect(rolled).toEqual(['N1', 'M1']);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'g', M1: 'g' });
    expect(save.inventoryByClass[CLS]?.filter((item) => item.type === 'ring')).toHaveLength(2);
    expect(akaraWord(save, CLS)).toBeNull();
  });

  test("with no room, she keeps it for her: still owed, and she can't carry it", () => {
    const save = emptySave();
    freed(save, ['N1'], 'o');
    fill(save);
    const handover = giveRings(save, CLS);
    expect(handover.given).toEqual([]);
    expect(handover.waiting).toEqual(['N1']);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'o' });
    expect(akaraWord(save, CLS)).toBe('ring');
    // Room made, it's hers.
    save.inventoryByClass[CLS]!.pop();
    expect(giveRings(save, CLS).given).toHaveLength(1);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'g' });
  });

  test('with none handed over her menu follows on the same click, the ring still owed (HOR-2391)', () => {
    const save = emptySave();
    freed(save, ['N1'], 'o');
    fill(save);
    const handover = giveRings(save, CLS);
    expect(search.menuAfterRings(handover)).toBe(true);
    expect(akaraWord(save, CLS)).toBe('ring');
    save.inventoryByClass[CLS]!.pop();
    expect(search.menuAfterRings(giveRings(save, CLS))).toBe(false);
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("if (said === 'done') return;");
    // Her word as a save action (HOR-7599): the handover the step answers, the same rule.
    expect(game).toContain("return menuAfterRings({ given, waiting }) ? 'menu' : 'done';");
  });
});
