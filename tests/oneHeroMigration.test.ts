// HOR-2275 (HOR-2240's Model A): a version 9 save's copies of a class's hero (its saved run and its Nightmare, Hell and
// Terror kept heroes) fold into one hero, the furthest along, and every other copy is retired, never deleted: stored
// saves as they're read, save codes as they're imported, and a version 10 save an older version played over. The
// user's own exported saves, when they're on this machine (never committed), go through the import path too.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { campSelf, heroOf, keptHero, loadSave, oneHeroNote, oneHeroNoted, readSaveCode, retiredOf, saveCode, savedRun, writeSave, type Save } from '../src/game/meta.ts';
import { readSavedRun, readSnapshot, type SavedRun } from '../src/game/resume.ts';
import { freshTierHero, rollOffers, terrorOf } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
seedRandom(7);
/** Tier 7's offers, as the game rolls them (a code is read as strictly as the game writes). */
const OFFERS = rollOffers(7);
const NEWER = 'd2-survivors/save/v1/newer';

/** A hero of `cls` at `level` (a build with nothing but its levels), as a saved run of `act` on `difficulty`. */
function heroAt(difficulty: Difficulty, level: number, xp = 0, act = 5, cls: ClassName = 'sorceress'): SavedRun {
  const h = freshTierHero(cls);
  return { ...h, difficulty, act, time: 1800, run: { ...h.run, level, xp, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}
/** A saved run under way: Act `act` of `difficulty`, continued past Baal on Nightmare and Hell, a tier's with `tier`. */
function runAt(difficulty: Difficulty, level: number, act = 3, tier?: number): SavedRun {
  const h = heroAt(difficulty, level, 5, act);
  return { ...h, run: { ...h.run, ...(difficulty !== 'normal' && { continuedAt: 100, pastBaal: 1 }), ...(tier !== undefined && { terror: tier }) } };
}

/** A version 9 save, stored, with `fields`. */
function v9(fields: Record<string, unknown>) {
  return {
    version: 9,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { sorceress: 'hell' },
    baalSlain: { sorceress: 'hell' },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    // Marked as a waves build's ladder (HOR-3097), so what's held here is the one-hero migration, not the tiers' restart.
    terror: { sorceress: { open: 7, best: 6, offers: OFFERS, waves: true } },
    ...fields,
  };
}
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));
const load = () => loadSave('sorceress');

/** Every copy a save holds of `cls`'s hero, as JSON: her bank and run, and each retired one's. */
function copiesIn(save: Save, cls: ClassName = 'sorceress'): string[] {
  const hero = heroOf(save, cls);
  return [hero?.kept, hero?.run, ...retiredOf(save, cls).flatMap((r) => [r.kept, r.run])].filter(Boolean).map((c) => JSON.stringify(c));
}

/** Who a copy is, whatever repairs touched in her build (HOR-1405's banishes): where she stood and how far along. */
const who = (c: SavedRun) => `${c.difficulty}:${c.act}:${c.run.level}:${c.run.xp}:${c.run.terror ?? ''}`;

beforeEach(() => localStorage.clear());

describe('the migration of a stored version 9 save', () => {
  test("the audit's Sorceress: Terror 95 is the hero; Hell 71 retires; the Nightmare run 66 plays out once from her Nightmare 48", () => {
    const [h2, h3, h4, run] = [heroAt('normal', 48), heroAt('nightmare', 71), heroAt('hell', 95), runAt('nightmare', 66)];
    store(v9({ runs: { sorceress: run }, snapshots: { sorceress: { nightmare: h2, hell: h3, terror: h4 } } }));
    const save = load();
    expect(save.version).toBe(27);
    expect(heroOf(save, 'sorceress')).toEqual({ kept: h4 });
    expect(savedRun(save, 'sorceress')).toBeNull();
    expect(campSelf(save, 'sorceress')?.run.level).toBe(95);
    const retired = retiredOf(save, 'sorceress');
    expect(retired.map((r) => (r.run ?? r.kept)!.run.level)).toEqual([71, 66]);
    expect(retired[0]).toEqual({ kept: h3, reached: { unlocked: 'hell', baalSlain: 'nightmare' }, why: 'migration' });
    expect(retired[1]).toEqual({ kept: h2, run, reached: { unlocked: 'nightmare', baalSlain: 'normal' }, why: 'migration', playOut: true });
    // Nothing lost: each of the four copies is somewhere, once.
    expect(copiesIn(save).sort()).toEqual([h2, h3, h4, run].map((c) => JSON.stringify(c)).sort());
    // The stored save is version 11 now, without the old fields.
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.version).toBe(27);
    expect(stored.runs).toBeUndefined();
    expect(stored.snapshots).toBeUndefined();
    // The camp says it once.
    expect(oneHeroNote(save, 'sorceress')).toBe('Your Sorceress is now one hero, level 95. Your other copies are kept at Akara.');
    oneHeroNoted(save, 'sorceress');
    expect(oneHeroNote(save, 'sorceress')).toBeNull();
    // And it reads back the same.
    writeSave(save);
    const again = load();
    expect(heroOf(again, 'sorceress')).toEqual({ kept: h4 });
    expect(retiredOf(again, 'sorceress')).toEqual(retired);
  });

  test('a saved run further along than the kept hero it went on from is the hero, banked at that kept hero', () => {
    const [h2, run] = [heroAt('normal', 48), runAt('nightmare', 66)];
    store(v9({ unlocked: { sorceress: 'nightmare' }, baalSlain: { sorceress: 'normal' }, terror: undefined, runs: { sorceress: run }, snapshots: { sorceress: { nightmare: h2 } } }));
    const save = load();
    expect(heroOf(save, 'sorceress')).toEqual({ kept: h2, run });
    expect(retiredOf(save, 'sorceress')).toEqual([]);
    expect(oneHeroNote(save, 'sorceress')).toBeNull();
  });

  test('a saved tier run is the hero over her Terror bank, and the ladder still has it under way', () => {
    const [h4, run] = [heroAt('hell', 95, 50), runAt('hell', 96, 2, 7)];
    const raw = v9({ runs: { sorceress: run }, snapshots: { sorceress: { terror: h4 } } });
    (raw.terror as { sorceress: { playing?: number; left?: true } }).sorceress.playing = 1;
    (raw.terror as { sorceress: { playing?: number; left?: true } }).sorceress.left = true;
    store(raw);
    const save = load();
    expect(heroOf(save, 'sorceress')).toEqual({ kept: h4, run });
    expect(terrorOf(save, 'sorceress')?.playing).toBe(1);
  });

  test("Hell's kept hero further along than the Terror one (a replay of Nightmare's Baal) is the hero; the Terror one retires with the ladder", () => {
    const [h3, h4] = [heroAt('nightmare', 60), heroAt('hell', 55)];
    store(v9({ snapshots: { sorceress: { hell: h3, terror: h4 } } }));
    const save = load();
    expect(keptHero(save, 'sorceress')).toEqual(h3);
    const [retired] = retiredOf(save, 'sorceress');
    expect(retired.kept).toEqual(h4);
    expect(retired.reached).toMatchObject({ unlocked: 'hell', baalSlain: 'hell', terror: { open: 7, best: 6 } });
    // The class's own ladder is untouched: the hero plays it.
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 7, best: 6 });
  });

  test('a saved Normal run alone is the hero, with no bank: a death sends her to level 1, as before', () => {
    const run = runAt('normal', 30);
    store(v9({ unlocked: {}, baalSlain: {}, terror: undefined, runs: { sorceress: run } }));
    const save = load();
    expect(heroOf(save, 'sorceress')).toEqual({ run });
    expect(keptHero(save, 'sorceress')).toBeNull();
  });

  test("a lower Normal replay's run beside the Terror hero plays out once, with no bank (HOR-2245's case)", () => {
    const [h4, run] = [heroAt('hell', 95), runAt('normal', 12, 2)];
    store(v9({ runs: { sorceress: run }, snapshots: { sorceress: { terror: h4 } } }));
    const save = load();
    expect(heroOf(save, 'sorceress')).toEqual({ kept: h4 });
    expect(retiredOf(save, 'sorceress')).toEqual([{ run, reached: {}, why: 'migration', playOut: true }]);
  });

  test("a lower copy's saved tier run waits for a swap, the ladder no longer playing it", () => {
    const [h3, h4, run] = [heroAt('nightmare', 90), heroAt('hell', 80), runAt('hell', 81, 2, 7)];
    const raw = v9({ runs: { sorceress: run }, snapshots: { sorceress: { hell: h3, terror: h4 } } });
    (raw.terror as { sorceress: { playing?: number } }).sorceress.playing = 0;
    store(raw);
    const save = load();
    expect(keptHero(save, 'sorceress')).toEqual(h3);
    const copy = retiredOf(save, 'sorceress').find((r) => r.run)!;
    expect(copy).toMatchObject({ kept: h4, run, why: 'migration' });
    expect(copy.playOut).toBeUndefined();
    expect(terrorOf(save, 'sorceress')?.playing).toBeUndefined();
  });

  test('ties: the same level and experience go to the harder start, then to the saved run', () => {
    const [h3, h4] = [heroAt('nightmare', 80, 10), heroAt('hell', 80, 10)];
    store(v9({ snapshots: { sorceress: { hell: h3, terror: h4 } } }));
    expect(keptHero(load(), 'sorceress')).toEqual(h4);
    localStorage.clear();
    const run = { ...runAt('hell', 80, 4), run: { ...runAt('hell', 80, 4).run, xp: 10 } };
    store(v9({ runs: { sorceress: run }, snapshots: { sorceress: { hell: h3 } } }));
    expect(heroOf(load(), 'sorceress')).toEqual({ kept: h3, run });
  });

  test('more experience at the same level is further along', () => {
    const [h3, h4] = [heroAt('nightmare', 80, 20), heroAt('hell', 80, 10)];
    store(v9({ snapshots: { sorceress: { hell: h3, terror: h4 } } }));
    expect(keptHero(load(), 'sorceress')).toEqual(h3);
  });

  test("each class on its own; a class that beat Hell's Baal before the tiers has them open (HOR-955)", () => {
    const amazon = heroAt('nightmare', 70, 0, 5, 'amazon');
    store(v9({ unlocked: { sorceress: 'hell', amazon: 'hell' }, baalSlain: { sorceress: 'hell', amazon: 'hell' }, snapshots: { sorceress: { terror: heroAt('hell', 95) }, amazon: { hell: amazon } } }));
    const save = load();
    expect(keptHero(save, 'amazon')).toEqual(amazon);
    expect(terrorOf(save, 'amazon')).toMatchObject({ open: 1, best: 0 });
    expect(keptHero(save, 'sorceress')?.run.level).toBe(95);
  });
});

describe('save codes', () => {
  test('a version 9 code is migrated as a stored save is', async () => {
    const [h2, h3, h4, run] = [heroAt('normal', 48), heroAt('nightmare', 71), heroAt('hell', 95), runAt('nightmare', 66)];
    const code = await saveCode(v9({ runs: { sorceress: run }, snapshots: { sorceress: { nightmare: h2, hell: h3, terror: h4 } } }) as unknown as Save);
    const read = await readSaveCode(code);
    if (!('save' in read)) throw new Error(read.error);
    expect(heroOf(read.save, 'sorceress')).toEqual({ kept: h4 });
    expect(copiesIn(read.save).sort()).toEqual([h2, h3, h4, run].map((c) => JSON.stringify(c)).sort());
  });

  test('a version 10 code carries the hero, the retired copies and the note', async () => {
    store(v9({ runs: { sorceress: runAt('nightmare', 66) }, snapshots: { sorceress: { nightmare: heroAt('normal', 48), hell: heroAt('nightmare', 71), terror: heroAt('hell', 95) } } }));
    const save = load();
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.heroes).toEqual(save.heroes);
    expect(read.save.retired).toEqual(save.retired);
    expect(read.save.oneHeroNote).toEqual(save.oneHeroNote);
  });

  test("a version 10 code with version 9's fields, or a version 9 one with version 10's, is no code of the game's", async () => {
    const save = load();
    const bad = await readSaveCode(await saveCode({ ...save, runs: {} } as unknown as Save));
    expect('error' in bad).toBe(true);
    const old = await readSaveCode(await saveCode(v9({ heroes: {} }) as unknown as Save));
    expect('error' in old).toBe(true);
  });
});

describe('a version 10 save an older version played over (HOR-1252)', () => {
  test("its heroes, which the older version kept as fields it doesn't know, are copies beside its own, so none is lost", () => {
    const [h4, older] = [heroAt('hell', 95), heroAt('normal', 20)];
    // The version 10 save, kept aside as the older version opened it.
    localStorage.setItem(NEWER, JSON.stringify({ ...v9({}), version: 10, heroes: { sorceress: { kept: h4 } } }));
    // What the older version wrote over it: the heroes as they were, and its own play, a Nightmare kept hero at 20.
    store(v9({ heroes: { sorceress: { kept: h4 } }, snapshots: { sorceress: { nightmare: older } } }));
    const save = load();
    expect(keptHero(save, 'sorceress')).toEqual(h4);
    expect(retiredOf(save, 'sorceress').map((r) => r.kept)).toEqual([older]);
    // Brought back, the aside goes.
    expect(localStorage.getItem(NEWER)).toBeNull();
  });
});

// ——— The user's own saves (HOR-2240): read-only, on this machine only, never printed ———

const REAL = ['stages-save.txt', 'terror-ready-save.txt', 'terror-ready-save-bis.txt'].map((name) => `${process.env.HOME}/Developer/d2-survivors/${name}`);
const present = REAL.filter((path) => existsSync(path));

/** A code's JSON, as the game reads it (meta.ts readSaveCode), for counting what it held. */
function rawOf(code: string): Record<string, unknown> {
  const text = code.replace(/\s+/g, '');
  const body = text.slice(text.indexOf(':') + 1).replaceAll('-', '+').replaceAll('_', '/');
  return JSON.parse(new TextDecoder().decode(inflateSync(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)))));
}

describe.skipIf(present.length === 0)("the user's exported saves, through the import path", () => {
  test.each(present)('%s: every copy this version could read is kept, the furthest of each class the hero', async (path) => {
    const code = readFileSync(path, 'utf8');
    const raw = rawOf(code);
    const read = await readSaveCode(code);
    if (!('save' in read)) throw new Error(read.error);
    const save = read.save;
    const counts = { classes: 0, copies: 0, heroes: 0, retired: 0 };
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as ClassName[]) {
      // The copies the old reader accepted, as JSON.
      const runRaw = (raw.runs as Record<string, unknown> | undefined)?.[cls];
      const run = runRaw === undefined ? null : readSavedRun(runRaw, cls);
      const kept = Object.entries(((raw.snapshots as Record<string, Record<string, unknown>> | undefined)?.[cls] ?? {}) as Record<string, unknown>).flatMap(([start, entry]) => {
        const snapshot = readSnapshot(entry, cls, start as 'nightmare', true);
        return snapshot ? [snapshot] : [];
      });
      const before = [...(run ? [run] : []), ...kept];
      if (!before.length) continue;
      counts.classes++;
      counts.copies += before.length;
      const after = copiesIn(save, cls).map((c) => who(JSON.parse(c)));
      // Nothing lost: every copy before is a copy after.
      for (const copy of before) expect(after).toContain(who(copy));
      expect(after).toHaveLength(before.length);
      // The hero is the furthest along of them.
      const top = Math.max(...before.map((c) => c.run.level));
      expect(campSelf(save, cls)?.run.level ?? 1).toBe(top);
      counts.heroes++;
      counts.retired += retiredOf(save, cls).length;
    }
    expect(counts.heroes).toBe(counts.classes);
    console.info(`[HOR-2275] ${path.split('/').pop()}: ${counts.classes} classes, ${counts.copies} copies → ${counts.heroes} heroes, ${counts.retired} retired`);
  });
});
