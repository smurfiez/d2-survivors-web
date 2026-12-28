// HOR-718, HOR-497: the website's switch for its hosted Diablo II files (site.json), read as data only: on by default
// for the transition, off for the cut-off; and the two one-time notices, the transition's over the main menu and the
// cut-off's on the setup. Anything unexpected in site.json leaves the default (the files on).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { movedNoticeDue, movedNoticeShown } from '../src/game/ownFiles/moved.ts';
import { hostedOverride, localHost, parseSite, readSite, SITE_DEFAULT, SITE_URL, urlDecides } from '../src/game/site.ts';
import { MAX_SAVE_FILE_BYTES, saveFileName } from '../src/game/saveTransfer.ts';
import { loadSave, MAX_CODE_LENGTH, readSaveCode, saveCode } from '../src/game/meta.ts';

/** A fetch that answers `body` with `status`, and remembers what it was asked. */
function server(body: string, status = 200, headers: Record<string, string> = {}) {
  const asked: { url: string; init?: RequestInit }[] = [];
  const get = (async (url: string, init?: RequestInit) => {
    asked.push({ url, init });
    return new Response(body, { status, headers });
  }) as typeof fetch;
  return { get, asked };
}

describe('site.json', () => {
  test('a boolean hostedFiles is the switch; anything else is the default', () => {
    expect(parseSite('{ "hostedFiles": false }')).toEqual({ hostedFiles: false });
    expect(parseSite('{"hostedFiles":true}')).toEqual({ hostedFiles: true });
    // Fields it doesn't know yet are left alone.
    expect(parseSite('{ "hostedFiles": false, "note": "x" }')).toEqual({ hostedFiles: false });
    for (const odd of ['', 'false', '0', '[]', '[false]', 'null', '{}', '{"hostedFiles":"false"}', '{"hostedFiles":0}', '{"hostedFiles":null}', '<!doctype html><html>', '{"hostedFiles": false']) {
      expect(parseSite(odd), odd).toEqual(SITE_DEFAULT);
    }
    expect(SITE_DEFAULT.hostedFiles).toBe(false);
  });

  test("the release's own default is off too (public/site.json)", () => {
    expect(parseSite(readFileSync('public/site.json', 'utf8'))).toEqual({ hostedFiles: false });
  });

  test('a file too large to be the switch is refused', () => {
    expect(parseSite(`{"hostedFiles":false,"pad":"${'x'.repeat(5000)}"}`)).toEqual(SITE_DEFAULT);
  });

  test('?hosted=0 or 1 overrides it; nothing else does', () => {
    expect(hostedOverride('?hosted=0')).toBe(false);
    expect(hostedOverride('?class=amazon&hosted=1')).toBe(true);
    expect(hostedOverride('?hosted=false')).toBe(false);
    for (const odd of ['', '?hosted', '?hosted=', '?hosted=no', '?hosted=2']) expect(hostedOverride(odd), odd).toBeNull();
  });

  test("is asked for at the site's root, past every cache", async () => {
    const { get, asked } = server('{ "hostedFiles": false }');
    expect(await readSite({ search: '', hostname: 'd2survivors.example', get })).toEqual({ hostedFiles: false });
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(SITE_URL);
    expect(SITE_URL).toBe('/site.json');
    expect(asked[0].init?.cache).toBe('no-store');
  });

  test('no file, an error page, the dev server\'s page or a failed request: the default', async () => {
    const site = { search: '', hostname: 'd2survivors.example' };
    expect(await readSite({ ...site, get: server('', 404).get })).toEqual(SITE_DEFAULT);
    expect(await readSite({ ...site, get: server('{ "hostedFiles": false }', 500).get })).toEqual(SITE_DEFAULT);
    expect(await readSite({ ...site, get: server('<!doctype html>').get })).toEqual(SITE_DEFAULT);
    expect(await readSite({ ...site, get: server('{ "hostedFiles": false }', 200, { 'content-length': '999999' }).get })).toEqual(SITE_DEFAULT);
    const failing = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect(await readSite({ ...site, get: failing })).toEqual(SITE_DEFAULT);
  });

  test('no link turns the hosted files on for the website; ?hosted=0 turns them off anywhere', async () => {
    const on = server('{ "hostedFiles": true }');
    // On the website, ?hosted=1 and a tool's query ask the file all the same, which is off.
    const off = server('{ "hostedFiles": false }');
    expect(await readSite({ search: '?hosted=1', hostname: 'd2survivors.example', get: off.get })).toEqual({ hostedFiles: false });
    expect(await readSite({ search: '?class=amazon&god', hostname: 'd2survivors.example', get: off.get })).toEqual({ hostedFiles: false });
    expect(off.asked).toHaveLength(2);
    expect(await readSite({ search: '?hosted=0', hostname: 'd2survivors.example', get: on.get })).toEqual({ hostedFiles: false });
    expect(on.asked).toHaveLength(0);
  });

  test("a local server plays its public/d2 without asking, unless ?hosted=0", async () => {
    const off = server('{ "hostedFiles": false }');
    for (const search of ['', '?hosted=1', '?class=druid&god&smoke', '?gallery', '?t=300'])
      expect(await readSite({ search, hostname: '127.0.0.1', get: off.get }), search).toEqual({ hostedFiles: true });
    expect(off.asked).toHaveLength(0);
    expect(urlDecides('', 'localhost')).toBe(true);
    expect(urlDecides('?hosted=0&class=druid', 'localhost')).toBe(false);
    expect(urlDecides('', 'd2survivors.example')).toBeNull();
    for (const host of ['localhost', '127.0.0.1', '[::1]', 'app.localhost', 'd2s.test']) expect(localHost(host), host).toBe(true);
    for (const host of ['d2survivors.example', 'localhost.example.com', '127.0.0.1.nip.io']) expect(localHost(host), host).toBe(false);
  });

  test('the desktop app plays its own extraction and never asks', async () => {
    const off = server('{ "hostedFiles": false }');
    expect(await readSite({ search: '', hostname: '', inApp: true, get: off.get })).toEqual({ hostedFiles: true });
    expect(off.asked).toHaveLength(0);
  });
});

describe('the move to own files, told once on the setup (the cut-off)', () => {
  beforeEach(() => localStorage.clear());

  test('to a player who played with the hosted files, and never again', () => {
    expect(movedNoticeDue('hosted')).toBe(true);
    movedNoticeShown();
    expect(movedNoticeDue('hosted')).toBe(false);
  });

  test('never to a new player or one with their own files', () => {
    expect(movedNoticeDue(null)).toBe(false);
    expect(movedNoticeDue('own')).toBe(false);
  });
});

describe('a save file', () => {
  test('is named for the game, the day and the minute, as text: two the same day keep apart (HOR-1469)', () => {
    expect(saveFileName(new Date(2026, 9, 8, 1, 30))).toBe('D2-Survivors-save-2026-10-08-0130.txt');
    expect(saveFileName(new Date(2026, 9, 8, 23, 5))).toBe('D2-Survivors-save-2026-10-08-2305.txt');
  });

  test("holds the save code as text, which imports as the code does: the website's file into the desktop app", async () => {
    const save = loadSave('sorceress');
    save.gold = 4321;
    // What SAVES writes into the file, and how a text editor or a mail app may hand it back.
    const file = `${await saveCode(save)}\n`;
    for (const text of [file, file.replace('\n', '\r\n'), `  ${file.slice(0, 40)}\n${file.slice(40)}`]) {
      const read = await readSaveCode(text);
      expect('save' in read && read.save.gold).toBe(4321);
    }
    expect('error' in (await readSaveCode('<script>alert(1)</script>'))).toBe(true);
  });

  test('is capped well above a full save', () => {
    // A code is refused past MAX_CODE_LENGTH, the code of the biggest save localStorage could hold compressed not at all
    // (HOR-8877): a file holds one, wrapped, and is read whole, so never tens of megabytes more.
    expect(MAX_SAVE_FILE_BYTES).toBeGreaterThan(MAX_CODE_LENGTH);
    expect(MAX_SAVE_FILE_BYTES).toBeLessThanOrEqual(64_000_000);
  });
});
