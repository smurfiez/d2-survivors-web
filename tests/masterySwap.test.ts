// HOR-1102: the Barbarian's weapon masteries count with their own kind of weapon alone, as D2's do. A run finds its
// weapons as it goes, so the level-up cards offer the mastery of the weapon in hand in place of the one he holds for
// another kind, at its level (upgrades.ts masteryChoice): D2's respec of a mastery, as respecChoice is for a late skill.
import { beforeEach, describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { newBelt } from '../src/game/belt.ts';
import { diffStats, playerStats } from '../src/game/checkpoint.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals } from '../src/game/items.ts';
import { heroOf, loadSave, retiredOf, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, readSavedRun, readSnapshot, replayHero, resetSnapshot, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { applyChoice, describeChoice, heldPicks, newBuild, rollChoices, syncPassives, type Build, type Choice } from '../src/game/upgrades.ts';
import { castWorld } from './castWorld.ts';

const barbarian = kitFor('barbarian')!;

function build(level: number, passives: Partial<Record<PassiveId, number>>): Build {
  return { ...newBuild(barbarian), level, passives };
}

/** Every level-up card that could come up for `b` holding a weapon of D2 item type `held`: many draws of three. */
function offered(b: Build, held: string) {
  const seen = new Map<string, Choice>();
  for (let i = 0; i < 400; i++) for (const c of rollChoices(b, 3, undefined, 'normal', held)) if (c.type === 'mastery') seen.set(c.id, c);
  return [...seen.values()];
}

describe("a mastery for the weapon in hand, in place of another kind's (HOR-1102)", () => {
  test('a sword in hand and Axe Mastery 5: Sword Mastery at level 5, in place of it', () => {
    expect(offered(build(20, { axeMastery: 5 }), 'swor')).toEqual([{ type: 'mastery', id: 'swordMastery', replaces: 'axeMastery', level: 5 }]);
  });

  test('a scepter is a blunt weapon and a javelin a spear, through D2 item types', () => {
    expect(offered(build(20, { axeMastery: 3 }), 'scep').map((c) => c.type === 'mastery' && c.id)).toEqual(['maceMastery']);
    expect(offered(build(20, { swordMastery: 2 }), 'jave').map((c) => c.type === 'mastery' && c.id)).toEqual(['spearMastery']);
  });

  test('the highest he holds goes, when he holds several', () => {
    expect(offered(build(20, { axeMastery: 2, maceMastery: 4 }), 'swor')).toEqual([{ type: 'mastery', id: 'swordMastery', replaces: 'maceMastery', level: 4 }]);
  });

  test('none while one he holds is for the weapon in hand, none without a mastery, none for a weapon no mastery is for', () => {
    expect(offered(build(20, { axeMastery: 5, swordMastery: 1 }), 'swor')).toEqual([]);
    expect(offered(build(20, { axeMastery: 5 }), 'axe')).toEqual([]);
    expect(offered(build(20, { vitality: 3 }), 'swor')).toEqual([]);
    expect(offered(build(20, { axeMastery: 5 }), 'bow')).toEqual([]);
  });

  test('none once its mastery is banished', () => {
    const b = build(20, { axeMastery: 5 });
    b.banished.add('passive:swordMastery');
    expect(offered(b, 'swor')).toEqual([]);
  });

  test("taken, the old mastery goes and its damage with it; the new one gives the same with the sword", () => {
    const world = castWorld('barbarian', []);
    const player = world.player;
    const b = build(20, { axeMastery: 5 });
    const plain = player.mastery.physical;
    syncPassives(player, b.passives);
    const withAxe = player.mastery.physical - plain;
    expect(withAxe).toBeGreaterThan(0);
    player.weaponType = 'swor';
    syncPassives(player, b.passives);
    expect(player.mastery.physical).toBeCloseTo(plain, 6);
    applyChoice(b, world, { type: 'mastery', id: 'swordMastery', replaces: 'axeMastery', level: 5 });
    expect(b.passives).toEqual({ swordMastery: 5 });
    expect(player.mastery.physical - plain).toBeCloseTo(withAxe, 6);
  });

  test('its card names what it replaces and keeps', () => {
    const b = build(20, { axeMastery: 5 });
    const view = describeChoice({ type: 'mastery', id: 'swordMastery', replaces: 'axeMastery', level: 5 }, b);
    expect(view.key).toBe('passive:swordMastery');
    expect(view.title).toBe('Sword Mastery');
    expect(view.subtitle).toBe('Replaces Axe Mastery');
    expect(view.hint).toBe('Keeps level 5');
    expect(view.replaces).toBe('passive:axeMastery');
    expect(view.text).toMatch(/^A sword gives \+\d+% physical damage/);
  });

  test('another class holds no weapon mastery, so never sees one', () => {
    const sorceress = { ...newBuild(kitFor('sorceress')!), level: 20, passives: { warmth: 5 } as Partial<Record<PassiveId, number>> };
    for (let i = 0; i < 100; i++) expect(rollChoices(sorceress, 3, undefined, 'normal', 'swor').some((c) => c.type === 'mastery')).toBe(false);
    expect(newPlayer('sorceress', {} as HeroView).weaponType).toBeUndefined();
  });
});

// HOR-1646: HOR-1102's swap pushed one `passive:<new>` step and left the old mastery's, so the history no longer had a
// pick per passive level and the save reader refused the build: Save and Exit's run was set aside (CONTINUE gone), and
// so was a hero kept from such a run. The swap now rewrites the history (the old one's picks become the new one's), and
// the reader repairs a history an older build wrote, so what was set aside comes back (meta.ts recoverAside).
const KEY = 'd2-survivors/save/v1';

/** A Barbarian's run without Pixi, as tests/longHistory.test.ts has it. */
function fakeHost(difficulty: Difficulty = 'normal') {
  const build = newBuild(barbarian, difficulty);
  const player = newPlayer('barbarian', {} as HeroView);
  const world = { difficulty, time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
  let run: RunCounters = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
  const host: RunHost = {
    world,
    build,
    cls: () => 'barbarian',
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {},
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  return host;
}

/** Levels gained up to `level`, as Game.gainXp takes them, with no card picked. */
function levelTo(host: RunHost, level: number) {
  const { build, world } = host;
  while (build.level < level) {
    host.run().level++;
    build.level = world.player.level = host.run().level;
    (build.history ??= []).push('level');
  }
}

/** Passive `id` picked up to `level`, a level-up card each. */
function pickTo(host: RunHost, id: PassiveId, level: number) {
  for (let n = (host.build.passives[id] ?? 0) + 1; n <= level; n++) applyChoice(host.build, host.world, { type: 'passive', id, level: n });
}

type Swap = Extract<Choice, { type: 'mastery' }>;

/** The swap as HOR-1102's builds wrote it (20261020.2 to 20261021.1): one step more, the old mastery's left. */
function oldSwap(host: RunHost, choice: Swap) {
  (host.build.history ??= []).push(`passive:${choice.id}`);
  delete host.build.passives[choice.replaces];
  host.build.passives[choice.id] = choice.level;
  syncPassives(host.world.player, host.build.passives);
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const savedRunOf = (host: RunHost): SavedRun => plain(captureRun(host));
const keptOf = (host: RunHost): SavedRun => plain(takeSnapshot(host));
const steps = (history: string[], id: PassiveId) => history.filter((s) => s === `passive:${id}`).length;

/** The hero a history replays onto a new level-1 Barbarian (resume.ts replayHero, as CONTINUE puts him back). */
function replayed(history: string[]) {
  const player = newPlayer('barbarian', {} as HeroView);
  replayHero(player, history, gearTotals({}));
  return playerStats(player);
}

/** Axe Mastery 5 at level 20, then the sword in hand's card taken. */
function swapped() {
  const host = fakeHost();
  levelTo(host, 20);
  pickTo(host, 'axeMastery', 5);
  const [swap] = offered(host.build, 'swor');
  applyChoice(host.build, host.world, swap);
  return host;
}

/** A version 8 save (its saved runs and kept heroes as it kept them, read through the one-hero migration, HOR-2275). */
const emptySave = (changes: Record<string, unknown> = {}): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: { barbarian: 'hell' },
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

describe('HOR-1646: a run and a kept hero with a swapped mastery are read back', () => {
  test("the swap's history: the old mastery's picks are the new one's, none added", () => {
    const host = swapped();
    const history = host.build.history!;
    expect(host.build.passives).toEqual({ swordMastery: 5 });
    expect(steps(history, 'swordMastery')).toBe(5);
    expect(steps(history, 'axeMastery')).toBe(0);
    expect(history.filter((s) => s === 'level')).toHaveLength(19);
    // Replayed, he's the Barbarian who took Sword Mastery's five levels.
    const straight = fakeHost();
    levelTo(straight, 20);
    pickTo(straight, 'swordMastery', 5);
    expect(diffStats(replayed(straight.build.history!), replayed(history))).toEqual([]);
  });

  test('Save and Exit then CONTINUE: captureRun reads back as it was', () => {
    const host = swapped();
    const read = readSavedRun(savedRunOf(host), 'barbarian');
    expect(read).not.toBeNull();
    expect(read!.build.passives).toEqual({ swordMastery: 5 });
    expect(read!.build.history).toEqual(host.build.history);
  });

  test("the hero kept from it reads back, and Akara's reset gives back the five picks", () => {
    const host = swapped();
    const kept = readSnapshot(keptOf(host), 'barbarian', 'nightmare', true);
    expect(kept).not.toBeNull();
    expect(kept!.build.passives).toEqual({ swordMastery: 5 });
    const reset = resetSnapshot(kept!, barbarian);
    expect(reset.run.redraft).toBe(heldPicks(barbarian, host.build));
    expect(reset.build.history.some((s) => s.startsWith('passive:'))).toBe(false);
    expect(readSnapshot(plain(reset), 'barbarian', 'nightmare')).not.toBeNull();
  });

  test("a swap the character's level caps: Axe Mastery 5 at level 8 for Spear Mastery 3, the other two picks gone", () => {
    const host = fakeHost();
    levelTo(host, 8);
    pickTo(host, 'axeMastery', 5);
    const [swap] = offered(host.build, 'spea');
    expect(swap).toEqual({ type: 'mastery', id: 'spearMastery', replaces: 'axeMastery', level: 3 });
    applyChoice(host.build, host.world, swap);
    expect(steps(host.build.history!, 'spearMastery')).toBe(3);
    expect(steps(host.build.history!, 'axeMastery')).toBe(0);
    expect(readSavedRun(savedRunOf(host), 'barbarian')?.build.passives).toEqual({ spearMastery: 3 });
    expect(readSnapshot(keptOf(host), 'barbarian', 'nightmare')?.build.passives).toEqual({ spearMastery: 3 });
  });

  test('a capped swap levelled on to the max reads back too', () => {
    const host = fakeHost();
    levelTo(host, 8);
    pickTo(host, 'axeMastery', 5);
    applyChoice(host.build, host.world, { type: 'mastery', id: 'spearMastery', replaces: 'axeMastery', level: 3 });
    levelTo(host, 12);
    pickTo(host, 'spearMastery', 5);
    expect(readSavedRun(savedRunOf(host), 'barbarian')?.build.passives).toEqual({ spearMastery: 5 });
  });
});

describe('HOR-1646: a history the old swap wrote is repaired as it is read', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSaveTrouble();
  });

  /** The same build both ways: with the old swap's history, and with today's. */
  function bothWays(play: (host: RunHost, swap: (choice: Swap) => void) => void, difficulty: Difficulty = 'normal') {
    const old = fakeHost(difficulty);
    const now = fakeHost(difficulty);
    play(old, (choice) => oldSwap(old, choice));
    play(now, (choice) => applyChoice(now.build, now.world, choice));
    expect(old.build.passives).toEqual(now.build.passives);
    expect(old.build.history).not.toEqual(now.build.history);
    return { old, now };
  }

  test('Axe Mastery 5 for Sword Mastery 5: the run and the kept hero, read as today writes them', () => {
    const { old, now } = bothWays((host, swap) => {
      levelTo(host, 20);
      pickTo(host, 'axeMastery', 5);
      swap({ type: 'mastery', id: 'swordMastery', replaces: 'axeMastery', level: 5 });
    });
    expect(steps(old.build.history!, 'axeMastery')).toBe(5);
    const run = readSavedRun(savedRunOf(old), 'barbarian');
    const kept = readSnapshot(keptOf(old), 'barbarian', 'nightmare', true);
    for (const read of [run, kept]) {
      expect(read).not.toBeNull();
      expect(read!.build.passives).toEqual({ swordMastery: 5 });
      expect(read!.build.history).toEqual(now.build.history);
    }
  });

  test('a capped swap, the new one levelled, then a third kind swapped in', () => {
    const { old, now } = bothWays((host, swap) => {
      levelTo(host, 8);
      pickTo(host, 'axeMastery', 5);
      swap({ type: 'mastery', id: 'spearMastery', replaces: 'axeMastery', level: 3 });
      levelTo(host, 12);
      pickTo(host, 'spearMastery', 5);
      swap({ type: 'mastery', id: 'maceMastery', replaces: 'spearMastery', level: 5 });
    });
    expect(readSavedRun(savedRunOf(old), 'barbarian')?.build.history).toEqual(now.build.history);
  });

  test("HOR-1417's Barbarian in Nightmare, holding Spear Mastery 1 and Axe Mastery 1: his run and kept hero come back from aside", () => {
    const { old, now } = bothWays((host, swap) => {
      levelTo(host, 2);
      pickTo(host, 'axeMastery', 1);
      levelTo(host, 7);
      swap({ type: 'mastery', id: 'spearMastery', replaces: 'axeMastery', level: 1 });
      levelTo(host, 8);
      pickTo(host, 'axeMastery', 1);
    }, 'nightmare');
    expect(old.build.passives).toEqual({ spearMastery: 1, axeMastery: 1 });
    expect(steps(old.build.history!, 'axeMastery')).toBe(2);
    // His run's save, and the hero kept as Nightmare's Baal falls, to start Hell.
    const run = savedRunOf(old);
    const kept = keptOf(old);
    // What 20261021.1 did with them: refused, and set aside untouched.
    localStorage.setItem(KEY, JSON.stringify(emptySave()));
    localStorage.setItem(`${KEY}/unreadable/run/barbarian`, JSON.stringify(run));
    localStorage.setItem(`${KEY}/unreadable/snapshot/barbarian/hell`, JSON.stringify(kept));
    const save = loadSave('barbarian');
    // Both come back, as copies of his one hero (HOR-2240): his bank, and his run (or a retired one's).
    const back = [heroOf(save, 'barbarian')?.kept, heroOf(save, 'barbarian')?.run, ...retiredOf(save, 'barbarian').flatMap((r) => [r.kept, r.run])].filter(Boolean);
    expect(back).toHaveLength(2);
    for (const copy of back) {
      expect(copy!.build.passives).toEqual({ spearMastery: 1, axeMastery: 1 });
      expect(copy!.build.history).toEqual(now.build.history);
    }
    expect(back.map((copy) => copy!.difficulty)).toContain('nightmare');
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).toBeNull();
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/barbarian/hell`)).toBeNull();
    // As the save itself holds them (the next write hasn't set them aside yet), read in place.
    localStorage.clear();
    resetSaveTrouble();
    localStorage.setItem(KEY, JSON.stringify(emptySave({ runs: { barbarian: run }, snapshots: { barbarian: { hell: kept } } })));
    const stored = loadSave('barbarian');
    const copies = [heroOf(stored, 'barbarian')?.kept, heroOf(stored, 'barbarian')?.run, ...retiredOf(stored, 'barbarian').flatMap((r) => [r.kept, r.run])].filter(Boolean);
    expect(copies).toHaveLength(2);
    for (const copy of copies) expect(copy!.build.history).toEqual(now.build.history);
  });

  test('narrow: a history off in anything but an old swap is still refused', () => {
    const run = savedRunOf(swapped());
    const refused = (build: Partial<SavedRun['build']>) => readSavedRun({ ...run, build: { ...run.build, ...build } }, 'barbarian');
    expect(refused({ passives: { swordMastery: 6 } })).toBeNull();
    expect(refused({ passives: { swordMastery: 5, axeMastery: 1 } })).toBeNull();
    expect(refused({ history: [...run.build.history, 'passive:increasedStamina'] })).toBeNull();
    expect(refused({ history: [...run.build.history, 'passive:axeMastery', 'passive:axeMastery'] })).toBeNull();
  });
});
