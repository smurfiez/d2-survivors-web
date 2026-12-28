// HOR-2820 (and HOR-3017): Charsi's new wares (the pierces, Faster Run/Walk, the mercenary's three...) were gone after a
// restart, on the desktop app and in a browser, while her older wares stayed. The game's own buy, save and reload keeps
// them; what lost them was an older build playing the save: every build's reader (readRanks) kept only the wares it
// sold, and wrote the save back without the rest. The browser's save shows it: its seal "broken", as a version 10 build
// leaves a version 11 save, carrying the newer seal along at its own version. Now a build keeps a ware it doesn't sell
// as it is, and one that reads a newer save kept aside (HOR-1252) brings back the wares an older build dropped.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { applyPowerUps, buyRank, loadSave, POWER_UPS, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { charsiContext } from '../src/game/reportContext.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';

const KEY = 'd2-survivors/save/v1';
const ASIDE = `${KEY}/newer`;
const VERSION = Number(/const SAVE_VERSION = (\d+);/.exec(readFileSync('src/game/meta.ts', 'utf8'))![1]);
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown> & { ranks: Record<string, number>; extraRanks?: Record<string, number> };

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe("Charsi's wares survive a save and a restart (HOR-2820)", () => {
  test('bought, saved and read again: the new wares and the old', () => {
    const save = loadSave('assassin');
    save.gold = 1_000_000;
    for (const id of ['strength', 'lightningPierce', 'poisonPierce', 'mercLife', 'mercResist'] as const) {
      expect(buyRank(save, id), id).toBe(true);
      expect(buyRank(save, id), id).toBe(true);
    }
    writeSave(save);
    const back = loadSave('assassin');
    expect(back.ranks).toMatchObject({ strength: 2, lightningPierce: 2, poisonPierce: 2, mercLife: 2, mercResist: 2 });
  });

  test("a ware this build doesn't sell (a newer build's) is kept as it is, its ranks past the maximum too", () => {
    const save = loadSave('assassin');
    save.ranks = { strength: 10, firePierce: 5 };
    save.extraRanks = { strength: 4 };
    writeSave(save);
    // What a newer build wrote: a ware this one has never heard of, at its maximum and past it.
    const newer = stored();
    newer.ranks.lifeLeechWare = 5;
    newer.extraRanks = { ...newer.extraRanks, lifeLeechWare: 3 };
    delete newer.seal;
    localStorage.setItem(KEY, JSON.stringify(newer));

    const read = loadSave('assassin');
    expect((read.ranks as Record<string, number>).lifeLeechWare).toBe(5);
    expect((read.extraRanks as Record<string, number>).lifeLeechWare).toBe(3);
    writeSave(read);
    expect(stored().ranks).toMatchObject({ strength: 10, firePierce: 5, lifeLeechWare: 5 });
    expect(stored().extraRanks).toMatchObject({ strength: 4, lifeLeechWare: 3 });
    // Unused here: nothing reads it, and REPORT's Charsi line names only what this build sells.
    const p = newPlayer('assassin', {} as HeroView);
    const plain = newPlayer('assassin', {} as HeroView);
    applyPowerUps(read, p);
    applyPowerUps({ ...read, ranks: { strength: 10, firePierce: 5 }, extraRanks: { strength: 4 } }, plain);
    expect(p).toEqual(plain);
    expect(charsiContext(read)).not.toContain('lifeLeech');
  });

  test('only whole counts under ids a ware could have: anything else is dropped, as before', () => {
    const save = loadSave('assassin');
    writeSave(save);
    const raw = stored();
    raw.ranks = { strength: 3, laterWare: 2.5, other: -1, huge: 1e9, 'not an id': 2, constructor: 4, toString: 1 };
    delete raw.seal;
    localStorage.setItem(KEY, JSON.stringify(raw));
    expect(loadSave('assassin').ranks).toEqual({ strength: 3 });
  });

  test('a save code carries a newer ware across too', async () => {
    const save = loadSave('assassin');
    save.ranks = { strength: 2, laterWare: 4 } as typeof save.ranks;
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && (read.save.ranks as Record<string, number>).laterWare).toBe(4);
  });

  test('an older build that dropped the new wares from a newer save: they come back from the save kept aside', () => {
    const save = loadSave('assassin');
    save.gold = 5000;
    save.ranks = { strength: 10, vitality: 7, lightningPierce: 3, poisonPierce: 5, mercLife: 2 };
    save.extraRanks = { strength: 10, poisonPierce: 4 };
    writeSave(save);
    const newer = stored();
    // What an older build wrote over it as it played: its own version, the newer seal carried along (a field it kept as
    // it was), the new wares gone, and its own play: a rank of Vitality bought, gold spent.
    const older = JSON.parse(JSON.stringify(newer)) as typeof newer;
    older.version = VERSION - 1;
    older.ranks = { strength: 10, vitality: 8 };
    older.extraRanks = { strength: 10 };
    older.gold = 1000;
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const back = loadSave('assassin');
    expect(back.ranks).toEqual({ strength: 10, vitality: 8, lightningPierce: 3, poisonPierce: 5, mercLife: 2 });
    expect(back.extraRanks).toEqual({ strength: 10, poisonPierce: 4 });
    expect(back.gold).toBe(1000);
    // Written back at once, and the aside gone.
    expect(stored().ranks).toMatchObject({ lightningPierce: 3, mercLife: 2 });
    expect(localStorage.getItem(ASIDE)).toBeNull();
    expect(takeSaveNote()?.title).toBe('Back in your save');
  });

  test("a START OVER in the older build gets nothing back", () => {
    const save = loadSave('assassin');
    save.ranks = { strength: 10, poisonPierce: 5 };
    writeSave(save);
    const newer = stored();
    const older = { ...JSON.parse(JSON.stringify(newer)), version: VERSION - 1, ranks: {}, gold: 0 };
    delete older.extraRanks;
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));
    expect(loadSave('assassin').ranks).toEqual({});
  });

  test('every ware has a plain id the reader keeps (WARE_ID)', () => {
    for (const id of Object.keys(POWER_UPS)) expect(id).toMatch(/^[a-z][A-Za-z0-9]{0,39}$/);
  });
});
