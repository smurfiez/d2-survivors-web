// HOR-1338: a kept hero's save stopped loading past 2,000 build steps. Past a full build every chest wrote 6 steps
// (`bank` and a `point:<attribute>` for each of its five points) and every level 7, nothing trimmed them, and the
// reader refused a history over 2,000 (resume.ts MAX_HISTORY): a Terror hero lost her start and her CONTINUE from
// about tier 25 (the chests audit's Druid, 2,033 steps at tier 25). A history past 2,000 is now written with its spent
// points folded (resume.ts foldHistory): five points of one attribute become the one `attribute:<attribute>` step a
// card writes, and a bank goes with them, so it's the same hero in the steps an older build already reads; and the
// reader takes a long one, today's included, folding it as it reads.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { diffStats, playerStats } from '../src/game/checkpoint.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { heroOf, loadSave, readSaveCode, retiredOf, saveCode, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, foldHistory, readSavedRun, readSnapshot, replayHero, resetSnapshot, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, ATTRIBUTE_POINTS, ATTRIBUTES, autoAssign, bankPoints, banksPoints, heldPicks, newBuild, rollChoices, spendPoints, type Build, settleBanked } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const KEY = 'd2-survivors/save/v1';
/** The longest history 20261020.2 and every build before it read (resume.ts MAX_HISTORY). */
const OLD_CAP = 2000;

/** A run's host without Pixi, as tests/redraft.test.ts has it, in Act V. */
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

/** A level gained as Game.gainXp and offerLevelUp take it: a card at random, or the level's points banked (HOR-389). */
function levelUp(host: RunHost, auto: boolean) {
  const { world, build } = host;
  const run = host.run();
  run.level++;
  build.level = world.player.level = run.level;
  (build.history ??= []).push('level');
  gainLevelLife(world.player);
  gearLevelUp(world.player, host.gearTotals(), run.level - 1);
  // A respecced skill's banked levels come in first, as Game.gainXp has them (HOR-1376).
  settleBanked(build);
  const choices = rollChoices(build);
  if (banksPoints(choices)) {
    bankPoints(build);
    if (auto) autoAssign(build, world.player);
  } else applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
}

type Spending = 'auto' | 'by hand' | 'kept';

/**
 * A Sorceress at level 99 with a full build, then `chests` chests in Act V (each a full build's pick: 5 stat points or
 * +1 to a tree). Her points: AUTO STATS spends them as they come; by hand, the character screen's Shift-click puts all
 * of them on one attribute every 7 chests (Energy, every fourth time Vitality); kept, a third of them are spent so.
 */
function longHero(spending: Spending, chests: number, seed = 6) {
  seedRandom(seed);
  const host = fakeHost('sorceress');
  const auto = spending === 'auto';
  for (let i = 0; i < 98; i++) levelUp(host, auto);
  const { build, world } = host;
  for (let i = 0; i < chests; i++) {
    // A chest past a full build as 20261020.2 opened it: five stat points banked. Chests bank none now (HOR-1352), but
    // the heroes kept before it carry these histories, and they're what this reads.
    bankPoints(build);
    if (auto && build.unspent) autoAssign(build, world.player);
    if (!auto && i % 7 === 6 && (spending === 'by hand' || i % 21 === 20)) spendPoints(build, world.player, i % 28 === 27 ? 'vitality' : 'energy', build.unspent ?? 0);
  }
  world.time = 1800;
  return host;
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
/** Her saved run as an act begins, as the game writes it. */
const savedRunOf = (host: RunHost): SavedRun => plain(captureRun(host));
/** Her kept as Normal's Baal falls: what starts her Nightmare. */
const keptOf = (host: RunHost): SavedRun => plain(takeSnapshot(host));
/** What 20261020.2 wrote: the same, with every single point its own step. */
const legacy = (saved: SavedRun, host: RunHost): SavedRun => ({ ...saved, build: { ...saved.build, history: [...host.build.history!] } });

const count = (history: string[], step: string) => history.filter((s) => s === step).length;
const banks = (history: string[]) => count(history, 'bank');
const points = (history: string[]) => history.filter((s) => s.startsWith('point:')).length;

/** The hero a history replays onto a new level-1 Sorceress (resume.ts replayHero, as CONTINUE puts her back). */
function replayed(history: string[]) {
  const player = newPlayer('sorceress', {} as HeroView);
  replayHero(player, history, gearTotals({}));
  return playerStats(player);
}

/**
 * Whether 20261020.2's reader takes this history: no longer than its cap, only the kinds of step every build since
 * HOR-389 writes (the passives' ids are the same in both), and a point spent only once banked.
 */
function oldReaderTakes(history: string[]) {
  const kind = new RegExp(`^(level|bank|tree:[123]|passive:\\w+|(attribute|point):(${ATTRIBUTES.join('|')}))$`);
  let banked = 0;
  for (const step of history) {
    if (!kind.test(step)) return false;
    if (step === 'bank') banked += ATTRIBUTE_POINTS;
    else if (step.startsWith('point:') && --banked < 0) return false;
  }
  return history.length <= OLD_CAP;
}

/** The build fields a reader keeps, which must come back exactly. */
const buildFields = (b: SavedRun['build'] | Build) => ({ level: b.level, attributes: b.attributes, unspent: b.unspent, passives: b.passives, trees: b.trees, skills: b.skills.map((s) => ({ id: s.id, level: s.level })) });

/** Every copy of the sorceress a save holds (HOR-2240): her bank and run, and each retired one's. */
const copiesOf = (save: Save, cls: ClassName = 'sorceress'): SavedRun[] =>
  [heroOf(save, cls)?.kept, heroOf(save, cls)?.run, ...retiredOf(save, cls).flatMap((r) => [r.kept, r.run])].filter((c): c is SavedRun => !!c);

/** A version 8 save (its saved runs and kept heroes as it kept them, read through the one-hero migration, HOR-2275). */
const emptySave = (changes: Record<string, unknown> = {}): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: { sorceress: 'nightmare' },
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe("HOR-1338: a hero past 2,000 build steps is read back, no point, pick or level lost", () => {
  // The chests audit's repro (tests/chestAudit.test.ts on claude/chest-stats-audit, test.fails there until this): 300
  // chests passed 2,000 steps on its base, and on this one's draws it takes 350.
  test('a level-99 hero who has opened 350 chests since her build filled is still read', () => {
    const host = longHero('auto', 350);
    expect(host.build.history!.length).toBeGreaterThan(OLD_CAP);
    const hero = { ...keptOf(host), difficulty: 'hell' as const };
    expect(readSavedRun(hero, 'sorceress')).not.toBeNull();
    expect(readSnapshot(hero, 'sorceress', 'terror')).not.toBeNull();
  });

  test.each<Spending>(['auto', 'by hand', 'kept'])('1,000 chests past a full build, points %s: the run save, the kept hero and its strict import', (spending) => {
    const host = longHero(spending, 1000);
    const live = host.build;
    expect(live.history!.length).toBeGreaterThan(OLD_CAP);
    // The run save (CONTINUE) and the kept hero (her Nightmare start), each read as the save reads it; the kept hero
    // as an imported one too (strict).
    const run = readSavedRun(savedRunOf(host), 'sorceress');
    const kept = readSnapshot(keptOf(host), 'sorceress', 'nightmare', true);
    for (const read of [run, kept]) {
      expect(read).not.toBeNull();
      expect(buildFields(read!.build)).toEqual(buildFields(live));
      expect(read!.run.level).toBe(99);
      // Every level and pick is there; the points spent are folded, five of one attribute to a step.
      const h = read!.build.history;
      expect(count(h, 'level')).toBe(98);
      expect(h.filter((s) => s.startsWith('passive:') || s.startsWith('tree:'))).toEqual(live.history!.filter((s) => s.startsWith('passive:') || s.startsWith('tree:')));
      expect(ATTRIBUTE_POINTS * banks(h) - points(h)).toBe(live.unspent ?? 0);
      // The same hero replayed, to a millionth.
      expect(diffStats(replayed(live.history!), replayed(h))).toEqual([]);
    }
  });

  test('CONTINUE puts her back as she stood: the same attributes, unspent points and stats as her unfolded history', async () => {
    const host = longHero('by hand', 1000);
    const saved = savedRunOf(host);
    const restore = async (raw: SavedRun) => {
      const into = fakeHost('sorceress');
      await restoreRun(into, readSavedRun(plain(raw), 'sorceress')!);
      return into;
    };
    const folded = await restore(saved);
    expect(buildFields(folded.build)).toEqual(buildFields(host.build));
    expect(diffStats(replayed(host.build.history!), playerStats(folded.world.player))).toEqual([]);
    // Saved again from there, as the next act's start: read the same, nothing folded twice.
    const again = readSavedRun(savedRunOf(folded), 'sorceress')!;
    expect(again.build.history).toEqual(saved.build.history);
    expect(buildFields(again.build)).toEqual(buildFields(host.build));
  });

  test('a save code carries her run and her kept hero, both read back whole', async () => {
    const host = longHero('auto', 1000);
    const run = savedRunOf(host);
    const kept = keptOf(host);
    const code = await saveCode(emptySave({ runs: { sorceress: run }, snapshots: { sorceress: { nightmare: kept } } }));
    const read = (await readSaveCode(code)) as { save: Save };
    // One hero now (HOR-2275), the other copy retired: both whole.
    expect(copiesOf(read.save)).toEqual(expect.arrayContaining([run, kept]));
  });
});

describe('a long history as today writes it, every point its own step', () => {
  test('is read, folded, with nothing lost: the run save, the kept hero, strictly too', () => {
    for (const spending of ['auto', 'by hand', 'kept'] as Spending[]) {
      const host = longHero(spending, 1000);
      const old = legacy(savedRunOf(host), host);
      expect(old.build.history.length, spending).toBeGreaterThan(OLD_CAP);
      const run = readSavedRun(plain(old), 'sorceress');
      const kept = readSnapshot(plain(legacy(keptOf(host), host)), 'sorceress', 'nightmare', true);
      for (const read of [run, kept]) {
        expect(read, spending).not.toBeNull();
        expect(buildFields(read!.build)).toEqual(buildFields(host.build));
        expect(diffStats(replayed(old.build.history), replayed(read!.build.history))).toEqual([]);
        // Folded as the game now writes it.
        expect(read!.build.history).toEqual(savedRunOf(host).build.history);
      }
    }
  });

  test('loads from the browser, and what today kept aside as unreadable comes back', () => {
    const host = longHero('auto', 1000);
    const run = legacy(savedRunOf(host), host);
    const kept = legacy(keptOf(host), host);
    localStorage.setItem(KEY, JSON.stringify(emptySave({ runs: { sorceress: run }, snapshots: { sorceress: { nightmare: kept } } })));
    const save = loadSave('sorceress');
    expect(copiesOf(save)).toHaveLength(2);
    for (const copy of copiesOf(save)) expect(buildFields(copy.build)).toEqual(buildFields(host.build));
    expect(localStorage.getItem(`${KEY}/unreadable/run/sorceress`)).toBeNull();
    expect(takeSaveNote()).toBeNull();
    // HOR-1089: 20261020.2 refused both and kept them aside, untouched. They come back on their own.
    localStorage.clear();
    resetSaveTrouble();
    localStorage.setItem(KEY, JSON.stringify(emptySave()));
    localStorage.setItem(`${KEY}/unreadable/run/sorceress`, JSON.stringify(run));
    localStorage.setItem(`${KEY}/unreadable/snapshot/sorceress/nightmare`, JSON.stringify(kept));
    const back = loadSave('sorceress');
    expect(copiesOf(back)).toHaveLength(2);
    for (const copy of copiesOf(back)) expect(buildFields(copy.build)).toEqual(buildFields(host.build));
    expect(localStorage.getItem(`${KEY}/unreadable/run/sorceress`)).toBeNull();
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/sorceress/nightmare`)).toBeNull();
  });

  test("Akara's reset gives back exactly the same points, picks and level, folded or not", () => {
    for (const spending of ['auto', 'by hand', 'kept'] as Spending[]) {
      const host = longHero(spending, 1000);
      const kit = kitFor('sorceress')!;
      const old = legacy(keptOf(host), host);
      const folded = readSnapshot(plain(old), 'sorceress', 'nightmare')!;
      const [a, b] = [resetSnapshot(old, kit), resetSnapshot(folded, kit)];
      // Every point the history gave, spent or not: a bank's 5 and a card's 5.
      const given = ATTRIBUTE_POINTS * (banks(old.build.history) + old.build.history.filter((s) => s.startsWith('attribute:')).length);
      for (const reset of [a, b]) {
        expect(reset.build.unspent, spending).toBe(given);
        expect(reset.build.attributes).toEqual({ strength: 0, dexterity: 0, vitality: 0, energy: 0 });
        expect(reset.run.redraft).toBe(heldPicks(kit, host.build));
        expect(count(reset.build.history, 'level')).toBe(98);
        expect(readSnapshot(plain(reset), 'sorceress', 'nightmare', true)).not.toBeNull();
      }
      expect(buildFields(b.build)).toEqual(buildFields(a.build));
    }
  });
});

describe('what the save writes', () => {
  test('a history an older build reads is written untouched', () => {
    const host = longHero('auto', 200);
    expect(host.build.history!.length).toBeLessThanOrEqual(OLD_CAP);
    expect(savedRunOf(host).build.history).toEqual(host.build.history);
    expect(keptOf(host).build.history).toEqual(host.build.history);
  });

  test('a longer one is folded into steps an older build reads, under its cap: a rollback keeps her', () => {
    for (const spending of ['auto', 'by hand'] as Spending[]) {
      const host = longHero(spending, 1000);
      const written = savedRunOf(host).build.history;
      expect(oldReaderTakes(written), spending).toBe(true);
      // About a step a chest instead of six.
      expect(written.length).toBeLessThan(host.build.history!.length / 3);
      expect(foldHistory(written)).toEqual(written);
    }
  });

  test('folding keeps a point spent only once banked, the unspent points and each attribute, at any length', () => {
    for (const [spending, seed] of [['auto', 1], ['by hand', 2], ['kept', 3], ['by hand', 4]] as [Spending, number][]) {
      const history = longHero(spending, 400, seed).build.history!;
      const folded = foldHistory(history);
      let banked = 0;
      for (const step of folded) {
        if (step === 'bank') banked += ATTRIBUTE_POINTS;
        else if (step.startsWith('point:')) expect(--banked).toBeGreaterThanOrEqual(0);
      }
      expect(ATTRIBUTE_POINTS * banks(folded) - points(folded)).toBe(ATTRIBUTE_POINTS * banks(history) - points(history));
      for (const a of ATTRIBUTES) {
        const given = (h: string[]) => ATTRIBUTE_POINTS * count(h, `attribute:${a}`) + count(h, `point:${a}`);
        expect(given(folded)).toBe(given(history));
        expect(count(folded, `point:${a}`)).toBeLessThan(ATTRIBUTE_POINTS);
      }
      expect(diffStats(replayed(history), replayed(folded))).toEqual([]);
    }
  });

  test('still refused: garbage past any length play reaches, and a point spent before it was banked', () => {
    const host = longHero('auto', 350);
    const saved = savedRunOf(host);
    const withHistory = (history: string[]) => ({ ...saved, build: { ...saved.build, history } });
    expect(readSavedRun(withHistory([...saved.build.history, ...Array(100_000).fill('bank')]), 'sorceress')).toBeNull();
    const old = legacy(saved, host).build.history;
    expect(readSavedRun(withHistory(['point:energy', ...old]), 'sorceress')).toBeNull();
    expect(readSavedRun(withHistory([...old, 'point:luck']), 'sorceress')).toBeNull();
  });
});
