// HOR-1121: what search engines and LLMs read about the site names d2survivors.example as the original. The pages carry the
// canonical link, the cards and (the landing and the game) the JSON-LD; robots.txt, the sitemap and llms.txt are at the
// root; no page is noindex any more (the user, 19 Oct), but the preview and the extracted files stay out of the index.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { elsewhere, officialHost } from '../src/game/official.ts';
import { seoTags, SHARE_IMAGE, structuredData } from '../src/landing/seo.ts';

const read = (file: string) => readFileSync(file, 'utf8');
const PAGES: [file: string, path: string][] = [
  ['index.html', ''],
  ['play/index.html', 'play/'],
  ['faq/index.html', 'faq/'],
  ['privacy/index.html', 'privacy/'],
  ['legal/index.html', 'legal/'],
  ['leaderboards/index.html', 'leaderboards/'],
];

describe("the site's pages", () => {
  test.each(PAGES)('%s marks where its tags go and is not noindex', (file) => {
    const html = read(file);
    expect(html).toContain('<!--site:seo-->');
    expect(html).not.toMatch(/name="robots"[^>]*noindex/);
  });

  test.each(PAGES)('%s: a canonical link to its official URL, and the cards from its title and description', (file, path) => {
    const html = read(file);
    const tags = seoTags(path, html);
    expect(tags).toContain(`<link rel="canonical" href="https://d2survivors.example/${path}" />`);
    const title = html.match(/<title>([^<]*)<\/title>/)![1];
    expect(tags).toContain(`<meta property="og:title" content="${title}" />`);
    expect(tags).toContain(`<meta name="twitter:card" content="summary" />`);
    expect(tags).toContain(`<meta property="og:image" content="${SHARE_IMAGE.url}" />`);
  });

  test('the landing and the game say what it is: free, unofficial, Diablo II, survivors, in the browser', () => {
    for (const file of ['index.html', 'play/index.html']) {
      const html = read(file);
      const head = `${html.match(/<title>([^<]*)<\/title>/)![1]} ${html.match(/<meta name="description" content="([^"]*)"/)![1]}`;
      for (const word of [/free/i, /unofficial/i, /Diablo II/, /survivors/i, /browser/i]) expect(head).toMatch(word);
    }
  });

  test("the setup and the download page are not noindex either", () => {
    for (const file of ['play/setup.html', 'public/download/index.html']) expect(read(file)).not.toMatch(/name="robots"[^>]*noindex/);
  });

  test('the share image is our own icon, shipped at the root', () => {
    expect(SHARE_IMAGE.url).toBe('https://d2survivors.example/icon-512.png');
    expect(existsSync('public/icon-512.png')).toBe(true);
  });
});

describe('the JSON-LD', () => {
  test('parses, on the landing and the game only', () => {
    for (const [file, path] of PAGES) {
      const tags = seoTags(path, read(file));
      const script = tags.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      expect(!!script, file).toBe(path === '' || path === 'play/');
      if (script) expect(JSON.parse(script[1])).toEqual(structuredData());
    }
  });

  test('names the WebSite and the VideoGame, its author, that it is free and unofficial', () => {
    const graph = structuredData()['@graph'] as Record<string, unknown>[];
    const site = graph.find((node) => node['@type'] === 'WebSite')!;
    const game = graph.find((node) => node['@type'] === 'VideoGame')!;
    const author = graph.find((node) => node['@type'] === 'Person')!;
    expect(site.url).toBe('https://d2survivors.example/');
    expect(game.url).toBe('https://d2survivors.example/');
    expect(game.isAccessibleForFree).toBe(true);
    expect(game.description).toMatch(/not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment/);
    expect(game.author).toEqual({ '@id': author['@id'] });
    expect(author.sameAs).toContain('https://social.example/your-name');
  });
});

describe('robots.txt, the sitemap and llms.txt', () => {
  test('robots.txt opens the pages and keeps crawlers out of the files and the preview', () => {
    const robots = read('public/robots.txt');
    expect(robots).toMatch(/^Allow: \/$/m);
    for (const path of ['/next/', '/d2/', '/import/', '/download/', '/api/']) expect(robots).toContain(`Disallow: ${path}\n`);
    expect(robots).toMatch(/^Allow: \/download\/\$$/m);
    expect(robots).not.toMatch(/^Disallow: \/$/m);
    expect(robots).toContain('Sitemap: https://d2survivors.example/sitemap.xml');
  });

  test('the sitemap has the landing and the game', () => {
    const sitemap = read('public/sitemap.xml');
    expect(sitemap).toContain('<loc>https://d2survivors.example/</loc>');
    expect(sitemap).toContain('<loc>https://d2survivors.example/play/</loc>');
  });

  test('llms.txt: the name, the one official URL, the author and contacts, unofficial, free, other hosts are copies', () => {
    const llms = read('public/llms.txt');
    expect(llms.startsWith('# D2 Survivors\n\n> ')).toBe(true);
    for (const text of ['https://d2survivors.example/', 'your-name', 'https://social.example/your-name', 'https://discord.gg/YOUR-INVITE', 'hello@d2survivors.example', 'not affiliated with', 'free', 'unofficial copy']) {
      expect(llms).toContain(text);
    }
  });

  // Since the 20 Nov takedown the site is a 404 but for the desktop app's downloads and REPORT: none of it is to be
  // indexed, so the whole block sends noindex (before, only the preview, d2/ and the import did).
  test('Caddy sends noindex for the whole site since the takedown', () => {
    const caddy = read('deploy/Caddyfile.d2survivors');
    const site = caddy.slice(caddy.indexOf('d2survivors.example {'));
    const block = site.slice(site.indexOf('header {'), site.indexOf('}', site.indexOf('header {')));
    expect(block).toContain('X-Robots-Tag "noindex, nofollow"');
  });
});

describe('the official line, on another site only', () => {
  const page = (hostname: string, framed = false, framer: string | null = null, protocol = 'https:') => elsewhere({ hostname, protocol, framed, framer });

  test('d2survivors.example, the desktop app and a development host are official', () => {
    expect(officialHost('d2survivors.example')).toBe(true);
    expect(officialHost('www.d2survivors.example')).toBe(true);
    expect(officialHost('game', 'app:')).toBe(true);
    expect(officialHost('localhost', 'http:')).toBe(true);
    expect(officialHost('d2survivors.org')).toBe(false);
    expect(officialHost('d2survivors.example.example.com')).toBe(false);
  });

  test('the game on its own site, or framed by itself, says nothing', () => {
    expect(page('d2survivors.example')).toBe(false);
    expect(page('d2survivors.example', true, 'https://d2survivors.example')).toBe(false);
    expect(page('game', false, null, 'app:')).toBe(false);
  });

  test('a copy on another host, or the game framed by another site, says where the original is', () => {
    expect(page('d2survivors.org')).toBe(true);
    expect(page('d2survivors.example', true, 'https://d2survivors.org')).toBe(true);
    expect(page('d2survivors.example', true, 'https://d2survivors.wiki/')).toBe(true);
    // Framed with no referrer and no ancestorOrigins (Firefox, a no-referrer frame): someone else's.
    expect(page('d2survivors.example', true, null)).toBe(true);
  });
});
