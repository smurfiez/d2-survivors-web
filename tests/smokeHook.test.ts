// HOR-8105: the running game as `game` in the console (Game.ts, from config.ts DEBUG.smoke) only in a dev build, or with
// ?smoke on a page this machine serves itself (localhost, 127.0.0.1, [::1]: the smoke gate's, the harness's, the perf
// tools'); never on the website, /next/, a candidate's host, a look-alike, a saved page or the desktop app.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { exposesGame } from '../src/game/site.ts';

describe('exposesGame', () => {
  test('a dev build always', () => {
    expect(exposesGame('https://d2survivors.example/play/', true)).toBe(true);
    expect(exposesGame('http://localhost:5173/play/', true)).toBe(true);
  });

  test("?smoke on the tools' own servers", () => {
    for (const href of [
      'http://localhost:41233/play/?class=amazon&difficulty=normal&god&smoke&texturecheck',
      'http://127.0.0.1:41233/play/?camp&smoke&texturecheck',
      'https://127.0.0.1:24911/play/?smoke&god',
      'http://[::1]:8080/play/?smoke',
      'http://LOCALHOST:5173/play/?smoke',
    ])
      expect(exposesGame(href, false), href).toBe(true);
  });

  test('never without ?smoke in a release build, even locally', () => {
    expect(exposesGame('http://localhost:41233/play/?class=amazon&god', false)).toBe(false);
    expect(exposesGame('http://localhost:41233/play/#smoke', false)).toBe(false);
    expect(exposesGame('http://localhost:41233/play/#?smoke', false)).toBe(false);
  });

  test("never on a player's page, whatever the query", () => {
    for (const href of [
      'https://d2survivors.example/play/?smoke',
      'https://d2survivors.example/next/play/?smoke',
      'https://d2survivors.example/candidate/play/?class=druid&smoke',
      'https://candidate.d2survivors.example/play/?smoke',
      'https://d2survivors.pages.dev/play/?smoke',
      // Look-alikes: a name that starts or ends like a local one, user info, a name the player's hosts file could point.
      'https://localhost.d2survivors.example/play/?smoke',
      'https://127.0.0.1.nip.io/play/?smoke',
      'https://d2survivors.example.localhost/play/?smoke',
      'http://d2survivors.test/play/?smoke',
      'https://localhost@d2survivors.example/play/?smoke',
      'https://d2survivors.example/play/?x=http://localhost/&smoke=localhost',
      'http://[::ffff:127.0.0.1]/play/?smoke',
      // The desktop app (D2S_QUERY=smoke), a saved page, and nothing parseable.
      'app://game/play/index.html?smoke',
      'app://localhost/play/index.html?smoke',
      'file:///Users/someone/d2/play/index.html?smoke',
      'about:blank?smoke',
      'not a url ?smoke',
    ])
      expect(exposesGame(href, false), href).toBe(false);
  });
});

describe('config.ts DEBUG.smoke, read as the page loads', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function smokeAt(href: string) {
    vi.resetModules();
    vi.stubGlobal('location', new URL(href));
    return (await import('../src/game/config.ts')).DEBUG.smoke;
  }

  test('off on the website, /next/ and the desktop app with ?smoke', async () => {
    expect(await smokeAt('https://d2survivors.example/play/?smoke')).toBe(false);
    expect(await smokeAt('https://d2survivors.example/next/play/?class=amazon&god&smoke')).toBe(false);
    expect(await smokeAt('app://game/play/index.html?smoke')).toBe(false);
  });

  test("on with ?smoke on the smoke gate's own server", async () => {
    expect(await smokeAt('http://127.0.0.1:41233/play/?class=amazon&god&smoke')).toBe(true);
    expect(await smokeAt('http://localhost:41233/play/?camp&smoke')).toBe(true);
  });
});
