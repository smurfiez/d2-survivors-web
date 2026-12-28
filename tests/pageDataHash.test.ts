// The game data a /next/ build's pages play on (HOR-7863, tools/replay/bundle.ts pageData), against the sim pack the
// beta update puts (this checkout's public/d2). On 13 Nov the beta was published without --with-d2: its pages loaded
// live's d2/ (older tables: no D2R runewords, no timings.json), whose data hash had no sim pack, so every Terror start
// was refused "a new build is out" and Reload brought the same page back; and the page's own item check marked every
// D2R runeword "Not legit" (HOR-7861). The update's gates missed it: their clears carry the smoke key, which skips the
// server's sim pack check.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { DATA_FILES, HASHED_FILES } from '../src/game/dataHash.ts';

type PageData = { page: string; pack: string; problem: string | null };
type Get = (url: string) => Promise<string | null>;
type Ask = (data: string) => Promise<{ pack?: boolean; playable?: boolean } | null>;
// Through `as string`, as other tests reach tools/replay: its Node-typed code stays out of this program's checks.
const { dataHashOf, pageData, servedPage } = (await import('../tools/replay/bundle.ts' as string)) as {
  dataHashOf: (d2: string) => string;
  pageData: (kept: string, site: string, d2: string, get: Get, ask?: Ask) => Promise<PageData>;
  servedPage: (next: string, get: Get, ask: Ask) => Promise<{ page: string; d2: string; problem: string | null }>;
};

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-page-data-'));
  dirs.push(dir);
  return dir;
};

/** An extraction's data files, each its name and `itemstats` its own (the runewords it has). */
function extraction(itemstats: string, { timings = true } = {}) {
  const files = new Map<string, string>(DATA_FILES.map((file) => [file, `{"file":"${file}"}`]));
  files.set('itemstats.json', itemstats);
  if (!timings) files.delete('timings.json');
  return files;
}
const FRESH = extraction('{"runewords":{"Flickering Flame":{},"Cure":{}}}');
/** Live's d2/ on 13 Nov: extracted before HOR-7670, and without timings.json. */
const LIVE = extraction('{"runewords":{"Spirit":{}}}', { timings: false });

/** This checkout's public/d2. */
function checkout(files: Map<string, string>) {
  const d2 = scratch();
  for (const [file, text] of files) writeFileSync(join(d2, file), text);
  return d2;
}

/** A kept /next/ build (deploy.sh --preview --keep): its preview.json and its game page's d2/ hashes. */
function kept(d2: 'live' | 'next', rootHash = '4a3d9d5e72') {
  const dir = scratch();
  mkdirSync(join(dir, 'play'), { recursive: true });
  writeFileSync(join(dir, 'preview.json'), `{ "label": "preview/batch-next-d786aa809", "commit": "d786aa809", "d2": "${d2}" }\n`);
  writeFileSync(join(dir, 'play/index.html'), `<html><head><script type="application/json" id="d2-files">{"hashes":{"":"${rootHash}","items":"f3e6caac68"},"webp":[]}</script></head></html>`);
  return dir;
}

/** The site, serving `files` under /d2/, each fetch noted. */
function site(files: Map<string, string>) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    const file = /\/d2\/([^?]+)/.exec(url)?.[1] ?? '';
    return files.get(file) ?? null;
  };
  return { asked, get };
}

describe("the beta's pages play on the data whose sim pack the update puts (HOR-7863)", () => {
  test("13 Nov's: built without --with-d2, its pages load live's older d2/, whose data hash no sim pack holds", async () => {
    const live = site(LIVE);
    const d2 = checkout(FRESH);
    const found = await pageData(kept('live'), 'https://d2survivors.example', d2, live.get);
    expect(found.pack).toBe(dataHashOf(d2));
    expect(found.page).not.toBe(found.pack);
    expect(found.problem).toMatch(/Leave out --live-d2: the beta carries its own d2/);
    expect(found.problem).toContain(found.page);
    expect(found.problem).toContain(found.pack);
    // Each file as the page fetches it: the site's d2/, under the hash its page names (d2url.ts).
    expect(live.asked).toEqual(HASHED_FILES.map((file) => `https://d2survivors.example/d2/${file}?h=4a3d9d5e72`));
  });

  test("passes where live's d2/ is this checkout's: the page's hash is the pack's, a file the site lacks hashed as missing as the page does", async () => {
    const same = await pageData(kept('live'), 'https://d2survivors.example', checkout(FRESH), site(FRESH).get);
    expect(same.problem).toBeNull();
    expect(same.page).toBe(same.pack);
    // timings.json missing on both: the page hashes it as missing (dataHash.ts), as the pack's extraction does.
    const old = await pageData(kept('live'), 'https://d2survivors.example', checkout(LIVE), site(LIVE).get);
    expect(old.problem).toBeNull();
  });

  test('with --with-d2 its pages play on their own d2/, this checkout\'s: nothing fetched, nothing to fail', async () => {
    const live = site(LIVE);
    const d2 = checkout(FRESH);
    const found = await pageData(kept('next'), 'https://d2survivors.example', d2, live.get);
    expect(found).toEqual({ page: dataHashOf(d2), pack: dataHashOf(d2), problem: null });
    expect(live.asked).toEqual([]);
  });

  test("a build that isn't there, or whose page names no d2/ hashes, fails rather than passing unseen", async () => {
    const d2 = checkout(FRESH);
    await expect(pageData(scratch(), 'https://d2survivors.example', d2, site(FRESH).get)).rejects.toThrow(/preview\.json/);
    const bare = kept('live');
    writeFileSync(join(bare, 'play/index.html'), '<html></html>');
    await expect(pageData(bare, 'https://d2survivors.example', d2, site(FRESH).get)).rejects.toThrow(/d2-files/);
  });

  test("--live-d2: live's d2/ only where the server holds its sim pack, as runStart asks; a server that can't say refuses", async () => {
    const d2 = checkout(FRESH);
    const asked: string[] = [];
    const held = (pack: boolean | null): Ask => async (data) => (asked.push(data), pack === null ? null : { pack, playable: pack });
    const page = (await pageData(kept('live'), 'https://d2survivors.example', d2, site(LIVE).get)).page;
    expect((await pageData(kept('live'), 'https://d2survivors.example', d2, site(LIVE).get, held(true))).problem).toBeNull();
    expect(asked).toEqual([page]);
    expect((await pageData(kept('live'), 'https://d2survivors.example', d2, site(LIVE).get, held(false))).problem).toMatch(/no sim pack/);
    expect((await pageData(kept('live'), 'https://d2survivors.example', d2, site(LIVE).get, held(null))).problem).toMatch(/can't say/);
  });
});

describe('after publishing, the page /next/ serves plays online (HOR-7863, beta.sh gate 6)', () => {
  /** /next/ as served: its preview.json, its game page, and its d2/ (its own with `next`, else the site's). */
  function next(d2: 'live' | 'next', own: Map<string, string>, live: Map<string, string>) {
    const asked: string[] = [];
    const page = `<html><head><script type="application/json" id="d2-files">{"hashes":{"":"4a3d9d5e72"},"webp":[]}</script></head></html>`;
    const get = async (url: string) => {
      asked.push(url.replace(/\?beta=\d+$/, ''));
      const path = new URL(url).pathname;
      if (path === '/next/preview.json') return `{ "commit": "d786aa809", "d2": "${d2}" }`;
      if (path === '/next/play/') return page;
      const file = /^\/(?:next\/)?d2\/(.+)$/.exec(path);
      if (!file) return null;
      return (path.startsWith('/next/') ? own : live).get(file[1]) ?? null;
    };
    return { asked, get };
  }
  const answers = (playable: Record<string, boolean>): Ask => async (data) => (data in playable ? { pack: playable[data], playable: playable[data] } : { pack: false, playable: false });

  test("13 Nov's /next/: live's d2/, a hash the server can't start a run on, fails loudly", async () => {
    const d2 = checkout(FRESH);
    const served = next('live', FRESH, LIVE);
    const found = await servedPage('https://d2survivors.example/next', served.get, answers({ [dataHashOf(d2)]: true }));
    expect(found.d2).toBe('live');
    expect(found.page).not.toBe(dataHashOf(d2));
    expect(found.problem).toMatch(/refused/);
    expect(served.asked).toContain('https://d2survivors.example/d2/itemstats.json?h=4a3d9d5e72');
  });

  test('its own d2/ at /next/d2/, whose pack the update put: passes', async () => {
    const d2 = checkout(FRESH);
    const served = next('next', FRESH, LIVE);
    const found = await servedPage('https://d2survivors.example/next', served.get, answers({ [dataHashOf(d2)]: true }));
    expect(found).toEqual({ page: dataHashOf(d2), d2: 'next', problem: null });
    expect(served.asked).toContain('https://d2survivors.example/next/d2/itemstats.json?h=4a3d9d5e72');
  });

  test("a server that can't say (older, or unreachable) fails rather than passing unseen", async () => {
    const found = await servedPage('https://d2survivors.example/next', next('next', FRESH, LIVE).get, async () => null);
    expect(found.problem).toMatch(/can't say/);
  });
});
