// A kept hero's build reset and re-drafted (HOR-1127, Akara's in the camp: HOR-1133). The reset gives back every pick
// (skills, passives, +1 to a tree) to re-draft and the attribute picks as stat points to spend, keeps her level, and
// is a snapshot the save still reads; the re-draft's cards carry a few levels each, so an 80-level hero's take some 27
// screens; Akara's is free once a start, then resetPrice (rising with each paid one, tests/resetPrice.test.ts).
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { ALL_SKILLS as SKILLS, kitFor, type ClassName, type PassiveId, type SkillId } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { freeReset, bankHero, keptHero as bankOf, loadSave, readSaveCode, redraftBuild, repairRedrafts, RESET_PRICE_FIRST, resetHero, resetView, saveCode, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyBuild, goOnPastBaal, readSnapshot, redraftWritten, resetSnapshot, savedBuild, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, applyRedraft, ATTRIBUTE_POINTS, choiceKey, describeRedraft, fillableSlots, heldOnTree, heldPicks, newBuild, openChest, passiveSlots, PASSIVES, redraftChoices, redraftRoom, rollChoices, skillSlots, type Build, type Choice } from '../src/game/upgrades.ts';
import { openTerror } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

/** A run's host without Pixi, as tests/snapshotStart.test.ts has it. */
function fakeHost(cls: ClassName) {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  host.reset();
  return host;
}

/**
 * `cls`'s hero as Normal's Baal falls after `levels` levels, each card picked at random and a chest now and then. With
 * `slots`, a build of that many skill and passive slots (Hell's 10); with `banished`, those cards banished all along.
 */
function keptHero(cls: ClassName, levels: number, seed = 7, { slots, banished = [] }: { slots?: number; banished?: string[] } = {}): SavedRun {
  seedRandom(seed);
  const host = fakeHost(cls);
  const { world, build } = host;
  if (slots !== undefined) build.slots = slots;
  for (const key of banished) build.banished.add(key);
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
  world.time = 1800;
  return JSON.parse(JSON.stringify(takeSnapshot(host)));
}

const save = (snapshot: SavedRun, gold = 0): Save =>
  ({
    version: 8,
    gold,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { sorceress: 'nightmare' },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    heroes: { sorceress: { kept: snapshot } },
  }) as Save;

describe('a kept hero reset (HOR-1127)', () => {
  test('every pick comes back to re-draft, her attribute picks as stat points, her level kept: a snapshot the save reads', () => {
    const hero = keptHero('sorceress', 70);
    expect(readSnapshot(hero, 'sorceress', 'nightmare', true)).not.toBeNull();
    const kit = kitFor('sorceress')!;
    const picks = heldPicks(kit, hero.build);
    expect(picks).toBeGreaterThan(40);
    const reset = resetSnapshot(hero, kit);
    expect(readSnapshot(JSON.parse(JSON.stringify(reset)), 'sorceress', 'nightmare', true)).not.toBeNull();
    expect(reset.run.redraft).toBe(picks);
    expect(reset.run.level).toBe(hero.run.level);
    expect(reset.build.skills).toEqual([]);
    expect(reset.build.passives).toEqual({});
    expect(reset.build.trees).toEqual([0, 0, 0]);
    const banks = (h: string[]) => h.filter((s) => s === 'bank').length;
    const attributePicks = hero.build.history.filter((s) => s.startsWith('attribute:')).length;
    expect(reset.build.unspent ?? 0).toBe(ATTRIBUTE_POINTS * (banks(hero.build.history) + attributePicks));
    expect(reset.build.history.filter((s) => s === 'level').length).toBe(hero.build.history.filter((s) => s === 'level').length);
  });

  test('a re-draft places her picks in cards that take what they offer to its max, a screen each, every slot filled, ending a hero the save reads', () => {
    const hero = resetSnapshot(keptHero('sorceress', 78), kitFor('sorceress')!);
    const kit = kitFor('sorceress')!;
    const owedAtStart = hero.run.redraft!;
    const host = fakeHost('sorceress');
    const build = newBuild(kit, 'nightmare');
    applyBuild(build, hero.build);
    build.slots = 8;
    build.level = hero.run.level;
    let owed = owedAtStart;
    let screens = 0;
    let evolved = 0;
    while (screens < 200) {
      const choices = redraftChoices(build, owed);
      if (choices.length === 0) break;
      const { choice, levels } = choices[0];
      owed -= applyRedraft(build, host.world, choice, levels).placed;
      screens++;
      // An evolution comes first (HOR-2302): a screen of its own.
      if (choice.type === 'evolve') evolved++;
      // What it took is at its max, unless the picks left were only enough for her free slots (HOR-2302).
      const kept = owed <= fillableSlots(build);
      if (choice.type === 'skill') expect(kept || build.skills.find((s) => s.id === choice.id)!.level === SKILLS[choice.id].maxLevel).toBe(true);
      if (choice.type === 'passive') expect(kept || build.passives[choice.id] === PASSIVES[choice.id].maxLevel).toBe(true);
    }
    expect(owed).toBe(0);
    // Every slot full (HOR-2302): 8 and 8.
    expect([build.skills.length, Object.keys(build.passives).length]).toEqual([8, 8]);
    // A screen a skill, passive or tree, not 27 of 3 levels each.
    expect(screens).toBe(build.skills.length + Object.keys(build.passives).length + build.trees.filter((t) => t > 0).length + evolved);
    expect(screens).toBeLessThan(owedAtStart / 2);
    expect(heldPicks(kit, build)).toBe(owedAtStart);
    const done: SavedRun = { ...hero, build: savedBuild(build), run: { ...hero.run, redraft: undefined } };
    delete done.run.redraft;
    expect(readSnapshot(JSON.parse(JSON.stringify(done)), 'sorceress', 'nightmare', true)).not.toBeNull();
  });

  test('a card carries what it offers to its max, as her level allows, and no more than the picks owed', () => {
    const build = newBuild(kitFor('sorceress')!, 'nightmare');
    build.level = 90;
    const levels = (owed: number) => redraftChoices(build, owed).map(({ choice, levels }) => [choice, levels] as const);
    for (const [choice, carried] of levels(100)) {
      if (choice.type === 'skill') expect(carried).toBe(SKILLS[choice.id].maxLevel);
      if (choice.type === 'passive') expect(carried).toBe(PASSIVES[choice.id].maxLevel);
    }
    for (const [, carried] of levels(2)) expect(carried).toBeLessThanOrEqual(2);
    // A level-20 hero's late skill only as far as D2's required level lets it.
    build.level = 20;
    for (const [choice, carried] of levels(100)) if (choice.type === 'skill') expect(carried).toBeLessThanOrEqual(Math.min(SKILLS[choice.id].maxLevel, 20));
  });

  test("Akara's is free once a start, then RESET_PRICE_FIRST gold, and none without the gold", () => {
    const hero = keptHero('sorceress', 40);
    const s = save(hero, RESET_PRICE_FIRST + 5);
    expect(resetView(s, 'sorceress')).toEqual({ start: 'nightmare', level: hero.run.level, redraft: 0 });
    expect(freeReset(s, 'sorceress')).not.toBeNull();
    expect(resetHero(s, 'sorceress')).toBe('free');
    expect(s.gold).toBe(RESET_PRICE_FIRST + 5);
    expect(freeReset(s, 'sorceress')).toBeNull();
    expect(bankOf(s, 'sorceress')!.run.redraft).toBeGreaterThan(0);
    expect(resetHero(s, 'sorceress')).toBe('paid');
    expect(s.gold).toBe(5);
    expect(resetHero(s, 'sorceress')).toBeNull();
  });

  test('a reset of a hero mid-re-draft gives back what she placed and what she still owed', () => {
    const kit = kitFor('sorceress')!;
    const first = resetSnapshot(keptHero('sorceress', 50), kit);
    const again = resetSnapshot(first, kit);
    expect(again.run.redraft).toBe(first.run.redraft);
  });

  test('a new kept hero replaces a reset one, with nothing owed', () => {
    const hero = keptHero('sorceress', 30);
    const s = save(hero);
    resetHero(s, 'sorceress');
    bankHero(s, keptHero('sorceress', 31));
    expect(bankOf(s, 'sorceress')!.run.redraft).toBeUndefined();
  });
});

describe('a re-draft places every pick the reset gave back (HOR-1335)', () => {
  const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

  /**
   * `cls`'s hero kept after `levels` levels (keptHero's draw at `seed`), reset, and re-drafted as Game.redraftKept does:
   * a card from each hand (its first, or one at random) until nothing is owed or nothing has room. What she holds then,
   * what's still owed, and the respec cards taken.
   */
  function redrafted(cls: ClassName, levels: number, seed: number, card: 'first' | 'random') {
    const kit = kitFor(cls)!;
    const hero = resetSnapshot(keptHero(cls, levels, seed), kit);
    const owedAtStart = hero.run.redraft!;
    const host = fakeHost(cls);
    const build = newBuild(kit, 'normal');
    applyBuild(build, hero.build);
    build.level = hero.run.level;
    let owed = owedAtStart;
    let respecs = 0;
    for (let screens = 0; owed > 0 && redraftRoom(build) > 0 && screens < 300; screens++) {
      const choices = redraftChoices(build, owed);
      if (choices.length === 0) break;
      const { choice, levels: carried } = card === 'first' ? choices[0] : choices[Math.floor(simRandom() * choices.length)];
      if (choice.type === 'respec') respecs++;
      owed -= applyRedraft(build, host.world, choice, carried).placed;
    }
    return { owedAtStart, held: heldPicks(kit, build), owed, respecs };
  }

  test('every class, level 74 and 90, first card or any: all she held is placed, none more, respec cards and all', { timeout: 60_000 }, () => {
    let respecs = 0;
    for (const cls of CLASSES) {
      for (const levels of [74, 90]) {
        for (const seed of [1, 2]) {
          for (const card of ['first', 'random'] as const) {
            const r = redrafted(cls, levels, seed, card);
            respecs += r.respecs;
            expect({ cls, levels, seed, card, held: r.held, owed: r.owed }).toEqual({ cls, levels, seed, card, held: r.owedAtStart, owed: 0 });
          }
        }
      }
    }
    // The respec cards ("Replaces X") came up, and cost nothing.
    expect(respecs).toBeGreaterThan(0);
  });

  test("a respec card places no pick: it moves a skill's levels, and those still count", () => {
    const kit = kitFor('amazon')!;
    const host = fakeHost('amazon');
    const build = newBuild(kit, 'normal');
    build.level = 60;
    build.skills = (['magicArrow', 'fireArrow', 'jab', 'powerStrike', 'poisonJavelin', 'coldArrow'] as SkillId[]).map((id) => ({ id, level: 8, cooldown: 0 }));
    const respec: Choice = { type: 'respec', id: 'valkyrie', replaces: 'magicArrow', level: 8, banked: 0 };
    const before = heldPicks(kit, build);
    expect(applyRedraft(build, host.world, respec, 1).placed).toBe(0);
    expect(build.skills[0].id).toBe('valkyrie');
    expect(heldPicks(kit, build)).toBe(before);
  });

  test('a new passive is drawn whatever room it costs: a maxed Sorceress gets Telekinesis back (HOR-6645)', () => {
    const build = newBuild(kitFor('sorceress')!, 'normal');
    build.level = 90;
    const room = redraftRoom(build);
    // Six skills of 8 levels, six passives of 5 and three trees of 3: Telekinesis's 5 (HOR-6654) fill a slot as any other's.
    expect(room).toBe(6 * 8 + 6 * 5 + 3 * 3);
    const telekinesis = (owed: number) => {
      let seen = 0;
      for (let i = 0; i < 300; i++) seen += redraftChoices(build, owed).filter(({ choice }) => choice.type === 'passive' && choice.id === 'telekinesis').length;
      return seen;
    };
    seedRandom(11);
    expect(telekinesis(4)).toBeGreaterThan(0);
    expect(telekinesis(room)).toBeGreaterThan(0);
  });

  test('a maxed Necromancer gets Telekinesis back for Dim Vision, and still ends with every slot full (HOR-6645)', () => {
    const kit = kitFor('necromancer')!;
    const host = fakeHost('necromancer');
    const build = newBuild(kit, 'hell');
    build.level = 99;
    build.slots = 10;
    // A maxed hero owes the whole room back: before, Telekinesis (3 levels where a passive slot held 5) was never drawn.
    let owed = redraftRoom(build);
    owed -= applyRedraft(build, host.world, { type: 'skill', id: 'dimVision', level: 1 }, 8).placed;
    seedRandom(5);
    let seen = 0;
    for (let i = 0; i < 300; i++) seen += redraftChoices(build, owed).filter(({ choice }) => choice.type === 'passive' && choice.id === 'telekinesis').length;
    expect(seen).toBeGreaterThan(0);
    // Taken to its 5 (HOR-6654), nothing is left owed and the re-draft ends with every slot full.
    owed -= applyRedraft(build, host.world, { type: 'passive', id: 'telekinesis', level: 1, evolves: 'dimVision' }, 5).placed;
    let screens = 0;
    while (screens++ < 200) {
      const choices = redraftChoices(build, owed).filter(({ choice }) => choice.type !== 'evolve');
      if (choices.length === 0) break;
      owed -= applyRedraft(build, host.world, choices[0].choice, choices[0].levels).placed;
    }
    expect(build.skills.length).toBe(skillSlots(build));
    expect(Object.keys(build.passives).length).toBe(passiveSlots(build));
    expect(owed).toBe(0);
  });

  test('a full build has no room left, so what is still owed waits', () => {
    const hero = keptHero('sorceress', 90, 2);
    const build = newBuild(kitFor('sorceress')!, 'normal');
    applyBuild(build, hero.build);
    build.level = hero.run.level;
    expect(build.skills.length).toBe(6);
    expect(Object.keys(build.passives).length).toBe(6);
    for (const s of build.skills) s.level = SKILLS[s.id].maxLevel;
    for (const id of Object.keys(build.passives) as PassiveId[]) build.passives[id] = PASSIVES[id].maxLevel;
    build.trees = [3, 3, 3];
    expect(redraftRoom(build)).toBe(0);
    expect(redraftRoom({ ...build, slots: 8 })).toBeGreaterThan(0);
  });
});

describe("a reset opens every card again, and a hero bricked by her old banishes is repaired on load (HOR-1405)", () => {
  // The player's: a level-99 Assassin with Hell's 10 and 10 slots, who had banished the kicks and Fire Blast in her
  // runs, reset at Akara to take them, and was never offered them.
  const BANISHED = ['skill:dragonTalon', 'skill:fireTrauma', 'skill:fistsOfFire', 'passive:telekinesis'];
  /** Her hero as 20261020.2 kept her: Hell's Baal fallen at level 99, with the cards her runs banished. */
  const playerHero = (): SavedRun => {
    const hero = keptHero('assassin', 98, 3, { slots: 10, banished: BANISHED });
    return { ...hero, difficulty: 'hell', build: { ...hero.build, banished: BANISHED } };
  };
  const SAVE_KEY = 'd2-survivors/save/v1';

  /** A stored save with `hero` kept for the Assassin's Terror tiers, as the player's, and `more` beside. */
  function terrorSave(hero: SavedRun, more: Partial<Save> = {}): Save {
    // As a version 8 save held her: a kept hero for the tiers, read through the one-hero migration (HOR-2275).
    const { heroes: _, ...base } = save(hero);
    const s: Save = { ...base, unlocked: { assassin: 'hell' }, snapshots: { assassin: { terror: hero } }, ...more } as Save;
    openTerror(s, 'assassin');
    return s;
  }

  /** The cards a re-draft of `hero` offers, every hand's, picking at random until nothing is owed or has room. */
  const offered = (hero: SavedRun) => redraft(hero).seen;

  /** `hero` re-drafted, a card at random from each hand: the cards offered, and her build then. */
  function redraft(hero: SavedRun) {
    const kit = kitFor('assassin')!;
    const host = fakeHost('assassin');
    const build = newBuild(kit, 'normal');
    applyBuild(build, hero.build);
    build.level = hero.run.level;
    let owed = hero.run.redraft!;
    const seen = new Set<string>();
    for (let screens = 0; owed > 0 && redraftRoom(build) > 0 && screens < 300; screens++) {
      const choices = redraftChoices(build, owed);
      if (choices.length === 0) break;
      for (const { choice } of choices) if ('id' in choice) seen.add(`${choice.type}:${choice.id}`);
      const { choice, levels } = choices[Math.floor(simRandom() * choices.length)];
      owed -= applyRedraft(build, host.world, choice, levels).placed;
    }
    return { seen, build, owed };
  }

  test('the reset drops the cards her runs banished, so the re-draft offers them', () => {
    const hero = playerHero();
    expect(hero.run.level).toBe(99);
    expect(hero.build.banished).toEqual(BANISHED);
    const reset = resetSnapshot(hero, kitFor('assassin')!);
    expect(reset.build.banished).toEqual([]);
    seedRandom(4);
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) for (const key of offered(reset)) seen.add(key);
    for (const key of BANISHED) expect(seen).toContain(key);
  });

  test('a kept hero is kept with none of her cards banished, as her next start has none (HOR-738)', () => {
    expect(keptHero('assassin', 20, 3, { banished: BANISHED }).build.banished).toEqual([]);
  });

  test('on 20261020.2 she was re-drafted around them: never offered, for all of her picks', () => {
    const kit = kitFor('assassin')!;
    const reset = resetSnapshot(playerHero(), kit);
    seedRandom(5);
    const { seen } = redraft({ ...reset, build: { ...reset.build, banished: BANISHED } });
    for (const key of BANISHED) expect(seen).not.toContain(key);
  });

  test("a save from before, her reset spent and her old banishes still on her, loads with them gone and her free reset back", () => {
    // Reset on 20261020.2 with her banishes kept, and re-drafted around them: what the player's save holds.
    const kit = kitFor('assassin')!;
    const hero = playerHero();
    const reset = resetSnapshot(hero, kit);
    const old: SavedRun = { ...reset, build: { ...reset.build, banished: BANISHED } };
    seedRandom(5);
    const drafted = redraft(old);
    for (const key of BANISHED) expect(drafted.seen).not.toContain(key);
    const { redraft: _, ...run } = old.run;
    const bricked: SavedRun = { ...old, run, build: { ...savedBuild(drafted.build), banished: BANISHED } };
    expect(heldPicks(kit, bricked.build)).toBeGreaterThan(100);
    localStorage.setItem(SAVE_KEY, JSON.stringify(terrorSave(bricked, { resets: { assassin: ['terror'] } })));
    const loaded = loadSave('assassin');
    expect(bankOf(loaded, 'assassin')!.build.banished).toEqual([]);
    expect(freeReset(loaded, 'assassin')).not.toBeNull();
    // Written back repaired, so it's done once.
    const written = JSON.parse(localStorage.getItem(SAVE_KEY)!);
    expect(written.heroes.assassin.kept.build.banished).toEqual([]);
    expect(written.resets?.assassin ?? []).not.toContain('terror');
    // Her free reset then re-drafts her with every card open.
    expect(resetHero(loaded, 'assassin')).toBe('free');
    const again = bankOf(loaded, 'assassin')!;
    expect(again.run.redraft).toBe(heldPicks(kit, bricked.build));
    seedRandom(6);
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) for (const key of offered(again)) seen.add(key);
    for (const key of BANISHED) expect(seen).toContain(key);
  });

  test('a save code from before, as the player restored one, is repaired as it is read', async () => {
    const kit = kitFor('assassin')!;
    const reset = resetSnapshot(playerHero(), kit);
    const { redraft: _, ...run } = reset.run;
    const bricked: SavedRun = { ...reset, run, build: { ...reset.build, banished: BANISHED } };
    const read = await readSaveCode(await saveCode(terrorSave(bricked, { resets: { assassin: ['terror'] } })));
    expect('save' in read).toBe(true);
    if (!('save' in read)) return;
    expect(bankOf(read.save, 'assassin')!.build.banished).toEqual([]);
    expect(freeReset(read.save, 'assassin')).not.toBeNull();
  });

  test('a kept hero who was never reset only loses the banished list: her free reset was never spent', () => {
    const hero = keptHero('assassin', 40, 3, { banished: BANISHED });
    const old: SavedRun = { ...hero, difficulty: 'hell', build: { ...hero.build, banished: BANISHED } };
    localStorage.setItem(SAVE_KEY, JSON.stringify(terrorSave(old)));
    const loaded = loadSave('assassin');
    expect(bankOf(loaded, 'assassin')!.build.banished).toEqual([]);
    expect(loaded.resets).toBeUndefined();
  });
});

describe("a re-draft starts with Charsi's Reroll, Skip and Banish, as a new run does (HOR-1561)", () => {
  /** A new run's: newBuild's two of each and Charsi's three ranks. */
  const FULL = { rerolls: 5, skips: 5, banishes: 5 };
  const NONE = { rerolls: 0, skips: 0, banishes: 0 };
  const counts = ({ rerolls, skips, banishes }: Pick<Build, 'rerolls' | 'skips' | 'banishes'>) => ({ rerolls, skips, banishes });

  /** The player's: a hero who spent every Reroll, Skip and Banish in the run Baal fell in, Charsi's three ranks of each bought. */
  function spentHero() {
    const hero = keptHero('sorceress', 40, 11);
    const spent: SavedRun = { ...hero, build: { ...hero.build, ...NONE } };
    const s = { ...save(spent), ranks: { rerolls: 3, skips: 3, banishes: 3 } } as Save;
    expect(resetHero(s, 'sorceress')).toBe('free');
    return { s, hero: bankOf(s, 'sorceress')! };
  }

  test("her re-draft opens with a new run's: newBuild's two of each and Charsi's ranks, not the none her run left", () => {
    const { s, hero } = spentHero();
    expect(counts(hero.build)).toEqual(NONE);
    const build = redraftBuild(s, kitFor('sorceress')!, hero, 'nightmare');
    expect(counts(build)).toEqual(FULL);
    // The rest is hers, as the reset left her.
    expect(build.level).toBe(hero.run.level);
    expect(build.skills).toEqual([]);
    expect(build.unspent ?? 0).toBe(hero.build.unspent ?? 0);
    // With none of Charsi's ranks, newBuild's two of each.
    expect(counts(redraftBuild({ ...s, ranks: {} }, kitFor('sorceress')!, hero, 'nightmare'))).toEqual({ rerolls: 2, skips: 2, banishes: 2 });
  });

  test("what she spends of them holds for that re-draft alone: written back, she keeps her own and no card banished", () => {
    const { s, hero } = spentHero();
    const kit = kitFor('sorceress')!;
    const build = redraftBuild(s, kit, hero, 'nightmare');
    const host = fakeHost('sorceress');
    seedRandom(2);
    let choices = redraftChoices(build, hero.run.redraft!);
    build.rerolls--;
    build.skips--;
    build.banishes--;
    build.banished.add(choiceKey(choices[0].choice));
    choices = redraftChoices(build, hero.run.redraft!);
    const owed = hero.run.redraft! - applyRedraft(build, host.world, choices[0].choice, choices[0].levels).placed;
    const kept = redraftWritten(hero, build, owed);
    expect(counts(kept.build)).toEqual(NONE);
    expect(kept.build.banished).toEqual([]);
    expect(kept.run.redraft).toBe(owed);
    expect(readSnapshot(JSON.parse(JSON.stringify(kept)), 'sorceress', 'nightmare', true)).not.toBeNull();
    // Taken up again (a closed tab, Akara's Re-draft), it opens with a new run's once more.
    expect(counts(redraftBuild(s, kit, kept, 'nightmare'))).toEqual(FULL);
  });
});

describe("a re-draft is her start's, in its slots, and each card learns what it names, evolving nothing unpicked (HOR-2066)", () => {
  const evolution = (id: string) => !!SKILLS[id as SkillId].evolved;

  /**
   * `cls`'s hero kept for `start` (keptHero's draw at `seed`: kept at Normal's Baal for Nightmare, in Normal's 6 slots;
   * at Nightmare's in its 8 for Hell), reset in a save, and re-drafted as Game.redraftKept does, `pick` choosing each
   * hand's card (-1: Done, on a last hand of evolutions alone) until a hand is empty. Each card is checked as it's
   * taken: it learns what it names, at the levels it says, and nothing else changes skill but an evolve card's base
   * (HOR-2302). Her build then, the save, and the evolutions offered and taken.
   */
  function redrafted(cls: ClassName, start: 'nightmare' | 'hell', seed: number, pick: (choices: { choice: Choice; levels: number }[]) => number = (c) => Math.floor(simRandom() * c.length)) {
    const kit = kitFor(cls)!;
    const kept = keptHero(cls, 90, seed, start === 'hell' ? { slots: 8 } : {});
    const hero: SavedRun = start === 'hell' ? { ...kept, difficulty: 'nightmare' } : kept;
    const s = { ...save(hero), unlocked: { [cls]: start }, heroes: { [cls]: { kept: hero } } } as Save;
    expect(resetHero(s, cls)).toBe('free');
    const reset = bankOf(s, cls)!;
    const build = redraftBuild(s, kit, reset, start);
    const host = fakeHost(cls);
    let owed = reset.run.redraft!;
    const offered = new Set<SkillId>();
    const taken = new Set<SkillId>();
    const passed = new Set<string>();
    for (let screens = 0; screens < 300; screens++) {
      const choices = redraftChoices(build, owed, start, passed);
      if (choices.length === 0) break;
      for (const { choice } of choices) if (choice.type === 'evolve') offered.add(choice.id);
      const i = pick(choices);
      if (i < 0 && choices.every(({ choice }) => choice.type === 'evolve')) break;
      const { choice, levels } = choices[i];
      if (choice.type !== 'evolve') for (const { choice: c } of choices) if (c.type === 'evolve') passed.add(choiceKey(c));
      const gives = choice.type === 'respec' ? choice.replaces : choice.type === 'evolve' ? choice.from : null;
      const others = build.skills.filter((s) => s.id !== gives).map((s) => s.id);
      const placed = applyRedraft(build, host.world, choice, levels).placed;
      owed -= placed;
      const ids = build.skills.map((s) => s.id);
      if (choice.type === 'evolve') taken.add(choice.id);
      // What it named is learned, the skills held before are still held (a respec's or an evolution's base alone gives
      // way), and nothing evolved unpicked.
      if (choice.type === 'skill' || choice.type === 'respec' || choice.type === 'evolve') expect(build.skills.find((s) => s.id === choice.id)?.level).toBeGreaterThanOrEqual(choice.level);
      if (choice.type === 'evolve') expect({ placed, base: ids.includes(choice.from) }).toEqual({ placed: 0, base: false });
      if (choice.type === 'passive') expect(build.passives[choice.id]).toBeGreaterThanOrEqual(choice.level);
      for (const id of others) expect(ids).toContain(id);
      for (const id of ids.filter(evolution)) expect(taken).toContain(id);
    }
    const written = redraftWritten(reset, build, owed);
    bankHero(s, written);
    return { build, owed, written, s, reset, offered, taken };
  }

  test("a hero kept at Normal's Baal re-drafts in Nightmare's 8 and 8 slots, not Normal's 6, and the save keeps her", () => {
    for (const cls of ['paladin', 'amazon', 'sorceress'] as ClassName[]) {
      const { build, owed, written, reset } = redrafted(cls, 'nightmare', 3);
      expect(skillSlots(reset.build)).toBe(6);
      expect([skillSlots(build), passiveSlots(build)]).toEqual([8, 8]);
      expect(owed).toBe(0);
      expect(heldPicks(kitFor(cls)!, build)).toBe(reset.run.redraft);
      // A snapshot of Normal's Baal in Nightmare's slots: her start's, which the save reads (it refused more than Normal's).
      const read = readSnapshot(JSON.parse(JSON.stringify(written)), cls, 'nightmare', true);
      expect(read).not.toBeNull();
      // On past Normal's Baal into Nightmare she keeps her 8, not 10.
      const host = fakeHost(cls);
      applyBuild(host.build, read!.build);
      expect(goOnPastBaal(host.world, host.build)?.next).toBe('nightmare');
      expect(skillSlots(host.build)).toBe(8);
      // A Normal hero's snapshot is still no more than Nightmare's.
      expect(readSnapshot({ ...JSON.parse(JSON.stringify(written)), build: { ...written.build, slots: 10 } }, cls, 'nightmare', true)).toBeNull();
    }
  });

  test("a hero kept at Nightmare's Baal re-drafts in Hell's 10 and 10, drawn as Hell", () => {
    const { build, owed, written } = redrafted('paladin', 'hell', 4);
    expect([skillSlots(build), passiveSlots(build)]).toEqual([10, 10]);
    expect(owed).toBe(0);
    expect(readSnapshot(JSON.parse(JSON.stringify(written)), 'paladin', 'hell', true)).not.toBeNull();
  });

  test('every card, Paladin and Amazon, Nightmare and Hell, any pick: it learns what it names and nothing evolves unpicked', { timeout: 60_000 }, () => {
    let offered = 0;
    let taken = 0;
    for (const cls of ['paladin', 'amazon'] as ClassName[]) {
      for (const start of ['nightmare', 'hell'] as const) {
        for (const seed of [1, 2, 3]) {
          seedRandom(seed);
          const r = redrafted(cls, start, seed);
          offered += r.offered.size;
          taken += r.taken.size;
          // Every pick she held placed, as HOR-1335 has it, an evolution placing none and making no room; and every slot
          // that something could fill, filled (HOR-2302).
          expect({ cls, start, seed, owed: r.owed, held: heldPicks(kitFor(cls)!, r.build), fillable: fillableSlots(r.build) }).toEqual({ cls, start, seed, owed: 0, held: r.reset.run.redraft, fillable: 0 });
        }
      }
    }
    // The evolutions came up as cards (HOR-2302), and some were taken.
    expect(offered).toBeGreaterThan(0);
    expect(taken).toBeGreaterThan(0);
  });

  test('a player who takes her evolutions as they come leaves Akara with every slot full: 8 and 8, or 10 and 10 (HOR-2302)', { timeout: 60_000 }, () => {
    // Her evolution when it's offered, else a catalyst of a base she holds, else any card.
    const player = (choices: { choice: Choice; levels: number }[]) => {
      const evolve = choices.findIndex(({ choice }) => choice.type === 'evolve');
      if (evolve >= 0) return evolve;
      const catalyst = choices.findIndex(({ choice }) => choice.type === 'passive' && !!choice.evolves);
      return catalyst >= 0 ? catalyst : Math.floor(simRandom() * choices.length);
    };
    for (const cls of ['paladin', 'amazon'] as ClassName[]) {
      for (const start of ['nightmare', 'hell'] as const) {
        for (const seed of [1, 2, 3, 4, 5]) {
          seedRandom(seed);
          const { build } = redrafted(cls, start, seed, player);
          const slots = [skillSlots(build), passiveSlots(build)];
          expect({ cls, start, seed, slots: [build.skills.length, Object.keys(build.passives).length] }).toEqual({ cls, start, seed, slots });
        }
      }
    }
  });

  test("the players' builds: Conviction learns Conviction, Cold Arrow stays Cold Arrow, no Fist of the Heavens or Fend unpicked", () => {
    // The card of the first of `wanted` in the hand, the player's first want first (HOR-2172: a hand's order alone
    // took Dodge over Cold Arrow beside it once kept heroes took their passive trees' +1s).
    // Else the hand's first card, an evolution never (HOR-2302: they come first), and Done on a hand of them alone.
    const want = (wanted: string[]) => (choices: { choice: Choice; levels: number }[]) => {
      for (const id of wanted) {
        const i = choices.findIndex(({ choice }) => 'id' in choice && choice.id === id);
        if (i >= 0) return i;
      }
      return choices.findIndex(({ choice }) => choice.type !== 'evolve');
    };
    seedRandom(8);
    // The Paladin's: Conviction, Holy Freeze, Vigor and Blessed Aim, with Holy Bolt maxed beside Holy Shock.
    const paladin = redrafted('paladin', 'nightmare', 5, want(['conviction', 'holyFreeze', 'vigor', 'blessedAim', 'holyBolt', 'holyShock'])).build;
    // Each one she was offered and took is hers, at its max (redrafted checks every card as it's taken).
    const auras = ['conviction', 'holyFreeze', 'vigor', 'blessedAim', 'holyShock'] as PassiveId[];
    for (const id of auras) if (paladin.passives[id]) expect(paladin.passives[id]).toBe(PASSIVES[id].maxLevel);
    expect(auras.filter((id) => paladin.passives[id]).length).toBeGreaterThanOrEqual(3);
    expect(paladin.skills.map((s) => s.id)).not.toContain('fistOfTheHeavens');
    // The Amazon's: Cold Arrow maxed beside Dodge and Slow Missiles, Jab and Evade, Multiple Shot never picked.
    const amazon = redrafted('amazon', 'nightmare', 6, want(['coldArrow', 'dodge', 'slowMissiles', 'jab', 'evade'])).build;
    const ids = amazon.skills.map((s) => s.id);
    expect(ids).toContain('coldArrow');
    expect(ids).not.toContain('iceArrow');
    expect(ids).not.toContain('freezingArrow');
    expect(ids).not.toContain('fend');
  });

  test("a card to a skill's max reads as it leaves it: its max's text, and ready to evolve beside the catalyst", () => {
    const build = newBuild(kitFor('paladin')!, 'nightmare');
    build.level = 91;
    build.passives = { vigor: 5 };
    const view = describeRedraft({ type: 'skill', id: 'charge', level: 1 }, 8, build);
    expect(view.subtitle).toBe('Level 0 to 8 (max)');
    expect(view.text).toBe(SKILLS.charge.describe(8));
    expect(view.evolution?.ready).toBe(true);
  });

  test('a base it maxes beside its catalyst stays: ready to evolve, which a chest in her run does, if she passes its card over', () => {
    const host = fakeHost('amazon');
    const build = newBuild(kitFor('amazon')!, 'nightmare');
    build.level = 90;
    build.skills = [{ id: 'coldArrow', level: 6, cooldown: 0 }];
    build.passives = { dodge: 5, slowMissiles: 5 };
    expect(applyRedraft(build, host.world, { type: 'skill', id: 'coldArrow', level: 7 }, 3).placed).toBe(2);
    expect(build.skills).toEqual([{ id: 'coldArrow', level: 8, cooldown: 0 }]);
    // One step a chest, as ever: Ice Arrow, not Freezing Arrow at once.
    openChest(build, host.world, false);
    expect(build.skills.map((s) => s.id)).toEqual(['iceArrow']);
  });

  test("a save from before, her free reset spent on a wrong re-draft, loads with it back, once", () => {
    const SAVE_KEY = 'd2-survivors/save/v1';
    const { written } = redrafted('paladin', 'nightmare', 7);
    // What 20261021.3 left: her free reset spent, her re-draft in Normal's slots and its evolutions, none marked repaired.
    const old = { ...save(written), unlocked: { paladin: 'nightmare' }, snapshots: { paladin: { nightmare: written } }, resets: { paladin: ['nightmare'], amazon: ['hell'] } } as Save;
    localStorage.setItem(SAVE_KEY, JSON.stringify(old));
    const loaded = loadSave('paladin');
    expect(freeReset(loaded, 'paladin')).not.toBeNull();
    // The Amazon has no hero for Hell kept: nothing to give back there.
    expect(loaded.resets).toEqual({ amazon: ['hell'] });
    expect(JSON.parse(localStorage.getItem(SAVE_KEY)!).redraftsRepaired).toBe(true);
    // Taken again, it stays taken.
    expect(resetHero(loaded, 'paladin')).toBe('free');
    localStorage.setItem(SAVE_KEY, JSON.stringify(loaded));
    expect(freeReset(loadSave('paladin'), 'paladin')).toBeNull();
  });

  test('a save with no reset taken is left as it is, and its first reset counts as fixed', () => {
    const hero = keptHero('paladin', 40, 9);
    const s = { ...save(hero), unlocked: { paladin: 'nightmare' }, heroes: { paladin: { kept: hero } } } as Save;
    expect(repairRedrafts(s, { paladin: { nightmare: hero } })).toBe(false);
    expect(s.redraftsRepaired).toBeUndefined();
    resetHero(s, 'paladin');
    expect(repairRedrafts(s, { paladin: { nightmare: bankOf(s, 'paladin')! } })).toBe(false);
    expect(freeReset(s, 'paladin')).toBeNull();
  });
});

describe("a re-draft offers each evolution a base is ready for, as a card the player picks or not (HOR-2302)", () => {
  /** `cls`'s build at level 90 in Nightmare's slots, `base` at its max beside its catalyst, and `owed` picks still to place. */
  function ready(cls: ClassName, base: SkillId) {
    const build = newBuild(kitFor(cls)!, 'nightmare');
    build.level = 90;
    build.skills = [{ id: base, level: SKILLS[base].maxLevel, cooldown: 0 }];
    const catalyst = SKILLS[base].evolution!.passive as PassiveId;
    build.passives = { [catalyst]: PASSIVES[catalyst].maxLevel };
    return build;
  }
  const evolves = (choices: { choice: Choice }[]) => choices.flatMap(({ choice }) => (choice.type === 'evolve' ? [`${choice.from}>${choice.id}`] : []));

  test("a Paladin's Holy Bolt beside Holy Shock and an Amazon's Jab beside Evade: offered first, evolved only when picked", () => {
    for (const [cls, base, into] of [
      ['paladin', 'holyBolt', 'fistOfTheHeavens'],
      ['amazon', 'jab', 'fend'],
    ] as [ClassName, SkillId, SkillId][]) {
      seedRandom(3);
      const host = fakeHost(cls);
      const build = ready(cls, base);
      const owed = 30;
      // Every hand while picks are owed: the evolution first, two cards of the draw beside it.
      for (let i = 0; i < 20; i++) {
        const choices = redraftChoices(build, owed, 'nightmare');
        expect(choices[0].choice).toEqual({ type: 'evolve', id: into, from: base, level: 1 });
        expect(choices.length).toBe(3);
        expect(evolves(choices)).toEqual([`${base}>${into}`]);
      }
      // Another card taken: the base stays itself, still ready.
      const other = redraftChoices(build, owed, 'nightmare').find(({ choice }) => choice.type !== 'evolve')!;
      expect(applyRedraft(build, host.world, other.choice, other.levels).placed).toBeGreaterThan(0);
      expect(build.skills.map((s) => s.id)).toContain(base);
      expect(build.skills.map((s) => s.id)).not.toContain(into);
      // Its card taken: the evolution in the base's slot at level 1, and no pick placed (it holds its base's).
      const held = heldPicks(build.kit, build);
      const card = redraftChoices(build, owed, 'nightmare')[0];
      expect(applyRedraft(build, host.world, card.choice, card.levels).placed).toBe(0);
      expect(build.skills[0]).toMatchObject({ id: into, level: 1 });
      expect(build.skills.map((s) => s.id)).not.toContain(base);
      expect(heldPicks(build.kit, build)).toBe(held);
      // Not offered again.
      expect(evolves(redraftChoices(build, owed, 'nightmare'))).toEqual([]);
    }
  });

  test('passed over, it waits for her last hand: the draw has its three cards meanwhile', () => {
    const build = ready('amazon', 'jab');
    const passed = new Set(['skill:fend']);
    for (let i = 0; i < 20; i++) {
      const choices = redraftChoices(build, 30, 'nightmare', passed);
      expect(choices.length).toBe(3);
      expect(evolves(choices)).toEqual([]);
    }
    expect(evolves(redraftChoices(build, 0, 'nightmare', passed))).toEqual(['jab>fend']);
  });

  test('the card says what it does: "Evolve Jab into Fend", in gold, on the evolution\'s own slot of the tree', () => {
    const build = ready('amazon', 'jab');
    const [{ choice, levels }] = redraftChoices(build, 10, 'nightmare');
    const view = describeRedraft(choice, levels, build);
    expect(view).toMatchObject({ key: 'skill:fend', title: 'Fend', subtitle: 'Evolve Jab into Fend', rarity: 'unique' });
    expect(view.text).toBe(SKILLS.fend.describe(1));
    expect(choiceKey(choice)).toBe('skill:fend');
  });

  test("not ready, not offered: a base short of its max, without its catalyst, or under the evolution's level", () => {
    const short = ready('amazon', 'jab');
    short.skills[0].level--;
    const bare = ready('amazon', 'jab');
    bare.passives = {};
    const young = ready('amazon', 'jab');
    young.level = 2;
    for (const build of [short, bare, young]) expect(evolves(redraftChoices(build, 10, 'nightmare'))).toEqual([]);
  });

  test('one step a card: Cold Arrow into Ice Arrow, and Ice Arrow into Freezing Arrow only on a card of its own', () => {
    const host = fakeHost('amazon');
    const build = ready('amazon', 'coldArrow');
    build.passives.slowMissiles = PASSIVES.slowMissiles.maxLevel;
    const first = redraftChoices(build, 10, 'nightmare');
    expect(evolves(first)).toEqual(['coldArrow>iceArrow']);
    applyRedraft(build, host.world, first[0].choice, first[0].levels);
    expect(build.skills.map((s) => s.id)).toEqual(['iceArrow']);
    expect(evolves(redraftChoices(build, 10, 'nightmare'))).toEqual(['iceArrow>freezingArrow']);
  });

  test('nothing left to place: the last hand is her evolutions alone, and with none ready the re-draft is over', () => {
    const build = ready('paladin', 'holyBolt');
    const last = redraftChoices(build, 0, 'nightmare');
    expect(last.map(({ choice }) => choice.type)).toEqual(['evolve']);
    build.skills[0].level--;
    expect(redraftChoices(build, 0, 'nightmare')).toEqual([]);
  });

  test('a re-draft whose banishes leave nothing to offer ends: an empty hand, never a screen of no cards (HOR-2301)', () => {
    seedRandom(5);
    const build = newBuild(kitFor('amazon')!, 'nightmare');
    build.level = 90;
    // Banish every card each hand shows, as a player out of options did: the hands run out.
    let hands = 0;
    for (let choices = redraftChoices(build, 40, 'nightmare'); choices.length > 0; choices = redraftChoices(build, 40, 'nightmare')) {
      for (const { choice } of choices) build.banished.add(choiceKey(choice));
      expect(++hands).toBeLessThan(200);
    }
    expect(redraftChoices(build, 40, 'nightmare')).toEqual([]);
    // With a base ready beside its catalyst, that last hand is its evolution alone (Game.redraftKept: Done ends it).
    const evolving = ready('amazon', 'jab');
    for (let choices = redraftChoices(evolving, 40, 'nightmare'); choices.length > 1; choices = redraftChoices(evolving, 40, 'nightmare')) {
      for (const { choice } of choices) if (choice.type !== 'evolve') evolving.banished.add(choiceKey(choice));
      expect(++hands).toBeLessThan(400);
    }
    expect(evolves(redraftChoices(evolving, 40, 'nightmare'))).toEqual(['jab>fend']);
    expect(redraftChoices(evolving, 40, 'nightmare').length).toBe(1);
    // Banished, the evolution too: nothing.
    evolving.banished.add('skill:fend');
    expect(redraftChoices(evolving, 40, 'nightmare')).toEqual([]);
  });

  test('a save whose free reset went on a re-draft of 20261022.1 or .2, which evolved nothing, loads with it back, once', async () => {
    const SAVE_KEY = 'd2-survivors/save/v1';
    const hero = keptHero('paladin', 60, 4);
    // What .1 and .2 left: HOR-2066's repair done, a free reset taken since.
    const old = { ...save(hero), unlocked: { paladin: 'nightmare' }, snapshots: { paladin: { nightmare: hero } }, resets: { paladin: ['nightmare'] }, redraftsRepaired: true } as Save;
    localStorage.setItem(SAVE_KEY, JSON.stringify(old));
    const loaded = loadSave('paladin');
    expect(freeReset(loaded, 'paladin')).toBe('nightmare');
    expect(JSON.parse(localStorage.getItem(SAVE_KEY)!).redraftEvolutionsRepaired).toBe(true);
    // Taken again, it stays taken.
    expect(resetHero(loaded, 'paladin')).toBe('free');
    localStorage.setItem(SAVE_KEY, JSON.stringify(loaded));
    expect(freeReset(loadSave('paladin'), 'paladin')).toBeNull();
    // A save code carries it.
    expect(await readSaveCode(await saveCode(loaded))).toMatchObject({ save: { redraftEvolutionsRepaired: true } });
  });

  test("a one-hero save (version 10) whose free resets went on re-drafts before HOR-2302 loads with them back, once; a code's too", async () => {
    const SAVE_KEY = 'd2-survivors/save/v1';
    const hero = keptHero('paladin', 60, 4);
    const old = { ...save(hero), version: 10, unlocked: { paladin: 'hell' }, heroes: { paladin: { kept: hero } }, resets: { paladin: ['nightmare', 'hell'] }, redraftsRepaired: true } as Save;
    localStorage.setItem(SAVE_KEY, JSON.stringify(old));
    const loaded = loadSave('paladin');
    expect(loaded.resets).toBeUndefined();
    expect(freeReset(loaded, 'paladin')).toBe('nightmare');
    expect(loaded.redraftEvolutionsRepaired).toBe(true);
    expect(resetHero(loaded, 'paladin')).toBe('free');
    localStorage.setItem(SAVE_KEY, JSON.stringify(loaded));
    expect(loadSave('paladin').resets).toEqual({ paladin: ['nightmare'] });
    // A code of such a save, read: the same, and one read after the repair keeps what it took.
    const code = await readSaveCode(await saveCode({ ...old, version: 10 } as Save));
    expect('save' in code && [code.save.resets, code.save.redraftEvolutionsRepaired]).toEqual([undefined, true]);
    const again = await readSaveCode(await saveCode(loaded));
    expect('save' in again && again.save.resets).toEqual({ paladin: ['nightmare'] });
  });
});

describe('a re-draft draws +1 to each tree she holds something on as any card (HOR-4437)', () => {
  test("a kept Paladin's tree picks can go back on his trees: offered in every re-draft, back at 3 for one who takes them", () => {
    const kit = kitFor('paladin')!;
    for (const seed of [1, 2, 3, 4, 5]) {
      const hero = resetSnapshot(keptHero('paladin', 90, seed, { slots: 10 }), kit);
      const host = fakeHost('paladin');
      const build = newBuild(kit, 'hell');
      applyBuild(build, hero.build);
      build.slots = 10;
      build.level = hero.run.level;
      let owed = hero.run.redraft!;
      let offered = 0;
      for (let hand = 0; hand < 200; hand++) {
        const choices = redraftChoices(build, owed, 'hell');
        if (choices.length === 0) break;
        const tree = choices.find(({ choice }) => choice.type === 'tree');
        if (tree) offered++;
        // Before HOR-4437 a tree card only filled a hand short of skills and passives, which a re-draft never was.
        const { choice, levels } = tree ?? choices[0];
        owed -= applyRedraft(build, host.world, choice, levels).placed;
      }
      expect(owed, `seed ${seed}`).toBe(0);
      expect(offered, `seed ${seed}`).toBeGreaterThan(0);
      // Drawn as any card, so not every tree each time: at least one back at its 3, none on a tree he holds nothing on.
      expect(build.trees.some((t) => t === 3), `seed ${seed}`).toBe(true);
      expect(build.trees.every((t, i) => t === 0 || heldOnTree(build, (i + 1) as 1 | 2 | 3)), `seed ${seed}`).toBe(true);
      // Every slot something can fill is filled (HOR-2302): a Paladin's tenth skill slot is a base learned again beside its
      // evolution, which one who took trees over maxing a base may not have.
      expect(fillableSlots(build), `seed ${seed}`).toBe(0);
    }
  });
});
