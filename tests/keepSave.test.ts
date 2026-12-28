// HOR-1255: Safari deletes a website's localStorage after 7 days of Safari use without a visit (WebKit's cap, installed web
// apps exempt), and a private tab's when it closes, and the website's save is localStorage only. The game never asked
// to keep its storage (only the own-files setup did, for the files), and nothing reminded a Safari player to export.
// HOR-2929: a Chrome player lost every hero after a crash and never had a file of the save, so every browser is
// reminded now, not only Safari, and never the desktop app.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { askToKeepSave, bigSteps, EXPORT_EVERY, EXPORT_EVERY_ELSEWHERE, exportDue, KEEP_HINT, KEEP_LINE, noteExported, onSafari, SAVES_HINT, SAVES_LINE, savesHint, savesLine, STEP_AFTER, type SaveBrowser } from '../src/game/keepSave.ts';
import { openTerror } from '../src/game/terror.ts';
import { loadSave } from '../src/game/meta.ts';

const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const WINDOWS_FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0';

const safari: SaveBrowser = { userAgent: MAC_SAFARI, standalone: false, desktop: false };
const chrome: SaveBrowser = { userAgent: WINDOWS_CHROME, standalone: false, desktop: false };
const DAY = 24 * 60 * 60 * 1000;

/** A save with progress: some gold banked. */
function played() {
  const save = loadSave('sorceress');
  save.gold = 500;
  return save;
}

describe('keeping the website\'s save (HOR-1255, HOR-2929)', () => {
  test("Safari is told apart from the browsers that name themselves", () => {
    expect(onSafari(MAC_SAFARI)).toBe(true);
    for (const other of [MAC_CHROME, WINDOWS_CHROME, WINDOWS_FIREFOX]) expect(onSafari(other), other).toBe(false);
  });

  test('the reminder is due on Safari with progress never exported, and not without progress', () => {
    expect(exportDue(played(), safari)).toBe(true);
    expect(exportDue({ ...loadSave('sorceress') }, safari)).toBe(false);
  });

  test("not from Safari's installed web app, nor ever in the desktop app; every other browser, its installed app too", () => {
    const save = played();
    expect(exportDue(save, { ...safari, standalone: true })).toBe(false);
    expect(exportDue(save, { ...safari, desktop: true })).toBe(false);
    expect(exportDue(save, { ...chrome, desktop: true })).toBe(false);
    for (const userAgent of [MAC_CHROME, WINDOWS_CHROME, WINDOWS_FIREFOX, MAC_SAFARI]) {
      expect(exportDue(save, { ...chrome, userAgent }), userAgent).toBe(true);
      expect(exportDue(save, { ...chrome, userAgent, standalone: true }), userAgent).toBe(userAgent !== MAC_SAFARI);
    }
    expect(exportDue(loadSave('sorceress'), chrome)).toBe(false);
  });

  test('an export quiets it for a week on Safari, two elsewhere', () => {
    const save = played();
    const now = Date.UTC(2026, 9, 20);
    noteExported(save, now);
    expect(exportDue(save, safari, now + 1000)).toBe(false);
    expect(exportDue(save, safari, now + (EXPORT_EVERY * DAY - 1000))).toBe(false);
    expect(exportDue(save, safari, now + EXPORT_EVERY * DAY)).toBe(true);
    expect(exportDue(save, chrome, now + EXPORT_EVERY * DAY)).toBe(false);
    expect(exportDue(save, chrome, now + (EXPORT_EVERY_ELSEWHERE * DAY - 1000))).toBe(false);
    expect(exportDue(save, chrome, now + EXPORT_EVERY_ELSEWHERE * DAY)).toBe(true);
  });

  test("a big step since the export (Hell's Baal, a new best Terror tier) makes it due a day after the export", () => {
    const save = played();
    const now = Date.UTC(2026, 9, 20);
    noteExported(save, now);
    expect(bigSteps(save)).toBe(0);
    save.baalSlain = { sorceress: 'hell' };
    openTerror(save, 'sorceress');
    expect(bigSteps(save)).toBe(1);
    expect(exportDue(save, chrome, now + (STEP_AFTER * DAY - 1000))).toBe(false);
    expect(exportDue(save, chrome, now + STEP_AFTER * DAY)).toBe(true);
    noteExported(save, now + STEP_AFTER * DAY);
    expect(exportDue(save, chrome, now + 2 * STEP_AFTER * DAY)).toBe(false);
    save.terror!.sorceress!.best = 3;
    expect(bigSteps(save)).toBe(4);
    expect(exportDue(save, chrome, now + 2 * STEP_AFTER * DAY)).toBe(true);
    // Nightmare's Baal is no big step.
    const other = played();
    noteExported(other, now);
    other.baalSlain = { amazon: 'nightmare' };
    expect(exportDue(other, chrome, now + 3 * DAY)).toBe(false);
  });

  test("Safari's lines name Safari's cap; every other browser's say only to keep a copy", () => {
    expect(savesLine(safari)).toBe(SAVES_LINE);
    expect(savesHint(safari)).toBe(SAVES_HINT);
    expect(savesLine(chrome)).toBe(KEEP_LINE);
    expect(savesHint(chrome)).toBe(KEEP_HINT);
    expect(KEEP_LINE).toBe('Keep a copy of your save: save it as a file in SAVES');
  });

  test('as the game opens, the browser is asked to keep the storage, once not already kept; Firefox, which asks the player, is not', async () => {
    const storage = (kept: boolean) => ({ persisted: vi.fn(async () => kept), persist: vi.fn(async () => true) });
    const fresh = storage(false);
    askToKeepSave(fresh as unknown as StorageManager, MAC_SAFARI);
    await vi.waitFor(() => expect(fresh.persist).toHaveBeenCalledTimes(1));
    const kept = storage(true);
    askToKeepSave(kept as unknown as StorageManager, WINDOWS_CHROME);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(kept.persist).not.toHaveBeenCalled();
    const firefox = storage(false);
    askToKeepSave(firefox as unknown as StorageManager, WINDOWS_FIREFOX);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(firefox.persisted).not.toHaveBeenCalled();
    expect(firefox.persist).not.toHaveBeenCalled();
    // A browser without the API, or one that refuses: nothing breaks.
    expect(() => askToKeepSave(undefined, MAC_SAFARI)).not.toThrow();
    const refusing = { persisted: vi.fn(async () => false), persist: vi.fn(async () => Promise.reject(new Error('no'))) };
    expect(() => askToKeepSave(refusing as unknown as StorageManager, MAC_SAFARI)).not.toThrow();
  });

  const source = (path: string) => readFileSync(path, 'utf8');

  test('main.ts asks as the game opens, from the tab that plays', () => {
    const main = source('src/main.ts');
    expect(main.indexOf('askToKeepSave();')).toBeGreaterThan(main.indexOf('await holdPlay();'));
  });

  test("PLAY OFFLINE's screen says why over its column while it is due (HOR-7547); SAVES says it too, and an export notes itself", () => {
    const screens = source('src/game/frontend/screens.ts');
    expect(screens).toContain("exportDue ? { text: savesLine(), color: 'gold' } : null");
    const transfer = source('src/game/saveTransfer.ts');
    expect(transfer).toContain("this.keepHint.classList.toggle('hidden', !this.actions.exportDue?.());");
    // Both ways out of Export: the code copied and the file saved.
    expect(transfer.match(/noteExported\(this\.actions\.current\(\)\);/g)).toHaveLength(2);
    // Every SAVES the game opens knows when it's due: the main menu's and the plain page's.
    expect(source('src/game/Game.ts')).toContain('exportDue: () => exportDue(this.save),');
    expect(source('src/main.ts')).toContain("exportDue: () => exportDue(loadSave(rememberedClass() ?? 'sorceress')),");
  });
});
