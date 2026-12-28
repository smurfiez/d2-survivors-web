// HOR-1247: SAVES' Import wrote the imported save over this browser's and kept nothing of it, so a code pasted by mistake
// (last week's file, another browser's older copy, someone else's) took the player's progress for good. The fresh start
// (HOR-1053) keeps the save it wipes aside; Import, which replaces the whole save too, now keeps it as well.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BEFORE_IMPORT_KEY, importSave, loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';

describe("SAVES' Import keeps the save it replaces (HOR-1247)", () => {
  test('the stored save is kept aside, untouched, and the imported one is the save', async () => {
    const mine = loadSave('sorceress');
    mine.gold = 123_456;
    writeSave(mine);
    const before = localStorage.getItem(KEY);
    // An older code: no gold yet.
    const older = loadSave('sorceress');
    older.gold = 7;
    const read = await readSaveCode(await saveCode(older));
    if (!('save' in read)) throw new Error(read.error);
    expect(importSave(read.save)).toBe(true);
    expect(localStorage.getItem(BEFORE_IMPORT_KEY)).toBe(before);
    expect((JSON.parse(localStorage.getItem(KEY)!) as Save).gold).toBe(7);
    // The copy reads back as the save it was.
    localStorage.setItem(KEY, localStorage.getItem(BEFORE_IMPORT_KEY)!);
    expect(loadSave('sorceress').gold).toBe(123_456);
  });

  test('with nothing stored there is nothing to keep, and the import still goes in', () => {
    expect(importSave(loadSave('sorceress'))).toBe(true);
    expect(localStorage.getItem(BEFORE_IMPORT_KEY)).toBeNull();
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  test("both of SAVES' Replace actions (the game's menu and the plain page) import through it", () => {
    for (const file of ['src/game/Game.ts', 'src/main.ts']) {
      const source = readFileSync(file, 'utf8');
      const replace = source.slice(source.indexOf('replace: (save)'), source.indexOf('replace: (save)') + 400);
      expect(replace, file).toContain('importSave(save)');
    }
  });
});
