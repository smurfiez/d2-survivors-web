// HOR-2896: a hero restarted from level 99 wears D2's full-set glow for good (HOR-2278), but a copy of her placed as the
// hero (meta.ts placeCopy: one an older version kept aside, back once this one reads it) wrote her record anew with
// its bank alone, and the glow and her best tier went with the old record.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { glowing, heroOf, loadSave, retiredOf } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { freshTierHero } from '../src/game/terror.ts';

const KEY = 'd2-survivors/save/v1';

function heroAt(difficulty: Difficulty, level: number): SavedRun {
  const h = freshTierHero('sorceress');
  return { ...h, difficulty, act: 5, time: 1800, run: { ...h.run, level, xp: 0, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

function save(hero: object) {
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
    heroes: { sorceress: hero },
    // A save the waves' build made (HOR-3097): its restart, which drops a hero's `best` from before the waves, has run.
    wavesRestart: { deep: 0 },
  };
}

beforeEach(() => localStorage.clear());

describe("a copy placed as the hero keeps her glow (HOR-2896)", () => {
  test('a bank kept aside, further along, comes back as her: still glowing, her best tier kept', () => {
    localStorage.setItem(KEY, JSON.stringify(save({ kept: heroAt('normal', 12), glow: true, best: 4 })));
    localStorage.setItem(`${KEY}/unreadable/kept/sorceress`, JSON.stringify(heroAt('hell', 60)));
    const loaded = loadSave('sorceress');
    const hero = heroOf(loaded, 'sorceress');
    expect(hero?.kept?.run.level).toBe(60);
    expect(glowing(loaded, 'sorceress')).toBe(true);
    expect(hero?.best).toBe(4);
    // The hero she was is retired whole, glow and all.
    expect(retiredOf(loaded, 'sorceress').some((copy) => copy.kept?.run.level === 12 && copy.glow)).toBe(true);
  });

  test('a hero who never glowed is placed without one', () => {
    localStorage.setItem(KEY, JSON.stringify(save({ kept: heroAt('normal', 12) })));
    localStorage.setItem(`${KEY}/unreadable/kept/sorceress`, JSON.stringify(heroAt('hell', 60)));
    const loaded = loadSave('sorceress');
    expect(glowing(loaded, 'sorceress')).toBe(false);
    expect(heroOf(loaded, 'sorceress')).toEqual({ kept: expect.anything() });
  });
});
