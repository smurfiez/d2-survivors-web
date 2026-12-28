// HOR-3194: the Shattered Light. Ten Worldstone Shards placed by the run's seed (shards.ts), one at a time on reachable
// open ground at their distance and odds; taken by walking onto them, the save's count kept across a reload and a death
// (quests.ts LightRecord); the Quest Log's fifth tab dark until the first; Tyrael after Baal only with all ten, once;
// his wings the whole save's, worn hero by hero; old saves read as they were; and nothing a stat or the leaderboard sees.
import { readFileSync } from 'node:fs';
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';

const sounds = vi.hoisted(() => [] as string[]);
vi.mock('../src/game/audio.ts', () => ({ play: (key: string) => void sounds.push(key), loadSounds: () => {} }));
// Its line over the hero needs D2's fonts: a plain sprite stands in.
vi.mock('../src/game/worldText.ts', () => ({ worldLabel: () => new Sprite(Texture.EMPTY) }));

const { along, nextShard, SCREEN, SHARD_COUNT, SHARD_LINES, shardBand, shardCanLie, shardPlan, screensOff } = await import('../src/game/shards.ts');
const { grantWings, readLight, shardsFound, takeShard, wearWings, wingsGranted, wingsWorn } = await import('../src/game/quests.ts');
const { ShardScene } = await import('../src/game/shardView.ts');
const { tyraelByExits, tyraelDue, tyraelSpot, TYRAEL_ROOM } = await import('../src/game/tyrael.ts');
const { lightEntry, questLogView } = await import('../src/game/questLog.ts');
const { wingsPose, turnBetween } = await import('../src/game/wings.ts');
const { lightProblem, saveProblems } = await import('../src/game/saveCheck.ts');
const { loadSave, readSaveCode, saveCode, writeSave } = await import('../src/game/meta.ts');
type Save = import('../src/game/meta.ts').Save;
type ShardHost = import('../src/game/shardView.ts').ShardHost;
type World = import('../src/game/types.ts').World;

const KEY = 'd2-survivors/save/v1';

/** An empty save of this version. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 13,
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

const NORMAL_I = { act: 0, difficulty: 'normal' as const, tier: 0 };

describe('where a shard lies', () => {
  test('the same seed lays the same shard the same way; another seed another way', () => {
    const a = shardPlan(12345, NORMAL_I, 0);
    expect(a).not.toBeNull();
    expect(shardPlan(12345, NORMAL_I, 0)).toEqual(a);
    expect(shardPlan(54321, NORMAL_I, 0)).not.toEqual(a);
    // Each act and tier its own.
    expect(shardPlan(12345, { act: 0, difficulty: 'normal', tier: 3 }, 0)).not.toEqual(a);
  });

  test('only the next one, in its acts: 1 in Act I, 2-5 in Acts II-V, 6-10 on Nightmare or Hell; any in a tier', () => {
    expect(nextShard(0)).toBe(1);
    expect(nextShard(9)).toBe(10);
    expect(nextShard(10)).toBeNull();
    expect(shardCanLie(1, NORMAL_I)).toBe(true);
    expect(shardCanLie(1, { act: 1, difficulty: 'hell', tier: 0 })).toBe(false);
    for (let n = 2; n <= 5; n++) {
      for (let act = 0; act < 5; act++) expect(shardCanLie(n, { act, difficulty: 'normal', tier: 0 })).toBe(act === n - 1);
    }
    for (let n = 6; n <= 10; n++) {
      expect(shardCanLie(n, { act: 2, difficulty: 'normal', tier: 0 })).toBe(false);
      expect(shardCanLie(n, { act: 2, difficulty: 'nightmare', tier: 0 })).toBe(true);
      expect(shardCanLie(n, { act: 0, difficulty: 'hell', tier: 0 })).toBe(true);
    }
    // A Terror tier, whatever its act: every shard.
    for (let n = 1; n <= SHARD_COUNT; n++) expect(shardCanLie(n, { act: 3, difficulty: 'hell', tier: 7 })).toBe(true);
    // The plan is the next one's: shard 3 in Act III once two are found, none in Act II.
    expect(shardPlan(7, { act: 2, difficulty: 'normal', tier: 0 }, 2)?.shard).toBe(3);
    expect(shardPlan(7, { act: 1, difficulty: 'normal', tier: 0 }, 2)).toBeNull();
    expect(shardPlan(7, { act: 0, difficulty: 'hell', tier: 4 }, 10)).toBeNull();
  });

  test('each lies at its distance: about 1.5 screens, 3-5, and 6-10 at 3-5 with a guard', () => {
    for (let seed = 1; seed < 300; seed++) {
      const one = shardPlan(seed, NORMAL_I, 0)!;
      expect(one.screens).toBeGreaterThanOrEqual(1.3);
      expect(one.screens).toBeLessThanOrEqual(1.7);
      expect(one.guarded).toBe(false);
      const three = shardPlan(seed, { act: 2, difficulty: 'nightmare', tier: 0 }, 2)!;
      expect(three.screens).toBeGreaterThanOrEqual(3);
      expect(three.screens).toBeLessThanOrEqual(5);
      expect(three.guarded).toBe(false);
      const eight = shardPlan(seed, { act: 4, difficulty: 'hell', tier: 0 }, 7)!;
      expect(eight.screens).toBeGreaterThanOrEqual(3);
      expect(eight.screens).toBeLessThanOrEqual(5);
      expect(eight.guarded).toBe(true);
    }
    // A spot that many screens off lies that many screens off, 800 units a screen across and 600 down.
    const spot = along({ x: 100, y: -50 }, { angle: 0.7, screens: 4 });
    expect(screensOff(spot, { x: 100, y: -50 })).toBeCloseTo(4, 6);
    expect(Math.abs(spot.x - 100)).toBeLessThanOrEqual(4 * SCREEN.width);
  });

  test('every shard lies every run of an act or tier it can lie in until found', () => {
    for (let seed = 0; seed < 4000; seed++) {
      expect(shardPlan(seed * 7919, NORMAL_I, 0)).not.toBeNull();
      expect(shardPlan(seed * 7919, { act: 1, difficulty: 'hell', tier: 0 }, 5)).not.toBeNull();
      expect(shardPlan(seed * 7919, { act: 3, difficulty: 'nightmare', tier: 6 }, 9)).not.toBeNull();
    }
    for (let n = 1; n <= SHARD_COUNT; n++) expect(shardBand(n).chance).toBe(1);
  });

  test('each shard has its own line', () => {
    expect(SHARD_LINES).toHaveLength(SHARD_COUNT);
    expect(new Set(SHARD_LINES).size).toBe(SHARD_COUNT);
  });
});

/** A world as the shard reads it: the hero at (0, 0), the art's four gems, a layer. */
function world(changes: Partial<World> = {}): World {
  return {
    time: 0,
    actStart: 0,
    act: 0,
    difficulty: 'normal',
    player: { x: 0, y: 0, life: 100 },
    layer: new Container(),
    art: { gems: [Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY] },
    view: { halfW: 400, halfH: 300 },
    ...changes,
  } as unknown as World;
}

/** The run's side of it: a save, a seed, the clear ground it's moved onto, the guard it calls up. */
function host(save: Save, changes: Partial<ShardHost> = {}) {
  const calls = { clear: 0, guard: 0 };
  const h: ShardHost = {
    place: () => ({ act: 0, difficulty: 'normal', tier: 0 }),
    seed: () => 99,
    found: () => shardsFound(save),
    take: () => takeShard(save),
    clear: (at) => {
      calls.clear++;
      return { x: at.x + 5, y: at.y };
    },
    guard: () => void calls.guard++,
    ...changes,
  };
  return { h, calls };
}

describe('the shard on the field', () => {
  test('it lies from its moment, is moved onto open ground she can reach as she nears it, and walking onto it takes it', () => {
    const save = emptySave();
    const { h, calls } = host(save);
    const scene = new ShardScene(h);
    const w = world();
    scene.update(w, 0.1);
    const plan = scene.planned!;
    expect(plan.shard).toBe(1);
    expect(scene.at).toBeNull();
    w.time = plan.at + 0.1;
    scene.update(w, 0.1);
    const laid = scene.at!;
    expect(screensOff(laid, w.player)).toBeCloseTo(plan.screens, 3);
    // Not yet near: where it lies isn't settled, and nothing is drawn.
    expect(calls.clear).toBe(0);
    // She walks up to it: settled onto clear ground (Host.clear), then taken as she stands on it.
    w.player.x = laid.x - 200;
    w.player.y = laid.y;
    scene.update(w, 0.1);
    expect(calls.clear).toBe(1);
    const settled = scene.at!;
    expect(settled.x).toBe(laid.x + 5);
    expect(scene.light()).not.toBeNull();
    w.player.x = settled.x;
    w.player.y = settled.y;
    scene.update(w, 0.1);
    expect(scene.at).toBeNull();
    expect(shardsFound(save)).toBe(1);
    expect(scene.saying).toBe('up');
    expect(sounds).toContain('quest.done');
    // One an act: the same act lays no second.
    scene.update(w, 60);
    expect(scene.at).toBeNull();
    expect(shardsFound(save)).toBe(1);
  });

  test('its beam shows only while the shard is on the screen, so it never points to one past the edge (HOR-4928)', () => {
    const { h } = host(emptySave());
    const scene = new ShardScene(h);
    const w = world();
    scene.update(w, 0.1);
    w.time = scene.planned!.at + 0.1;
    scene.update(w, 0.1);
    const laid = scene.at!;
    w.player.x = laid.x - 100;
    w.player.y = laid.y;
    scene.update(w, 0.1);
    const beam = (scene as unknown as { beam: Container }).beam;
    expect(beam.visible).toBe(true);
    expect(beam.alpha).toBeGreaterThan(0.5);
    // She walks on up: the shard lies past the bottom of her view, and its beam is gone with it.
    w.player.y = scene.at!.y - w.view.halfH - 20;
    scene.update(w, 0.1);
    expect(beam.alpha).toBe(0);
  });

  test('a far shard calls up its champion pack as she nears it, once', () => {
    const save = emptySave({ light: { shards: 5 } });
    // A Hell act whose seed rolls shard 6.
    let seed = 0;
    while (!shardPlan(seed, { act: 1, difficulty: 'hell', tier: 0 }, 5)) seed++;
    const { h, calls } = host(save, { place: () => ({ act: 1, difficulty: 'hell', tier: 0 }), seed: () => seed });
    const scene = new ShardScene(h);
    const w = world({ act: 1, difficulty: 'hell' });
    scene.update(w, 0.1);
    w.time = scene.planned!.at + 1;
    scene.update(w, 0.1);
    const at = scene.at!;
    expect(calls.guard).toBe(0);
    w.player.x = at.x - SCREEN.width;
    w.player.y = at.y;
    scene.update(w, 0.1);
    scene.update(w, 0.1);
    expect(calls.guard).toBe(1);
  });

  test('a new act plans anew; the farm and Tristram hold it unseen; a run that counts for nothing takes none', () => {
    const save = emptySave();
    const { h } = host(save, { take: () => null });
    const scene = new ShardScene(h);
    const w = world();
    scene.update(w, 0.1);
    w.time = scene.planned!.at + 0.1;
    scene.update(w, 0.1);
    const at = scene.at!;
    w.farm = true;
    scene.update(w, 0.1);
    expect(scene.at).toEqual(at);
    w.farm = false;
    w.player.x = at.x;
    w.player.y = at.y;
    scene.update(w, 0.1);
    scene.update(w, 0.1);
    // Taken, its line said, but the save's count stands: a dev build's run, or a play parameter's.
    expect(scene.at).toBeNull();
    expect(shardsFound(save)).toBe(0);
  });
});

describe('the save', () => {
  test('the count is kept across a reload and a death: it is the save’s, not the run’s', () => {
    const save = emptySave();
    takeShard(save);
    takeShard(save);
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(loaded.light).toEqual({ shards: 2 });
    // A death ends the run; the save's record is untouched by it (nothing of the run holds a shard).
    expect(shardsFound(loaded)).toBe(2);
  });

  test('read strictly: whole shards 1-10, the wings true, worn heroes known classes; the rest dropped', () => {
    const classes = ['sorceress', 'amazon'] as const;
    expect(readLight(undefined, classes)).toBeUndefined();
    expect(readLight({ shards: 0 }, classes)).toBeUndefined();
    expect(readLight({ shards: 11 }, classes)).toBeUndefined();
    expect(readLight({ shards: 2.5 }, classes)).toBeUndefined();
    expect(readLight({ shards: 4, wings: 'yes', junk: 1 }, classes)).toEqual({ shards: 4 });
    expect(readLight({ shards: 10, wings: true, worn: { sorceress: true, amazon: 1, nobody: true } }, classes)).toEqual({ shards: 10, wings: true, worn: { sorceress: true } });
    // Worn without the wings is nothing.
    expect(readLight({ shards: 10, worn: { sorceress: true } }, classes)).toEqual({ shards: 10 });
  });

  test('an old save without it loads as it was; a code carries it', async () => {
    const old = emptySave({ gold: 1234 });
    localStorage.setItem(KEY, JSON.stringify(old));
    const loaded = loadSave('sorceress');
    expect(loaded.light).toBeUndefined();
    expect(loaded.gold).toBe(1234);
    const save = emptySave({ gold: 5, light: { shards: 10, wings: true, worn: { amazon: true } } });
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.light).toEqual({ shards: 10, wings: true, worn: { amazon: true } });
  });

  test('the wings with fewer than ten shards are a save editor’s: the rule checks mark it', () => {
    expect(lightProblem(emptySave({ light: { shards: 10, wings: true } }))).toBeNull();
    expect(lightProblem(emptySave({ light: { shards: 3, wings: true } }))).toMatch(/3 shards/);
    expect(saveProblems(emptySave({ light: { shards: 3, wings: true } }))).toContain('the wings with 3 shards');
    expect(saveProblems(emptySave({ light: { shards: 4 } }))).toEqual([]);
  });
});

describe('the Quest Log', () => {
  test('its tab is dark until the first shard, then holds the Shattered Light, its line, then where to go', () => {
    expect(questLogView(emptySave(), 'sorceress').tabs).toHaveLength(4);
    expect(lightEntry(emptySave())).toBeNull();
    const one = questLogView(emptySave({ light: { shards: 1 } }), 'sorceress');
    expect(one.tabs).toHaveLength(5);
    expect(one.tabs[4]).toMatchObject({ name: 'The Shattered Light', open: true });
    expect(one.tabs[4].quests[0]).toMatchObject({ state: 'underway', condition: 'A shard of light found. Others lie scattered across the world, off the beaten path.', status: 'Shards found: 1 of 10' });
    expect(lightEntry(emptySave({ light: { shards: 10 } }))!.condition).toBe('Bring the Shattered Light to the Worldstone Chamber, and defeat the Lord of Destruction there.');
    expect(lightEntry(emptySave({ light: { shards: 10, wings: true } }))).toMatchObject({ state: 'done', status: 'Quest completed.', reward: { text: "Reward: Tyrael's Wings" } });
  });
});

describe('Tyrael and his wings', () => {
  const baal = { act: 4 };
  test('he waits after Baal only with all ten, and only once', () => {
    expect(tyraelDue(emptySave({ light: { shards: 9 } }), baal)).toBe(false);
    const save = emptySave({ light: { shards: 10 } });
    expect(tyraelDue(save, baal)).toBe(true);
    // Not after another act's boss, the Cow King, or a tier of another act; a tier of Act V's Baal, yes.
    expect(tyraelDue(save, { act: 3 })).toBe(false);
    expect(tyraelDue(save, { act: 4, farm: true })).toBe(false);
    expect(tyraelDue(save, { act: 2, terror: {} })).toBe(false);
    expect(tyraelDue(save, { act: 4, terror: {} })).toBe(true);
    expect(grantWings(save, 'sorceress')).toBe(true);
    expect(tyraelDue(save, baal)).toBe(false);
    expect(grantWings(save, 'sorceress')).toBe(false);
  });

  test('the wings are the whole save’s, worn hero by hero', () => {
    const save = emptySave({ light: { shards: 10 } });
    expect(grantWings(emptySave({ light: { shards: 9 } }), 'sorceress')).toBe(false);
    wearWings(save, 'amazon', true);
    expect(wingsWorn(save, 'amazon')).toBe(false);
    grantWings(save, 'sorceress');
    expect(wingsGranted(save)).toBe(true);
    expect(wingsWorn(save, 'sorceress')).toBe(true);
    expect(wingsWorn(save, 'amazon')).toBe(false);
    wearWings(save, 'amazon', true);
    wearWings(save, 'sorceress', false);
    expect(wingsWorn(save, 'amazon')).toBe(true);
    expect(wingsWorn(save, 'sorceress')).toBe(false);
    expect(save.light).toEqual({ shards: 10, wings: true, worn: { amazon: true } });
  });

  test('they turn with her: behind her facing the camera, over her back facing away, narrowed side-on, mirrored left', () => {
    const down = wingsPose(Math.PI / 2);
    expect(down.away).toBe(false);
    expect(down.across).toBeCloseTo(0.44);
    expect(wingsPose(-Math.PI / 2).away).toBe(true);
    const right = wingsPose(0);
    expect(right.across).toBeCloseTo(0.44 * 0.42);
    expect(wingsPose(Math.PI).across).toBeCloseTo(-0.44 * 0.42);
    // The turn eases the shortest way round.
    expect(turnBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });

  test('nothing a stat or the leaderboard sees: the record and the stats never read them', () => {
    for (const file of ['src/game/leaderboard.ts', 'src/game/heroStats.ts', 'src/game/player.ts']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/wings|shard|Save\['light'\]|\.light\b(?!ing)/i);
    }
    for (const file of ['src/game/wings.ts', 'src/game/shards.ts', 'src/game/shardView.ts', 'src/game/tyrael.ts']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/from '\.\/(heroStats|leaderboard|upgrades|combat)\.ts'/);
    }
  });
});

// HOR-8944 (three Korean reports, 1-5 Dec): all ten shards, Baal killed in a Terror tier of Act V, and no Tyrael. A Pit
// tier's end opens its row of portals (HOR-8286, Game.ts openExits), which never brought him: only the campaign's one
// red portal did. He stands by the blue portal now, Larzuk on its other side, and is walked up to as by Baal's portal.
describe("Tyrael after a Terror tier's Baal (HOR-8944)", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  const method = (name: string) => {
    const start = game.indexOf(`\n  private ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return game.slice(start, game.indexOf('\n  }\n', start));
  };

  test("a tier's end opens its portals in a row, and with all ten he stands by them", () => {
    // The tier's end takes the row's path, never the campaign's one portal ...
    expect(method('exitsHere')).toContain('!!world.terror && !world.training && lastBoss(world)');
    // ... so the row must bring him, as the one portal does.
    const open = method('openExits');
    expect(open).toContain('if (!world.siege && !world.craft && tyraelDue(this.save, world))');
    expect(open).toContain('clearing.tyrael = new TyraelView(world, at.x, at.y);');
    expect(open).toContain('clearing.tyraelWalkUp = new SmithWalkUp();');
  });

  test('walked up to, clicked or called with the pad there too, he speaks', () => {
    expect(method('waitAtExits')).toContain('this.tendTyrael(dt);');
    expect(method('waitForPortal')).toContain('this.tendTyrael(dt);');
    expect(method('tendTyrael')).toContain('this.tyraelSpeaks(tyrael)');
    const pad = method('padInteract');
    const exits = pad.slice(pad.indexOf('const exits = this.clearing?.exits;'), pad.indexOf('return this.takeExit(nearest);'));
    expect(exits).toContain('this.clearing?.tyraelWalkUp?.padCalls(far(tyrael), far(gate))');
  });

  test('beside the blue portal, on the side away from Larzuk, kept in view', () => {
    const view = { x: 1000, y: 1000, halfW: 640, halfH: 360 };
    const blue = { x: 1000, y: 900 };
    // Larzuk to its right: Tyrael to its left, as far off, on its line.
    expect(tyraelByExits(blue, { x: 1200, y: 900 }, view)).toEqual({ x: 800, y: 900 });
    expect(tyraelByExits(blue, { x: 800, y: 900 }, view)).toEqual({ x: 1200, y: 900 });
    // Never past the room his wings and name need inside the screen.
    const edge = tyraelByExits({ x: 1450, y: 900 }, { x: 1250, y: 900 }, view);
    expect(edge.x).toBe(view.x + view.halfW - TYRAEL_ROOM.side);
    // With no smith, beside it as by Baal's portal.
    expect(tyraelByExits(blue, null, view)).toEqual(tyraelSpot(blue, view));
  });
});
