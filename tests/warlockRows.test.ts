// HOR-4429: warlock.json holds the Warlock's rows of the classic manifests (tools/warlock/rows.ts rowsOver), which the
// game lays back over them as they load (warlockInstalled.ts layRows): laid back, they give his manifest to the byte,
// and nothing classic can change. Without warlock.json (a classic install) no row is laid and he isn't installed.
import { describe, expect, test } from 'vitest';
import { rowsOver } from '../tools/warlock/rows.ts';
import { layRows, warlockInstalled, withWarlockRows } from '../src/game/classes/warlockInstalled.ts';
import { DATA_FILES, HASHED_FILES, hashTexts } from '../src/game/hashTexts.ts';

const classic = {
  classes: { sorceress: { NU: { file: 'a.png', fps: 15 } } },
  skillIcons: { sheets: { so: { file: 's.png' } }, skills: { 'Fire Bolt': { frame: 1 } } },
  classes2: [{ code: 'ama' }, { code: 'sor' }],
  flag: 3,
};

describe("the Warlock's rows", () => {
  test('laid back over the classic manifest, they give his manifest', () => {
    const his = structuredClone(classic) as Record<string, any>;
    his.classes.warlock = { NU: { file: 'warlock/neutral.png', fps: 15 } };
    his.skillIcons.sheets.war = { file: 'warlock/icons.png' };
    his.skillIcons.skills.Abyss = { frame: 58 };
    his.classes2.push({ code: 'war' });
    const rows = rowsOver(classic, his);
    expect(rows).toEqual({
      classes: { warlock: his.classes.warlock },
      skillIcons: { sheets: { war: his.skillIcons.sheets.war }, skills: { Abyss: { frame: 58 } } },
      classes2: [{ code: 'war' }],
    });
    expect(layRows(classic, rows)).toEqual(his);
  });

  test('a classic value he changed, or one he took away, throws', () => {
    const changed = structuredClone(classic);
    changed.classes.sorceress.NU.fps = 25;
    expect(() => rowsOver(classic, changed)).toThrow(/classic value \/classes\/sorceress\/NU\/fps/);
    const reordered = { ...structuredClone(classic), classes2: [{ code: 'sor' }, { code: 'ama' }] };
    expect(() => rowsOver(classic, reordered)).toThrow(/classic list/);
    const { flag: _, ...without } = classic;
    expect(() => rowsOver(classic, without)).toThrow(/removed \/flag/);
  });

  test('a row never overrides a classic value', () => {
    expect(layRows({ a: 1, b: { c: 2 } }, { a: 9, b: { c: 9, d: 4 } })).toEqual({ a: 1, b: { c: 2, d: 4 } });
  });

  test('with no warlock.json he is not installed and every manifest loads as it is', () => {
    expect(warlockInstalled).toBe(false);
    expect(withWarlockRows('classes', classic)).toBe(classic);
    expect(withWarlockRows('ui', null)).toBe(null);
  });
});

describe("the game data hash and the Warlock's part", () => {
  const classicFiles = DATA_FILES.map((file) => [file, `{"${file}":1}`] as const);
  const classic = hashTexts(classicFiles);
  test("a classic extraction's hash is as it was: no warlock.json, or one that doesn't install him", () => {
    expect(hashTexts([...classicFiles, ['warlock.json', null]])).toBe(classic);
    expect(hashTexts([...classicFiles, ['warlock.json', '{\n  "installed": false\n}']])).toBe(classic);
    expect(hashTexts([...classicFiles, ['warlock.json', 'not json']])).toBe(classic);
  });
  test('his rows count where he is installed', () => {
    const his = hashTexts([...classicFiles, ['warlock.json', '{"installed":true,"rows":{}}']]);
    expect(his).not.toBe(classic);
    expect(hashTexts([...classicFiles, ['warlock.json', '{"installed":true,"rows":{"ui":{}}}']])).not.toBe(his);
    expect(HASHED_FILES).toEqual([...DATA_FILES, 'warlock.json']);
  });
});
