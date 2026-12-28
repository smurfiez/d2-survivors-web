// Another app's copy of the game by its User-Agent (HOR-9112, integrity.ts agentApart): our desktop app's own calls
// pass, the clone's (stock Electron 45.5.0 under its own name) are set apart, a browser's page is never read, and what's
// said of a sender's text is plain characters alone. The account's mark itself: replayCost.test.ts and
// playerReplays.test.ts ("another app's").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentApart, OUR_AGENT_NAMES, OUR_ELECTRON_MAJORS, ourMacApp, phoneCopy } from '../src/integrity.ts';

/** Electron's User-Agent for app `name` on Electron `electron`, as our app's main process sends it (checked on 44.7.1). */
const electronAgent = (name: string, electron: string, os = 'Macintosh; Intel Mac OS X 10_15_7') =>
  `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/20261204.1 Chrome/152.0.7977.149 Electron/${electron} Safari/537.36`;

describe("another app's copy of the game by its User-Agent (HOR-9112)", () => {
  it("passes our own app's calls, the app's and the beta's, on every system", () => {
    for (const os of ['Macintosh; Intel Mac OS X 10_15_7', 'Windows NT 10.0; Win64; x64', 'X11; Linux x86_64']) {
      expect(agentApart(electronAgent('D2Survivors', '44.7.1', os), null)).toBeNull();
      expect(agentApart(electronAgent('D2SurvivorsBeta', '44.7.1', os), null)).toBeNull();
    }
  });

  it("sets apart another Electron major or another app's name", () => {
    expect(agentApart(electronAgent('D2Survivors', '45.5.0'), null)).toBe('Electron/45.5.0');
    expect(agentApart(electronAgent('AnotherSurvivors', '44.7.1'), null)).toBe('app AnotherSurvivors');
    expect(agentApart(electronAgent('AnotherSurvivors', '45.5.0'), null)).toBe('Electron/45.5.0, app AnotherSurvivors');
    // Stock Electron's own name, and an Electron User-Agent with no app's name in it.
    expect(agentApart(electronAgent('Electron', '45.5.0'), null)).toBe('Electron/45.5.0, app Electron');
    expect(agentApart('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0 Electron/44.7.1 Safari/537.36', null)).toBe('app unnamed');
  });

  it("never reads a browser's page or a call with no Electron in it", () => {
    const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36';
    expect(agentApart(chrome, null)).toBeNull();
    expect(agentApart(chrome, 'https://another-site.example')).toBeNull();
    // A page in an Electron browser sends an Origin with every POST: the website's player, never marked.
    expect(agentApart(electronAgent('SomeBrowser', '45.5.0'), 'https://another-site.example')).toBeNull();
    // Our tools (Node's fetch), and none at all.
    expect(agentApart('node', null)).toBeNull();
    expect(agentApart('d2s-online-watch', null)).toBeNull();
    expect(agentApart(null, null)).toBeNull();
    expect(agentApart('', null)).toBeNull();
  });

  it("says a sender's text as plain characters alone, cut short: no quote, escape, tag or SQL gets into the log", () => {
    const nasty = (name: string) => `Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/1 Chrome/1 Electron/45.5.0 Safari/537.36`;
    for (const name of ["x');DROP_TABLE_accounts;--", '<script>alert(1)</script>', '\u001b[31mred\u001b[0m', 'a"b`c$d{e}f\\g', 'é名前']) {
      const said = agentApart(nasty(name), null)!;
      expect(said).toMatch(/^Electron\/45\.5\.0, app [A-Za-z0-9._/-]+$/);
    }
    expect(agentApart(nasty('é名前'), null)).toBe('Electron/45.5.0, app unnamed');
    expect(agentApart(nasty('A'.repeat(64)), null)!.length).toBeLessThanOrEqual('Electron/45.5.0, app '.length + 40);
    // A long or pathological User-Agent is read on its first 512 characters, at once.
    const started = Date.now();
    expect(agentApart(`${'(KHTML, like Gecko) '.repeat(5000)}Electron/45.5.0`, null)).toBeNull();
    expect(agentApart(`Electron/45.5.0 ${'a/'.repeat(50_000)}`, null)).toBe('Electron/45.5.0, app unnamed');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("holds the Electron majors to desktop/package.json's, and the names to the app's and the beta's product names", () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { devDependencies?: Record<string, string>; dependencies?: Record<string, string> };
    const range = pkg.devDependencies?.electron ?? pkg.dependencies?.electron;
    expect(range).toMatch(/^\^?\d+\./);
    expect(OUR_ELECTRON_MAJORS).toContain(Number(/\d+/.exec(range!)![0]));
    const identity = readFileSync(join(import.meta.dirname, '..', '..', 'desktop', 'identity.ts'), 'utf8');
    const products = [...identity.matchAll(/productName: '([^']+)'/g)].map((m) => m[1].replace(/ /g, ''));
    expect(products.length).toBeGreaterThanOrEqual(2);
    expect([...OUR_AGENT_NAMES].sort()).toEqual([...new Set(products)].sort());
  });
});

describe("a phone's page by its act header (HOR-9404)", () => {
  const log = (platform: unknown) => JSON.stringify({ header: { act: 0, platform }, diag: {} });

  it('names the phone families alone', () => {
    expect(phoneCopy(log('webkit/ios'))).toBe('webkit/ios');
    expect(phoneCopy(log('blink/android'))).toBe('blink/android');
    expect(phoneCopy(log('gecko/android'))).toBe('gecko/android');
    for (const ours of ['blink/electron', 'blink/desktop', 'webkit/desktop', 'other/desktop', undefined]) expect(phoneCopy(log(ours))).toBeNull();
  });

  it("passes our own Mac app's iOS page alone (a touch screen misread), never a clone's or an Android one", () => {
    expect(ourMacApp(electronAgent('D2Survivors', '44.7.1'), null)).toBe(true);
    expect(ourMacApp(electronAgent('D2SurvivorsBeta', '44.7.1'), null)).toBe(true);
    expect(ourMacApp(electronAgent('D2Survivors', '44.7.1', 'Windows NT 10.0; Win64; x64'), null)).toBe(false);
    expect(ourMacApp(electronAgent('AnotherSurvivors', '45.5.0'), null)).toBe(false);
    expect(ourMacApp(electronAgent('D2Survivors', '44.7.1'), 'https://d2survivors.example')).toBe(false);
    expect(ourMacApp('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)', null)).toBe(false);
    expect(ourMacApp(null, null)).toBe(false);
    expect(phoneCopy(log('webkit/ios'), true)).toBeNull();
    expect(phoneCopy(log('blink/android'), true)).toBe('blink/android');
  });

  it('never marks by a user agent, a phone named elsewhere in the log, or a log that is none', () => {
    expect(phoneCopy(log('Mozilla/5.0 (iPhone)/ios'))).toBeNull();
    expect(phoneCopy(JSON.stringify({ header: { platform: 'blink/electron' }, tail: ['webkit/ios'] }))).toBeNull();
    expect(phoneCopy(JSON.stringify({ tail: ['webkit/ios'] }))).toBeNull();
    for (const none of [null, undefined, 7, {}, '', '{"platform":"webkit/ios"']) expect(phoneCopy(none)).toBeNull();
  });
});
