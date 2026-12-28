// HOR-3067's review of the waves' restart (HOR-3097, meta.ts restartTiers): every shape a save from 20261025.1 can be
// in comes through it with no hero, copy, level, item or build lost, at tier 1; the restart runs once a save, ever,
// whatever a rollback to 20261025.1 drops; every best tier from before goes, with a ladder or none; and the furthest
// tier from before stays the item check's (climb.ts deepTier), so a deep climber's gear still counts.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { climbRecord } from '../src/game/climb.ts';
import { bankHero, heroOf, keepRun, keptHero, loadSave, markWaves, readSaveCode, restartHero, restartTiers, retiredOf, saveCode, savedRun, writeSave, type RetiredHero, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { saveItems } from '../src/game/saveCheck.ts';
import { sealedJson } from '../src/game/saveSeal.ts';
import { takeSaveNote } from '../src/game/saveTrouble.ts';
import { bestTier, freshTierHero, openTerror, rollOffers, terrorOf, tierCleared, tierStart, type TerrorRecord } from '../src/game/terror.ts';
import { winAtFall } from '../src/game/win.ts';
import { itemsFit } from '../src/leaderboard/chains.ts';
import { priceLevelMost } from '../src/leaderboard/rules.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as Record<string, any>;

/** A save as 20261025.1 writes one: version 13, sealed, no restart's mark. */
const old = (changes: Partial<Save> = {}): Save => ({
  version: 13,
  gold: 1234,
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

/** A ladder as 20261025.1 left it: at `open`, best and cleared one below, no `waves` mark. */
const oldLadder = (open: number): TerrorRecord => ({ open, best: open - 1, cleared: open - 1, offers: rollOffers(open) });

/** `cls` at `level` with `skills` picks, banked as Hell's Baal or a tier fell. */
function heroAt(cls: ClassName, level: number, xp = 1000): SavedRun {
  const h = freshTierHero(cls);
  return { ...h, time: level * 60, run: { ...h.run, level, xp, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/** `hero`'s tier run of `tier` at its act's start, further along (`level`), as CONTINUE keeps it. */
function tierRunOf(hero: SavedRun, tier: number, level: number): SavedRun {
  const run = tierStart(hero, { tier, act: 2, affixes: ['strong'] }, 0);
  return { ...run, time: hero.time + 300, run: { ...run.run, level, xp: hero.run.xp + 5000 }, build: { ...run.build, level, history: Array(level - 1).fill('level') } };
}

/** A worn ring of `id` at price level `level`. */
const ring = (id: string, level: number) => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level, mods: [] }) as never;

/** Each hero, copy and item a save holds, as a list to compare before and after. */
function census(save: Save) {
  const heroes = Object.entries(save.heroes ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([cls, h]) => ({ cls, level: (h?.run ?? h?.kept)?.run.level ?? 0, kept: h?.kept?.run.level ?? 0, skills: (h?.run ?? h?.kept)?.build.history.length ?? 0 }));
  const copies = Object.entries(save.retired ?? {}).flatMap(([cls, list]) => (list ?? []).map((c) => ({ cls, level: (c.run ?? c.kept)?.run.level ?? 0, why: c.why })));
  return { heroes, copies, items: saveItems(save).map((it) => it.id).sort(), gold: save.gold };
}

beforeEach(() => {
  localStorage.clear();
  while (takeSaveNote());
});

describe('every shape of a save from before the waves comes through with nothing lost (HOR-3067 review, finding 2)', () => {
  test('a hero with a bank and a tier run further along: banked at the run, the run ended', () => {
    seedRandom(21);
    const hero = heroAt('sorceress', 90);
    const save = old({ unlocked: { sorceress: 'hell' }, terror: { sorceress: oldLadder(40) }, equippedByClass: { sorceress: { ring1: ring('ring-a', 300) } } });
    bankHero(save, hero);
    keepRun(save, tierRunOf(hero, 40, 92));
    restartTiers(save);
    expect(savedRun(save, 'sorceress')).toBeNull();
    expect(keptHero(save, 'sorceress')!.run.level).toBe(92);
    expect(keptHero(save, 'sorceress')!.run.terror).toBeUndefined();
    expect(save.equippedByClass.sorceress?.ring1?.id).toBe('ring-a');
  });

  test('a hero with a tier run and no bank: the run itself is banked as she stands', () => {
    seedRandom(22);
    const hero = heroAt('necromancer', 88);
    const save = old({ unlocked: { necromancer: 'hell' }, terror: { necromancer: oldLadder(89) } });
    keepRun(save, tierRunOf(hero, 89, 89));
    expect(keptHero(save, 'necromancer')).toBeNull();
    restartTiers(save);
    const kept = keptHero(save, 'necromancer')!;
    expect(kept).toMatchObject({ act: 5, difficulty: 'hell', run: { level: 89 } });
    expect(kept.run.terror).toBeUndefined();
    expect(kept.build.history).toHaveLength(88);
    // Written and read back, she's a bank the game keeps (resume.ts readKept).
    writeSave(save);
    expect(keptHero(loadSave('necromancer'), 'necromancer')?.run.level).toBe(89);
  });

  test('retired copies: a bank and a tier run, a tier run alone (the one-hero migration), a bank alone, one shut with her best', () => {
    seedRandom(23);
    const copy = (c: Partial<RetiredHero>): RetiredHero => ({ reached: { unlocked: 'hell', baalSlain: 'hell', terror: oldLadder(30) }, why: 'migration', ...c }) as RetiredHero;
    const a = heroAt('amazon', 80);
    const b = heroAt('amazon', 85);
    const c = heroAt('amazon', 70);
    const d = heroAt('amazon', 60);
    const save = old({ unlocked: { amazon: 'hell' }, terror: { amazon: oldLadder(60) } });
    bankHero(save, heroAt('amazon', 95));
    save.retired = {
      amazon: [
        copy({ run: tierRunOf(b, 30, 86) }),
        copy({ kept: a, run: tierRunOf(a, 30, 82) }),
        copy({ kept: c }),
        copy({ kept: d, reached: { unlocked: 'hell' }, why: 'restart', best: 44 }),
      ],
    };
    const before = census(save);
    restartTiers(save);
    const after = retiredOf(save, 'amazon');
    expect(after.map((r) => [r.kept?.run.level, r.run])).toEqual([
      [86, undefined],
      [82, undefined],
      [70, undefined],
      [60, undefined],
    ]);
    expect(after.every((r) => r.best === undefined)).toBe(true);
    expect(after.slice(0, 3).every((r) => r.reached.terror?.open === 1 && r.reached.terror.best === 0)).toBe(true);
    expect(census(save)).toEqual(before);
    // Every copy swaps back in as Akara lists her: written, read back, all four.
    writeSave(save);
    expect(retiredOf(loadSave('amazon'), 'amazon').map((r) => r.kept?.run.level)).toEqual([86, 82, 70, 60]);
  });

  test('a hero Akara restarted, the tiers shut, her best kept: the best goes, and her tiers reopen at 0', () => {
    seedRandom(24);
    const save = old({ unlocked: { paladin: 'hell' }, baalSlain: { paladin: 'hell' } });
    bankHero(save, heroAt('paladin', 99));
    openTerror(save, 'paladin');
    delete terrorOf(save, 'paladin')!.waves;
    for (let tier = 1; tier <= 70; tier++) tierCleared(save, 'paladin', tier);
    restartHero(save, 'paladin');
    expect(heroOf(save, 'paladin')?.best).toBe(70);
    expect(restartTiers(save)).toBe(true);
    expect(heroOf(save, 'paladin')?.best).toBeUndefined();
    expect(retiredOf(save, 'paladin')[0].reached.terror).toMatchObject({ open: 1, best: 0 });
    openTerror(save, 'paladin');
    expect(bestTier(save, 'paladin')).toBe(0);
    // The furthest from before stays the item check's.
    expect(save.wavesRestart).toEqual({ deep: 70 });
  });

  test('every class at once, through loadSave: heroes, copies, levels, builds, items and gold all as they were', () => {
    seedRandom(25);
    const classes: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
    const save = old({ unlocked: Object.fromEntries(classes.map((c) => [c, 'hell'])) as Save['unlocked'], terror: Object.fromEntries(classes.map((c, i) => [c, oldLadder(10 + i * 10)])) });
    save.equippedByClass = Object.fromEntries(classes.map((c, i) => [c, { ring1: ring(`ring-${c}`, 105 + 8 * (9 + i * 10)) }]));
    classes.forEach((cls, i) => {
      const hero = heroAt(cls, 80 + i);
      if (i % 2 === 0) bankHero(save, hero);
      if (i < 5) keepRun(save, tierRunOf(hero, 10 + i * 10, 81 + i));
    });
    const before = census(save);
    localStorage.setItem(KEY, sealedJson(save));
    const loaded = loadSave('amazon');
    expect(takeSaveNote()?.title).toBe('Terror starts again');
    const after = census(loaded);
    // Each hero at the level her run had reached; nothing else moved.
    expect(after.heroes.map((h) => [h.cls, h.level])).toEqual(before.heroes.map((h) => [h.cls, h.level]));
    expect(after.heroes.every((h) => h.kept === h.level)).toBe(true);
    expect(after.items).toEqual(before.items);
    expect(after.gold).toBe(before.gold);
    expect(classes.every((c) => terrorOf(loaded, c)?.open === 1 && savedRun(loaded, c) === null)).toBe(true);
    expect(loaded.wavesRestart).toEqual({ deep: 69 });
    expect(loaded.leaderboard?.edited).toBeFalsy();
  });
});

describe('once a save, ever: a rollback to 20261025.1 and a roll forward (finding 3)', () => {
  /** 20261025.1 loads the stored save and writes it back: each ladder's `waves` mark dropped, every other field kept. */
  function rollBackAndForth(climb?: (save: Record<string, any>) => void) {
    const raw = stored();
    delete raw.seal;
    for (const record of Object.values(raw.terror ?? {}) as Record<string, unknown>[]) delete record.waves;
    climb?.(raw);
    localStorage.setItem(KEY, sealedJson(raw));
  }

  test('the climb made on 20261025.1 after the restart stays, and nothing restarts or says so again', () => {
    seedRandom(31);
    const save = old({ unlocked: { druid: 'hell' }, terror: { druid: oldLadder(50) } });
    bankHero(save, heroAt('druid', 90));
    localStorage.setItem(KEY, sealedJson(save));
    expect(terrorOf(loadSave('druid'), 'druid')).toMatchObject({ open: 1, best: 0 });
    expect(stored().wavesRestart).toEqual({ deep: 49 });
    // On 20261025.1 she clears tiers 1 to 3.
    rollBackAndForth((raw) => {
      raw.terror.druid = { ...raw.terror.druid, open: 4, best: 3, cleared: 3, offers: rollOffers(4) };
    });
    expect(stored().terror.druid.waves).toBeUndefined();
    const again = loadSave('druid');
    expect(takeSaveNote()).toBeNull();
    expect(terrorOf(again, 'druid')).toMatchObject({ open: 4, best: 3 });
    expect(again.wavesRestart).toEqual({ deep: 49 });
  });

  test("a save code from this build carries the mark, and its ladders come back the waves' (no restart)", async () => {
    seedRandom(32);
    const save = loadSave('sorceress');
    bankHero(save, heroAt('sorceress', 90));
    openTerror(save, 'sorceress');
    // Hell's Baal opened her tiers on this build (win.ts winAtFall): the save is the waves'.
    markWaves(save);
    expect(save.wavesRestart).toEqual({ deep: 0 });
    for (let tier = 1; tier <= 5; tier++) tierCleared(save, 'sorceress', tier);
    const code = await saveCode(save);
    // No ladder's own mark in it, which 20261025.1's import refuses as a key it doesn't know; the save's mark instead.
    const bytes = Uint8Array.from(atob(code.slice(code.indexOf(':') + 1).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const json = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    expect(json).not.toContain('"waves"');
    expect(JSON.parse(json).wavesRestart).toEqual({ deep: 0 });
    const read = (await readSaveCode(code)) as { save: Save };
    expect(terrorOf(read.save, 'sorceress')).toMatchObject({ open: 6, best: 5, waves: true });
    expect(read.save.wavesRestart).toEqual({ deep: 0 });
    expect(takeSaveNote()).toBeNull();
  });

  test("a code from before the waves restarts, and so does an old backup of the same save, once each", async () => {
    seedRandom(33);
    const save = old({ unlocked: { sorceress: 'hell' }, terror: { sorceress: oldLadder(25) } });
    bankHero(save, heroAt('sorceress', 90));
    const read = (await readSaveCode(await saveCode(save))) as { save: Save };
    expect(terrorOf(read.save, 'sorceress')).toMatchObject({ open: 1, best: 0, waves: true });
    expect(read.save.wavesRestart).toEqual({ deep: 24 });
  });
});

describe('a save with no tiers is marked as its tiers open', () => {
  test("Hell's Baal opens them on this build: marked, and Akara's restart keeps her best through a reload", () => {
    seedRandom(35);
    const save = old({ unlocked: { sorceress: 'hell' } });
    bankHero(save, heroAt('sorceress', 90));
    expect(restartTiers(save)).toBe(false);
    expect(save.wavesRestart).toBeUndefined();
    winAtFall(save, { cls: 'sorceress', difficulty: 'hell', time: 1800, continuedAt: null, tier: null, counts: true, snapshot: () => heroAt('sorceress', 91) });
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 1, waves: true });
    expect(save.wavesRestart).toEqual({ deep: 0 });
    for (let tier = 1; tier <= 8; tier++) tierCleared(save, 'sorceress', tier);
    restartHero(save, 'sorceress');
    writeSave(save);
    expect(bestTier(loadSave('sorceress'), 'sorceress')).toBe(8);
  });
});

describe("a deep climber's gear fits the item check after the restart (finding 1)", () => {
  test("tier 89's gear on a hero restarted at tier 1: the record's deep is 89, and the check passes", () => {
    seedRandom(41);
    const save = old({ unlocked: { necromancer: 'hell' }, terror: { necromancer: oldLadder(90) } });
    bankHero(save, heroAt('necromancer', 95));
    const level = 105 + 8 * 89;
    save.equippedByClass = { necromancer: { ring1: ring('m0000000mh3v8w2a', level) } };
    restartTiers(save);
    // A short clock: the clock's own bound is far below tier 89's price.
    const climb = climbRecord(save, 'necromancer', 600)!;
    expect(climb.deep).toBe(89);
    expect(level).toBeGreaterThan(priceLevelMost(1));
    const record = { endedAt: '2026-10-26T00:00:00.000Z', hero: { gear: [{ slot: 'ring1', item: { i: 'm0000000mh3v8w2a', l: level } }] } } as never;
    expect(itemsFit(record, climb)).toBe(true);
    // Without the restart's mark it wouldn't (the review's finding): 113 at tier 1.
    expect(itemsFit(record, { ...climb, deep: 0 })).toBe(false);
  });
});
