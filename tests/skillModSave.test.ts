// HOR-2581: skill modifiers in the save (skillModSave.ts): a class's points and the option each skill has on, set and
// taken back as the skill window does, read from a save and a code as far as they make sense.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { bankHero, loadSave, readSaveCode, restartHero, saveCode, type Save } from '../src/game/meta.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { addModPoint, MAX_MOD_POINTS, modPoints, readModRecords, setSkillMod, skillModsOf } from '../src/game/skillModSave.ts';

const KEY = 'd2-survivors/save/v1';
const CLS: ClassName = 'sorceress';

/** An empty save of this version. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 10,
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

describe('skill modifier points', () => {
  test('an option takes a point, another of the skill takes the same one, and taking it off gives it back', () => {
    const save = emptySave();
    expect(setSkillMod(save, CLS, 'fireBolt', 'split')).toBe(false);
    addModPoint(save, CLS);
    expect(setSkillMod(save, CLS, 'fireBolt', 'split')).toBe(true);
    expect(modPoints(save, CLS)).toEqual({ total: 1, used: 1, free: 0 });
    // No point free for a second skill, but the same skill's other option swaps.
    expect(setSkillMod(save, CLS, 'nova', 'echo')).toBe(false);
    expect(setSkillMod(save, CLS, 'fireBolt', 'frostfire')).toBe(true);
    expect(skillModsOf(save, CLS)).toEqual({ fireBolt: 'frostfire' });
    // Again on the option on, or null: off, its point back.
    expect(setSkillMod(save, CLS, 'fireBolt', 'frostfire')).toBe(true);
    expect(modPoints(save, CLS).free).toBe(1);
    expect(setSkillMod(save, CLS, 'nova', 'echo')).toBe(true);
    expect(setSkillMod(save, CLS, 'nova', null)).toBe(true);
    expect(skillModsOf(save, CLS)).toEqual({});
  });

  test("an option that isn't the skill's, or a skill that isn't the class's, is refused", () => {
    const save = emptySave();
    addModPoint(save, CLS);
    expect(setSkillMod(save, CLS, 'fireBolt', 'wider')).toBe(false);
    expect(setSkillMod(save, 'barbarian', 'fireBolt', 'split')).toBe(false);
  });

  test('a book gives a point up to the cap', () => {
    const save = emptySave();
    for (let i = 0; i < MAX_MOD_POINTS; i++) expect(addModPoint(save, CLS)).toBe(true);
    expect(addModPoint(save, CLS)).toBe(false);
    expect(modPoints(save, CLS).total).toBe(MAX_MOD_POINTS);
  });

  test('a save keeps what makes sense: points to the cap, its own skills, options no more than its points', () => {
    const read = readModRecords(
      {
        sorceress: { points: 99, on: { fireBolt: 'split', nova: 'nope', blizzard: 'split', iceBlast: 'ricochet' } },
        amazon: { points: 1, on: { fireBolt: 'split' } },
        druid: { points: 1.5 },
        necromancer: 'many',
        nobody: { points: 3 },
      },
      ['sorceress', 'amazon', 'druid', 'necromancer'],
    );
    expect(read).toEqual({ sorceress: { points: MAX_MOD_POINTS, on: { fireBolt: 'split', iceBlast: 'ricochet' } }, amazon: { points: 1, on: {} } });
    const few = readModRecords({ sorceress: { points: 1, on: { fireBolt: 'split', iceBlast: 'ricochet' } } }, ['sorceress']);
    expect(few?.sorceress?.on).toEqual({ fireBolt: 'split' });
  });

  test('a stored save and a code carry them', async () => {
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify({ ...emptySave(), skillMods: { sorceress: { points: 2, on: { fireBolt: 'split' } } } }));
    const save = loadSave(CLS);
    expect(save.skillMods).toEqual({ sorceress: { points: 2, on: { fireBolt: 'split' } } });
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.skillMods).toEqual({ sorceress: { points: 2, on: { fireBolt: 'split' } } });
  });

  test("Akara's start over keeps the class's points and the options they're on (the user, 23 Oct)", () => {
    localStorage.clear();
    const save: Save = { ...loadSave('paladin'), unlocked: { paladin: 'hell' }, baalSlain: { paladin: 'hell' } };
    const h = freshTierHero('paladin');
    bankHero(save, { ...h, run: { ...h.run, level: 90, pendingLevelUps: 0 }, build: { ...h.build, level: 90, history: Array(89).fill('level') } });
    addModPoint(save, 'paladin');
    addModPoint(save, 'paladin');
    expect(setSkillMod(save, 'paladin', 'blessedHammer', 'swarm')).toBe(true);
    expect(restartHero(save, 'paladin')).toBe(true);
    expect(modPoints(save, 'paladin')).toEqual({ total: 2, used: 1, free: 1 });
    expect(skillModsOf(save, 'paladin')).toEqual({ blessedHammer: 'swarm' });
  });
});
