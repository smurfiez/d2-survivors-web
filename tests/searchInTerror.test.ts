// HOR-2230: the Search for Cain never ran in a Terror tier, and until Cain is freed no quest is credited, so a player
// who lives in the tiers had to replay Hell's Act I to free him. Now a Terror tier of Act I (not the Moo Moo Farm) plays
// it as Hell's, a tier running on Hell: the Tree where Treehead falls, the Cairn Stones with Rakanishu, Tristram's trip
// from the tier with its monsters and drops at the tier's level, and the gibbet credited as a Hell rescue (N1, M1 and H1
// at once, three rings at item levels 7, 28 and 49). Akara asks on Hell, the hardest difficulty open.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { INVENTORY, put, roomFor } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { savedRun, type Save } from '../src/game/meta.ts';
import { searchItem } from '../src/game/questItems.ts';
import { questDef, QuestRun } from '../src/game/quests.ts';
import { lastBoss, portalTo } from '../src/game/actPortal.ts';
import { cowTier } from '../src/game/cowTier.ts';
import { tierItemLevel, tierRun } from '../src/game/terror.ts';
import { dropItemLevel } from '../src/game/items.ts';
import type { RunHost } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: () => ({ dead: true }),
}));

const { Director } = await import('../src/game/stage.ts');
const { TRISTRAM_LENGTH } = await import('../src/game/acts/tristram.ts');
const { akaraRing, akaraWord, campSearch, giveRings, owedRings, RAKANISHU, SearchWatch, stonesFor, TREEHEAD, treeFor } = await import('../src/game/cainSearch.ts');

const CLS: ClassName = 'sorceress';
const game = readFileSync('src/game/Game.ts', 'utf8');

/** A save whose sorceress is past Hell's Baal: Hell open, the tiers too, Cain still in Tristram. */
const pastHell = (): Save =>
  ({
    version: 9,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { [CLS]: 'hell' },
    baalSlain: { [CLS]: 'hell' },
    terror: { [CLS]: { open: 6, best: 5, offers: [] } },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
  }) as unknown as Save;

function carry(save: Save, item: Item) {
  const bag = (save.inventoryByClass[CLS] ??= []);
  put(bag, item, roomFor(bag, item, INVENTORY)!);
}

const named = (name: string, life = 0): Enemy => ({ name, dead: false, life, x: 100, y: 50 }) as unknown as Enemy;

/** A tier run's world, as a tier plays: on Hell, at the tier's monster level, in act `act`. */
const tierWorld = (act: number, extra: Partial<World> = {}) => ({ act, difficulty: 'hell', terror: tierRun(5), ...extra }) as unknown as World;

/** What a Treehead slain in `world` leaves, through the Search's watch with the save's own finds. */
function treeheadFalls(save: Save, world: World) {
  const trees: number[][] = [];
  const watch = new SearchWatch({ tree: () => treeFor(save, CLS, world.difficulty), stones: () => stonesFor(save, CLS, world.difficulty) }, (x, y) => trees.push([x, y]), () => {});
  const treehead = named(TREEHEAD, 6000);
  world.boss = treehead;
  watch.update(world);
  const held = !!treehead.questHeld;
  treehead.life = 0;
  treehead.dead = true;
  watch.update(world);
  return { trees, held };
}

describe('in a Terror tier of Act I', () => {
  test("Treehead's fall leaves the Tree and its Scroll, as on Hell, and he holds his ground till then (HOR-2094)", () => {
    const save = pastHell();
    const { trees, held } = treeheadFalls(save, tierWorld(0));
    expect(trees).toEqual([[100, 50]]);
    expect(held).toBe(true);
  });

  test("Rakanishu's raises the Cairn Stones for the Key carried, held as Treehead is", () => {
    const save = pastHell();
    carry(save, searchItem('key'));
    const stones: number[][] = [];
    const world = tierWorld(0);
    const watch = new SearchWatch({ tree: () => treeFor(save, CLS, world.difficulty), stones: () => stonesFor(save, CLS, world.difficulty) }, () => {}, (x, y) => stones.push([x, y]));
    const rakanishu = named(RAKANISHU, 900);
    world.boss = rakanishu;
    watch.update(world);
    expect(rakanishu.questHeld).toBe(true);
    rakanishu.life = 0;
    rakanishu.dead = true;
    watch.update(world);
    expect(stones).toEqual([[100, 50]]);
  });

  test('not the Moo Moo Farm (the Cow tier), and no tier of another act', () => {
    const save = pastHell();
    expect(treeheadFalls(save, tierWorld(0, { farm: true, terror: tierRun(5, [], true) })).trees).toEqual([]);
    for (const act of [1, 2, 3, 4]) expect(treeheadFalls(save, tierWorld(act)).trees, `act ${act}`).toEqual([]);
  });

  test("none for a class that freed Cain on Hell already: the tier's is Hell's Search", () => {
    const save = pastHell();
    save.cain = { freed: CLS, quests: { [CLS]: { N1: 'g', M1: 'g', H1: 'g' } } };
    expect(treeheadFalls(save, tierWorld(0)).trees).toEqual([]);
  });
});

describe("Tristram's trip from a tier", () => {
  test('its end leads back to Act I, not to the tier\'s screen, and it is no Cow tier', () => {
    const world = tierWorld(0, { farm: true, tristram: true });
    expect(lastBoss(world)).toBe(false);
    expect(portalTo(world, ['I', 'II', 'III', 'IV', 'V'])).toBe('Act I');
    expect(cowTier(world)).toBe(false);
    // The tier's own last boss and the Cow tier as ever.
    expect(lastBoss(tierWorld(0))).toBe(true);
    expect(cowTier(tierWorld(0, { farm: true }))).toBe(true);
  });

  test("its monsters and drops at the tier's level, and back in Act I the tier's drops again", () => {
    expect(game).toMatch(/const level = \{ level: world\.terror\?\.level \?\? dropItemLevel\(/);
    const world = {
      ...tierWorld(0),
      time: 220,
      actStart: 0,
      kills: 0,
      player: { x: 0, y: 0, level: 90 },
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
    world.itemLevel = tierItemLevel(world.terror!.level);
    const director = new Director(world);
    director.ready(world);
    director.enterFarm(world, { level: world.terror!.level, normal: 9, share: 1 }, true);
    expect(world.itemLevel).toBe(90);
    director.leaveFarm(world);
    expect(world.itemLevel).toBe(90);
    expect(world.terror?.tier).toBe(5);
  });

  test("there and back as Game.travel goes (HOR-2328): the tier stays, Tristram at its level, Act I's item level back, no clear, and Save and Exit there keeps Act I's start", () => {
    // Game.travel('tristram') and ('back'), step by step: the run saved as Act I began, Tristram entered at the tier's
    // level, and out again.
    // A ?terror= test run is never saved (HOR-558): its trip to Tristram mustn't write it over the class's saved run.
    expect(game).toContain("if (!this.terrorDebug) attempt('travel: run save', () => this.runSaver.actBegan(world.act + 1, this.pendingChests.length));\n        const level = { level: world.terror?.level ?? dropItemLevel(");
    expect(game).toContain("} else if (to === 'back') attempt('travel: back from the farm', () => this.director.leaveFarm(world));");
    const save = pastHell();
    const world = {
      ...tierWorld(0),
      time: 0,
      actStart: 0,
      kills: 0,
      belt: null,
      player: { x: 0, y: 0, level: 90, revives: 0 },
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
    // A tier of Act I as Game.enterTier sets it: tier 5, its monster level, an affix, what drops rolling at the level.
    world.terror = tierRun(5, ['nobelt']);
    world.itemLevel = tierItemLevel(world.terror.level);
    const tier = structuredClone(world.terror);
    const actItemLevel = world.itemLevel;
    // The run as Game keeps it (Game.ts runHost): a tier run carries its tier.
    const counters = { xp: 0, level: 90, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 0, pastBaal: 2, terror: 5 };
    const build = { level: 90, skills: [], passives: {}, banished: new Set(), attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: [] };
    const saver = new RunSaver(() => save, { world, build, cls: () => CLS, difficulty: () => 'hell', run: () => counters } as unknown as RunHost);
    const director = new Director(world);
    director.ready(world);
    // Act I began at 0 and was saved there (travel's run save); 220 s in she takes the stones' portal.
    saver.actBegan(1, 0);
    world.time = 220;
    saver.actBegan(world.act + 1, 0);
    const level = { level: world.terror?.level ?? dropItemLevel(world.act, world.time - world.actStart, world.difficulty), normal: dropItemLevel(world.act, world.time - world.actStart), share: 1 };
    director.enterFarm(world, level, true);
    director.ready(world);
    // In Tristram: the tier as it was, its monsters (enemies.ts reads world.terror.level) and drops at the tier's level.
    expect(world.tristram).toBe(true);
    expect(world.terror).toEqual(tier);
    expect(world.farmLevel?.level).toBe(tier.level);
    expect(world.itemLevel).toBe(tierItemLevel(tier.level));
    expect(cowTier(world)).toBe(false);
    // Save and Exit there (its checkpoint): the run is saved at Act I's start, the tier with it, not at Tristram's.
    saver.checkpoint();
    const kept = savedRun(save, CLS);
    expect(kept?.act).toBe(1);
    expect(kept?.time).toBe(0);
    expect(kept?.difficulty).toBe('hell');
    expect(kept?.run.terror).toBe(5);
    // Tristram's end, its two minutes run out: an act cleared, but not the tier's last boss, so no tier is won.
    world.events = [];
    world.time += TRISTRAM_LENGTH + 1;
    director.update(world, 1 / 60);
    expect(world.events.some((e) => e.type === 'actCleared')).toBe(true);
    expect(lastBoss(world)).toBe(false);
    expect(portalTo(world, ['I', 'II', 'III', 'IV', 'V'])).toBe('Act I');
    // Back: Act I where she left it, the tier as it was, its item level back, its act not cleared.
    director.leaveFarm(world);
    expect(world.tristram).toBeUndefined();
    expect(world.farm).toBeUndefined();
    expect(world.farmLevel).toBeUndefined();
    expect(world.act).toBe(0);
    expect(world.time - world.actStart).toBe(220);
    expect(world.terror).toEqual(tier);
    expect(world.itemLevel).toBe(actItemLevel);
    expect(director.done).toBe(false);
    expect(lastBoss(world)).toBe(true);
    expect(save.terror?.[CLS]).toEqual({ open: 6, best: 5, offers: [] });
    // And the saved run still Act I's start.
    saver.checkpoint();
    expect(savedRun(save, CLS)?.act).toBe(1);
    expect(savedRun(save, CLS)?.time).toBe(0);
  });

  test('balanced as Act I, not as the Cow tier; Tristram named as Tristram', () => {
    const enemies = readFileSync('src/game/enemies.ts', 'utf8');
    // Its act's (the farm alone the Cow tier's), the Pandemonium levels' and Uber Tristram's their own (HOR-6202).
    expect(enemies).toContain('tierBalance(world.act, !!world.farm && !world.tristram, terrorRun?.uber, !!terrorRun?.finale)');
    expect(game).toContain('if (farm && this.world.terror && !this.world.tristram) {');
  });
});

describe('the gibbet in a tier', () => {
  test('a counted rescue frees Cain for every hero and marks N1, M1 and H1 at once: three rings, 7, 28 and 49', () => {
    const save = pastHell();
    let writes = 0;
    const quests = new QuestRun({ save, cls: () => CLS, counts: () => true, build: () => ({ evolutions: 0 }), write: () => void writes++ });
    const world = tierWorld(0, { time: 0, farm: true, tristram: true });
    quests.actStarted(world);
    quests.cainFreed(world);
    expect(save.cain?.freed).toBe(CLS);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'o', M1: 'o', H1: 'o' });
    expect(writes).toBeGreaterThan(0);
    expect(owedRings(save, CLS)).toEqual(['N1', 'M1', 'H1']);
    expect(akaraWord(save, CLS)).toBe('ring');
    const levels: number[] = [];
    const { given } = giveRings(save, CLS, (id, cls) => (levels.push(questDef(id).ringLevel!), akaraRing(id, cls)));
    expect(given.map((ring, i) => [ring.rarity, levels[i]])).toEqual([
      ['magic', 7],
      ['rare', 28],
      ['rare', 49],
    ]);
    expect(save.cain?.quests?.[CLS]).toEqual({ N1: 'g', M1: 'g', H1: 'g' });
  });

  test("Akara asks on Hell for a class past Hell's Baal, the hardest difficulty open", () => {
    expect(campSearch(pastHell(), CLS)).toBe('hell');
    expect(akaraWord(pastHell(), CLS)).toBe('ask');
  });

  test("Game plays the Search in a tier: startSearch no longer turns it off there", () => {
    const start = game.slice(game.indexOf('  private startSearch() {'), game.indexOf('  private giveSearchItem() {'));
    expect(start).toContain('const plays = () => !this.tainted || DEBUG.inifuss !== null;');
    expect(start).not.toMatch(/world\.terror/);
  });
});
