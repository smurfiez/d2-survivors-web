// HOR-3539 (docs/design/2026-10-26-hardcore.md "Tamper protection", layers 1 and 2): Hardcore's save has a seal of its
// own, an edited one still plays with its living heroes marked for good, and beside it the graves and the save's
// generation are kept in three stores (localStorage's own key, IndexedDB, the desktop app's file), so a save copied
// back can't raise the dead and is told. Never a refusal, and never a legit player's save marked.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { GraveFile } from '../desktop/graves.ts';
import type { CopyDisk } from '../desktop/saveCopy.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { farWritten, GRAVES_KEY, layGrave, MAX_GRAVES, openGraves, readGraves, settle, SETTLE_MS, useGraveStores, type FarStore, type NearStore } from '../src/game/graves.ts';
import { deathSeams, fallenOf, hardcoreDeath } from '../src/game/hardcoreDeath.ts';
import { standingText } from '../src/game/leaderboardView.ts';
import { bankHero, heroOf, legitAgain, loadSave, resetHero, restoreWebCopy, unrankedWhy, writeSave, type Save } from '../src/game/meta.ts';
import { HARDCORE_TEST_PAGE_LINE, hardcoreRunRefusal, resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { standing } from '../src/game/saveCheck.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { sealState, sealedJson } from '../src/game/saveSeal.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { useCopyStore, type CopyStore, type SaveCopy } from '../src/game/webCopy.ts';

const SOFTCORE = 'd2-survivors/save/v1';
const HARDCORE = 'd2-survivors/hc/v1';

/** A page opening in `mode`, as a reload leaves it: nothing of the last page in memory (hardcoreSaves.test.ts). */
function page(mode: 'softcore' | 'hardcore') {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(true, `?mode=${mode}`, true);
}

/** The desktop app's file, in memory: what it holds, and a write that can be refused. */
function nearStore() {
  const store = { text: null as string | null, refuse: false };
  const near: NearStore = {
    read: () => store.text,
    write: (text) => {
      if (store.refuse) return false;
      store.text = text;
      return true;
    },
  };
  return { store, near };
}

/** IndexedDB, in memory: what it holds, and a read that can hang. */
function farStore() {
  const store = { text: null as string | null, hang: false };
  const far: FarStore = {
    read: () => (store.hang ? new Promise<string | null>(() => {}) : Promise.resolve(store.text)),
    write: async (text) => void (store.text = text),
  };
  return { store, far };
}

/** The clock the far stores settle by (graves.ts SETTLE_MS). */
let clock = 0;

/** A Hardcore save with a living hero of each of `classes`, banked, written: each has her id. */
function playing(...classes: ClassName[]): Save {
  page('hardcore');
  const save = loadSave(classes[0] ?? 'sorceress');
  save.gold = 1000;
  for (const cls of classes) bankHero(save, freshTierHero(cls));
  writeSave(save);
  return save;
}

/** `cls` dies, written as Game.dieForGood writes it. */
function dies(save: Save, cls: ClassName = 'sorceress') {
  hardcoreDeath(save, fallenOf(save, { cls, level: 48, xp: 900_000, difficulty: 'hell', tier: null, act: 3, side: null, time: 600, by: { who: 'Venom Lord', what: null }, worn: { ...save.equippedByClass[cls] }, now: Date.UTC(2026, 9, 26) }));
}

/** What localStorage holds of Hardcore (its save and its graves' key), to put back later as a player would. */
function copy() {
  return { save: localStorage.getItem(HARDCORE), graves: localStorage.getItem(GRAVES_KEY) };
}
function putBack(copied: ReturnType<typeof copy>, graves = true) {
  localStorage.setItem(HARDCORE, copied.save!);
  if (graves) {
    if (copied.graves === null) localStorage.removeItem(GRAVES_KEY);
    else localStorage.setItem(GRAVES_KEY, copied.graves);
  }
}

/** The page opening in Hardcore, IndexedDB read first (main.ts), and its save. */
async function reload(cls: ClassName = 'sorceress') {
  page('hardcore');
  await openGraves(20);
  return loadSave(cls);
}

beforeEach(() => {
  clock = 0;
  resetSaveTrouble();
  resetModeSwitch();
  useGraveStores({ desktop: null, far: null, now: () => clock });
  deathSeams.grave = layGrave;
  deathSeams.service = () => {};
});

afterEach(() => {
  useGraveStores({});
  useCopyStore(null);
});

describe("Hardcore's seal", () => {
  test('a Softcore save relabeled Hardcore is caught by the seal, and its heroes are marked', () => {
    page('softcore');
    const sc = loadSave('sorceress');
    bankHero(sc, freshTierHero('sorceress'));
    writeSave(sc);
    const raw = JSON.parse(localStorage.getItem(SOFTCORE)!);
    expect(sealState(raw)).toBe('sealed');
    // `mode` is under the seal, and Hardcore's seal is its own key's: relabeled, the seal no longer holds.
    const relabeled = { ...raw, mode: 'hc' };
    expect(sealState(relabeled)).toBe('broken');
    // A Hardcore save's label taken off is told the same.
    const hc = JSON.parse(sealedJson({ version: 13, gold: 0, mode: 'hc' }));
    expect(sealState(hc)).toBe('sealed');
    expect(sealState({ ...hc, mode: undefined })).toBe('broken');
    page('hardcore');
    localStorage.setItem(HARDCORE, JSON.stringify(relabeled));
    const loaded = loadSave('sorceress');
    expect(loaded.mode).toBe('hc');
    expect(unrankedWhy(loaded, 'sorceress')).toBe('edited');
    // It still plays, and it's sealed afresh, under Hardcore's key.
    expect(heroOf(loaded, 'sorceress')?.kept).toBeDefined();
    expect(sealState(JSON.parse(localStorage.getItem(HARDCORE)!))).toBe('sealed');
  });

  test("Softcore's seal is as it was", () => {
    page('softcore');
    const sc = loadSave('sorceress');
    sc.gold = 77;
    writeSave(sc);
    const text = localStorage.getItem(SOFTCORE)!;
    expect(sealState(JSON.parse(text))).toBe('sealed');
    expect(JSON.parse(text).gen).toBeUndefined();
    expect(localStorage.getItem(GRAVES_KEY)).toBeNull();
  });

  test('an edited Hardcore save plays on, its living heroes marked for good; a hero made afterwards is clean', () => {
    playing('sorceress', 'amazon');
    const raw = JSON.parse(localStorage.getItem(HARDCORE)!);
    localStorage.setItem(HARDCORE, JSON.stringify({ ...raw, gold: 9_999_999 }));
    page('hardcore');
    const save = loadSave('sorceress');
    expect(save.gold).toBe(9_999_999);
    expect(save.leaderboard?.edited).toBeUndefined();
    expect(unrankedWhy(save, 'sorceress')).toBe('edited');
    expect(unrankedWhy(save, 'amazon')).toBe('edited');
    // No re-draft clears it: not Akara's, not the check after one (Softcore's HOR-2926 rule).
    expect(legitAgain(save)).toBe(false);
    save.gold += 1_000_000;
    resetHero(save, 'sorceress');
    writeSave(save);
    // A hero made afterwards is clean; the marked ones stay so through every load.
    bankHero(save, freshTierHero('necromancer'));
    writeSave(save);
    page('hardcore');
    const again = loadSave('sorceress');
    expect(unrankedWhy(again, 'sorceress')).toBe('edited');
    expect(unrankedWhy(again, 'necromancer')).toBeNull();
    // Her standing says so, for good.
    const why = standing(again, 'sorceress', null);
    expect(why).toEqual({ counts: false, why: 'unranked', mark: 'edited' });
    expect(standingText(why, 'sorceress').fix).toMatch(/new Hardcore hero/);
    // A hero who dies takes her mark with her: the next of her class is clean.
    dies(again, 'amazon');
    bankHero(again, freshTierHero('amazon'));
    writeSave(again);
    page('hardcore');
    expect(unrankedWhy(loadSave('sorceress'), 'amazon')).toBeNull();
  });
});

describe('graves beside the save', () => {
  test('every living Hardcore hero has her id from her first write', () => {
    const save = playing('sorceress');
    expect(save.climbs?.sorceress?.hero).toMatch(/^[A-Za-z0-9_-]{22}$/);
    // Softcore's are made as they reach the tiers, as ever.
    page('softcore');
    const sc = loadSave('sorceress');
    bankHero(sc, freshTierHero('sorceress'));
    writeSave(sc);
    expect(sc.climbs?.sorceress).toBeUndefined();
  });

  test('a death lays her grave in every store before the save is written', async () => {
    const desktop = nearStore();
    const indexed = farStore();
    useGraveStores({ desktop: desktop.near, far: indexed.far, now: () => clock });
    const save = playing('sorceress');
    const id = save.climbs!.sorceress!.hero;
    const order: string[] = [];
    deathSeams.grave = (fallen) => {
      layGrave(fallen);
      order.push('grave');
      // Not written yet: she still stands in the stored save, and her grave is on every store that answers at once.
      expect(JSON.parse(localStorage.getItem(HARDCORE)!).heroes?.sorceress).toBeDefined();
      expect(readGraves(localStorage.getItem(GRAVES_KEY))?.graves[0]?.hero).toBe(id);
      expect(readGraves(desktop.store.text)?.graves[0]?.hero).toBe(id);
    };
    dies(save);
    await farWritten();
    expect(order).toEqual(['grave']);
    expect(readGraves(indexed.store.text)?.graves.map((g) => g.hero)).toEqual([id]);
    const grave = readGraves(localStorage.getItem(GRAVES_KEY))!.graves[0];
    expect(grave).toMatchObject({ cls: 'sorceress', level: 48, difficulty: 'hell', act: 4, by: 'Venom Lord', hero: id });
  });

  test.each(['localStorage', 'desktop', 'IndexedDB'] as const)('a save copied back after a death loads with her dead: the %s store alone', async (alone) => {
    const desktop = nearStore();
    const indexed = farStore();
    useGraveStores({ desktop: alone === 'desktop' ? desktop.near : null, far: alone === 'IndexedDB' ? indexed.far : null, now: () => clock });
    const save = playing('sorceress', 'amazon');
    const before = copy();
    const id = save.climbs!.sorceress!.hero;
    dies(save);
    await farWritten();
    // Copied back: the save alone where localStorage's key holds the grave; the save and its key, the whole of
    // localStorage, where the grave is in the desktop file or IndexedDB.
    putBack(before, alone !== 'localStorage');
    const loaded = await reload();
    expect(heroOf(loaded, 'sorceress')).toBeNull();
    expect(loaded.equippedByClass.sorceress).toBeUndefined();
    expect(loaded.fallen?.[0]).toMatchObject({ cls: 'sorceress', hero: id, by: 'Venom Lord', level: 48 });
    expect(loaded.fallen).toHaveLength(1);
    // The amazon lives on, as she did.
    expect(heroOf(loaded, 'amazon')?.kept).toBeDefined();
    // Written back so: the next load has her dead in the save itself.
    page('hardcore');
    expect(JSON.parse(localStorage.getItem(HARDCORE)!).heroes?.sorceress).toBeUndefined();
  });

  test("a grave whose save never got written still kills her (a crash between the grave and the save)", async () => {
    const save = playing('sorceress', 'amazon');
    // The page dies right after the grave, hardcoreDeath's first step: the save is never written.
    layGrave(fallenOf(save, { cls: 'sorceress', level: 48, xp: 900_000, difficulty: 'hell', tier: null, act: 3, side: null, time: 600, by: null, worn: {}, now: Date.now() }));
    const loaded = await reload();
    expect(heroOf(loaded, 'sorceress')).toBeNull();
    expect(loaded.fallen?.[0]?.cls).toBe('sorceress');
    // The save itself is legit: nobody living in it is marked.
    expect(unrankedWhy(loaded, 'amazon')).toBeNull();
  });

  test("a hero with her id and her life but no bank and no run yet (Act I alone) is dead by her grave too (HOR-4429's matrix, case F)", async () => {
    const save = playing('sorceress', 'amazon');
    // Act I played and left: her id and her life record stay, her bank and run don't exist yet.
    delete save.heroes!.sorceress;
    writeSave(save);
    const id = save.climbs!.sorceress!.hero;
    // She dies where the save isn't written after (a game without the Warlock holds a save with him whole).
    layGrave(fallenOf(save, { cls: 'sorceress', level: 9, xp: 9000, difficulty: 'normal', tier: null, act: 1, side: null, time: 300, by: null, worn: {}, now: Date.now() }));
    const loaded = await reload();
    expect(loaded.fallen?.map((f) => f.hero)).toEqual([id]);
    expect(loaded.climbs?.sorceress).toBeUndefined();
    expect(loaded.lives?.sorceress).toBeUndefined();
    expect(heroOf(loaded, 'amazon')?.kept).toBeDefined();
    // Her next run is a new hero's: a new id, a new record.
    page('hardcore');
    const again = loadSave('sorceress');
    expect(again.climbs?.sorceress?.hero).not.toBe(id);
    expect(again.fallen).toHaveLength(1);
  });
});

describe('the generation', () => {
  test('a save copied back over a newer one plays, its living heroes marked restored for good', async () => {
    const save = playing('sorceress');
    const before = copy();
    save.gold += 500;
    writeSave(save);
    writeSave(save);
    // Only the save's key copied back: localStorage's own key still holds the newer generation.
    putBack(before, false);
    const loaded = await reload();
    expect(loaded.gold).toBe(1000);
    expect(unrankedWhy(loaded, 'sorceress')).toBe('restored');
    // It plays on: a hero made afterwards is clean, and the mark stays through the next loads.
    bankHero(loaded, freshTierHero('druid'));
    writeSave(loaded);
    const again = await reload();
    expect(unrankedWhy(again, 'sorceress')).toBe('restored');
    expect(unrankedWhy(again, 'druid')).toBeNull();
    expect(standingText(standing(again, 'sorceress', null), 'sorceress').short).toBe('Save copied back');
  });

  test('the whole of localStorage copied back is told by IndexedDB and the desktop file once their generation settled', async () => {
    const desktop = nearStore();
    const indexed = farStore();
    useGraveStores({ desktop: desktop.near, far: indexed.far, now: () => clock });
    const save = playing('sorceress');
    const before = copy();
    save.gold += 1;
    writeSave(save);
    // Ten minutes on, the generation settles into the far stores.
    clock += SETTLE_MS;
    settle();
    await farWritten();
    expect(readGraves(desktop.store.text)!.gen).toBe(readGraves(localStorage.getItem(GRAVES_KEY))!.gen);
    putBack(before);
    for (const keep of ['desktop', 'IndexedDB'] as const) {
      useGraveStores({ desktop: keep === 'desktop' ? desktop.near : null, far: keep === 'IndexedDB' ? indexed.far : null, now: () => clock });
      putBack(before);
      expect(unrankedWhy(await reload(), 'sorceress')).toBe('restored');
    }
  });

  test('every crash point between the writes leaves a legit save unmarked', async () => {
    const desktop = nearStore();
    const indexed = farStore();
    useGraveStores({ desktop: desktop.near, far: indexed.far, now: () => clock });
    const save = playing('sorceress');
    // 1. The save written, the generation beside it never (a crash between the two): localStorage's key refuses.
    const keyWrite = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => (key === GRAVES_KEY ? undefined : keyWrite(key, value));
    save.gold += 1;
    writeSave(save);
    localStorage.setItem = keyWrite;
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
    // 2. The save refused (storage full): its generation is never raised beside it, and the older save stands.
    const live = await reload();
    const full = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => {
      if (key === HARDCORE) throw new DOMException('full', 'QuotaExceededError');
      full(key, value);
    };
    live.gold += 1;
    expect(writeSave(live)).toBe(false);
    localStorage.setItem = full;
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
    // 3. The browser loses its last minutes of localStorage (a crash before it reached disk), while IndexedDB and the
    // desktop file were written: they only ever take a generation SETTLE_MS old, so they're never ahead of it.
    const durable = await reload();
    durable.gold += 1;
    writeSave(durable);
    clock += SETTLE_MS;
    settle();
    const onDisk = copy();
    for (let i = 0; i < 5; i++) {
      durable.gold += 1;
      writeSave(durable);
      clock += 60_000;
      settle();
    }
    await farWritten();
    putBack(onDisk);
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
    // 4. The desktop file refuses a write, or is missing: nothing marked.
    desktop.store.refuse = true;
    const next = await reload();
    next.gold += 1;
    writeSave(next);
    clock += SETTLE_MS;
    settle();
    desktop.store.text = null;
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
  });

  test('IndexedDB missing or slow: the save loads, legit, at once', async () => {
    const indexed = farStore();
    indexed.store.hang = true;
    useGraveStores({ desktop: null, far: indexed.far, now: () => clock });
    const save = playing('sorceress');
    save.gold += 1;
    writeSave(save);
    const started = Date.now();
    const loaded = await reload();
    expect(Date.now() - started).toBeLessThan(1000);
    expect(unrankedWhy(loaded, 'sorceress')).toBeNull();
    useGraveStores({ desktop: null, far: null, now: () => clock });
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
    // One that throws as it's asked never stops the page opening (main.ts awaits openGraves).
    const throwing: FarStore = {
      read: () => {
        throw new Error('denied');
      },
      write: async () => {},
    };
    useGraveStores({ desktop: null, far: throwing, now: () => clock });
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
  });

  test("storage refused beside the save: the graves' key can't be written, and nothing is marked", async () => {
    useGraveStores({ local: { read: () => null, write: () => false }, desktop: null, far: null, now: () => clock });
    const save = playing('sorceress');
    save.gold += 1;
    writeSave(save);
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
    // A store that throws as it's read is one that knows nothing.
    useGraveStores({
      local: {
        read: () => {
          throw new Error('denied');
        },
        write: () => false,
      },
      desktop: null,
      far: null,
      now: () => clock,
    });
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
  });

  test("a save the game played back from the website's backup copy is lifted, never marked", async () => {
    const copies = new Map<number, SaveCopy>();
    const store: CopyStore = { all: async () => [...copies.values()], put: async (c) => void copies.set(c.at, c), drop: async (at) => void copies.delete(at) };
    useCopyStore(store);
    const save = playing('sorceress');
    copies.set(1, { at: 1, text: localStorage.getItem(HARDCORE)! });
    save.gold += 1;
    writeSave(save);
    writeSave(save);
    // localStorage comes back without the save (HOR-2928): the copy, older, is played back.
    localStorage.removeItem(HARDCORE);
    page('hardcore');
    await openGraves(20);
    expect(await restoreWebCopy()).toBe(true);
    const loaded = loadSave('sorceress');
    expect(unrankedWhy(loaded, 'sorceress')).toBeNull();
    // Lifted past what the stores hold: the next load reads it as current.
    expect(unrankedWhy(await reload(), 'sorceress')).toBeNull();
  });

  test("the website's backup copy from before her death, played back as localStorage comes back empty, loads with her dead (HOR-7924)", async () => {
    // restoreWebCopy plays the copy back unmarked (it's the game's own, notePlayedBack): only her grave keeps her dead.
    const indexed = farStore();
    useGraveStores({ desktop: null, far: indexed.far, now: () => clock });
    const copies = new Map<number, SaveCopy>();
    let keeping = true;
    const store: CopyStore = { all: async () => [...copies.values()], put: async (c) => void (keeping && copies.set(c.at, c)), drop: async (at) => void copies.delete(at) };
    useCopyStore(store);
    const save = playing('sorceress', 'amazon');
    // The browser's last copy is from before the death: none is taken after it.
    copies.set(1, { at: 1, text: localStorage.getItem(HARDCORE)! });
    keeping = false;
    dies(save);
    await farWritten();
    // localStorage comes back empty (HOR-2928): the save and the graves' key with it.
    localStorage.clear();
    page('hardcore');
    await openGraves(20);
    expect(await restoreWebCopy()).toBe(true);
    const loaded = loadSave('sorceress');
    expect(heroOf(loaded, 'sorceress')).toBeNull();
    expect(loaded.fallen?.map((h) => h.cls)).toEqual(['sorceress']);
    expect(heroOf(loaded, 'amazon')?.kept).toBeDefined();
    expect(heroOf(await reload(), 'sorceress')).toBeNull();
  });

  test("START OVER's new save writes on past the generation beside it: its heroes are never read as copied back", async () => {
    const save = playing('sorceress');
    for (let i = 0; i < 3; i++) writeSave(save);
    page('hardcore');
    localStorage.removeItem(HARDCORE);
    const fresh = loadSave('amazon');
    bankHero(fresh, freshTierHero('amazon'));
    writeSave(fresh);
    expect(unrankedWhy(await reload('amazon'), 'amazon')).toBeNull();
  });
});

describe('the stores', () => {
  test('a store missing a grave another holds gets it as the page opens', async () => {
    const desktop = nearStore();
    const indexed = farStore();
    useGraveStores({ desktop: desktop.near, far: indexed.far, now: () => clock });
    const save = playing('sorceress');
    dies(save);
    await farWritten();
    localStorage.removeItem(GRAVES_KEY);
    indexed.store.text = null;
    page('hardcore');
    await openGraves(20);
    await farWritten();
    expect(readGraves(localStorage.getItem(GRAVES_KEY))?.graves).toHaveLength(1);
    expect(readGraves(indexed.store.text)?.graves).toHaveLength(1);
  });

  test('read strictly: a grave without an id or out of range is dropped, at most MAX_GRAVES kept', () => {
    const grave = (i: number) => ({ cls: 'sorceress', level: 10, xp: 0, difficulty: 'normal', act: 1, at: 1_000 + i, time: 5, hero: `${'a'.repeat(18)}${String(i).padStart(4, '0')}` });
    const text = JSON.stringify({ v: 1, gen: 7, graves: [grave(1), { ...grave(2), hero: undefined }, { ...grave(3), level: 0 }] });
    expect(readGraves(text)).toEqual({ gen: 7, graves: [grave(1)] });
    expect(readGraves('{"v":2}')).toBeNull();
    expect(readGraves('not json')).toBeNull();
    expect(readGraves(JSON.stringify({ v: 1, gen: -3, graves: Array.from({ length: MAX_GRAVES + 5 }, (_, i) => grave(i)) }))).toMatchObject({ gen: 0 });
    expect(readGraves(JSON.stringify({ v: 1, gen: 1, graves: Array.from({ length: MAX_GRAVES + 5 }, (_, i) => grave(i)) }))!.graves).toHaveLength(MAX_GRAVES);
  });

  test("the desktop app's file: written whole, read back, and what doesn't read is refused", () => {
    const files = new Map<string, string>();
    const disk: CopyDisk = {
      exists: (path) => files.has(path),
      read: (path) => files.get(path)!,
      write: (path, text) => void files.set(path, text),
      rename: (from, to) => {
        files.set(to, files.get(from)!);
        files.delete(from);
      },
      mkdir: () => {},
    };
    const file = new GraveFile('/u/hc', disk);
    expect(file.read()).toBeNull();
    const text = JSON.stringify({ v: 1, gen: 3, graves: [] });
    expect(file.write(text)).toBe(true);
    expect(file.read()).toBe(text);
    expect([...files.keys()].some((path) => path.endsWith('.new'))).toBe(false);
    expect(file.write('{"gen":"x"}')).toBe(false);
    expect(file.read()).toBe(text);
    // A disk that refuses keeps the record before.
    disk.write = () => {
      throw new Error('EACCES');
    };
    expect(file.write(JSON.stringify({ v: 1, gen: 4, graves: [] }))).toBe(false);
    expect(file.read()).toBe(text);
  });
});

describe('no Hardcore run on a test page', () => {
  test('a play-changing parameter or automation: refused outside a dev build', () => {
    page('hardcore');
    expect(hardcoreRunRefusal('?god', false, false)).toBe(HARDCORE_TEST_PAGE_LINE);
    expect(hardcoreRunRefusal('?terror=5', false, false)).toBe(HARDCORE_TEST_PAGE_LINE);
    expect(hardcoreRunRefusal('', false, true)).toBe(HARDCORE_TEST_PAGE_LINE);
    expect(hardcoreRunRefusal('', false, false)).toBeNull();
    // Not a play-changing one: the mode's own, or none.
    expect(hardcoreRunRefusal('?mode=hardcore', false, false)).toBeNull();
    // A dev build starts one anywhere.
    expect(hardcoreRunRefusal('?god', true, true)).toBeNull();
    // Softcore's runs start as ever.
    page('softcore');
    expect(hardcoreRunRefusal('?god', false, true)).toBeNull();
  });
});

