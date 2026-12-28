// HOR-1254: REPORTs that couldn't go wait in localStorage with their screenshots, up to three, beside the save, and
// Safari counts it all as UTF-16 against 5 MB: a queued screenshot is over a quarter of it. queueReport dropped a
// screenshot only to make room for its own report, never for the save, so a full storage refused the save while the
// queue kept its pictures. Now a refused writeSave drops the queued screenshots, then the queue, and tries again.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { loadSave, writeSave } from '../src/game/meta.ts';
import { installReportQueue, queueReport, reportPayload } from '../src/game/report.ts';
import { resetSaveTrouble, saveWritable } from '../src/game/saveTrouble.ts';
import { sealedJson } from '../src/game/saveSeal.ts';

const SAVE = 'd2-survivors/save/v1';
const QUEUE = 'd2s:report-queue';
const SCREENSHOT = 'A'.repeat(50_000);
const payload = (text: string, screenshot: string | null = SCREENSHOT) => reportPayload({ kind: 'bug', text, contact: '' }, { diagnostics: 'log' }, screenshot);
const queue = () => JSON.parse(localStorage.getItem(QUEUE) ?? '[]') as { body: string }[];
const texts = () => queue().map((q) => (JSON.parse(q.body) as { text: string; screenshot?: string }));

/** A storage of `quota` characters in all (keys and values), as a browser's quota counts them. */
function quota(limit: number) {
  const setItem = localStorage.setItem.bind(localStorage);
  const used = (except: string) => {
    let total = 0;
    for (const key of [SAVE, QUEUE]) if (key !== except) total += key.length + (localStorage.getItem(key)?.length ?? 0);
    return total;
  };
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (used(key) + key.length + value.length > limit) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    setItem(key, value);
  });
}

beforeEach(() => {
  resetSaveTrouble();
  diagnostics.log.clear();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { status: 503 }));
  vi.stubGlobal('addEventListener', () => {});
});

/** A save of about `size` characters. */
function saveOf(size: number) {
  const save = loadSave('sorceress');
  (save as unknown as { padding: string }).padding = 'p'.repeat(size);
  return save;
}

/** The room `save` takes in storage, its key with it. */
const room = (save: unknown) => SAVE.length + sealedJson(save as object).length;

describe('room for the save (HOR-1254)', () => {
  test("a refused save drops the queued reports' screenshots first, keeping the reports, and is written", () => {
    installReportQueue();
    queueReport(payload('one'));
    queueReport(payload('two'));
    // Room for the save beside the reports without their pictures (a few hundred characters each), not with them.
    const save = saveOf(100_000);
    quota(room(save) + 5_000);
    expect(writeSave(save)).toBe(true);
    expect(saveWritable()).toBe(true);
    expect(texts().map((r) => r.text)).toEqual(['one', 'two']);
    expect(texts().every((r) => r.screenshot === undefined)).toBe(true);
    expect(diagnostics.log.entries.some((e) => e.text.includes('2 screenshot(s) dropped to make room for the save'))).toBe(true);
  });

  test('then the queue, when the screenshots were not enough', () => {
    installReportQueue();
    queueReport(payload('one'));
    queueReport(payload('two', null));
    // No room for the save beside even the bare reports.
    const save = saveOf(100_000);
    quota(room(save) + 50);
    expect(writeSave(save)).toBe(true);
    expect(localStorage.getItem(QUEUE)).toBeNull();
    expect(diagnostics.log.entries.some((e) => e.text.includes('2 report(s) dropped to make room for the save'))).toBe(true);
  });

  test('a save that fits goes in with the queue untouched, and one too big for any room is still refused', () => {
    installReportQueue();
    queueReport(payload('one'));
    quota(1_000_000);
    expect(writeSave(saveOf(1_000))).toBe(true);
    expect(texts()[0].screenshot).toBe(SCREENSHOT);
    expect(writeSave(saveOf(2_000_000))).toBe(false);
    expect(saveWritable()).toBe(false);
  });
});
