// HOR-2240's save, hardened (an independent review's finds): what a rollback to version 9 (20261022.2) drops comes back
// once version 10 reads the save again, and a stored hero or retired list this version doesn't fully read is never
// dropped whole.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { addRetired, heroOf, keptHero, loadSave, MAX_RETIRED, retiredOf, retiredPastAside, savedRun, type RetiredHero } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { freshTierHero, readTerrorRecord, rollOffers, terrorOf, type TerrorRecord } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const NEWER = 'd2-survivors/save/v1/newer';
seedRandom(11);

function heroAt(difficulty: Difficulty, level: number, xp = 0, act = 5, cls: ClassName = 'sorceress'): SavedRun {
  const h = freshTierHero(cls);
  return { ...h, difficulty, act, time: 1800, run: { ...h.run, level, xp, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}
const tierRun = (level: number, tier: number): SavedRun => {
  const h = heroAt('hell', level, 5, 3);
  return { ...h, run: { ...h.run, continuedAt: 100, pastBaal: 2, terror: tier } };
};

/** A save with the Sorceress's one hero and her ladder at `ladder`. */
function v10(hero: object, ladder: TerrorRecord) {
  return {
    version: 10,
    gold: 5,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { sorceress: 'hell' },
    baalSlain: { sorceress: 'hell' },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    terror: { sorceress: ladder },
    heroes: { sorceress: hero },
  };
}

/**
 * What 20261022.2 leaves as it opens a version 10 save and plays on: the save kept aside whole (HOR-1252), then its own
 * write at version 9, with the fields it doesn't know (`heroes`, `retired`) as they were, and the ladder it couldn't
 * read (`best` past `open` - 1) dropped, or a tier run under way it couldn't see settled as a death.
 */
function rolledBack(save: ReturnType<typeof v10>, ladder: TerrorRecord | undefined) {
  localStorage.setItem(NEWER, JSON.stringify(save));
  const { terror: _, ...rest } = save;
  localStorage.setItem(KEY, JSON.stringify({ ...rest, version: 9, ...(ladder && { terror: { sorceress: ladder } }) }));
}

beforeEach(() => localStorage.clear());

// Its ladders are marked as a waves build's (HOR-3097), so what's held here is the rollback, not the tiers' restart.
describe('a rollback to version 9, then version 10 again', () => {
  test("a ladder a tier death left with its best past its open tier, which version 9 drops, comes back", () => {
    // Died on Terror 6: open back to 5, best 5 (terror.ts tierLost).
    const ladder = { open: 5, best: 5, cleared: 5, offers: rollOffers(5), waves: true as const };
    expect(readTerrorRecord(ladder, true)).not.toBeNull();
    rolledBack(v10({ kept: heroAt('hell', 95) }, ladder), undefined);
    const save = loadSave('sorceress');
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 5, best: 5 });
    expect(keptHero(save, 'sorceress')?.run.level).toBe(95);
    expect(localStorage.getItem(NEWER)).toBeNull();
  });

  test('a saved tier run on that ladder is still her run, not set aside', () => {
    const ladder = { open: 5, best: 5, cleared: 5, offers: rollOffers(5), playing: 1, waves: true as const };
    const run = tierRun(96, 5);
    rolledBack(v10({ kept: heroAt('hell', 95), run }, ladder), undefined);
    const save = loadSave('sorceress');
    expect(savedRun(save, 'sorceress')).toEqual(run);
    expect(terrorOf(save, 'sorceress')?.playing).toBe(1);
    expect(localStorage.getItem(`${KEY}/unreadable/run/sorceress`)).toBeNull();
  });

  test('a tier run under way that version 9 settled as a death (its offer rerolled, no longer playing) is under way again', () => {
    const ladder = { open: 7, best: 6, cleared: 6, offers: rollOffers(7), playing: 2, waves: true as const };
    const settled = { open: 7, best: 6, cleared: 6, offers: rollOffers(7), waves: true as const };
    rolledBack(v10({ kept: heroAt('hell', 95), run: tierRun(96, 7) }, ladder), settled);
    const save = loadSave('sorceress');
    expect(terrorOf(save, 'sorceress')).toEqual(ladder);
  });

  test('a ladder the older version climbed past its own stands', () => {
    const ladder = { open: 5, best: 5, cleared: 5, offers: rollOffers(5), waves: true as const };
    const climbed = { open: 9, best: 8, cleared: 8, offers: rollOffers(9), waves: true as const };
    rolledBack(v10({ kept: heroAt('hell', 95) }, ladder), climbed);
    expect(terrorOf(loadSave('sorceress'), 'sorceress')).toMatchObject({ open: 9, best: 8 });
  });

  test('START OVER in version 9 (no hero of hers left) brings no ladder back', () => {
    const ladder = { open: 5, best: 5, cleared: 5, offers: rollOffers(5), waves: true as const };
    localStorage.setItem(NEWER, JSON.stringify(v10({ kept: heroAt('hell', 95) }, ladder)));
    localStorage.setItem(KEY, JSON.stringify({ version: 9, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {} }));
    expect(terrorOf(loadSave('sorceress'), 'sorceress')).toBeNull();
  });
});

describe('a stored hero this version reads only in part', () => {
  test('a mark that makes no sense goes; her bank and run stay', () => {
    const kept = heroAt('hell', 95);
    localStorage.setItem(KEY, JSON.stringify(v10({ kept, glow: 'gold', best: -3 }, { open: 2, best: 1, cleared: 1, offers: rollOffers(2), waves: true as const })));
    expect(heroOf(loadSave('sorceress'), 'sorceress')).toEqual({ kept });
  });

  test('a retired list longer than this version keeps: its first MAX_RETIRED stay, the rest kept aside', () => {
    const list = Array.from({ length: MAX_RETIRED + 2 }, (_, i) => ({ kept: heroAt('nightmare', 90 - i), reached: { unlocked: 'hell', baalSlain: 'nightmare' }, why: 'restart' }));
    localStorage.setItem(KEY, JSON.stringify({ ...v10({ kept: heroAt('hell', 95) }, { open: 2, best: 1, cleared: 1, offers: rollOffers(2), waves: true as const }), retired: { sorceress: list } }));
    const save = loadSave('sorceress');
    expect(retiredOf(save, 'sorceress')).toHaveLength(MAX_RETIRED);
    for (const n of [MAX_RETIRED, MAX_RETIRED + 1]) expect(JSON.parse(localStorage.getItem(`${KEY}/unreadable/retired/sorceress/${n}`)!)).toEqual(list[n]);
  });

  test('a class past MAX_RETIRED retired copies keeps its lowest aside, never deleted; one playing out stays listed', () => {
    const save = loadSave('sorceress');
    const copy = (level: number, playOut = false): RetiredHero => ({ kept: heroAt('nightmare', level), reached: { unlocked: 'hell' }, why: 'restart', ...(playOut && { playOut: true as const }) });
    addRetired(save, 'sorceress', [copy(10, true), ...Array.from({ length: MAX_RETIRED - 1 }, (_, i) => copy(90 - i))]);
    expect(retiredOf(save, 'sorceress')).toHaveLength(MAX_RETIRED);
    // Two more: the lowest not playing out go aside, one after the other, each under a name of its own.
    addRetired(save, 'sorceress', [copy(95)]);
    addRetired(save, 'sorceress', [copy(94)]);
    const listed = retiredOf(save, 'sorceress').map((h) => h.kept!.run.level);
    expect(listed).toHaveLength(MAX_RETIRED);
    expect(listed).toContain(10);
    expect(listed).not.toContain(60);
    expect(listed).not.toContain(61);
    const aside = [0, 1].map((n) => JSON.parse(localStorage.getItem(`${KEY}/${retiredPastAside('sorceress', n)}`)!).kept.run.level);
    expect(aside).toEqual([60, 61]);
  });
});
