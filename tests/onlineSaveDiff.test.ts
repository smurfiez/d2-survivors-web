// What a run's batch carries of the game's copy to the server's save (HOR-7458, src/game/online/runPatch.ts diffSave,
// applyPatch, mendSave): the server's save after a batch must hold what the copy holds, its empty lists and records
// too. The save's hash leaves them out (saveHash.ts), so a copy and a server's save that differ by them hash the same,
// but the online page reads the server's save as it is: a bank with no banished cards came back without its list, and
// the next run from it threw (resume.ts replayStart).
import { describe, expect, test } from 'vitest';
import { freshSave, heroStart, unlockAfter, slayBaal, type Save } from '../src/game/meta.ts';
import { savedBuild, type SavedRun } from '../src/game/resume.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { applyPatch, diffSave, forbidden, mendSave } from '../src/game/online/runPatch.ts';
import { stableJson } from '../online/src/saveHash.ts';

const CLS = 'sorceress';
const copy = <T>(v: T): T => structuredClone(v);

/** Her bank as Baal's fall writes it (resume.ts takeSnapshot): a new build's lists, empty, and no chest owed. */
function bank(over: Partial<SavedRun['build']> = {}): SavedRun {
  const build = savedBuild(newBuild(kitFor(CLS)!));
  return {
    version: 1,
    cls: CLS,
    difficulty: 'normal',
    act: 5,
    time: 1500,
    run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
    build: { ...build, ...over },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

/** The server's save after a batch: the copy's changes on the save it last confirmed, as runs.ts applies them. */
function served(before: Save, after: Save): Save {
  const ops = diffSave(before, after, CLS);
  for (const op of ops) expect(forbidden(op, CLS)).toBeNull();
  const patched = applyPatch(before, ops);
  if (!patched.ok) throw new Error(patched.why);
  return patched.save;
}

/** The empty lists and records a value holds, by path: what the hash leaves out and a reader may still need. */
function empties(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.length ? value.flatMap((v, i) => empties(v, `${path}[${i}]`)) : [path];
  if (!value || typeof value !== 'object') return [];
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return entries.length ? entries.flatMap(([k, v]) => empties(v, `${path}.${k}`)) : [path];
}

describe("a run's batch keeps the copy's empty lists in the server's save", () => {
  test("a bank made at Baal's fall with no card banished keeps its list, and the next run from it starts", () => {
    const before = freshSave(false, 0);
    const after = copy(before);
    unlockAfter(after, CLS, 'normal');
    slayBaal(after, CLS, 'normal');
    after.heroes = { [CLS]: { kept: bank() } };
    expect(after.heroes[CLS]!.kept!.build.banished).toEqual([]);
    const server = served(before, after);
    expect(server.heroes?.[CLS]?.kept?.build.banished).toEqual([]);
    expect(empties(server)).toEqual(empties(after));
    // The run a waypoint row starts from her bank: Normal again (replayStart) and on past Baal (snapshotStart).
    expect(() => heroStart(server, CLS, 'normal')).not.toThrow();
    expect(heroStart(server, CLS, 'nightmare')?.onward).toBe(true);
  });

  test('a list emptied mid-run is emptied on the server, not taken out', () => {
    const before = freshSave(false, 0);
    before.unlocked[CLS] = 'nightmare';
    before.heroes = { [CLS]: { kept: bank({ banished: ['skill:fireBall'] }) } };
    before.inventoryByClass[CLS] = [{ id: 'it1aaaaaaaaaaaaa', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] }] as Save['inventoryByClass'][typeof CLS];
    const after = copy(before);
    after.heroes![CLS]!.kept!.build.banished = [];
    after.inventoryByClass[CLS] = [];
    const server = served(before, after);
    expect(server.heroes?.[CLS]?.kept?.build.banished).toEqual([]);
    expect(server.inventoryByClass[CLS]).toEqual([]);
    expect(() => heroStart(server, CLS, 'normal')).not.toThrow();
  });

  test('an item with no mods worn mid-run keeps its list, and one taken off leaves no husk', () => {
    const sword = { id: 'it1aaaaaaaaaaaaa', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] };
    const before = freshSave(false, 0);
    before.equippedByClass[CLS] = {};
    const worn = copy(before);
    worn.equippedByClass[CLS] = { weapon: sword } as Save['equippedByClass'][typeof CLS];
    const server = served(before, worn);
    expect(server.equippedByClass[CLS]).toEqual({ weapon: sword });
    const off = copy(worn);
    delete (off.equippedByClass[CLS] as Record<string, unknown>).weapon;
    // The slot goes whole: a husk of its empty lists (`{ mods: [] }`) read as an item with no base.
    expect(served(server, off).equippedByClass[CLS]).toEqual({});
  });

  test('a record made with nothing in it is made on the server too', () => {
    const before = freshSave(false, 0);
    const after = copy(before);
    after.heroes = { [CLS]: { run: { ...bank(), act: 1, time: 0 } } };
    after.heroes[CLS]!.run!.build.passives = {};
    const server = served(before, after);
    expect(server.heroes?.[CLS]?.run?.build.passives).toEqual({});
    expect(server.heroes?.[CLS]?.run?.run.pendingChests).toEqual([]);
    expect(empties(server)).toEqual(empties(after));
  });

  test("her record emptied by a new run, the copy's `heroes` gone with it (meta.ts tidyHero): hers goes, never `heroes` whole", () => {
    // HOR-7457's exit case: a hero left by SAVE AND EXIT past Andariel (her saved run), then a new run of hers, which
    // drops it; her record empty, the copy dropped `heroes`, and the batch deleting it whole was refused ("a run can't
    // change heroes"). Her record goes; the server's empty `heroes` hashes as the copy's none.
    const before = freshSave(false, 0);
    before.heroes = { [CLS]: { run: { ...bank(), act: 1, time: 600 } } };
    const after = copy(before);
    delete after.heroes;
    const server = served(before, after);
    expect(server.heroes?.[CLS]).toBeUndefined();
    expect(stableJson(server)).toBe(stableJson(after));
    // Another hero's record still can't go.
    const both = copy(before);
    both.heroes!.amazon = { kept: { ...bank(), cls: 'amazon' } };
    expect(diffSave(both, after, CLS).map((op) => forbidden(op, CLS))).toContain('heroes.amazon');
  });

  test("an empty list where a run may not write is left alone, so an honest batch isn't refused over it", () => {
    // A screen's empty grid (saveActions.ts): Charsi's stock looked at, another hero's bag opened.
    const before = freshSave(false, 0);
    const after = copy(before);
    after.stockByClass[CLS] = [];
    after.inventoryByClass.amazon = [];
    after.heroes = { amazon: { kept: bank() } };
    after.heroes.amazon!.kept!.cls = 'amazon';
    const base = copy(after);
    delete (base.heroes!.amazon!.kept!.build as Partial<SavedRun['build']>).banished;
    // Her copy holds lists the server's save doesn't (its bank from before the fix): none of them sent.
    expect(diffSave(base, after, CLS)).toEqual([]);
    expect(diffSave(before, { ...copy(before), stockByClass: { [CLS]: [] } }, CLS)).toEqual([]);
    // Anything of meaning there is still sent, and refused.
    const sold = copy(before);
    sold.stockByClass[CLS] = [{ id: 'it2aaaaaaaaaaaaa', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] }] as Save['stockByClass'][typeof CLS];
    expect(diffSave(before, sold, CLS).map((op) => forbidden(op, CLS))).toContain('stockByClass');
  });
});

describe('a save the server holds from before the fix is mended as it loads', () => {
  /** Her save on staging: a bank whose empty lists and records the old diff never sent. */
  function lost(): Save {
    const save = freshSave(false, 0);
    save.unlocked[CLS] = 'nightmare';
    save.baalSlain = { [CLS]: 'normal' };
    const kept = bank() as unknown as { build: Record<string, unknown>; run: Record<string, unknown> };
    for (const key of ['banished', 'history', 'passives']) delete kept.build[key];
    delete kept.run.pendingChests;
    save.heroes = { [CLS]: { kept: kept as unknown as SavedRun } };
    save.equippedByClass[CLS] = { weapon: { id: 'it1aaaaaaaaaaaaa', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3 } } as unknown as Save['equippedByClass'][typeof CLS];
    save.terror = { [CLS]: { open: 1, best: 0, cleared: 0 } } as unknown as Save['terror'];
    save.mercs = { [CLS]: { active: 'rogue', hired: { rogue: { name: 3, level: 5 } } } } as unknown as Save['mercs'];
    return save;
  }

  test("her bank's lost list threw as her next run started; mended, it starts, and nothing of meaning changed", () => {
    const save = lost();
    expect(() => heroStart(save, CLS, 'normal')).toThrow();
    const mended = mendSave(copy(save));
    expect(() => heroStart(mended, CLS, 'normal')).not.toThrow();
    expect(stableJson(mended)).toBe(stableJson(save));
    const kept = mended.heroes![CLS]!.kept!;
    expect(kept.build).toMatchObject({ banished: [], history: [], passives: {} });
    expect(kept.run.pendingChests).toEqual([]);
    expect((mended.equippedByClass[CLS] as Record<string, { mods: unknown }>).weapon.mods).toEqual([]);
    expect(mended.terror?.[CLS]?.offers).toEqual([]);
    expect((mended.mercs?.[CLS]?.hired.rogue as { picks?: unknown }).picks).toEqual([]);
  });

  test('a whole save is left as it is', () => {
    const save = lost();
    const whole = mendSave(copy(save));
    expect(mendSave(copy(whole))).toEqual(whole);
    const fresh = freshSave(true, 5);
    expect(mendSave(copy(fresh))).toEqual(fresh);
  });
});
