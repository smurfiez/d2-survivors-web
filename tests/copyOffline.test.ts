// HOR-8632: COPY TO OFFLINE copies an account's online save into this device's offline play, each mode to its own, the
// whole save in place of the offline one, kept aside first. The page that asked stages it; the page that opens in that
// mode writes it (online/copyOffline.ts). A copied save claims no wings or glow for another account. HOR-8637: the
// online save kept on the device (online/keptCopy.ts), for the copy where the server can't be reached.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { adoptOnlineCopy, freshSave, importSave, loadSave, offlineHeld, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { readClaim } from '../src/game/online/claim.ts';
import { COPY_KEY, stageCopy, takeCopy } from '../src/game/online/copyOffline.ts';
import { copiedClosed } from '../src/game/online/lines.ts';
import { resetSaveMode, saveKeys, storedMode } from '../src/game/saveMode.ts';
import { sealBroken } from '../src/game/saveSeal.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import { copyKeeper, dropKept, keepCopy, KEEP_AFTER_MS, KEPT_MOST_CHARS, keptCopy, keptKey, keptWhen } from '../src/game/online/keptCopy.ts';

/** A page opening offline in `mode`, holding the play lock. */
function page(mode: 'softcore' | 'hardcore') {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(true, `?mode=${mode}`, true);
}

/** An online save as the server sends it: born online, with gold, a rank and Tyrael's wings. */
function onlineSave(hc = false): Record<string, unknown> {
  const save = freshSave(hc, 1_763_000_000);
  save.gold = 4_321;
  save.ranks = { strength: 2 };
  save.light = { shards: 10, wings: true } as Save['light'];
  return JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
}

const session = new Map<string, string>();
beforeEach(() => {
  session.clear();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => void session.set(key, String(value)),
    removeItem: (key: string) => void session.delete(key),
  });
  resetSaveTrouble();
});

describe('COPY TO OFFLINE (HOR-8632)', () => {
  test("the online save replaces this mode's offline one, which is kept aside; sealed, not edited, and marked copied", () => {
    page('softcore');
    const mine = loadSave('sorceress');
    mine.gold = 99;
    writeSave(mine);
    const before = localStorage.getItem(saveKeys('softcore', true).save);
    expect(adoptOnlineCopy(onlineSave(), 'sorceress')).toBe(true);
    expect(localStorage.getItem(saveKeys('softcore', true).beforeImport)).toBe(before);
    const stored = JSON.parse(localStorage.getItem(saveKeys('softcore', true).save)!) as Record<string, unknown>;
    expect(sealBroken(stored)).toBe(false);
    expect(stored.fromOnline).toBe(true);
    // The next page reads it as its own.
    page('softcore');
    const read = loadSave('sorceress');
    expect(read.gold).toBe(4_321);
    expect(read.ranks.strength).toBe(2);
    expect(read.leaderboard?.edited).toBeFalsy();
  });

  test('a copied save claims no wings for another account', () => {
    page('softcore');
    expect(readClaim(onlineSave(), 'softcore')).not.toBeNull();
    adoptOnlineCopy(onlineSave(), 'sorceress');
    expect(readClaim(JSON.parse(localStorage.getItem(saveKeys('softcore', true).save)!), 'softcore')).toBeNull();
  });

  test("SAVES' export and import keep the copied mark, so the code claims no wings either", async () => {
    page('softcore');
    adoptOnlineCopy(onlineSave(), 'sorceress');
    page('softcore');
    const read = await readSaveCode(await saveCode(loadSave('sorceress')));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.fromOnline).toBe(true);
    expect(read.save.light?.wings).toBe(true);
    expect(read.save.leaderboard?.edited).toBeFalsy();
    importSave(read.save);
    expect(readClaim(JSON.parse(localStorage.getItem(saveKeys('softcore', true).save)!), 'softcore')).toBeNull();
  });

  test("each mode to its own: Hardcore's online save goes only to an offline Hardcore page", () => {
    page('softcore');
    expect(adoptOnlineCopy(onlineSave(true), 'sorceress')).toBe(false);
    expect(localStorage.getItem(saveKeys('softcore', true).save)).toBeNull();
    page('hardcore');
    expect(adoptOnlineCopy(onlineSave(true), 'sorceress')).toBe(true);
    expect(adoptOnlineCopy(onlineSave(false), 'sorceress')).toBe(false);
    page('hardcore');
    expect(loadSave('sorceress')).toMatchObject({ gold: 4_321, mode: 'hc' });
    expect(localStorage.getItem(saveKeys('softcore', true).save)).toBeNull();
  });

  test('what the offline save holds is said before it is replaced; nothing, where it holds nothing', () => {
    page('softcore');
    expect(offlineHeld('softcore')).toBeNull();
    writeSave(loadSave('sorceress'));
    expect(offlineHeld('softcore')).toBeNull();
    const mine = loadSave('sorceress');
    mine.gold = 1_240;
    writeSave(mine);
    expect(offlineHeld('softcore')).toMatchObject({ gold: 1_240 });
    expect(offlineHeld('hardcore')).toBeNull();
    // One that can't be read counts as held.
    localStorage.setItem(saveKeys('hardcore', true).save, '{not json');
    expect(offlineHeld('hardcore')).toEqual({ gold: 0, upgrades: 0, gear: 0, bestTime: 0 });
  });

  test('staged by the asking page, written by the page that opens in its mode, and said once', () => {
    page('softcore');
    const reload = vi.fn();
    expect(stageCopy('hardcore', onlineSave(true), reload)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(storedMode()).toBe('hardcore');
    page('hardcore');
    expect(takeCopy()).toBe(true);
    expect(session.has(COPY_KEY)).toBe(false);
    expect(takeSaveNote()?.title).toBe('COPIED TO OFFLINE');
    expect(loadSave('sorceress').gold).toBe(4_321);
    // Once: the next page finds nothing staged.
    expect(takeCopy()).toBe(false);
  });

  test('a copy for the mode the page did not open in is dropped and said to have failed', () => {
    page('softcore');
    stageCopy('hardcore', onlineSave(true), () => {});
    // Hardcore refused on this device: the page opened Softcore instead.
    page('softcore');
    expect(takeCopy()).toBe(false);
    expect(takeSaveNote()?.title).toBe("COULDN'T COPY");
    expect(session.has(COPY_KEY)).toBe(false);
    expect(localStorage.getItem(saveKeys('softcore', true).save)).toBeNull();
  });
});

// HOR-8637: online play closed for good, the copy is how players keep their heroes: it never harms the offline save.
describe('COPY TO OFFLINE with online play closed (HOR-8637)', () => {
  test('a copy made while closed says where the save is now, and that the online save stays readable a while', () => {
    page('softcore');
    stageCopy('softcore', onlineSave(), () => {}, true);
    page('softcore');
    expect(takeCopy()).toBe(true);
    const note = takeSaveNote();
    expect(note).toMatchObject(copiedClosed('softcore'));
    expect(note?.text).toContain('offline Softcore save');
  });

  test('storage refusing the copy: the offline save stays exactly as it was, and the main menu says so', () => {
    page('softcore');
    const mine = loadSave('sorceress');
    mine.gold = 1_240;
    writeSave(mine);
    const before = localStorage.getItem(saveKeys('softcore', true).save);
    stageCopy('softcore', onlineSave(), () => {}, true);
    page('softcore');
    const key = saveKeys('softcore', true).save;
    const real = localStorage.setItem.bind(localStorage);
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === key) throw new DOMException('full', 'QuotaExceededError');
      real(k, v);
    });
    try {
      expect(takeCopy()).toBe(false);
    } finally {
      set.mockRestore();
    }
    expect(localStorage.getItem(key)).toBe(before);
    expect(takeSaveNote()?.title).toBe("COULDN'T COPY");
    expect(loadSave('sorceress').gold).toBe(1_240);
  });
});

// HOR-8637: each mode's last online save kept on this device, for COPY TO OFFLINE where the server can't be reached.
describe('the online save kept on this device (HOR-8637)', () => {
  beforeEach(() => {
    dropKept();
    vi.useRealTimers();
  });

  test('kept per mode with its account and time, read back by mode and account', () => {
    expect(keepCopy('softcore', 'a1', onlineSave(), 1_764_000_000_000)).toBe(true);
    expect(keptCopy('softcore')).toMatchObject({ mode: 'softcore', account: 'a1', at: 1_764_000_000_000, save: { gold: 4_321 } });
    expect(keptCopy('softcore', 'a1')).not.toBeNull();
    expect(keptCopy('softcore', 'a2')).toBeNull();
    expect(keptCopy('hardcore')).toBeNull();
    // The newest over the last.
    keepCopy('softcore', 'a2', { ...onlineSave(), gold: 7 }, 1_764_000_100_000);
    expect(keptCopy('softcore')).toMatchObject({ account: 'a2', save: { gold: 7 } });
  });

  test('never read as the offline save: a page with nothing offline opens on a fresh save', () => {
    page('softcore');
    localStorage.removeItem(saveKeys('softcore', true).save);
    keepCopy('softcore', 'a1', onlineSave());
    expect(keptKey('softcore')).not.toBe(saveKeys('softcore', true).save);
    expect(offlineHeld('softcore')).toBeNull();
    expect(loadSave('sorceress').gold).toBe(0);
  });

  test('too big, or storage refusing it: not kept, nothing said, the copy before stays', () => {
    keepCopy('softcore', 'a1', onlineSave(), 1);
    expect(keepCopy('softcore', 'a1', { ...onlineSave(), pad: 'x'.repeat(KEPT_MOST_CHARS) })).toBe(false);
    expect(keptCopy('softcore')?.at).toBe(1);
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(keepCopy('softcore', 'a1', onlineSave(), 2)).toBe(false);
    } finally {
      set.mockRestore();
    }
    expect(keptCopy('softcore')?.at).toBe(1);
    expect(takeSaveNote()).toBeNull();
  });

  test('a copy that does not read is none', () => {
    localStorage.setItem(keptKey('hardcore'), '{"mode":"softcore","account":"a1","at":1,"save":{}}');
    expect(keptCopy('hardcore')).toBeNull();
    localStorage.setItem(keptKey('hardcore'), 'not json');
    expect(keptCopy('hardcore')).toBeNull();
  });

  test('gives way when the offline save needs the room', async () => {
    keepCopy('softcore', 'a1', onlineSave());
    keepCopy('hardcore', 'a1', onlineSave(true));
    // Registered as its module loads (each test resets what gives way).
    vi.resetModules();
    const trouble = await import('../src/game/saveTrouble.ts');
    const kept = await import('../src/game/online/keptCopy.ts');
    expect(trouble.roomForSave()).toContain(kept.dropKept);
    expect(dropKept()).toBe(true);
    expect(keptCopy('softcore')).toBeNull();
    expect(keptCopy('hardcore')).toBeNull();
    expect(dropKept()).toBe(false);
  });

  test("the online page's keeper keeps the game's copy once it has rested settled, never mid-run, and at once as the page hides", () => {
    vi.useFakeTimers();
    const sync = { save: onlineSave() as object, busy: false, run: null as unknown };
    const keeper = copyKeeper('softcore', 'a1', sync, () => 42);
    keeper.soon();
    vi.advanceTimersByTime(KEEP_AFTER_MS - 1);
    expect(keptCopy('softcore')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(keptCopy('softcore')?.at).toBe(42);
    // A run open: asked again after each rest, kept once it has ended.
    dropKept();
    sync.run = {};
    keeper.soon();
    vi.advanceTimersByTime(KEEP_AFTER_MS * 3);
    expect(keptCopy('softcore')).toBeNull();
    sync.run = null;
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(keptCopy('softcore')).not.toBeNull();
    // As the page hides: not mid-run, nor with something waiting to go.
    dropKept();
    sync.run = {};
    expect(keeper.now()).toBe(false);
    sync.run = null;
    sync.busy = true;
    expect(keeper.now()).toBe(false);
    sync.busy = false;
    expect(keeper.now()).toBe(true);
  });

  test("its time as the panel says it, this device's clock, the same in every language", () => {
    expect(keptWhen(new Date(2026, 10, 25, 9, 5).getTime())).toBe('2026-11-25 09:05');
  });
});
