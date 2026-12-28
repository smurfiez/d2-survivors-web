// HOR-2240 (Model A): a class has one hero, and every last boss she kills banks her as she stands: Baal on any
// difficulty, a replay's too, and every tier cleared, at the fall and again through his portal (meta.ts bankHero,
// win.ts). HOR-2231's rule (a kept hero replaced only by one further along) weighed copies of her against each other;
// with one hero there's nothing to weigh, and Baal's screen never says another hero "stays".
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { bankHero, keptHero, loadSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { openTerror, terrorOf } from '../src/game/terror.ts';
import { winAtFall, winAtPortal, type WinRun } from '../src/game/win.ts';
import type { Difficulty } from '../src/game/difficulty.ts';

const fresh = (): Save => ({ ...loadSave('sorceress'), unlocked: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 } });
const hero = (difficulty: Difficulty, level: number, xp = 0) => ({ cls: 'sorceress', difficulty, act: 5, run: { level, xp, pendingChests: [] } }) as unknown as SavedRun;
const run = (difficulty: Difficulty, level: number, xp = 0, tier: number | null = null): WinRun => ({
  cls: 'sorceress',
  difficulty,
  time: 1800,
  continuedAt: null,
  tier,
  counts: true,
  snapshot: () => hero(difficulty, level, xp),
});

/** A save whose sorceress has Hell's Baal slain and a level-`level` hero banked there. */
function climbed(level: number, xp = 0) {
  const save = fresh();
  save.unlocked.sorceress = 'hell';
  bankHero(save, hero('hell', level, xp));
  openTerror(save, 'sorceress');
  return save;
}

describe('every Baal banks her as she stands', () => {
  test("Hell's Baal again, on a replay at a lower level than she was banked at, banks her there: she is that hero", () => {
    // A replay starts from her bank, so she stands at least there; a lower one is a death's 10% (or a test's).
    const save = climbed(95);
    const won = winAtFall(save, run('hell', 94));
    expect(keptHero(save, 'sorceress')?.run.level).toBe(94);
    expect(won).toMatchObject({ kind: 'baal', terror: { level: 94, note: false } });
    expect(won.kind === 'baal' && 'stays' in won.terror!).toBe(false);
  });

  test('through his portal, again, with the levels she gained since', () => {
    const save = climbed(80);
    const won = winAtFall(save, run('hell', 81));
    winAtPortal(save, run('hell', 82), won);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(82);
    expect(won.kind === 'baal' && won.terror).toEqual({ level: 82, note: false });
  });

  for (const [difficulty, next] of [['normal', 'nightmare'], ['nightmare', 'hell']] as const) {
    test(`${difficulty}'s Baal banks her, a replay's too, and names the difficulty past his`, () => {
      const save = fresh();
      winAtFall(save, run(difficulty, 60));
      expect(keptHero(save, 'sorceress')).toMatchObject({ difficulty, run: { level: 60 } });
      const won = winAtFall(save, run(difficulty, 61));
      expect(keptHero(save, 'sorceress')?.run.level).toBe(61);
      expect(won).toMatchObject({ kept: { level: 61, next, note: false } });
    });
  }

  test("a Normal replay's Baal by a hero banked in Hell banks her on Normal, the tiers still hers", () => {
    const save = climbed(90);
    winAtFall(save, run('normal', 90, 500));
    expect(keptHero(save, 'sorceress')).toMatchObject({ difficulty: 'normal', run: { level: 90, xp: 500 } });
    expect(terrorOf(save, 'sorceress')?.open).toBe(1);
  });
});

describe("a tier's clear", () => {
  test('banks her as she stands, at the fall and through the portal', () => {
    const save = climbed(95, 1000);
    const won = winAtFall(save, run('hell', 95, 2000, 1));
    expect(keptHero(save, 'sorceress')?.run.xp).toBe(2000);
    winAtPortal(save, run('hell', 96, 0, 1), won);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(96);
  });
});

test("Baal's screen has no line for another hero who stays: there is none", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  expect(game).not.toContain('staysLine');
  expect(readFileSync('src/game/difficulty.ts', 'utf8')).not.toContain('export function staysLine');
});
