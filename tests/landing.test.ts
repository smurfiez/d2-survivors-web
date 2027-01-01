// The landing at the site's root (index.html): its first script sends old deep links on to the game at play/,
// everyone else stays; every line has English and Korean; the classes, classes links and desktop downloads stay.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { DOWNLOADS } from '../src/landing/downloads.ts';
import { applyDeepestState, shapeDeepest } from '../src/landing/home.ts';
import { DISCORD_INVITE, REDDIT_URL, SITE_TEXT } from '../src/landing/siteText.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(`${root}index.html`, 'utf8');
const forward = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

function sentTo(url: string, storage: Record<string, string> = {}) {
  const at = new URL(url, 'https://d2s.smurfiez.com/');
  let target: string | null = null;
  const location = { search: at.search, hash: at.hash, replace: (to: string) => (target = to) };
  const localStorage = { getItem: (key: string) => storage[key] ?? null };
  new Function('location', 'localStorage', 'URLSearchParams', forward)(location, localStorage, URLSearchParams);
  return target;
}

describe('the landing sends only old deep links on to the game', () => {
  test('a first visit stays', () => {
    expect(sentTo('/')).toBeNull();
  });

  test('a returning player stays too: the landing is always shown (the user, 18 Oct)', () => {
    expect(sentTo('/', { 'd2-survivors/save/v1': '{"version":7}' })).toBeNull();
    expect(sentTo('/', { 'd2s:files': 'own' })).toBeNull();
    expect(sentTo('/', { 'd2s:files': 'hosted' })).toBeNull();
    expect(sentTo('/next/', { 'd2s-next:d2-survivors/save/v1': '{}' })).toBeNull();
  });

  test('an old deep link goes to play/ with its query and hash', () => {
    expect(sentTo('/?class=amazon&god')).toBe('play/?class=amazon&god');
    expect(sentTo('/?lang=ko#x')).toBe('play/?lang=ko#x');
  });

  test('a tracking query alone stays', () => {
    expect(sentTo('/?utm_source=x&fbclid=1')).toBeNull();
  });

  test('?home stays, even with a save', () => {
    expect(sentTo('/?home', { 'd2-survivors/save/v1': '{}' })).toBeNull();
  });

  test('storage that throws only loses the save check', () => {
    const at = { search: '', hash: '', replace: () => {} };
    const broken = { getItem: () => { throw new Error('blocked'); } };
    expect(() => new Function('location', 'localStorage', 'URLSearchParams', forward)(at, broken, URLSearchParams)).not.toThrow();
  });
});

describe("the landing's text", () => {
  const source = readFileSync(`${root}src/landing/home.ts`, 'utf8');
  const keys = [...html.matchAll(/data-t="(\w+)"/g)].map((m) => m[1]);
  const block = (lang: string) => new RegExp(`\\n  ${lang}: \\{([\\s\\S]*?)\\n  \\}`).exec(source)![1];

  test.each(['en', 'ko'])('every line has its %s', (lang) => {
    const table = block(lang);
    for (const key of new Set(keys)) {
      if (key in SITE_TEXT[lang as 'en' | 'ko']) continue;
      expect(table, key).toMatch(new RegExp(`\\n    ${key}: `));
    }
  });

  test('every data-in block has its Korean sibling', () => {
    expect([...html.matchAll(/data-in="en"/g)]).toHaveLength([...html.matchAll(/data-in="ko"/g)].length);
  });

  test('no tracker, no image, no Ko-fi on the landing', () => {
    expect(html).not.toMatch(/umami|analytics/i);
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toMatch(/ko-fi/i);
  });
});

describe('the landing content', () => {
  test('Play in the browser is the primary action', () => {
    expect(html).toMatch(/class="btn btn-primary" href="\.\/play\/"/);
  });

  test('desktop links match downloads.ts, with the Intel Mac and all releases', () => {
    for (const url of Object.values(DOWNLOADS)) expect(html).toContain(`href="${url}"`);
    expect(html).toContain('macos-x64-D2Survivors.dmg');
    expect(html).toContain('https://github.com/smurfiez/d2-survivors-web/releases');
  });

  test('the run band, the eight class links, the deepest band and the two community cards are there', () => {
    expect(html).toContain('id="how"');
    expect(html).toContain('id="classes"');
    expect(html).toContain('id="deepest"');
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock']) {
      expect(html).toContain(`wiki/skills/${cls}/`);
    }
    expect(html).toContain(DISCORD_INVITE);
    expect(html).toContain(REDDIT_URL);
  });
});

describe('the deepest clears shaping', () => {
  test('sorts deepest first, one per hero, and drops duplicates', () => {
    const shaped = shapeDeepest({
      highest: 12,
      tiers: [
        { tier: 10, runs: 2, players: 1, best: { time: 300, name: 'Ana', class: 'amazon' } },
        { tier: 12, runs: 1, players: 1, best: { time: 340, name: 'Bo', class: 'barbarian' } },
        { tier: 11, runs: 1, players: 1, best: { time: 320, name: 'Ana', class: 'amazon' } },
      ],
    });
    expect(shaped.map((r) => [r.tier, r.name, r.class])).toEqual([
      [12, 'Bo', 'barbarian'],
      [11, 'Ana', 'amazon'],
    ]);
    expect(shapeDeepest(null)).toEqual([]);
    expect(shapeDeepest({ highest: 0, tiers: [] })).toEqual([]);
  });

  test('failure or no clears hides the outer deepest section, placeholder only while loading', () => {
    const hero = { tier: 12, name: 'Bo', class: 'barbarian' as const, time: 340 };
    const empty = { section: { hidden: false }, band: { hidden: false } };
    expect(applyDeepestState(empty, { ok: true, heroes: [] })).toBe(false);
    expect(empty.section.hidden).toBe(true);
    expect(empty.band.hidden).toBe(true);
    const failed = { section: { hidden: false }, band: { hidden: false } };
    expect(applyDeepestState(failed, { ok: false, heroes: [hero] })).toBe(false);
    expect(failed.section.hidden).toBe(true);
    expect(failed.band.hidden).toBe(true);
    const ready = { section: { hidden: false }, band: { hidden: false } };
    expect(applyDeepestState(ready, { ok: true, heroes: [hero] })).toBe(true);
    expect(ready.section.hidden).toBe(false);
  });
});
