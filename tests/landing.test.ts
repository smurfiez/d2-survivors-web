// The landing at the site's root (HOR-730, index.html): its first script sends old deep links on to the game at play/,
// before anything is drawn; everyone else, returning players too, stays. Every line of its text has English and Korean.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(`${root}index.html`, 'utf8');
const forward = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

/** Where the landing's first script sends a visit to `url` with `storage`, or null when it stays. */
function sentTo(url: string, storage: Record<string, string> = {}) {
  const at = new URL(url, 'https://d2survivors.example/');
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
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => new Function('location', 'localStorage', 'URLSearchParams', forward)(at, broken, URLSearchParams)).not.toThrow();
  });
});

describe("the landing's text", () => {
  const source = readFileSync(`${root}src/landing/landing.ts`, 'utf8');
  const keys = [...html.matchAll(/data-t="(\w+)"/g)].map((m) => m[1]);
  const block = (lang: string) => new RegExp(`\\n  ${lang}: \\{([\\s\\S]*?)\\n  \\}`).exec(source)![1];

  test.each(['en', 'ko'])('every line has its %s', (lang) => {
    const table = block(lang);
    for (const key of keys) expect(table, key).toMatch(new RegExp(`\\n    ${key}: `));
  });

  test('no tracker on the landing', () => {
    expect(html).not.toMatch(/umami|analytics/i);
  });
});
