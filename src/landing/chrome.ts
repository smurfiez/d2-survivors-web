// The site's chrome (HOR-730), drawn into every page's HTML by Vite, in the dev server and the build alike: a page
// marks where with a comment, and this writes the same markup there, in English (site.ts swaps the language):
//   <!--site:head-->          the language before anything is drawn (the game's d2s:lang, else the browser's)
//   <!--site:bar-->           the header bar (HOR-4051): the D2S mark and name, the pages (Wiki, Ladder, FAQ), Discord's and
//                             Reddit's marks, the language and the gold Play; on a narrow screen, the mark, Play and a menu of the rest
//   <!--site:footer-->        the footer: the site's pages and links, the credits and Blizzard's notices (HOR-1315)
//   <!--site:faq-->           every question of faq.ts; <!--site:faq landing--> the landing's few
//   <!--site:seo-->           the canonical link, Open Graph, Twitter's card and the JSON-LD (seo.ts, HOR-1121)
// Links are relative to the page (its folder's way back to the root), so the preview at /next/ keeps to itself.
// Runs in Node at build time only: no DOM here.
import type { Plugin } from 'vite';
import { LANDING_QUESTIONS, QUESTIONS, type Question } from './faq.ts';
import { seoTags } from './seo.ts';
import { DISCORD_INVITE, EMAIL, REDDIT_URL, SITE_TEXT } from './siteText.ts';

const en = SITE_TEXT.en;

/** Discord's mark, Reddit's mark and the narrow menu's three bars, once per page, used by the bar and the landing. */
const SYMBOLS = `<svg class="site-symbols" aria-hidden="true" width="0" height="0"><symbol id="i-discord" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></symbol><symbol id="i-reddit" viewBox="0 0 24 24"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/></symbol><symbol id="i-menu" viewBox="0 0 24 24"><path d="M3 5.5h18v2H3zm0 5.5h18v2H3zm0 5.5h18v2H3z"/></symbol></svg>`;

/** The page's language before it's drawn; Korean text waits for its strings (site.ts adds .ready), a second at most. */
const HEAD = `<script>
      (function () {
        var lang = null;
        try {
          lang = localStorage.getItem('d2s:lang');
        } catch (e) {}
        var browser = navigator.languages || [navigator.language];
        if (lang !== 'en' && lang !== 'ko') lang = [].some.call(browser, function (l) { return /^ko\\b/i.test(l); }) ? 'ko' : 'en';
        document.documentElement.lang = lang;
        if (lang === 'ko') setTimeout(function () { document.documentElement.classList.add('ready'); }, 1000);
      })();
    </script>`;

const icon = (name: string, cls: string) => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}" /></svg>`;

/** The bar's pages, by their folder: the one a page is in is underlined. */
const PAGES: [folder: string, key: string][] = [
  ['wiki', 'navWiki'],
  ['leaderboards', 'navBoards'],
  ['faq', 'navFaq'],
];

/** `path` is the page's folder from the site's root ('' for the landing, 'wiki/skills/' for a wiki page). */
function bar(root: string, path: string) {
  const here = path.split('/')[0];
  const pages = PAGES.map(
    ([folder, key]) => `<a class="site-page" href="${root}${folder}/"${folder === here ? ' aria-current="page"' : ''} data-t="${key}">${en[key]}</a>`,
  ).join('\n            ');
  // Discord and Reddit are marks with a tooltip; in the narrow screen's menu, their names beside them.
  const mark = (cls: string, href: string, name: string, key: string) =>
    `<a class="site-mark-btn ${cls}" href="${href}" rel="noopener" title="${en[key]}" aria-label="${en[key]}" data-t-label="${key}">${icon(name, 'site-icon')}<span data-t="${key}">${en[key]}</span></a>`;
  return `${SYMBOLS}
    <header class="site-bar">
      <div class="site-bar-in">
        <a class="site-home" href="${root}?home"><img class="site-mark" src="/src/landing/logo.webp" width="40" height="40" alt="" /><span class="site-name">D2 Survivors</span></a>
        <div class="site-menu" id="site-menu">
          <nav class="site-pages" aria-label="D2 Survivors">
            ${pages}
          </nav>
          <div class="site-tools">
            ${mark('site-discord', DISCORD_INVITE, 'discord', 'navDiscord')}
            ${mark('site-reddit', REDDIT_URL, 'reddit', 'navReddit')}
            <div class="lang" role="group" aria-label="Language">
              <button type="button" data-lang="en" lang="en" aria-label="English">EN</button>
              <button type="button" data-lang="ko" lang="ko" aria-label="한국어">한국어</button>
            </div>
          </div>
        </div>
        <a class="site-play" href="${root}play/" data-t="navPlay">${en.navPlay}</a>
        <button type="button" class="site-menu-toggle" aria-expanded="false" aria-controls="site-menu" aria-label="${en.navMenu}" data-t-label="navMenu">${icon('menu', 'site-icon')}</button>
      </div>
    </header>`;
}

function footer(root: string) {
  const dot = '<span aria-hidden="true">·</span>';
  return `<footer class="site-footer">
      <nav class="site-links" aria-label="Pages">
        <a href="${root}play/" data-t="footPlay">${en.footPlay}</a>${dot}
        <a href="${root}leaderboards/" data-t="footBoards">${en.footBoards}</a>${dot}
        <a href="${root}faq/" data-t="footFaq">${en.footFaq}</a>${dot}
        <a href="${root}wiki/" data-t="footWiki">${en.footWiki}</a>${dot}
        <a href="${root}play/setup.html" data-t="footSetup">${en.footSetup}</a>${dot}
        <a href="${root}privacy/" data-t="footPrivacy">${en.footPrivacy}</a>${dot}
        <a href="${root}legal/" data-t="footLegal">${en.footLegal}</a>
      </nav>
      <nav class="site-links" aria-label="Links">
        <a href="${DISCORD_INVITE}" rel="noopener" data-t="navDiscord">${en.navDiscord}</a>${dot}
        <a href="${REDDIT_URL}" rel="noopener" data-t="navReddit">${en.navReddit}</a>${dot}
        <a href="https://github.com/framara" rel="noopener">GitHub</a>${dot}
        <a href="https://x.com/framara" rel="noopener" data-t="footX">${en.footX}</a>${dot}
        <a href="${root}LICENSE.txt" data-t="footLicense">${en.footLicense}</a>${dot}
        <a href="mailto:${EMAIL}">${EMAIL}</a>
      </nav>
      <p class="site-credits"><a href="https://github.com/framara" rel="noopener" data-t="credits">${en.credits}</a></p>
      <p class="site-legal" data-t="legal1">${en.legal1}</p>
      <p class="site-legal" data-t="legal2">${en.legal2}</p>
      <p class="site-legal" data-t="legal3">${en.legal3}</p>
    </footer>`;
}

/** An answer's {link:href|text}, as a link from this page. */
function answer(text: string, root: string) {
  return text.replace(/\{link:([^|}]+)\|([^}]+)\}/g, (_whole, href: string, label: string) => {
    const url = /^[a-z]+:/.test(href) ? href : `${root}${href}`;
    return `<a href="${url}"${url.startsWith('http') ? ' rel="noopener"' : ''}>${label}</a>`;
  });
}

function faq(root: string, which: string[] | null) {
  const questions = which ? which.map((id) => QUESTIONS.find((q) => q.id === id)!) : QUESTIONS;
  const block = (lang: 'en' | 'ko') =>
    `<div class="faq-list" data-in="${lang}" lang="${lang}">${questions
      .map((q: Question) => `<div class="faq-item" id="${which ? 'home' : 'q'}-${q.id}-${lang}"><h3>${q[lang][0]}</h3><p>${answer(q[lang][1], root)}</p></div>`)
      .join('')}</div>`;
  return block('en') + block('ko');
}

/** The chrome as a Vite plugin: `root` is the checkout's folder, with its trailing slash. */
export function siteChrome(root: string): Plugin {
  return {
    name: 'site-chrome',
    transformIndexHtml: {
      // Before Vite reads the page's assets, so the bar's logo is bundled like any other image.
      order: 'pre',
      handler(html, { filename }) {
        if (!html.includes('<!--site:')) return;
        const folder = filename.startsWith(root) ? filename.slice(root.length).split('/').slice(0, -1) : [];
        const up = folder.length ? '../'.repeat(folder.length) : './';
        const path = folder.map((name) => `${name}/`).join('');
        // The desktop app's game page (desktop/build.ts) is no page of the website: no tags, and its window's title the
        // game's name alone.
        if (process.env.D2_DESKTOP === '1') html = html.replace('<!--site:seo-->', '').replace(/<title>[^<]*<\/title>/, '<title>D2 Survivors</title>');
        return html
          .replace('<!--site:seo-->', () => seoTags(path, html))
          .replace('<!--site:head-->', HEAD)
          .replace('<!--site:bar-->', bar(up, path))
          .replace('<!--site:footer-->', footer(up))
          .replace('<!--site:faq landing-->', faq(up, LANDING_QUESTIONS))
          .replace('<!--site:faq-->', faq(up, null));
      },
    },
  };
}
