// The page's platform family (HOR-8091, src/game/online/platform.ts): the browser engine and the kind of device an
// online run's act header names, so the server can count refusals by engine (Safari's JavaScriptCore against the
// replay's V8). A coarse family read from the user agent, never the user agent itself.
import { describe, expect, it } from 'vitest';
import { platformFamily } from '../src/game/online/platform.ts';

const UA = {
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:144.0) Gecko/20100101 Firefox/144.0',
  electron: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) d2-survivors/20261116.1 Chrome/140.0.7339.80 Electron/38.1.0 Safari/537.36',
};

describe("the page's platform family (HOR-8091)", () => {
  it("names the desktop's and the desktop app's by their engine", () => {
    expect(platformFamily(UA.windowsChrome, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.windowsEdge, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.windowsFirefox, 0)).toBe('gecko/desktop');
    expect(platformFamily(UA.macSafari, 0)).toBe('webkit/desktop');
    expect(platformFamily(UA.macChrome, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.linuxFirefox, 0)).toBe('gecko/desktop');
    expect(platformFamily(UA.electron, 0)).toBe('blink/electron');
  });

  it("names a phone's page, which the server marks as another app's copy (HOR-9404), and never our own app's, touch screen or not", () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
    const android = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
    expect(platformFamily(iphone, 5)).toBe('webkit/ios');
    expect(platformFamily(UA.macSafari, 5)).toBe('webkit/ios');
    expect(platformFamily(android, 5)).toBe('blink/android');
    for (const os of ['Windows NT 10.0; Win64; x64', 'Macintosh; Intel Mac OS X 10_15_7', 'X11; Linux x86_64'])
      for (const touch of [0, 1, 5, 10]) expect(platformFamily(UA.electron.replace('Windows NT 10.0; Win64; x64', os), touch)).toBe('blink/electron');
  });

  it('says other for what it can’t tell, and never more than the family: no version, no model, no system', () => {
    expect(platformFamily('', 0)).toBe('other/desktop');
    expect(platformFamily('curl/8.7.1', 0)).toBe('other/desktop');
    for (const ua of Object.values(UA)) expect(platformFamily(ua, 0)).toMatch(/^(blink|webkit|gecko|other)\/(desktop|electron)$/);
  });
});
