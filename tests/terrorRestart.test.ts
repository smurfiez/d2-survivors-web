// HOR-3097: with the Terror waves (HOR-3067) every hero climbs again from tier 1. A ladder from before them has no
// `waves` mark (TerrorRecord.waves), and restartTiers starts it again as its save or code loads: tier 1 open, nothing
// best or cleared, a tier run saved to CONTINUE banked and dropped, her climb record and Cain's Terror tallies gone,
// the retired copies' ladders too. Her level, build and gear stay. A ladder of the waves' builds is never touched.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { syncClimbs } from '../src/game/climb.ts';
import { bankHero, keepRun, keptHero, loadSave, readSaveCode, restartTiers, saveCode, savedRun, writeSave, type Save } from '../src/game/meta.ts';
import { takeSaveNote } from '../src/game/saveTrouble.ts';
import { beginTier, freshTierHero, openTerror, rollOffers, terrorOf, tierCleared, tierLeft, tierStart, type TerrorRecord } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);

const current = (changes: Partial<Save> = {}): Save => ({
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

/** A ladder as a build before the waves left it: at `open`, its best and cleared one below, no `waves` mark. */
const oldLadder = (open: number): TerrorRecord => ({ open, best: open - 1, cleared: open - 1, offers: rollOffers(open) });

/** The hero Hell's Baal kept for `cls`, the tiers open as a build before the waves had them, at `open`. */
function before(open: number, cls: ClassName = 'sorceress') {
  const save = current({ unlocked: { [cls]: 'hell' } });
  const hero = freshTierHero(cls);
  bankHero(save, hero);
  save.terror = { [cls]: oldLadder(open) };
  return { save, hero };
}

beforeEach(() => {
  localStorage.clear();
  while (takeSaveNote());
});

describe('a ladder from before the waves climbs again from tier 1 (HOR-3097)', () => {
  test('a ladder at tier 50: tier 1 open, nothing best or cleared, three new offers at tier 1, marked as the waves\'', () => {
    seedRandom(3);
    const { save, hero } = before(50);
    expect(restartTiers(save)).toBe(true);
    const record = terrorOf(save, 'sorceress')!;
    expect(record).toMatchObject({ open: 1, best: 0, cleared: 0, waves: true });
    expect(record.offers).toHaveLength(3);
    expect(record.offers.every((o) => o.tier === 1)).toBe(true);
    expect(record.replay).toBeUndefined();
    expect(record.playing).toBeUndefined();
    // Her bank (level, build, gear) as it was.
    expect(keptHero(save, 'sorceress')).toEqual(hero);
    // Once: a marked ladder is the waves' own.
    expect(restartTiers(save)).toBe(false);
  });

  test('a tier run saved to CONTINUE ends with no death: she is banked as it stands, and it is dropped', () => {
    seedRandom(4);
    const { save, hero } = before(20);
    const offer = beginTier(save, 'sorceress', 1)!;
    keepRun(save, { ...tierStart(hero, offer, 0), hero: { revives: 0 } });
    tierLeft(save, 'sorceress');
    expect(savedRun(save, 'sorceress')?.run.terror).toBe(20);
    restartTiers(save);
    expect(savedRun(save, 'sorceress')).toBeNull();
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 1, best: 0 });
    expect(keptHero(save, 'sorceress')?.run.level).toBe(hero.run.level);
  });

  test("her climb record and Cain's Terror tallies go; another class's stay", () => {
    seedRandom(5);
    const { save } = before(9);
    bankHero(save, freshTierHero('amazon'));
    openTerror(save, 'amazon');
    tierCleared(save, 'amazon', 1);
    syncClimbs(save);
    expect(save.climbs?.sorceress).toBeDefined();
    expect(save.climbs?.amazon).toBeDefined();
    save.cain = { done: [], terror: { sorceress: { row: 2, acts: 5 }, amazon: { row: 1, acts: 1 } } } as unknown as Save['cain'];
    restartTiers(save);
    expect(save.climbs?.sorceress).toBeUndefined();
    expect(save.climbs?.amazon).toBeDefined();
    expect(save.cain?.terror).toEqual({ amazon: { row: 1, acts: 1 } });
    // The amazon's ladder is a waves build's (openTerror): as it was.
    expect(terrorOf(save, 'amazon')).toMatchObject({ open: 2, best: 1, waves: true });
  });

  test("a retired copy's ladder starts again too", () => {
    seedRandom(6);
    const { save } = before(30);
    save.retired = { sorceress: [{ reached: { unlocked: 'hell', baalSlain: 'hell', terror: oldLadder(40) }, why: 'restart', best: 40 }] } as unknown as Save['retired'];
    restartTiers(save);
    const copy = save.retired!.sorceress![0];
    expect(copy.reached.terror).toMatchObject({ open: 1, best: 0, cleared: 0, waves: true });
    expect(copy.best).toBeUndefined();
  });

  test('a save with no tiers is left as it is, unmarked: the tiers opening marks it (win.ts markWaves)', () => {
    const save = current();
    expect(restartTiers(save)).toBe(false);
    expect(save).toEqual(current());
  });
});

describe('as a save or a code loads', () => {
  test('a stored save from before the waves loads at tier 1, is written back marked, and says so once', () => {
    seedRandom(7);
    const { save } = before(12);
    localStorage.setItem(KEY, JSON.stringify(save));
    const loaded = loadSave('sorceress');
    expect(terrorOf(loaded, 'sorceress')).toMatchObject({ open: 1, best: 0, waves: true });
    expect(stored().terror.sorceress).toMatchObject({ open: 1, best: 0, waves: true });
    expect(takeSaveNote()?.title).toBe('Terror starts again');
    // Loaded again: nothing more to restart, nothing more to say.
    loadSave('sorceress');
    expect(takeSaveNote()).toBeNull();
    // Its first clear opens tier 2.
    tierCleared(loaded, 'sorceress', 1);
    expect(terrorOf(loaded, 'sorceress')).toMatchObject({ open: 2, best: 1 });
  });

  test("a save the waves' build wrote keeps its ladder as it is", () => {
    seedRandom(8);
    const save = current({ unlocked: { sorceress: 'hell' } });
    bankHero(save, freshTierHero('sorceress'));
    openTerror(save, 'sorceress');
    for (let tier = 1; tier <= 4; tier++) tierCleared(save, 'sorceress', tier);
    writeSave(save);
    expect(terrorOf(loadSave('sorceress'), 'sorceress')).toMatchObject({ open: 5, best: 4, waves: true });
    expect(takeSaveNote()).toBeNull();
  });

  test('a code from before the waves comes in at tier 1', async () => {
    seedRandom(9);
    const { save } = before(25);
    const read = (await readSaveCode(await saveCode(save))) as { save: Save };
    expect(terrorOf(read.save, 'sorceress')).toMatchObject({ open: 1, best: 0, waves: true });
  });
});
