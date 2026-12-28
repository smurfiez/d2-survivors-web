// HOR-2277 (HOR-2240): Akara restarts the class's hero at level 1, free, and lists the retired heroes to swap back in.
// The restart keeps the class's gear, hireling and Cain's record, clears her build, shuts Nightmare, Hell and the tiers
// until she beats Baal again (the tiers reopening at tier 1, her best tier kept), and retires the old hero whole.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { bankHero, campSelf, canRestart, heroOf, keepRun, keptHero, loadSave, nextHeroLevel, restartHero, retiredOf, saveCode, readSaveCode, swapRetired, unlockedDifficulties, writeSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { bestTier, freshTierHero, openTerror, terrorOf, tierCleared } from '../src/game/terror.ts';
import { winAtFall } from '../src/game/win.ts';

/** A sorceress at `level`, banked as Baal fell on `difficulty`. */
function hero(level: number, difficulty: SavedRun['difficulty'] = 'hell'): SavedRun {
  const h = freshTierHero('sorceress');
  return { ...h, difficulty, run: { ...h.run, level, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/** A save whose sorceress climbed to Terror 12 at level 95, in her gear, with a hireling and a Cain's mark. */
function climbed(): Save {
  // A save of the waves' build (HOR-3097): its tiers opened marked it (win.ts markWaves).
  const save = { ...loadSave('sorceress'), unlocked: { sorceress: 'hell' as const }, baalSlain: { sorceress: 'hell' as const }, wavesRestart: { deep: 0 } };
  bankHero(save, hero(95));
  openTerror(save, 'sorceress');
  for (let tier = 1; tier <= 11; tier++) tierCleared(save, 'sorceress', tier);
  save.equippedByClass.sorceress = { ring1: { id: 'r1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 7, mods: [] } as never };
  save.mercs = { sorceress: { active: 'rogue', rogue: { name: 3, picks: [] } } } as never;
  save.cain = { freed: 'sorceress', quests: { sorceress: { N4: 'u' } } } as never;
  save.resets = { sorceress: ['nightmare'] };
  return save;
}

beforeEach(() => localStorage.clear());

describe("Akara's restart", () => {
  test('back to level 1 at Normal, keeping gear, hireling, Cain and Akara\'s resets taken; the old hero retired whole', () => {
    const save = climbed();
    const before = keptHero(save, 'sorceress')!;
    expect(canRestart(save, 'sorceress')).toBe(true);
    expect(restartHero(save, 'sorceress')).toBe(true);
    // Level 1, no build: a new run on Normal, the hireling's level following hers.
    expect(campSelf(save, 'sorceress')).toBeNull();
    expect(keptHero(save, 'sorceress')).toBeNull();
    expect(nextHeroLevel(save, 'sorceress')).toBe(1);
    expect(unlockedDifficulties(save, 'sorceress')).toEqual(['normal']);
    expect(save.baalSlain?.sorceress).toBeUndefined();
    // The class's own, untouched.
    expect(save.equippedByClass.sorceress?.ring1?.id).toBe('r1');
    expect(save.mercs?.sorceress).toBeDefined();
    expect(save.cain?.quests?.sorceress).toEqual({ N4: 'u' });
    expect(save.resets?.sorceress).toEqual(['nightmare']);
    // The tiers shut, her best tier kept as the class's record.
    expect(terrorOf(save, 'sorceress')).toBeNull();
    expect(bestTier(save, 'sorceress')).toBe(11);
    // The old hero, retired with all she'd reached.
    const [old] = retiredOf(save, 'sorceress');
    expect(old.kept).toBe(before);
    expect(old.why).toBe('restart');
    expect(old.reached).toMatchObject({ unlocked: 'hell', baalSlain: 'hell', terror: { open: 12, best: 11 } });
  });

  test("the tiers reopen at tier 1 once she beats Hell's Baal again, her best tier kept", () => {
    const save = climbed();
    restartHero(save, 'sorceress');
    save.unlocked.sorceress = 'hell';
    winAtFall(save, { cls: 'sorceress', difficulty: 'hell', time: 1800, continuedAt: null, tier: null, counts: true, snapshot: () => hero(70) });
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 1, best: 11 });
    expect(heroOf(save, 'sorceress')?.best).toBeUndefined();
  });

  test('not with a run of hers saved, nor for a new hero at level 1', () => {
    const save = climbed();
    keepRun(save, { ...hero(96), act: 2 });
    expect(canRestart(save, 'sorceress')).toBe(false);
    expect(restartHero(save, 'sorceress')).toBe(false);
    const fresh = loadSave('amazon');
    expect(restartHero(fresh, 'amazon')).toBe(false);
  });

  test('a save and its code keep the restarted hero, her retired self and her best tier', async () => {
    const save = climbed();
    restartHero(save, 'sorceress');
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(retiredOf(loaded, 'sorceress')).toEqual(retiredOf(save, 'sorceress'));
    expect(bestTier(loaded, 'sorceress')).toBe(11);
    const read = await readSaveCode(await saveCode(loaded));
    expect('save' in read && bestTier(read.save, 'sorceress')).toBe(11);
    expect('save' in read && retiredOf(read.save, 'sorceress')).toEqual(retiredOf(save, 'sorceress'));
  });
});

describe('a retired hero swapped back in', () => {
  test('she is the hero again, with what she had reached; the hero she replaces retires in turn; none is lost', () => {
    const save = climbed();
    restartHero(save, 'sorceress');
    // The new climb gets to Normal's Baal at 30.
    winAtFall(save, { cls: 'sorceress', difficulty: 'normal', time: 1800, continuedAt: null, tier: null, counts: true, snapshot: () => hero(30, 'normal') });
    expect(unlockedDifficulties(save, 'sorceress')).toEqual(['normal', 'nightmare']);
    expect(swapRetired(save, 'sorceress', 0)).toBe(true);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(95);
    expect(unlockedDifficulties(save, 'sorceress')).toEqual(['normal', 'nightmare', 'hell']);
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 12, best: 11 });
    const [climb] = retiredOf(save, 'sorceress');
    expect(climb).toMatchObject({ kept: { run: { level: 30 } }, why: 'swap', reached: { unlocked: 'nightmare', baalSlain: 'normal' } });
    // And back again.
    expect(swapRetired(save, 'sorceress', 0)).toBe(true);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(30);
    expect(terrorOf(save, 'sorceress')).toBeNull();
    expect(bestTier(save, 'sorceress')).toBe(11);
    expect(retiredOf(save, 'sorceress')).toHaveLength(1);
  });

  test("a migration's copy playing out her run brings it with her; not with a run of the hero's saved", () => {
    const save = climbed();
    const run = { ...hero(40, 'nightmare'), act: 3, run: { ...hero(40, 'nightmare').run, continuedAt: 100, pastBaal: 1 } };
    save.retired = { sorceress: [{ run, reached: { unlocked: 'nightmare', baalSlain: 'normal' }, why: 'migration', playOut: true }] };
    keepRun(save, { ...hero(96), act: 2 });
    expect(swapRetired(save, 'sorceress', 0)).toBe(false);
    heroOf(save, 'sorceress')!.run = undefined;
    delete heroOf(save, 'sorceress')!.run;
    expect(swapRetired(save, 'sorceress', 0)).toBe(true);
    expect(heroOf(save, 'sorceress')?.run).toBe(run);
    expect(retiredOf(save, 'sorceress')[0].kept?.run.level).toBe(95);
  });
});

test("Akara's menu runs both on a second click (its lines: tests/akaraMenu.test.ts), and stands the new hero", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  // Each after her saved run ends, if she has one (HOR-2387, tests/resetWithRun.test.ts), in one action (HOR-7088).
  const actions = readFileSync('src/game/saveActions.ts', 'utf8');
  // Its kept build for Akara's restore goes with the hero it was kept for (HOR-7957, buildKept.ts dropKept).
  expect(actions).toContain("endHeroRun(save, cls);\n    if (!restartHero(save, cls)) return no('rule');\n    dropKept(save, cls);\n    return done();");
  expect(actions).toContain("endHeroRun(save, cls);\n    if (!swapRetired(save, cls, index)) return no('rule');\n    dropKept(save, cls);\n    return done();");
  expect(game).toContain("if (!facts.bank || !this.act({ kind: 'akaraRestart', cls: kit.id }).ok) return this.openAkara(null, page);");
  expect(game).toContain("if (!this.act({ kind: 'akaraSwap', cls: kit.id, index }).ok) return this.openAkara(null, page);");
  expect(game).toContain('if (armed !== key) return this.openAkara(key, page);');
  // Out of her menu the camp stands the new hero (her menu holds the camp's state as 'town').
  expect(game).toContain("      this.state = 'camp';\n      void this.restandHero().then(() => this.hud.banner(line, 'unique'));");
});
