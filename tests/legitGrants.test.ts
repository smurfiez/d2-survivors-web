// HOR-4068 (the owner, 28 Oct: "allow up to 525"): 21-24 Oct's uncapped level-up cards (HOR-2972) left heroes up to
// 20 stat points past D2's, and the leaderboard now lets 20 past at any level (rules.ts POINTS_GRACE), on the service
// (legit.ts `points`) and in the game's mirror (saveCheck.ts standing, its red mark; meta.ts pointsOver, the free
// re-draft). The most each grant gives a legit hero passes every hero rule (from HOR-4054's audit): records made by the
// game's own makeRecord, sent through the service's validateRecord, judged by legit.ts refusals.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import { makeRecord } from '../src/game/leaderboard.ts';
import { applyRunPowerUps, legitMost, loadSave, pointsOver, type Save } from '../src/game/meta.ts';
import { resetSnapshot, type SavedRun } from '../src/game/resume.ts';
import { standing } from '../src/game/saveCheck.ts';
import { ATTRIBUTES, newBuild, statPoints, type Build } from '../src/game/upgrades.ts';
import { refusals, type LegitContext } from '../src/leaderboard/legit.ts';
import { validateRecord, type RunRecord } from '../src/leaderboard/record.ts';
import { CLASS_PASSIVES, CLASS_SKILLS, d2StatPointsAtClear, MAX_MOD_POINTS, POINTS_GRACE, MAX_TREE_PICKS, SHARED_PASSIVES, SKILL_MOD_NAMES, xpForLevel } from '../src/leaderboard/rules.ts';

const CTX: LegitContext = { releases: null, tables: null, now: Date.parse('2026-10-28T08:00:00Z'), acceptDev: false };

/** A Hell build at `level` whose levels' points are `cards` attribute cards and `unspent` points, Charsi's ranks at 10. */
function maxBuild(cls: ClassName, save: Save, cards: number, unspent = 0, level = 99): Build {
  if (cls === 'warlock') throw new Error('Offline preview');
  const build = newBuild(kitFor(cls)!, 'hell');
  build.level = level;
  applyRunPowerUps(save, build);
  build.history = Array.from({ length: level - 1 }, () => 'level');
  for (let i = 0; i < cards; i++) {
    const a = ATTRIBUTES[i % 4];
    build.history.push(`attribute:${a}`);
    build.attributes[a] += 5;
  }
  if (unspent) build.unspent = unspent;
  // Every slot full, each skill and passive at its maximum, every tree at its picks: no hero holds more.
  const slots = build.slots ?? 6;
  build.skills = Object.entries(CLASS_SKILLS[cls])
    .sort((a, b) => b[1] - a[1])
    .slice(0, slots)
    .map(([id, level]) => ({ id, level, cooldown: 0 })) as Build['skills'];
  build.passives = Object.fromEntries(Object.entries({ ...CLASS_PASSIVES[cls], ...SHARED_PASSIVES }).slice(0, slots)) as Build['passives'];
  build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
  return build;
}

function recordOf(cls: ClassName, save: Save, build: Build): RunRecord {
  // Her skill modifiers: the most a class holds, each one of its skill's options.
  const held = [...build.skills.map((s) => s.id as string), ...Object.keys(build.passives)].filter((id) => SKILL_MOD_NAMES[id]);
  const mods = Object.fromEntries(held.slice(0, MAX_MOD_POINTS).map((id) => [id, Object.keys(SKILL_MOD_NAMES[id])[0]]));
  const record = makeRecord({
    runId: 'AAAAAAAAAAAAAAAAAAAAAA',
    player: 'BBBBBBBBBBBBBBBBBBBBBB',
    name: null,
    build: '20261027.4 ·bf1a451d',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-10-28T07:00:00.000Z',
    board: { kind: 'tier', tier: 20 },
    time: 300,
    continued: true,
    act: 1,
    replay: false,
    cls,
    level: build.level,
    xp: xpForLevel(build.level),
    glow: false,
    hero: build,
    mods,
    equipped: {},
    ranks: save.ranks,
    // Cain's Lam Esen's Tome on each difficulty (quests.ts cainGifts), outside her build.
    tomes: { strength: 15, dexterity: 0, vitality: 0, energy: 0 },
    stats: [],
    // Magic Find as Charsi's ten ranks give it, with no gear (legit.ts `find`, HOR-4487).
    numbers: { life: 5000, strength: 500, dexterity: 100, vitality: 300, energy: 50, fireResist: 75, coldResist: 75, lightningResist: 75, poisonResist: 75, magicFind: 100 },
    pace: { kills: 4000, seconds: 300, damage: 4000 * 200_000, damageSeconds: 300 },
    imported: false,
  });
  const read = validateRecord(JSON.parse(JSON.stringify(record)));
  if ('error' in read) throw new Error(`validateRecord: ${read.error}`);
  return read;
}

function maxSave() {
  localStorage.clear();
  const save = loadSave('paladin');
  for (const a of ATTRIBUTES) save.ranks[a] = 10;
  return save;
}

describe("the most a legit hero holds passes every hero rule, 20 stat points past D2's too", () => {
  test.each(ROSTER.map((r) => r.id))("%s: level 99, D2's 505 stat points and 525, Charsi's 10 ranks of each, every slot and modifier", (cls) => {
    const save = maxSave();
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, d2StatPointsAtClear(99) / 5)), CTX)).toEqual([]);
    // 525, as cards and as points not yet placed: counts. 530 doesn't.
    expect(POINTS_GRACE).toBe(20);
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, 105)), CTX)).toEqual([]);
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, 101, 20)), CTX)).toEqual([]);
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, 106)), CTX)).toEqual(['points']);
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, 101, 25)), CTX)).toEqual(['points']);
  });

  test("at any level: a level-50 hero at D2's and 20 counts, at D2's and 25 doesn't, on the service and in the game", () => {
    const save = maxSave();
    const d2 = d2StatPointsAtClear(50);
    for (const [over, counts] of [[0, true], [20, true], [25, false]] as const) {
      const build = maxBuild('paladin', save, d2 / 5, over, 50);
      expect(statPoints(build)).toBe(d2 + over);
      expect(refusals(recordOf('paladin', save, build), CTX)).toEqual(counts ? [] : ['points']);
      // The game's mirror: her standing, and the character screen's red mark that reads it.
      expect(standing(save, 'paladin', build).counts).toBe(counts);
    }
    expect(standing(save, 'paladin', maxBuild('paladin', save, 101, 25))).toMatchObject({ counts: false, why: 'points', points: 530, most: 505, level: 99 });
    expect(standing(save, 'paladin', maxBuild('paladin', save, 101, 20)).counts).toBe(true);
  });
});

/** An older build's hero, banked at level 99 in a Terror tier with `over` points past D2's in her history's banks. */
function olderHero(cls: ClassName, save: Save, over: number): SavedRun {
  const build = maxBuild(cls, save, 101, over);
  build.history!.push(...Array.from({ length: over / 5 }, () => 'bank'));
  return {
    version: 1,
    cls,
    difficulty: 'hell',
    act: 1,
    time: 0,
    run: { xp: xpForLevel(99), level: 99, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, terror: { tier: 20 } } as unknown as SavedRun['run'],
    build: { ...build, banished: [], skills: build.skills.map((s) => ({ ...s })) } as unknown as SavedRun['build'],
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

describe("an older build's hero over D2's stat points and the grace", () => {
  // 10 and 20 over: 21-24 Oct's cards (HOR-2972), counted now, with no re-draft owed.
  test.each([10, 20])('%i over: counts, and her re-draft costs as any does', (over) => {
    const cls: ClassName = 'paladin';
    const save = maxSave();
    expect(refusals(recordOf(cls, save, maxBuild(cls, save, 101, over)), CTX)).toEqual([]);
    save.heroes = { [cls]: { kept: olderHero(cls, save, over) } } as Save['heroes'];
    expect(pointsOver(save, cls)).toBe(false);
  });

  // 25 over, and a pre-cap chest hero: the board of 24 Oct's most, 7,175 past.
  test.each([25, 7175 - (7175 % 5)])('%i over: refused as `points` until the re-draft, which is free and leaves her legit', (over) => {
    const cls: ClassName = 'paladin';
    const save = maxSave();
    const hero = olderHero(cls, save, over);
    const runBuild = maxBuild(cls, save, 101, over);
    expect(statPoints(runBuild)).toBe(505 + over);
    expect(refusals(recordOf(cls, save, runBuild), CTX)).toEqual(['points']);
    save.heroes = { [cls]: { kept: hero } } as Save['heroes'];
    expect(pointsOver(save, cls)).toBe(true);
    const redrafted = resetSnapshot(hero, kitFor(cls)!, legitMost(save, kitFor(cls)!, hero));
    expect(statPoints(redrafted.build)).toBeLessThanOrEqual(d2StatPointsAtClear(99));
    // Her points as the re-draft gives them back, unspent, on the same Charsi's ranks: the service takes her.
    const after = newBuild(kitFor(cls)!, 'hell');
    applyRunPowerUps(save, after);
    Object.assign(after, { level: 99, history: redrafted.build.history, unspent: redrafted.build.unspent });
    expect(refusals(recordOf(cls, save, after), CTX)).toEqual([]);
  });
});
