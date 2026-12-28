// The preview build's storage (HOR-512, src/game/previewStorage.ts): at d2survivors.example/next/ it shares the live site's
// localStorage, so it keeps its own copy under a prefix, started from the live keys once, and never writes the live ones.
import { describe, expect, test } from 'vitest';
import { namespaceStorage, PREFIX, REPORT_QUEUE } from '../src/game/previewStorage.ts';
import { QUEUE_KEY } from '../src/game/report.ts';

/** How many characters `map` holds, its keys' and values'. */
const held = (map: Map<string, string>) => [...map].reduce((sum, [key, value]) => sum + key.length + value.length, 0);

/**
 * A Storage of its own class, so namespacing its prototype touches no other test's localStorage. `map` is what it
 * holds, shared by a page opened again over it (another fakeStorage of the same map: a reload). With `quota`, it holds
 * at most that many characters of keys and values, and refuses a write past it as a browser does (WebKit's: 5 MB).
 */
function fakeStorage(items: Record<string, string> | Map<string, string>, quota = Infinity) {
  class Fake {
    map = items instanceof Map ? items : new Map(Object.entries(items));
    get length() {
      return this.map.size;
    }
    key(i: number) {
      return [...this.map.keys()][i] ?? null;
    }
    getItem(key: string) {
      return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
      const old = this.map.get(key);
      const size = held(this.map) - (old === undefined ? 0 : key.length + old.length) + key.length + String(value).length;
      if (size > quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      this.map.set(key, String(value));
    }
    removeItem(key: string) {
      this.map.delete(key);
    }
  }
  return new Fake() as unknown as Storage & { map: Map<string, string> };
}

describe("the preview's storage", () => {
  test("it starts from the live game's keys and writes only its own", () => {
    const storage = fakeStorage({ 'd2-survivors/save/v1': '{"gold":5}', 'd2s:lang': 'ko' });
    namespaceStorage(storage);
    expect(storage.getItem('d2-survivors/save/v1')).toBe('{"gold":5}');
    storage.setItem('d2-survivors/save/v1', '{"gold":99}');
    storage.removeItem('d2s:lang');
    expect(storage.map.get('d2-survivors/save/v1')).toBe('{"gold":5}');
    expect(storage.map.get('d2s:lang')).toBe('ko');
    expect(storage.map.get(`${PREFIX}d2-survivors/save/v1`)).toBe('{"gold":99}');
    expect(storage.getItem('d2s:lang')).toBeNull();
  });

  test('the live keys are copied once: a later preview keeps what the last one left', () => {
    const storage = fakeStorage({ 'd2-survivors/save/v1': 'live', [`${PREFIX}d2-survivors/save/v1`]: 'preview', [`${PREFIX}copied`]: '1' });
    namespaceStorage(storage);
    expect(storage.getItem('d2-survivors/save/v1')).toBe('preview');
  });

  // HOR-8266: a browser's store more than half full of the live game's keys refused the copy halfway, so its flag was
  // never set, and every page after (a reload, the beta's own into a new build) copied the live save over the beta's.
  const SAVE = 'd2-survivors/save/v1';
  const live = () => ({
    'd2s:lang': 'ko',
    [SAVE]: `{"gold":1,"pad":"${'l'.repeat(400)}"}`,
    'd2-survivors/save/before-import': 'b'.repeat(400),
    'd2-survivors/save/before-fresh-start': 'f'.repeat(400),
    'd2-survivors/save/v1/unreadable': 'u'.repeat(400),
    [QUEUE_KEY]: 'q'.repeat(400),
    'd2s:zz-big': 'z'.repeat(700),
  });

  test('a copy cut short by a full store is never run again over what the beta played', () => {
    const map = new Map(Object.entries(live()));
    // Room for the save's copy, not for all that follows it.
    const quota = held(map) + 600;
    const page = fakeStorage(map, quota);
    namespaceStorage(page);
    expect(map.has(`${PREFIX}d2s:zz-big`)).toBe(false);
    // The beta's own save, as an import or START OVER writes it.
    page.setItem(SAVE, '{"gold":2}');
    expect(page.getItem(SAVE)).toBe('{"gold":2}');
    // The page opened again: the beta's save is still its own, and the live game's untouched.
    const again = fakeStorage(map, quota);
    namespaceStorage(again);
    expect(again.getItem(SAVE)).toBe('{"gold":2}');
    expect(map.get(SAVE)).toBe(live()[SAVE]);
  });

  test("the copy takes the saves first, and leaves the live game's kept saves and REPORT's queue behind", () => {
    // A big key the store lists before the save.
    const map = new Map([['d2s:aa-big', 'a'.repeat(700)], ...Object.entries(live())]);
    const storage = fakeStorage(map, held(map) + 600);
    namespaceStorage(storage);
    expect(storage.getItem(SAVE)).toBe(live()[SAVE]);
    expect(storage.getItem('d2s:lang')).toBe('ko');
    for (const key of ['d2-survivors/save/before-import', 'd2-survivors/save/before-fresh-start', 'd2-survivors/save/v1/unreadable', QUEUE_KEY]) {
      expect(storage.getItem(key)).toBeNull();
    }
    expect(REPORT_QUEUE).toBe(QUEUE_KEY);
  });

  test('a beta already playing its own save, its copy cut short by a build before, keeps it (HOR-8266)', () => {
    const storage = fakeStorage({ ...live(), [`${PREFIX}${SAVE}`]: '{"gold":2}' });
    namespaceStorage(storage);
    expect(storage.getItem(SAVE)).toBe('{"gold":2}');
    expect(storage.map.get(`${PREFIX}copied`)).toBe('1');
  });
});
