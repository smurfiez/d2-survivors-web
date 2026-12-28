// What search engines, link previews and LLMs read about a page of the site (HOR-1121). Copies of the game already
// exist on other sites, framing ours beside their ads; these tags name d2s.smurfiez.com as the original wherever a page
// is read from. chrome.ts writes them where a page has <!--site:seo-->, at build time:
//   - the canonical link, always the official https://d2s.smurfiez.com/ URL of the page, whichever host serves it (the
//     preview at /next/ and any copy point to the live page);
//   - Open Graph and Twitter's card, from the page's own <title> and description, with the D2S icon (our own art,
//     never a screenshot: those show Blizzard's);
//   - on the landing and the game, JSON-LD: the WebSite and the VideoGame, its author, that it's free, and that it's an
//     unofficial fan project (LEGAL.md).
// Runs in Node at build time only, and in the tests.
import { DISCORD_INVITE, EMAIL } from './siteText.ts';

export const SITE_URL = 'https://d2s.smurfiez.com/';
export const SITE_NAME = 'D2 Survivors';
/** The share image: the D2S icon, 512×512 (public/icon-512.png). */
export const SHARE_IMAGE = { url: `${SITE_URL}icon-512.png`, width: 512, height: 512, alt: 'The D2S icon of D2 Survivors' };
/** LEGAL.md's notice, in a line. */
export const DISCLAIMER =
  'D2 Survivors is an unofficial, free fan project. It is not affiliated with, endorsed, sponsored or approved by Blizzard Entertainment, Inc. Diablo and Diablo II are trademarks of Blizzard Entertainment, Inc.';

/** The pages that carry the JSON-LD: the landing and the game. */
const STRUCTURED = new Set(['', 'play/']);

const AUTHOR = {
  '@type': 'Person',
  '@id': `${SITE_URL}#author`,
  name: 'smurfiez',
  url: 'https://github.com/smurfiez',
  email: EMAIL,
  sameAs: ['https://www.reddit.com/r/diablo2survivors/', 'https://github.com/smurfiez'],
};

/** The site and the game, as schema.org reads them. */
export function structuredData() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}#website`,
        name: SITE_NAME,
        url: SITE_URL,
        inLanguage: ['en', 'ko'],
        description: 'The official site of D2 Survivors, a free, unofficial Diablo II fan game in the survivors style.',
        publisher: { '@id': `${SITE_URL}#author` },
      },
      {
        '@type': 'VideoGame',
        '@id': `${SITE_URL}#game`,
        name: SITE_NAME,
        alternateName: 'Diablo 2 Survivors',
        url: SITE_URL,
        sameAs: [`${SITE_URL}play/`],
        description: `A free, browser-based Diablo II fan game in the survivors style: pick one of the seven classes, your skills cast on their own, and outlast the five acts, then Nightmare, Hell and the Terror tiers. It plays from your own Diablo II or Diablo II: Resurrected files, in the browser or the desktop app. ${DISCLAIMER}`,
        genre: ['Survivors-like', 'Action roguelite', 'Fan game'],
        gamePlatform: ['Web browser', 'Windows', 'macOS', 'Linux'],
        applicationCategory: 'Game',
        operatingSystem: 'Any (web browser), Windows, macOS, Linux',
        playMode: 'SinglePlayer',
        inLanguage: ['en', 'ko'],
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', url: SITE_URL },
        author: { '@id': `${SITE_URL}#author` },
        publisher: { '@id': `${SITE_URL}#author` },
        image: SHARE_IMAGE.url,
        discussionUrl: DISCORD_INVITE,
        isBasedOn: { '@type': 'VideoGame', name: 'Diablo II', publisher: { '@type': 'Organization', name: 'Blizzard Entertainment' } },
        copyrightNotice: DISCLAIMER,
      },
      AUTHOR,
    ],
  };
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The text of a tag already in the page's HTML (its <title>, its description), entities as written. */
const unescape = (text: string) => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The tags for the page at `path` under the site's root ('' the landing, 'play/' the game), from its `html`. */
export function seoTags(path: string, html: string) {
  const title = unescape(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? SITE_NAME);
  const description = unescape(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '');
  const url = `${SITE_URL}${path}`;
  const meta = (attr: 'name' | 'property', key: string, value: string | number) => `<meta ${attr}="${key}" content="${escape(String(value))}" />`;
  const tags = [
    `<link rel="canonical" href="${url}" />`,
    meta('name', 'author', 'smurfiez'),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', SITE_NAME),
    meta('property', 'og:url', url),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:locale', 'en_US'),
    meta('property', 'og:locale:alternate', 'ko_KR'),
    meta('property', 'og:image', SHARE_IMAGE.url),
    meta('property', 'og:image:width', SHARE_IMAGE.width),
    meta('property', 'og:image:height', SHARE_IMAGE.height),
    meta('property', 'og:image:alt', SHARE_IMAGE.alt),
    meta('name', 'twitter:card', 'summary'),
    meta('name', 'twitter:site', '@smurfiez'),
    meta('name', 'twitter:creator', '@smurfiez'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
    meta('name', 'twitter:image', SHARE_IMAGE.url),
    meta('name', 'twitter:image:alt', SHARE_IMAGE.alt),
  ];
  if (STRUCTURED.has(path)) {
    // In a script element, only "</" could end it early: written as "<\/".
    tags.push(`<script type="application/ld+json">${JSON.stringify(structuredData()).replace(/<\//g, '<\\/')}</script>`);
  }
  return tags.join('\n    ');
}
