// The landing at the site's root (HOR-730, index.html): what D2 Survivors is and the ways in, in English or Korean.
// The game is at play/. index.html's first script sends a returning player (a save, or game files picked) and an old
// deep link on to it before anything is drawn; this draws the rest: the page's lines (the bar and the footer are
// site.ts's), the desktop app for this machine, the Discord links, the newest build's lines from changelog.json, the
// screenshots' lightbox and the hero's fire (fire.ts). Static and small: no trackers, no framework. The screenshots
// are real runs (tools/landing-shots.ts, public/landing/).

import '../game/previewStorage.ts';
import { dateLine, type ChangelogEntry, type NoteLine } from '../game/frontend/whatsNew.ts';
import { BETA, desktopOs, DOWNLOADS, OS_NAMES, otherOses } from './downloads.ts';
import { startFire } from './fire.ts';
import { markOrigin } from '../provenance.ts';
import { startSite, type Lang } from './site.ts';
import { DISCORD_INVITE } from './siteText.ts';
import './site.css';
import './landing.css';

/** The Ko-fi band: on, the user's call (HOR-730). Tips buy nothing in the game. */
const SHOW_DONATE = true;
/** How many of the newest build's lines the panel shows. */
const NEWS_LINES = 4;

/** The page's text by its data-t, in each language. Korean in D2R's words (악몽, 지옥, 기술), as ko.json has them. */
const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    tagline: "Diablo II's world as a survivors-like. Free, on your own copy of the game.",
    play: 'Play in the browser',
    playSub: 'From your own D2 or D2R files',
    app: 'Get desktop app',
    need: 'You need your own copy of Diablo II or Diablo II: Resurrected.',
    getD2: 'Get Diablo II',
    hook1: "Diablo II's classes, skills and loot",
    hook1Text: "All seven heroes and their skill trees, Kashya's mercenaries, and D2's own items, from the first drop to uniques and set items.",
    hook2: 'A survivors-style horde',
    hook2Text: 'Your skills cast on their own. Walk, pick a card each level, and outlast the five acts, then Nightmare, Hell and the Terror tiers.',
    hook3: 'Terror tiers, Hardcore and the ladder',
    hook3Text: "After Hell's Baal come the Terror tiers: one act each against the clock, each harder than the last. Hardcore gives a hero one life. The ladder ranks the fastest runs.",
    gallery: 'From the runs',
    news: 'The latest build',
    noNews: "The news didn't load. It's on the game's main menu too.",
    ownTitle: 'Your own files',
    soon: 'D2 Survivors runs on your own Diablo II or Diablo II: Resurrected. The browser or the desktop app reads your install once and keeps what it needs.',
    ownLink: 'Set up your files',
    faqTitle: 'Questions',
    faqMore: 'More questions',
    discordTitle: 'Join the Discord',
    discordText: "Bug reports, ideas, and every build's changes as they land.",
    discordJoin: 'Join the server',
    donateTitle: 'Keep the fires lit',
    donateText: 'D2 Survivors is made by one person. If it gave you a good run, a coffee helps.',
    donate: 'Support on Ko-fi',
    windows: 'for Windows',
    mac: 'for Mac (Apple silicon)',
    linux: 'for Linux and Steam Deck (beta)',
    beta: 'beta',
    chaos: "A Sorceress's fires in the Chaos Sanctuary, on Nightmare",
    boss: 'Diablo comes, on Nightmare',
    loot: "Uniques and rares on Kurast Bazaar's floor",
    items: "The character screen, Griswold's Edge's box up",
    levelup: 'A level-up: three cards and the skill tree',
    horde: 'A Barbarian whirlwinds through Act V',
    terror: 'An Amazon in Terror tier 42, wave 4 of 9, against the clock',
  },
  ko: {
    tagline: '서바이버라이크로 만나는 디아블로 II의 세계. 내 게임으로 무료로.',
    play: '브라우저에서 플레이',
    playSub: '직접 가진 디아블로 II 또는 레저렉션 파일로',
    app: '데스크톱 앱 받기',
    need: '직접 가진 디아블로 II 또는 디아블로 II: 레저렉션이 필요합니다.',
    getD2: '디아블로 II 구매하기',
    hook1: '디아블로 II의 직업, 기술, 아이템',
    hook1Text: '일곱 영웅과 기술 트리, 카샤의 용병, 디아블로 II의 아이템 그대로. 첫 드롭부터 고유 아이템과 세트 아이템까지.',
    hook2: '서바이버 스타일의 무리',
    hook2Text: '기술은 저절로 시전됩니다. 걸으며 레벨마다 카드를 고르고, 다섯 막을 버틴 뒤 악몽, 지옥, 공포 영역 단계로.',
    hook3: '공포 영역 단계, 하드코어, 래더',
    hook3Text: '지옥의 바알 다음에는 공포 영역 단계가 이어집니다. 단계마다 제한 시간 안에 막 하나를 깨야 하며, 갈수록 어려워집니다. 하드코어에서는 영웅의 목숨이 하나입니다. 래더는 가장 빠른 기록의 순위를 매깁니다.',
    gallery: '플레이 장면',
    news: '최신 빌드',
    noNews: '새 소식을 불러오지 못했습니다. 게임의 메인 메뉴에서도 볼 수 있습니다.',
    ownTitle: '내 게임 파일',
    soon: 'D2 Survivors는 직접 가진 디아블로 II 또는 디아블로 II: 레저렉션으로 실행됩니다. 브라우저나 데스크톱 앱이 설치 폴더를 한 번 읽어 필요한 것만 보관합니다.',
    ownLink: '내 파일 설정하기',
    faqTitle: '자주 묻는 질문',
    faqMore: '질문 더 보기',
    discordTitle: '디스코드에 참여하세요',
    discordText: '버그 제보, 아이디어, 그리고 빌드마다 바뀌는 내용을 바로.',
    discordJoin: '서버 참여',
    donateTitle: '불씨를 지켜 주세요',
    donateText: 'D2 Survivors는 한 사람이 만듭니다. 즐거우셨다면 커피 한 잔이 힘이 됩니다.',
    donate: 'Ko-fi로 후원하기',
    windows: 'Windows용',
    mac: 'Mac용 (Apple 실리콘)',
    linux: 'Linux·스팀 덱용 (베타)',
    beta: '베타',
    chaos: '악몽 난이도, 혼돈의 성역에서 원소술사의 불길',
    boss: '악몽 난이도, 디아블로의 등장',
    loot: '쿠라스트 시장 바닥의 고유 아이템과 희귀 아이템',
    items: '캐릭터 화면, 그리스월드의 칼날 정보',
    levelup: '레벨 업: 카드 세 장과 기술 트리',
    horde: '5막에서 소용돌이로 무리를 가르는 야만용사',
    terror: '공포 영역 42단계 웨이브 4/9, 제한 시간에 쫓기는 아마존',
  },
};

let changelog: ChangelogEntry | null | undefined;
let korean: Promise<Record<string, string>> | null = null;

/** This machine's desktop app (downloads.ts): the .dmg on a Mac, the AppImage on Linux and a Steam Deck, else the .exe. */
const os = desktopOs(
  (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '',
  navigator.userAgent,
  navigator.maxTouchPoints,
);

/** The changelog's lines in Korean: the game's own table (ko.json), the same chunk the game loads. */
function koreanTable() {
  korean ??= import('../game/lang/ko.json').then(
    (m) => m.default as Record<string, string>,
    () => ({}),
  );
  return korean;
}

/** What the page shows in the language besides its data-t lines: the pictures' words, this machine's app, the NEWS. */
function drawLanguage(lang: Lang) {
  const text = TEXT[lang];
  for (const image of document.querySelectorAll<HTMLImageElement>('img[data-alt]')) image.alt = text[image.dataset.alt!] ?? '';
  for (const button of document.querySelectorAll<HTMLButtonElement>('button.shot')) button.setAttribute('aria-label', text[button.dataset.alt!] ?? '');
  document.getElementById('app-os')!.textContent = text[os];
  document.querySelectorAll<HTMLAnchorElement>('.cta-other').forEach((link, i) => {
    link.textContent = BETA.includes(others[i]) ? `${OS_NAMES[others[i]]} (${text.beta})` : OS_NAMES[others[i]];
  });
  if (newsShown) void drawNews();
}

/** NEWS draws once its tablet comes near the screen: in Korean that loads the game's table, kept off the first screen. */
function watchNews() {
  const box = document.getElementById('news')!;
  const show = () => {
    newsShown = true;
    void drawNews();
  };
  if (typeof IntersectionObserver === 'undefined') return show();
  const watch = new IntersectionObserver(
    (seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      watch.disconnect();
      show();
    },
    { rootMargin: '600px 0px' },
  );
  watch.observe(box);
}

/** "18 October · Build 20261018.3", or in Korean "10월 18일 · 빌드 20261018.3". */
function dateOf(build: string) {
  if (site.lang() === 'en') return dateLine(build);
  const [, month, day] = /^\d{4}(\d\d)(\d\d)\./.exec(build)!;
  return `${Number(month)}월 ${Number(day)}일 · 빌드 ${build}`;
}

/** The newest numbered build in changelog.json, or null. */
async function readChangelog(): Promise<ChangelogEntry | null> {
  try {
    const response = await fetch('./changelog.json', { cache: 'no-cache' });
    if (!response.ok) return null;
    const entries = (await response.json()) as unknown;
    if (!Array.isArray(entries)) return null;
    return entries.find((e): e is ChangelogEntry => typeof e?.build === 'string' && /^\d{8}\.\d+$/.test(e.build) && Array.isArray(e.lines)) ?? null;
  } catch {
    return null;
  }
}

async function drawNews() {
  const box = document.getElementById('news')!;
  const drawing = site.lang();
  if (changelog === undefined) changelog = await readChangelog();
  const table = drawing === 'ko' ? await koreanTable() : null;
  // A toggle while the table loaded draws its own.
  if (drawing !== site.lang()) return;
  box.replaceChildren();
  if (!changelog) {
    const quiet = document.createElement('p');
    quiet.className = 'quiet';
    quiet.textContent = site.t('noNews');
    box.append(quiet);
    return;
  }
  const date = document.createElement('h3');
  date.textContent = dateOf(changelog.build);
  const list = document.createElement('ul');
  for (const line of (changelog.lines as NoteLine[]).filter((l) => typeof l?.text === 'string').slice(0, NEWS_LINES)) {
    const item = document.createElement('li');
    if (line.kind === 'new') item.className = 'new';
    item.textContent = table?.[line.text] ?? line.text;
    list.append(item);
  }
  box.append(date, list);
}

/** The screenshots' lightbox: each shot's full picture, the arrows (and the keys) through them, Esc or a click out. */
function lightbox() {
  const dialog = document.querySelector<HTMLDialogElement>('.lightbox')!;
  const image = dialog.querySelector('img')!;
  const shots = [...document.querySelectorAll<HTMLButtonElement>('button.shot')];
  let at = 0;
  const show = (i: number) => {
    at = (i + shots.length) % shots.length;
    image.src = shots[at].dataset.full!;
    image.alt = site.t(shots[at].dataset.alt!);
  };
  shots.forEach((shot, i) =>
    shot.addEventListener('click', () => {
      show(i);
      dialog.showModal();
    }),
  );
  dialog.querySelector('.lb-prev')!.addEventListener('click', () => show(at - 1));
  dialog.querySelector('.lb-next')!.addEventListener('click', () => show(at + 1));
  dialog.querySelector('.lb-close')!.addEventListener('click', () => dialog.close());
  // A click on the dark around the picture closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(at - 1);
    if (event.key === 'ArrowRight') show(at + 1);
  });
}

for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-discord]')) link.href = DISCORD_INVITE;
const app = document.querySelector<HTMLAnchorElement>('#app')!;
app.href = DOWNLOADS[os];
// The other two systems' installers, small, beside it, named in the page's language (drawLanguage).
const others = otherOses(os);
document.querySelectorAll<HTMLAnchorElement>('.cta-other').forEach((link, i) => (link.href = DOWNLOADS[others[i]]));
if (SHOW_DONATE) document.querySelector<HTMLElement>('.donate')!.hidden = false;
let newsShown = false;
markOrigin(); // the original's record (HOR-9404, src/provenance.ts)
const site = startSite({ text: TEXT, onApply: drawLanguage });
lightbox();
startFire(document.querySelector<HTMLCanvasElement>('.hero .fire')!);
watchNews();
