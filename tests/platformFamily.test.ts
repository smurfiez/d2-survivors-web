// The page's platform family (HOR-8091, src/game/online/platform.ts): the browser engine and the kind of device an
// online run's act header names, so the server can count refusals by engine (Safari's JavaScriptCore against the
// replay's V8). A coarse family read from the user agent, never the user agent itself.
import { describe, expect, it } from 'vitest';
import { clientPlatform, platformFamily } from '../src/game/online/platform.ts';

const UA = {
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:144.0) Gecko/20100101 Firefox/144.0',
};

describe("the page's platform family (HOR-8091)", () => {
  it("names the desktop's by its engine", () => {
    expect(platformFamily(UA.windowsChrome, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.windowsEdge, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.windowsFirefox, 0)).toBe('gecko/desktop');
    expect(platformFamily(UA.macSafari, 0)).toBe('webkit/desktop');
    expect(platformFamily(UA.macChrome, 0)).toBe('blink/desktop');
    expect(platformFamily(UA.linuxFirefox, 0)).toBe('gecko/desktop');
  });

  it("names a phone's page, which the server marks as another app's copy (HOR-9404)", () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
    const android = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
    expect(platformFamily(iphone, 5)).toBe('webkit/ios');
    expect(platformFamily(UA.macSafari, 5)).toBe('webkit/ios');
    expect(platformFamily(android, 5)).toBe('blink/android');
  });

  it('says other for what it can’t tell, and never more than the family: no version, no model, no system', () => {
    expect(platformFamily('', 0)).toBe('other/desktop');
    expect(platformFamily('curl/8.7.1', 0)).toBe('other/desktop');
    for (const ua of Object.values(UA)) expect(platformFamily(ua, 0)).toMatch(/^(blink|webkit|gecko|other)\/(desktop|ios|android)$/);
  });
});

describe('client platform for the admin console', () => {
  it('classifies APK, desktop app, mobile browser and desktop web', () => {
    expect(clientPlatform({ __d2sAndroid: {}, navigator: { userAgent: UA.macChrome } })).toBe('apk');
    expect(clientPlatform({ location: { protocol: 'https:' }, __d2sElectrobunShell: true, navigator: { userAgent: UA.macChrome } })).toBe('desktop');
    expect(clientPlatform({ location: { protocol: 'app:' }, navigator: { userAgent: 'ElectroBun' } })).toBe('desktop');
    const android = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
    expect(clientPlatform({ navigator: { userAgent: android, maxTouchPoints: 5 } })).toBe('mobile');
    expect(clientPlatform({ navigator: { userAgent: UA.macChrome } })).toBe('web');
    expect(
      clientPlatform({
        navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 16) D2SurvivorsAndroid/1.2.3', maxTouchPoints: 5 },
      }),
    ).toBe('apk');
    const mm = (coarse: boolean) => (q: string) => ({ matches: q.includes('coarse') ? coarse : false });
    expect(clientPlatform({ navigator: { userAgent: UA.macChrome }, matchMedia: mm(true) })).toBe('mobile');
    expect(clientPlatform({ navigator: { userAgent: UA.macChrome }, matchMedia: mm(false) })).toBe('web');
    expect(
      clientPlatform({ navigator: { userAgent: UA.windowsChrome, platform: 'Win32' }, matchMedia: mm(true) }),
    ).toBe('web');
    expect(
      clientPlatform({ navigator: { userAgent: UA.windowsFirefox, platform: 'Win32' }, matchMedia: mm(true) }),
    ).toBe('web');
  });
});
