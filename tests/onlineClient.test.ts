// PLAY ONLINE's game side (HOR-7088): which server a build uses (staging for a dev build and the preview, none for a
// live build until the owner says online opens), the build every call carries, and what the device's offline saves
// earned for the wings and glow carried over, read as stored: a clean save's, and nothing claimed clean from an edited one.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { betaPage, LIVE_API, onlineApi, onlineBuild, onlinePage, SEND_PAGE_HEADER, STAGING_API } from '../src/game/online/config.ts';
import { ONLINE_OPEN } from '../src/game/online/opening.ts';
import { deviceClaims, readClaim } from '../src/game/online/claim.ts';
import { loadSave, writeSave } from '../src/game/meta.ts';
import { saveKeys } from '../src/game/saveMode.ts';
import { CLOSING_DAY } from '../src/game/online/closing.ts';

// Online play open, whatever today is (HOR-9749: a page opens online until the closing dates, closing.ts).
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
afterEach(() => void vi.useRealTimers());

describe("a build's server", () => {
  test('staging for a dev build and the preview; none for a live build until online opens', () => {
    expect(onlineApi({ DEV: true })).toBe(STAGING_API);
    expect(onlineApi({ DEV: true, VITE_ONLINE_API: 'http://127.0.0.1:8787' })).toBe('http://127.0.0.1:8787');
    expect(onlineApi({ VITE_PREVIEW: '1' })).toBe(STAGING_API);
    expect(onlineApi({}, false)).toBeNull();
    expect(onlineApi({ VITE_ONLINE: '1' }, false)).toBe(LIVE_API);
  });

  test("the beta's page says its commit and the commit's time beside its build (HOR-8106); no other page does", () => {
    const at = 1_763_300_000;
    expect(betaPage({ VITE_PREVIEW: '1' })).toBe(true);
    // Step 1 (the Worker accepting it ships first): off, so no page sends it, the beta's included.
    expect(SEND_PAGE_HEADER).toBe(false);
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'preview batch/next ·9be7f6247', at)).toBeNull();
    // Step 2, on: the beta's page says it.
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'preview batch/next ·9be7f6247', at, true)).toBe(`9be7f6247@${at}`);
    // A dev build's, a release's: none. Nor a beta page with uncommitted changes, or no commit time.
    expect(onlinePage({ DEV: true }, 'dev ·9be7f6247', at, true)).toBeNull();
    expect(onlinePage({}, '20261116.1 ·9be7f6247', at, true)).toBeNull();
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'preview batch/next ·9be7f6247+', at, true)).toBeNull();
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'preview batch/next ·9be7f6247', 0, true)).toBeNull();
  });

  test("the release's switch (HOR-7540): opened, a live build plays on live's; the preview and a dev build stay on staging", () => {
    expect(onlineApi({}, true)).toBe(LIVE_API);
    expect(onlineApi({ VITE_PREVIEW: '1' }, true)).toBe(STAGING_API);
    expect(onlineApi({ DEV: true }, true)).toBe(STAGING_API);
    // The default is the committed switch's.
    expect(onlineApi({})).toBe(ONLINE_OPEN ? LIVE_API : null);
  });

  test("every call carries the build: a release's id, else dev", () => {
    expect(onlineBuild('20261107.2 ·abc1234')).toBe('20261107.2');
    expect(onlineBuild('dev ·abc1234+')).toBe('dev');
    expect(onlineBuild('preview claude/x ·abc')).toBe('dev');
  });
});

describe("the device's saves, for the wings and glow", () => {
  /** A Softcore save with the wings and a glowing Sorceress, written as the game writes it (sealed). */
  function stored() {
    const save = loadSave('sorceress');
    save.light = { shards: 10, wings: true };
    save.heroes = { sorceress: { glow: true } };
    save.climbs = { sorceress: { hero: 'hero-one', base: { c: 0, a: 0, s: 0, t: 0 }, steps: [], seen: 0 } } as never;
    expect(writeSave(save)).toBe(true);
    return localStorage.getItem(saveKeys('softcore').save)!;
  }

  test('a clean save: its wings, its glow, its birth and heroes', () => {
    stored();
    const [claim] = deviceClaims();
    expect(claim).toMatchObject({ mode: 'softcore', wings: true, glow: ['sorceress'], heroes: ['hero-one'], edited: false });
    expect(claim.born).toBeGreaterThan(0);
  });

  test('a save changed outside the game is marked edited', () => {
    const text = stored();
    const raw = JSON.parse(text);
    raw.gold = 99_999_999;
    expect(readClaim(raw, 'softcore')!.edited).toBe(true);
    // The leaderboard's mark, and wings with fewer than ten shards, are edited too.
    expect(readClaim({ ...JSON.parse(text), leaderboard: { edited: true } }, 'softcore')!.edited).toBe(true);
    expect(readClaim({ light: { shards: 9, wings: true }, heroes: { sorceress: { glow: true } } }, 'softcore')).toMatchObject({ wings: false, edited: true });
  });

  test('nothing earned, nothing to claim', () => {
    expect(readClaim({ gold: 5 }, 'softcore')).toBeNull();
    expect(deviceClaims()).toEqual([]);
  });
});

describe('an online page', () => {
  test("plays the server's save in memory: nothing written to the device's saves", async () => {
    const { openOnlinePage } = await import('../src/game/online/page.ts');
    const { useSaveStore } = await import('../src/game/meta.ts');
    const { onlinePage, saveMode } = await import('../src/game/saveMode.ts');
    const server = { version: 3, gold: 777, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {}, mode: 'hc' };
    const client = {
      me: async () => ({ status: 200, body: { account: { id: 'a1', name: 'Deckard', created: 1, state: 'active', claimed: true } } }),
      load: async () => ({ status: 200, body: { version: 5, save: server, hash: '' } }),
    };
    const page = await openOnlinePage('hardcore', client as never);
    try {
      expect(page?.mode).toBe('hardcore');
      expect([saveMode(), onlinePage()]).toEqual(['hardcore', true]);
      const save = loadSave('sorceress');
      expect(save).toBe(server);
      save.gold = 5;
      expect(writeSave(save)).toBe(true);
      // Neither mode's offline save, nor the online page's own keys, holds anything.
      for (const key of [saveKeys('softcore', true).save, saveKeys('hardcore', true).save, saveKeys('hardcore').save]) expect(localStorage.getItem(key)).toBeNull();
      expect(saveKeys('hardcore').save).toBe('d2-survivors/online/hc/v1');
      expect(page!.sync.version).toBe(5);
      // Kept on the device for COPY TO OFFLINE as it loaded, apart from every save (keptCopy.ts, HOR-8637).
      const { keptCopy } = await import('../src/game/online/keptCopy.ts');
      expect(keptCopy('hardcore', 'a1')).toMatchObject({ account: 'a1', save: { gold: 777 } });
    } finally {
      useSaveStore(null);
    }
  });

  test('opens offline, each why its own note on the main menu (HOR-7092)', async () => {
    const { openOnlinePage } = await import('../src/game/online/page.ts');
    const { takeSaveNote } = await import('../src/game/saveTrouble.ts');
    const cases: [{ status: number | null; body: Record<string, unknown> }, string, string[]][] = [
      [{ status: 401, body: {} }, 'SIGNED OUT', []],
      [{ status: null, body: {} }, "ONLINE PLAY DIDN'T OPEN", []],
      [{ status: 403, body: { error: 'banned' } }, 'ACCOUNT CLOSED', ['To ask why, write on the Discord.']],
      [{ status: 503, body: { error: 'full' } }, 'THE SERVER IS FULL', []],
      [{ status: 503, body: { error: 'closed', line: { en: 'Back by 18:00 UTC: a new build is going up.', ko: '' } } }, 'ONLINE PLAY IS CLOSED', ['Back by 18:00 UTC: a new build is going up.']],
    ];
    for (const [answer, title, lines] of cases) {
      const client = { me: async () => answer, load: async () => answer };
      expect(await openOnlinePage('softcore', client as never)).toBeNull();
      const note = takeSaveNote();
      expect(note?.title).toBe(title);
      expect((note?.lines ?? []).map((l) => l.text)).toEqual(lines);
    }
  });

  test('signed out, banned or deleted on an online page: the offline page after the reload says so, once', async () => {
    const { tellLeftNote } = await import('../src/game/online/page.ts');
    const { takeSaveNote } = await import('../src/game/saveTrouble.ts');
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    const was = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true, writable: true });
    try {
      for (const [why, title] of [
        ['banned', 'ACCOUNT CLOSED'],
        ['deleted', 'ACCOUNT DELETED'],
      ]) {
        storage.setItem('d2s:online-left', why);
        tellLeftNote();
        expect(takeSaveNote()?.title).toBe(title);
        tellLeftNote();
        expect(takeSaveNote()).toBeNull();
      }
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', { value: was, configurable: true, writable: true });
    }
  });
});

describe("the website's calls", () => {
  test("sends a body too big for the browser's keepalive as a plain call (HOR-7484)", async () => {
    const { KEEPALIVE_MOST, webTransport } = await import('../src/game/online/api.ts');
    const sent: { keepalive?: boolean; body?: string }[] = [];
    const before = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init: { keepalive?: boolean; body?: string }) => {
      sent.push(init);
      return { status: 200, ok: true, text: async () => '{}' };
    }) as unknown as typeof fetch;
    try {
      const transport = webTransport('https://api-staging.d2survivors.example', 'dev', 'd2survivors.example');
      await transport.call('POST', '/v1/run/hardcore/batch', { turns: 'x'.repeat(1000) }, true);
      await transport.call('POST', '/v1/run/hardcore/batch', { turns: 'x'.repeat(KEEPALIVE_MOST) }, true);
      await transport.call('POST', '/v1/run/hardcore/batch', { turns: 'x' }, false);
      expect(sent.map((s) => s.keepalive ?? false)).toEqual([true, false, false]);
      expect(sent[1].body!.length).toBeGreaterThan(KEEPALIVE_MOST);
    } finally {
      globalThis.fetch = before;
    }
  });

  test("a beta page's calls say its commit and the commit's time (X-D2S-Page, HOR-8106); another page's don't", async () => {
    const { webTransport } = await import('../src/game/online/api.ts');
    const sent: Record<string, string>[] = [];
    const before = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init: { headers: Record<string, string> }) => {
      sent.push(init.headers);
      return { status: 200, ok: true, text: async () => '{}' };
    }) as unknown as typeof fetch;
    try {
      // On (step 2): the page's own words go with every call.
      await webTransport('https://api-staging.d2survivors.example', 'dev', 'd2survivors.example', '9be7f6247@1763300000').call('GET', '/v1/save/softcore');
      await webTransport('https://api-staging.d2survivors.example', 'dev', 'd2survivors.example', null).call('GET', '/v1/save/softcore');
      // Off (step 1, SEND_PAGE_HEADER): the default transport sends none, so a rolled-back Worker's preflight still passes.
      await webTransport('https://api-staging.d2survivors.example', 'dev', 'd2survivors.example').call('GET', '/v1/save/softcore');
      expect(sent[0]).toMatchObject({ 'x-d2s-build': 'dev', 'x-d2s-page': '9be7f6247@1763300000' });
      expect(sent[1]['x-d2s-page']).toBeUndefined();
      expect(sent[2]['x-d2s-page']).toBeUndefined();
    } finally {
      globalThis.fetch = before;
    }
  });

  test('one site with the server keeps the cookie; another (a dev build on localhost) a bearer token for the tab', async () => {
    const { sameSite, webTransport } = await import('../src/game/online/api.ts');
    expect(sameSite('d2survivors.example', 'api-staging.d2survivors.example')).toBe(true);
    expect(sameSite('localhost', 'api-staging.d2survivors.example')).toBe(false);
    const tab = new Map<string, string>();
    const sent: { url: string; headers: Record<string, string>; body?: string }[] = [];
    const answers = [{ status: 200, body: { account: { id: 'a1' }, session: { expires: 1, token: 's1.tab.sig' } } }, { status: 200, body: { account: { id: 'a1' } } }];
    const stubs = {
      sessionStorage: { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v), removeItem: (k: string) => void tab.delete(k) },
      fetch: async (url: string, init: { headers: Record<string, string>; body?: string }) => {
        sent.push({ url, headers: init.headers, body: init.body });
        const answer = answers.shift()!;
        return { status: answer.status, ok: answer.status < 300, text: async () => JSON.stringify(answer.body) };
      },
    };
    const before = { fetch: globalThis.fetch };
    Object.assign(globalThis, stubs);
    try {
      const transport = webTransport('https://api-staging.d2survivors.example', 'dev', 'localhost');
      const signed = await transport.call('POST', '/v1/auth/email/verify', { address: 'a@b.c', code: '123456' });
      expect(JSON.parse(sent[0].body!).session).toBe('bearer');
      expect(JSON.stringify(signed.body)).not.toContain('s1.tab');
      await transport.call('GET', '/v1/me');
      expect(sent[1].headers.authorization).toBe('Bearer s1.tab.sig');
      // SIGN OUT drops the tab's token though the server answered 500 (HOR-8677).
      answers.push({ status: 500, body: { account: { id: 'a1' } } });
      await transport.call('POST', '/v1/auth/sign-out');
      expect(tab.size).toBe(0);
    } finally {
      delete (globalThis as Record<string, unknown>).sessionStorage;
      globalThis.fetch = before.fetch;
    }
  });
});
