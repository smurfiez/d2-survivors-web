// HOR-4429: a save that holds D2R's Warlock, read by a game without the Warlock (files extracted from classic Diablo II),
// is played there and never written: the stored save stays whole for a game with the Warlock (meta.ts loadSave,
// writeSave; saveTrouble.ts holdForWarlock). START OVER and an import still replace it on purpose, keeping it aside as
// ever; a code or an online copy with the Warlock is refused (warlockSave.ts hasWarlock). Classic saves never hold any.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { hasWarlock } from '../src/game/warlockSave.ts';

const FIXTURE = JSON.parse(readFileSync('tests/fixtures/live-20261105.3-saves.json', 'utf8')) as { saves: Record<string, { stored: string }> };
const KEY = 'd2-survivors/save/v1';
const EVERYTHING = Object.entries(FIXTURE.saves).find(([name]) => /everything/.test(name))![1].stored;

type Meta = typeof import('../src/game/meta.ts');
/** The game's save module as a game with him (`d2r`) or without him loads it. */
async function game(d2r: boolean): Promise<Meta> {
  vi.resetModules();
  if (d2r) process.env.D2S_WARLOCK = '1';
  else delete process.env.D2S_WARLOCK;
  try {
    return (await import('../src/game/meta.ts')) as Meta;
  } finally {
    delete process.env.D2S_WARLOCK;
  }
}

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Record<string, any>;

beforeEach(() => localStorage.clear());

describe("what in a save is the Warlock's", () => {
  test("none of live's saves has anything of his", () => {
    for (const { stored } of Object.values(FIXTURE.saves)) expect(hasWarlock(JSON.parse(stored))).toBe(false);
  });
  test('his hero, his stats, his skill lines and his items are', () => {
    expect(hasWarlock({ heroes: { warlock: {} } })).toBe(true);
    expect(hasWarlock({ mods: [{ stat: 'classskills7', value: 1 }] })).toBe(true);
    expect(hasWarlock({ mods: [{ stat: 'skilltab22', value: 2 }] })).toBe(true);
    expect(hasWarlock({ stats: [{ stat: 'item_addskill_tab', param: 23, value: 1 }] })).toBe(true);
    expect(hasWarlock({ mods: [{ stat: 'oskill:abyss', value: 2 }] })).toBe(true);
    expect(hasWarlock({ id: 'x', base: 'Possessed Grimoire', rarity: 'rare', name: 'Doom Song' })).toBe(true);
    expect(hasWarlock({ id: 'x', base: 'Burnt Text', rarity: 'unique', name: 'Measured Wrath' })).toBe(true);
  });
  test("the classic classes' are not", () => {
    expect(hasWarlock({ mods: [{ stat: 'classskills6', value: 1 }, { stat: 'skilltab20', value: 1 }, { stat: 'oskill:teleport', value: 1 }] })).toBe(false);
    expect(hasWarlock({ note: 'Tome', other: 'Codex' })).toBe(false);
  });
  test('a player named "warlock" is not the Warlock (Codex review 5)', () => {
    expect(hasWarlock({ leaderboard: { name: 'warlock' } })).toBe(false);
    expect(hasWarlock({ fallen: [{ name: 'warlock', cls: 'sorceress' }] })).toBe(false);
    expect(hasWarlock({ fallen: [{ name: 'Ann', cls: 'warlock' }] })).toBe(true);
  });
});

/** Live's save of everything, stored by a game with the Warlock, with `heroes` its heroes (a Warlock's among them) and a grimoire in a shared tab. */
async function storedWithWarlock(heroes?: Record<string, unknown>): Promise<string> {
  const d2r = await game(true);
  localStorage.setItem(KEY, EVERYTHING);
  const save = json(d2r.loadSave('sorceress'));
  // The Warlock's hero's marks: a best Terror tier, tomes read, the glow (meta.ts readHeroMarks).
  save.heroes = heroes ?? { ...save.heroes, warlock: { best: 42, tomes: 2, glow: true } };
  const grimoire = { id: 'warlock-grimoire', base: 'Possessed Grimoire', type: 'shield', rarity: 'magic', name: 'Possessed Grimoire', level: 80, mods: [{ stat: 'classskills7', value: 2 }] };
  save.stashTabs.shared1 = [...(save.stashTabs.shared1 ?? []), grimoire];
  localStorage.setItem(KEY, JSON.stringify(save));
  json(d2r.loadSave('warlock'));
  return localStorage.getItem(KEY)!;
}

describe('a save with the Warlock on a game without the Warlock', () => {
  test('is played and never written: it stays whole, and a game with the Warlock reads it as it was', async () => {
    const before = await storedWithWarlock();
    const classic = await game(false);
    const played = json(classic.loadSave('sorceress'));
    expect(played.heroes.warlock).toBeUndefined();
    played.gold = (played.gold ?? 0) + 12345;
    expect(classic.writeSave(played as never)).toBe(false);
    expect(localStorage.getItem(KEY)).toBe(before);
    const trouble = await import('../src/game/saveTrouble.ts');
    expect(trouble.saveWritable()).toBe(false);
    expect(trouble.unwritableLine()).toBe(trouble.WARLOCK_UNSAVED_LINE);
    expect(trouble.unwritableNote()).toBe(trouble.WARLOCK_UNSAVED_NOTE);
    expect(trouble.takeSaveNote()).toBe(trouble.WARLOCK_HELD_NOTE);

    const again = await game(true);
    const back = json(again.loadSave('warlock'));
    expect(back.heroes.warlock).toEqual(json(JSON.parse(before)).heroes.warlock);
    expect(JSON.stringify(back.stashTabs)).toContain('warlock-grimoire');
  });

  test("rolled back past him (HOR-4429's matrix, case H): the older build keeps the save aside, and a game with him brings all of his back, the older build's play kept", async () => {
    await storedWithWarlock();
    const d2r0 = await game(true);
    // His gear and bag too, as he played.
    const played = json(d2r0.loadSave('warlock'));
    played.equippedByClass.warlock = { weapon: { id: 'warlock-worn', base: 'Burnt Text', type: 'shield', rarity: 'unique', name: 'Measured Wrath', level: 30, mods: [] } };
    localStorage.setItem(KEY, JSON.stringify(played));
    json(d2r0.loadSave('warlock'));
    const newer = localStorage.getItem(KEY)!;
    expect(JSON.parse(newer).version).toBeGreaterThan(25);
    // A build before him (live's 20261214.1, version 25), as it wrote it after keepNewer: every record keyed by his
    // class and every item of his gone, and its own play on top (gold won).
    const strip = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.filter((entry) => !hasWarlock(entry) || !(entry && typeof entry === 'object' && 'base' in entry)).map(strip);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'warlock').map(([key, entry]) => [key, strip(entry)]));
      return value;
    };
    const older = strip(JSON.parse(newer)) as Record<string, any>;
    older.version = 25;
    older.gold = (older.gold ?? 0) + 4321;
    delete older.seal;
    expect(hasWarlock(older)).toBe(false);
    localStorage.setItem(KEY, JSON.stringify(older));
    localStorage.setItem(`${KEY}/newer`, newer);

    // A classic game reads it first: his come back in what it plays, so it holds the save and writes nothing; the aside stays.
    const classic = await game(false);
    classic.loadSave('sorceress');
    expect(JSON.parse(localStorage.getItem(KEY)!).version).toBe(25);
    expect(localStorage.getItem(`${KEY}/newer`)).toBe(newer);

    const d2r = await game(true);
    const back = json(d2r.loadSave('warlock'));
    const was = json(JSON.parse(newer));
    expect(back.heroes.warlock).toEqual(was.heroes.warlock);
    expect(back.equippedByClass.warlock.weapon.id).toBe('warlock-worn');
    expect(JSON.stringify(back.stashTabs)).toContain('warlock-grimoire');
    expect(back.gold).toBe(older.gold);
    // Written so, and the aside gone.
    expect(JSON.parse(localStorage.getItem(KEY)!).heroes.warlock).toEqual(was.heroes.warlock);
    expect(localStorage.getItem(`${KEY}/newer`)).toBeNull();
  });

  test("the run's start says it isn't saved, not Act II's travel alone (HOR-4429's matrix, cases E and F)", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const said = game.match(/if \(!saveWritable\(\)\) this\.hud\.banner\(unwritableLine\(\)/g) ?? [];
    expect(said).toHaveLength(2);
    expect(game.indexOf('this.tellMuted();')).toBeLessThan(game.indexOf("performance.mark('d2s:run');"));
    expect(game.slice(game.indexOf('this.tellMuted();'), game.indexOf("performance.mark('d2s:run');"))).toContain('unwritableLine()');
  });

  test('a Warlock who is the only hero stays too (Codex review 4)', async () => {
    const before = await storedWithWarlock({ warlock: { best: 7 } });
    const classic = await game(false);
    const played = classic.loadSave('sorceress');
    classic.writeSave(played);
    expect(localStorage.getItem(KEY)).toBe(before);
    expect(json(JSON.parse(before)).heroes).toEqual({ warlock: { best: 7 } });
  });

  test('START OVER, Replace and COPY TO OFFLINE leave it as it is (Codex reviews 5 and 6)', async () => {
    const before = await storedWithWarlock();
    const classic = await game(false);
    const fresh = json(classic.loadSave('sorceress'));
    expect(classic.warlockKept()).toBe(true);
    expect(classic.startOver()).toBe(false);
    expect(classic.importSave(fresh as never)).toBe(false);
    expect(classic.adoptOnlineCopy(fresh, 'sorceress')).toBe(false);
    expect(localStorage.getItem(KEY)).toBe(before);
    expect(localStorage.getItem(classic.BEFORE_FRESH_START_KEY)).toBeNull();
  });

  test("a save code made here is of the stored save, whole: a game with the Warlock reads the Warlock's part back (Codex review 7)", async () => {
    const before = await storedWithWarlock();
    const classic = await game(false);
    const played = classic.loadSave('sorceress');
    expect(json(played).heroes.warlock).toBeUndefined();
    const code = await classic.saveCode(played);
    const d2r = await game(true);
    const read = await d2r.readSaveCode(code);
    expect('save' in read).toBe(true);
    const back = json('save' in read ? read.save : null);
    expect(back.heroes.warlock).toEqual(json(JSON.parse(before)).heroes.warlock);
    expect(JSON.stringify(back.stashTabs)).toContain('warlock-grimoire');
  });

  test("held, with the stored save unreadable at export: no code is made, never one without the Warlock's part (Codex review 8)", async () => {
    const before = await storedWithWarlock();
    const classic = await game(false);
    const played = classic.loadSave('sorceress');
    const getItem = localStorage.getItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((key: string) => {
      if (key === KEY) throw new DOMException('blocked', 'SecurityError');
      return getItem(key);
    });
    try {
      await expect(classic.saveCode(played)).rejects.toThrow('warlock_save_unreadable');
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(KEY)).toBe(before);
  });

  test('read as stored, before loadSave: a COPY TO OFFLINE taken as the page opens leaves it too (Codex review 6)', async () => {
    const before = await storedWithWarlock();
    const classic = await game(false);
    // No loadSave on this page yet: main.ts takes the copy first.
    const copy = json(JSON.parse(FIXTURE.saves[Object.keys(FIXTURE.saves)[0]].stored));
    expect(classic.warlockKept()).toBe(true);
    expect(classic.adoptOnlineCopy(copy, 'sorceress')).toBe(false);
    expect(classic.startOver()).toBe(false);
    expect(localStorage.getItem(KEY)).toBe(before);
  });

  test('a classic save is replaced as ever', async () => {
    const classic = await game(false);
    localStorage.setItem(KEY, EVERYTHING);
    classic.loadSave('sorceress');
    expect(classic.warlockKept()).toBe(false);
    expect(classic.startOver()).toBe(true);
    expect(localStorage.getItem(classic.BEFORE_FRESH_START_KEY)).not.toBeNull();
    expect(hasWarlock(JSON.parse(localStorage.getItem(KEY)!))).toBe(false);
  });

  test('a game with the Warlock replaces it as any save', async () => {
    await storedWithWarlock();
    const d2r = await game(true);
    d2r.loadSave('warlock');
    expect(d2r.warlockKept()).toBe(false);
    expect(d2r.startOver()).toBe(true);
  });

  test('a save code or an online copy with the Warlock is refused, the stored save untouched', async () => {
    const before = await storedWithWarlock();
    const d2r = await game(true);
    const code = await d2r.saveCode(d2r.loadSave('warlock'));
    const classic = await game(false);
    classic.loadSave('sorceress');
    const read = await classic.readSaveCode(code);
    expect('error' in read && read.error).toMatch(/Warlock/);
    expect(classic.adoptOnlineCopy(JSON.parse(before), 'sorceress')).toBe(false);
    expect(localStorage.getItem(KEY)).toBe(before);
  });
});
