// The plain website's pages (HOR-8691), written by tools/site/build.ts: the front page (the downloads, Discord and
// Reddit), the leaderboard's page, the bar and footer every page shares, and the wiki's pages (src/wiki/render.ts) made
// plain: the site's own bar and theme, no picture, no font file, nothing of the hosted game. After the takedown of 20 Nov
// (HOR-8360, docs/takedown.md) the site holds only what is the project's own: its text, its CSS and its scripts.
// `audit` is the build's last word: it refuses any page or file that would bring back an image, a font, a sound, the
// hosted game's d2/ files or the browser game. Runs in Node only.

import { quiet } from './quiet.ts';

/** A line in both languages: the page shows the one of its language (site.css data-in). */
export interface Both {
  en: string;
  ko: string;
}

export const DISCORD = 'https://discord.gg/YOUR-INVITE';
export const KOFI = 'https://www.reddit.com/r/diablo2survivors/';

/** The installers under their fixed names, beside the desktop app's update feeds (deploy/Caddyfile.d2survivors). */
export const DOWNLOADS = [
  { os: 'windows', label: { en: 'Windows', ko: 'Windows' }, note: { en: '64-bit installer', ko: '64비트 설치 파일' }, file: 'D2-Survivors-Setup-win-x64.exe', feed: 'latest.yml' },
  { os: 'mac', label: { en: 'macOS', ko: 'macOS' }, note: { en: 'Apple silicon', ko: 'Apple 실리콘' }, file: 'D2-Survivors-mac-arm64.dmg', feed: 'latest-mac.yml' },
  // An Intel Mac's app (HOR-8713): a browser can't tell the Mac's chip, so it's a link of its own, never the big button.
  { os: 'mac-intel', label: { en: 'macOS (Intel)', ko: 'macOS (Intel)' }, note: { en: 'Intel Mac', ko: 'Intel Mac' }, file: 'D2-Survivors-mac-x64.dmg', feed: 'latest-mac.yml' },
  { os: 'linux', label: { en: 'Linux', ko: 'Linux' }, note: { en: 'AppImage', ko: 'AppImage' }, file: 'D2-Survivors-linux-x64.AppImage', feed: 'latest-linux.yml' },
] as const;

export type PageId = 'home' | 'wiki' | 'leaderboards' | 'notes';

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line as HTML in both languages, or once when both say the same. */
export function both(line: Both, tag = 'span'): string {
  if (line.en === line.ko) return esc(line.en);
  return `<${tag} data-in="en">${esc(line.en)}</${tag}><${tag} data-in="ko" lang="ko">${esc(line.ko)}</${tag}>`;
}

/** A line in both languages that holds our own HTML (a link): written by us, never a player's text. */
function rich(line: Both, tag = 'span'): string {
  return `<${tag} data-in="en">${line.en}</${tag}><${tag} data-in="ko" lang="ko">${line.ko}</${tag}>`;
}

const T = {
  wiki: { en: 'Wiki', ko: '위키' },
  leaderboards: { en: 'Leaderboard', ko: '순위표' },
  download: { en: 'Download', ko: '다운로드' },
  notes: { en: 'Patch notes', ko: '패치 노트' },
  discord: { en: 'Discord', ko: 'Discord' },
  kofi: { en: 'Reddit', ko: 'Reddit' },
  // Every page's notice names no one (HOR-8842: the marks as few times as the site can say them); the front page's
  // `fanFull` keeps the trademark notice, once.
  fan: {
    en: 'D2 Survivors is a free, unofficial fan project, not affiliated with or endorsed by the original game’s makers.',
    ko: 'D2 Survivors는 무료 비공식 팬 프로젝트이며, 원작 제작사와 제휴하거나 보증받지 않았습니다.',
  },
  fanFull: {
    en: 'D2 Survivors is a free, unofficial fan project. It is not affiliated with, endorsed or sponsored by Blizzard Entertainment. Diablo is a trademark of Blizzard Entertainment, Inc.',
    ko: 'D2 Survivors는 무료 비공식 팬 프로젝트입니다. Blizzard Entertainment와 제휴, 보증 또는 후원 관계가 없습니다. Diablo는 Blizzard Entertainment, Inc.의 상표입니다.',
  },
  // The site's one line that names the game (HOR-8842): what a player needs to own to play.
  ownFiles: {
    en: 'Needs your own copy of Diablo II: Lord of Destruction (1.14) or Resurrected. The app ships none of its files.',
    ko: '플레이어가 가진 디아블로 II: 파괴의 군주(1.14) 또는 레저렉션이 필요합니다. 앱에는 그 파일이 하나도 들어 있지 않습니다.',
  },
  // The ownership notice every script carries (tools/code-notice.ts), for a reader; tests/codeNotice.test.ts.
  code: {
    en: 'D2 Survivors’ own code is © 2026 framara, under the D2 Survivors Community Licence 1.0: fork it, change it and play it freely, let framara know when you release your own version, and never make money from it.',
    ko: 'D2 Survivors의 자체 코드는 © 2026 framara의 저작물이며 D2 Survivors Community Licence 1.0에 따라 제공됩니다. 자유롭게 포크하고 수정하고 플레이할 수 있습니다. 직접 만든 버전을 공개할 때는 framara에게 알려야 하며, 영리 목적으로는 사용할 수 없습니다.',
  },
  contact: { en: 'Contact', ko: '연락처' },
} satisfies Record<string, Both>;

/** The language buttons: site.ts keeps the choice in the game's own key, so a player's language carries over. */
const LANG = `<div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="true">EN</button><button type="button" data-lang="ko" aria-pressed="false">한국어</button></div>`;

/** The bar: home, the wiki, the leaderboard, the downloads, Discord, Reddit and the language. `up` leads to the site's root. */
export function bar(up: string, here: PageId): string {
  const page = (id: PageId, href: string, label: Both) => `<a href="${href}"${id === here ? ' aria-current="page"' : ''}>${both(label)}</a>`;
  return `<header class="site-bar"><div class="site-bar-in">
      <a class="site-home" href="${up || './'}">D2 Survivors</a>
      <nav class="site-pages" aria-label="D2 Survivors">
        ${page('wiki', `${up}wiki/`, T.wiki)}
        ${page('leaderboards', `${up}leaderboards/`, T.leaderboards)}
        ${page('notes', `${up}patch-notes/`, T.notes)}
        <a href="${up}#download">${both(T.download)}</a>
        <a href="${DISCORD}" rel="noopener">${both(T.discord)}</a>
        <a href="${KOFI}" rel="noopener">${both(T.kofi)}</a>
      </nav>
      ${LANG}
    </div></header>`;
}

export function footer(full = false): string {
  return `<footer class="site-footer">
      <p>${both(full ? T.fanFull : T.fan)}</p>
      <p>${both(T.code)}</p>
      <p>${both(T.contact)}: <a href="mailto:hello@d2survivors.example">hello@d2survivors.example</a> · <a href="${DISCORD}" rel="noopener">Discord</a> · <a href="${KOFI}" rel="noopener">Reddit</a></p>
    </footer>`;
}

/** What every page's head carries: its CSS and script from the build's assets, no icon file (an empty one, so none is asked). */
export function head(up: string, script: string, css: string[]): string {
  return [
    `<meta name="color-scheme" content="dark" />`,
    `<meta name="theme-color" content="#060403" />`,
    `<link rel="icon" href="data:," />`,
    ...css.map((file) => `<link rel="stylesheet" href="${up}assets/${file}" />`),
    `<script type="module" src="${up}assets/${script}"></script>`,
  ].join('\n    ');
}

/** A page's link preview (Open Graph): its title and line, the site's share card (tools/site/card.ts). */
export function openGraph(title: string, description: string, path: string): string {
  return [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="D2 Survivors" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="https://d2survivors.example/${esc(path)}" />`,
    `<meta property="og:image" content="https://d2survivors.example/${SHARE_CARD}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ');
}

const PATHS: Record<PageId, string> = { home: '', wiki: 'wiki/', leaderboards: 'leaderboards/', notes: 'patch-notes/' };

function page(o: { up: string; here: PageId; title: string; description: string; script: string; css: string[]; main: string }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${esc(o.title)}</title>
    <meta name="description" content="${esc(o.description)}" />
    <!-- Written by tools/site/build.ts (HOR-8691): edit src/site/, not this file. -->
    ${openGraph(o.title, o.description, PATHS[o.here])}
    ${head(o.up, o.script, o.css)}
  </head>
  <body class="site">
    ${bar(o.up, o.here)}
    ${o.main}
    ${footer(o.here === 'home')}
  </body>
</html>
`;
}

const HOME = {
  lead: {
    en: 'Waves without end, and one hero to hold the line. A survivors-style action game played on the game files you already own, in a desktop app of its own.',
    ko: '끝없이 몰려오는 적, 버텨야 할 영웅은 단 하나. 플레이어가 이미 가진 게임 파일로 즐기는 서바이버 스타일 액션 게임, 전용 데스크톱 앱으로.',
  },
  download: { en: 'Download free', ko: '무료 다운로드' },
  downloadFor: { en: 'Download for', ko: '다운로드:' },
  also: { en: 'Also for', ko: '다른 운영체제' },
  version: { en: 'Version', ko: '버전' },
  deepest: { en: 'The deepest Terror tier cleared online', ko: '온라인에서 클리어한 가장 깊은 공포 영역 단계' },
  leading: { en: 'See the whole leaderboard', ko: '전체 순위표 보기' },
  boardsQuiet: { en: 'The online boards load here.', ko: '온라인 순위표가 여기에 나옵니다.' },
  howTitle: { en: 'How it plays', ko: '플레이 방식' },
  ownTitle: { en: 'Your own game files', ko: '나의 게임 파일' },
  ownText: {
    en: 'On first launch the app finds the original game on your computer and reads its files once. It ships none of them.',
    ko: '처음 실행하면 앱이 컴퓨터에 있는 원작을 찾아 파일을 한 번 읽습니다. 앱에는 그 파일이 하나도 들어 있지 않습니다.',
  },
  offlineTitle: { en: 'Offline or online', ko: '오프라인 또는 온라인' },
  offlineText: {
    en: 'Play offline as long as you like, or online, where every proven clear goes on the boards for Softcore and Hardcore.',
    ko: '원하는 만큼 오프라인으로 즐기거나, 온라인에서 검증된 모든 클리어를 소프트코어와 하드코어 순위표에 올리세요.',
  },
  deeperTitle: { en: 'Always deeper', ko: '언제나 더 깊이' },
  deeperText: {
    en: 'Past Hell lie the Terror tiers, each harder and richer than the last. The <a href="wiki/">wiki</a> explains every class, skill and system.',
    ko: '지옥 너머에는 공포 영역 단계가 있고, 단계마다 더 어렵고 보상도 큽니다. <a href="wiki/">위키</a>에 모든 직업, 기술, 시스템이 설명되어 있습니다.',
  },
  gatherTitle: { en: 'Join the players', ko: '플레이어들과 함께' },
  discordText: {
    en: 'News, patch notes, help and the people who play: it all happens on Discord.',
    ko: '소식, 패치 노트, 도움말, 그리고 함께하는 플레이어들. 모두 Discord에 있습니다.',
  },
  joinDiscord: { en: 'Join the Discord', ko: 'Discord 참여하기' },
  kofiTitle: { en: 'r/diablo2survivors', ko: 'r/diablo2survivors' },
  kofiText: { en: 'News, help and the community are on Reddit at r/diablo2survivors.', ko: '소식, 도움말, 커뮤니티는 Reddit r/diablo2survivors에 있습니다.' },
  supportKofi: { en: 'Open Reddit', ko: 'Reddit 열기' },
} satisfies Record<string, Both>;

/** Our own drawing: a pointed gothic arch of light, the page's gate. Inline SVG, no file. */
const GATE = `<svg class="gate" viewBox="0 0 600 760" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="gate-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0b05" stop-opacity="0"/><stop offset=".5" stop-color="#3a1206" stop-opacity=".35"/><stop offset=".85" stop-color="#9a3410" stop-opacity=".5"/><stop offset="1" stop-color="#ff6a22" stop-opacity=".6"/></linearGradient>
          <linearGradient id="gate-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d58c" stop-opacity=".15"/><stop offset=".6" stop-color="#e6a443" stop-opacity=".7"/><stop offset="1" stop-color="#ff7a2a"/></linearGradient>
        </defs>
        <path class="gate-glow" d="M60 760V330C60 170 190 60 300 20C410 60 540 170 540 330V760" fill="none" stroke="#ff6a22" stroke-opacity=".35" stroke-width="26"/>
        <path d="M60 760V330C60 170 190 60 300 20C410 60 540 170 540 330V760Z" fill="url(#gate-in)"/>
        <path d="M60 760V330C60 170 190 60 300 20C410 60 540 170 540 330V760" fill="none" stroke="url(#gate-rim)" stroke-width="3"/>
        <path d="M96 760V340C96 200 200 104 300 66C400 104 504 200 504 340V760" fill="none" stroke="url(#gate-rim)" stroke-opacity=".45" stroke-width="1.5"/>
        <path d="M300 20V66M60 330H96M504 330H540" stroke="#e6a443" stroke-opacity=".5" stroke-width="1.5"/>
      </svg>`;

/** Embers rising through the hero: each its own lane, size, pace and delay (site.css .embers, still when motion is off). */
function embers(): string {
  const lanes = [6, 13, 19, 27, 33, 41, 47, 52, 58, 64, 71, 77, 84, 90, 95];
  return `<div class="embers" aria-hidden="true">${lanes
    .map((x, i) => `<i style="--x:${x}%;--s:${2 + (i % 3)}px;--d:${7 + ((i * 7) % 6)}s;--w:${((i * 5) % 9) * 0.7}s;--drift:${((i % 5) - 2) * 22}px"></i>`)
    .join('')}</div>`;
}

const DOWNLOAD_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v11m0 0-4.5-4.5M10 13l4.5-4.5M3 17h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function homePage(script: string, css: string[]): string {
  const [first] = DOWNLOADS;
  const others = DOWNLOADS.map((d) => `<a href="download/${d.file}" data-os="${d.os}">${both(d.label)}<span class="visually-hidden"> (${both(d.note)})</span></a>`).join('\n            ');
  const main = `<main>
      <section class="hero" aria-labelledby="title">
        ${GATE}
        ${embers()}
        <div class="hero-in">
          <h1 class="hero-title" id="title"><span>D2</span>Survivors</h1>
          <p class="hero-lead">${both(HOME.lead)}</p>
          <div class="hero-actions" id="download">
            <a class="btn btn-fire" id="get" href="download/${first.file}" data-os="${first.os}">${DOWNLOAD_ICON}<span id="get-label">${both(HOME.downloadFor)} ${both(first.label)}</span></a>
            <div class="hero-other"><span>${both(HOME.also)}</span>
            ${others}
            </div>
            <p class="hero-note"><span id="version" hidden>${both(HOME.version)} <span id="version-number"></span>. </span>${both(T.ownFiles)}</p>
          </div>
        </div>
      </section>
      <div class="home">
        <section class="home-section slab descent" id="descent" aria-label="${esc(HOME.deepest.en)}">
          <div class="descent-deep">
            <p class="descent-label">${both(HOME.deepest)}</p>
            <span class="descent-tier" id="deep-tier">—</span>
            <p class="descent-by" id="deep-by"></p>
            <a class="btn btn-quiet descent-more" href="leaderboards/">${both(HOME.leading)}</a>
          </div>
          <div class="descent-side"><p class="descent-cap" id="deep-cap" hidden></p><ol class="descent-list" id="deep-list"><li class="descent-quiet">${both(HOME.boardsQuiet)}</li></ol></div>
        </section>
        <section class="home-section" aria-labelledby="how">
          <h2 class="home-h" id="how">${both(HOME.howTitle)}</h2>
          <div class="truths">
            <div class="truth"><h3>${both(HOME.ownTitle)}</h3><p>${both(HOME.ownText)}</p></div>
            <div class="truth"><h3>${both(HOME.offlineTitle)}</h3><p>${both(HOME.offlineText)}</p></div>
            <div class="truth"><h3>${both(HOME.deeperTitle)}</h3><p>${rich(HOME.deeperText)}</p></div>
          </div>
        </section>
        <section class="home-section" aria-labelledby="gather">
          <h2 class="home-h" id="gather">${both(HOME.gatherTitle)}</h2>
          <div class="gather">
            <div class="slab gather-card discord"><h3>Discord</h3><p>${both(HOME.discordText)}</p><a class="btn" href="${DISCORD}" rel="noopener">${both(HOME.joinDiscord)}</a></div>
            <div class="slab gather-card"><h3>${both(HOME.kofiTitle)}</h3><p>${both(HOME.kofiText)}</p><a class="btn btn-quiet" href="${KOFI}" rel="noopener">${both(HOME.supportKofi)}</a></div>
          </div>
        </section>
      </div>
    </main>`;
  return page({ up: '', here: 'home', title: 'D2 Survivors', description: 'D2 Survivors: a survivors-style action game for the desktop. The app, the wiki, the online leaderboard and the community.', script, css, main });
}

const BOARDS = {
  sub: {
    en: 'Every proven online clear, Softcore and Hardcore: each class’s best players, and every tier.',
    ko: '검증된 모든 온라인 클리어, 소프트코어와 하드코어: 직업별 최고 플레이어와 모든 단계.',
  },
} satisfies Record<string, Both>;

export function leaderboardPage(script: string, css: string[], words = ''): string {
  const main = `<main class="page lb">
      <div class="page-head">
        <h1 class="page-title">${both(T.leaderboards)}</h1>
        <p class="page-sub">${both(BOARDS.sub)}</p>
      </div>
      <div id="boards" aria-live="polite">
        <noscript><p>The leaderboard needs JavaScript. 순위표를 보려면 JavaScript가 필요합니다.</p></noscript>
      </div>
      <dialog class="sheet" id="hero" aria-labelledby="hero-name" data-words="${esc(words ? `../${words}` : '')}"></dialog>
    </main>`;
  return page({ up: '../', here: 'leaderboards', title: 'Leaderboard · D2 Survivors', description: 'The D2 Survivors online leaderboard: the fastest proven clears of every Terror tier, Softcore and Hardcore.', script, css, main });
}

// ——— Patch notes, from the changelog the releases write (public/changelog.json, docs/release.md) ———

/** A release as public/changelog.json holds it. */
export interface Release {
  build: string;
  date: string;
  lines: { kind: 'new' | 'fix' | string; text: string }[];
}

const NOTES = {
  sub: { en: 'What each release of the desktop app changed, newest first.', ko: '데스크톱 앱의 각 릴리스에서 바뀐 점, 최신순.' },
  new: { en: 'New', ko: '새 기능' },
  fix: { en: 'Fixed', ko: '수정' },
  older: { en: 'Older releases', ko: '이전 릴리스' },
} satisfies Record<string, Both>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function releaseDate(iso: string): Both {
  const [y, m, d] = iso.split('-').map(Number);
  return { en: `${d} ${MONTHS[m - 1]} ${y}`, ko: `${y}년 ${m}월 ${d}일` };
}

/**
 * The patch notes page: every release with its new and fixed lines, each in English and in Korean where the game's
 * own translation has it (src/game/lang/ko.json, `ko`); the newest ten open, the rest folded under one heading.
 */
export function notesPage(releases: Release[], ko: Record<string, string>, script: string, css: string[]): string {
  const line = (text: string) => both({ en: quiet(text), ko: quiet(ko[text] ?? text) });
  const release = (r: Release) => {
    const group = (kind: string, label: Both) => {
      const own = r.lines.filter((l) => l.kind === kind);
      return own.length ? `<h3 class="note-k note-${kind}">${both(label)}</h3><ul class="note-lines">${own.map((l) => `<li>${line(l.text)}</li>`).join('')}</ul>` : '';
    };
    const other = r.lines.filter((l) => l.kind !== 'new' && l.kind !== 'fix');
    return `<article class="slab note" id="v${esc(r.build)}">
          <header class="note-head"><h2>${esc(r.build)}</h2><time datetime="${esc(r.date)}">${both(releaseDate(r.date))}</time></header>
          ${group('new', NOTES.new)}${group('fix', NOTES.fix)}${other.length ? `<ul class="note-lines">${other.map((l) => `<li>${line(l.text)}</li>`).join('')}</ul>` : ''}
        </article>`;
  };
  const [recent, older] = [releases.slice(0, 10), releases.slice(10)];
  const main = `<main class="page notes">
      <div class="page-head">
        <h1 class="page-title">${both(T.notes)}</h1>
        <p class="page-sub">${both(NOTES.sub)}</p>
      </div>
      <div class="note-list">
        ${recent.map(release).join('\n        ')}
        ${older.length ? `<details class="note-older"><summary>${both(NOTES.older)}</summary>${older.map(release).join('\n')}</details>` : ''}
      </div>
    </main>`;
  return page({ up: '../', here: 'notes', title: 'Patch notes · D2 Survivors', description: 'D2 Survivors patch notes: what each release of the desktop app changed.', script, css, main });
}

// ——— The wiki made plain ———

const ITEMS_ELSEWHERE: Both = {
  en: 'This list is drawn from your own game files, so it lives in the desktop app’s wiki (the book in the camp), not on the website.',
  ko: '이 목록은 플레이어의 게임 파일로 그리므로, 웹사이트가 아닌 데스크톱 앱의 위키(야영지의 책)에 있습니다.',
};

/** The site's pages a wiki page may link that this site has no more: the link goes, its text stays. */
const GONE = /<a\b[^>]*href="(?:\.\.\/)*(?:play|faq|legal|privacy)\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g;

/**
 * A wiki page (render.ts shell) as the plain site serves it: the site's own head, bar and footer for its markers, its
 * script and CSS the site's (no D2 icon, no item list from the player's files), the links to pages the site no longer
 * has made plain text, and every item list's box saying where the list lives instead. But one: Tools of the Trade's
 * Every line (HOR-8848, the owner's call of 1 Dec), whose box stays when the build gives `craftLines`, the file its
 * rows were written to beside the page (tools/site/craftLines.ts), and src/site/craftLines.ts draws it from that.
 */
export function plainWiki(html: string, path: string, script: string, css: string[], craftLines?: string): string {
  const up = '../'.repeat(path.split('/').filter(Boolean).length);
  let out = html
    .replace(/\s*<!--site:head-->/, `\n    ${head(up, script, css)}`)
    .replace(/\s*<!--site:seo-->/, () => {
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? 'D2 Survivors';
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
      // Already escaped in the page: unescaped here, openGraph escapes it again.
      const plain = (t: string) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return `\n    ${openGraph(plain(title), plain(description), path)}`;
    })
    .replace(/\s*<link rel="(?:icon|apple-touch-icon)"[^>]*>/g, '')
    .replace(/\s*<script type="module" src="\/src\/wiki\/wiki\.ts"><\/script>/, '')
    .replace('<!--site:bar-->', bar(up, 'wiki'))
    .replace('<!--site:footer-->', footer())
    .replace(GONE, '$1');
  // Tools of the Trade's lines, written by the build: the box keeps its pickers, names its file, and loses what the
  // desktop wiki says without the player's files (its setup link).
  if (craftLines)
    out = out.replace(/(<div class="wiki-items" data-items="craftLines")>([\s\S]*?)<div class="wiki-items-none" hidden>[\s\S]*?<\/div>/, `$1 data-src="${esc(craftLines)}">$2`);
  // The Uniques, Sets and Runewords lists and the jewels' affixes (and Tools of the Trade's lines without their file) are
  // drawn in the browser from the player's own files (items.ts, craftLines.ts, render.ts itemsBrowser): here, the empty
  // list and its controls give way to a line saying where it lives.
  out = out.replace(/<div class="wiki-items" data-items="[A-Za-z]+">[\s\S]*?<div class="wiki-items-list"><\/div>\s*<\/div>/g, `<p class="wiki-items-none quiet">${both(ITEMS_ELSEWHERE)}</p>`);
  return quiet(out);
}

// ——— The audit ———

/** File kinds the site may ship: pages, their CSS and scripts, the wiki's search index and sitemap, the two fonts. */
/** The share card for link previews, the site's one picture (tools/site/card.ts): ours, drawn at build time. */
export const SHARE_CARD = 'assets/og-card.png';

export const ALLOWED_FILES = /\.(?:html|css|js|json|xml|txt)$/;

/**
 * The only fonts the site ships: two under the SIL Open Font License, from src/game/ownFiles/fonts/, each as esbuild
 * names it (its hash after) and each with its licence beside it (fontLicences).
 */
export const FONTS = [
  { file: /^assets\/fonts\/metamorphous-latin-400-normal-[A-Z0-9]+\.woff2$/, licence: 'assets/fonts/OFL-Metamorphous.txt' },
  { file: /^assets\/fonts\/eb-garamond-latin-400-normal-[A-Z0-9]+\.woff2$/, licence: 'assets/fonts/OFL-EBGaramond.txt' },
];
/** A reference to one of them inside a page or CSS: the audit reads past it. */
const FONT_NAME = /\b(?:metamorphous|eb-garamond)-latin-400-normal(?:-[A-Z0-9]+)?\.woff2\b/g;

/**
 * What no file of the site may hold: an image, a font or a sound by its extension or as a data URL, an <img>, <video>,
 * <audio>, <picture> or <canvas>, a @font-face for any font but the two, the hosted game's d2/ or fonts-ko/ files, the
 * browser game (play/), a Diablo II font's name, or a skill sheet's URL. CSS noise (an SVG filter as a data URL) and
 * inline SVG drawn by our own code are allowed.
 */
const FORBIDDEN: [string, RegExp][] = [
  ['an image, font or sound file', /\.(?:png|jpe?g|gif|webp|avif|bmp|ico|dc6|dcc|woff2?|ttf|otf|eot|mp3|ogg|wav|flac|mp4|webm)\b(?!\s*-)/i],
  ['a picture as a data URL', /data:(?:image\/(?!svg)|font\/|audio\/|video\/|application\/(?:font|x-font))/i],
  ['an image element', /<(?:img|video|audio|picture|canvas|source)\b/i],
  ['the hosted game files', /["'(/]d2\/|fonts-ko\//],
  ['the browser game', /href="[^"]*\bplay\//],
  // In a font declaration or a font variable: prose may name a font (a patch note does), a page may never use one.
  ['a Diablo II font', /(?:font(?:-family)?|--[\w-]*font)\s*:[^;}]*(?:D2R (?:Kodia|Iris)|Exocet|Formal436)/i],
  ['a skill sheet', /--sheet\s*:/],
];

/**
 * The wiki's one data file besides its search index: Tools of the Trade's Every line (HOR-8848), on the site by the
 * owner's call of 1 Dec (tools/site/craftLines.ts). Any other JSON under wiki/ is refused: no other list's lines ship.
 */
export const CRAFT_LINES_FILE = /^wiki\/tools-of-the-trade\/lines-[0-9a-f]{8}\.json$/;

/** Why the two fonts can't ship as they are, or null: each needs its licence beside it. */
export function fontLicences(files: string[]): string | null {
  for (const font of FONTS) {
    if (files.some((f) => font.file.test(f)) && !files.includes(font.licence)) return `${font.licence}: a font ships without its licence`;
  }
  return null;
}

/** Why `text`, the content of `file`, may not ship, or null: the build refuses a file that names one. */
export function auditFile(file: string, text: string): string | null {
  // The one picture: the share card the build draws from our own SVG and fonts (tools/site/card.ts).
  if (file === SHARE_CARD) return null;
  if (file.endsWith('.woff2')) return FONTS.some((f) => f.file.test(file)) ? null : `${file}: a font that isn't one of the two OFL fonts`;
  if (!ALLOWED_FILES.test(file)) return `${file}: not a page, CSS, script or index`;
  if (file.startsWith('wiki/') && file.endsWith('.json') && file !== 'wiki/search.json' && !CRAFT_LINES_FILE.test(file)) return `${file}: data in the wiki that isn't its search index or Tools of the Trade's lines`;
  // A font's licence names its font files: it is the licence, read as such.
  if (FONTS.some((f) => f.licence === file)) return /SIL Open Font License/.test(text) ? null : `${file}: not the SIL Open Font License`;
  const read = text.replace(FONT_NAME, '').replaceAll(SHARE_CARD, '');
  for (const [what, pattern] of FORBIDDEN) {
    const found = pattern.exec(read);
    if (found) return `${file}: ${what} (${JSON.stringify(read.slice(Math.max(0, found.index - 40), found.index + 40))})`;
  }
  return null;
}
