// HOR-2470: a player's diagnostics held "Script error. (:0)" 40 to 50 times a session, with no message:
// the browser hides a classic script's errors from a page of another origin unless the script is fetched with CORS.
// The game's own chunks are same-origin module scripts; the one script from elsewhere is Umami's, which play/index.html
// now asks for with CORS (its server answers Access-Control-Allow-Origin: *, checked 25 Oct), so its errors say what
// they are. Nothing else about the tag changes: the live site only, deferred, the same site id.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

describe("the game page's Umami tag (HOR-2470)", () => {
  const page = readFileSync('play/index.html', 'utf8');
  const loader = page.slice(page.indexOf("const umami = document.createElement('script');"), page.indexOf('document.head.append(umami);'));

  test('is fetched with CORS, without credentials, so its errors carry their message', () => {
    expect(loader).toContain("umami.crossOrigin = 'anonymous';");
  });

  test('still loads as it did: on the live site only, deferred, from its own host with its site id', () => {
    expect(page).toContain("if (location.hostname === 'd2survivors.example') {");
    expect(loader).toContain('umami.defer = true;');
    expect(loader).toContain("umami.src = 'https://analytics.example/script.js';");
    expect(loader).toContain("umami.dataset.websiteId = '00000000-0000-4000-8000-000000000007';");
  });

  test('is the only script from another origin: the rest are the build\'s own', () => {
    const sources = [...page.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    expect(sources.every((src) => !/^https?:\/\//.test(src))).toBe(true);
  });
});
