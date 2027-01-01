// The landing at the site's root (index.html): what D2 Survivors is, how a run goes, the eight classes and the
// deepest proven clears from the online boards, in English or Korean. Static and small: no trackers, no framework.
import '../game/previewStorage.ts';
import type { TiersResponse } from '../leaderboard/api.ts';
import type { LbClass } from '../leaderboard/rules.ts';
import { markOrigin } from '../provenance.ts';
import { ANDROID_APK, desktopOs, DOWNLOADS, isAndroid } from './downloads.ts';
import { startSite, type Lang } from './site.ts';
import './site.css';

export const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    lead: "Diablo II's world as a survivors-like. Free, on your own copy of the game.",
    play: 'Play in the browser',
    app: 'Get desktop app',
    appAndroid: 'Get Android app',
    osWindows: 'Windows',
    osMac: 'Mac',
    osLinux: 'Linux',
    osAndroid: 'Android',
    alsoFor: 'Also for',
    allReleases: 'All releases',
    ownNote: 'You need your own copy of Diablo II or Diablo II: Resurrected. Your files stay on your device.',
    howTitle: 'How a run goes',
    howLead: 'Pick a hero, step into the act, and let your skills cast on their own while the horde closes in.',
    act1: 'Act I',
    act2: 'Act II',
    act3: 'Act III',
    act4: 'Act IV',
    act5: 'Act V',
    boss1: 'Andariel',
    boss2: 'Duriel',
    boss3: 'Mephisto',
    boss4: 'Diablo',
    boss5: 'Baal',
    bossKey: 'Each act ends with its boss.',
    classesTitle: 'Eight classes',
    classesLead: 'Seven from the original and the Warlock from Resurrected. Every class has its own skill trees, gear and play style.',
    classAmazon: 'Amazon',
    classAssassin: 'Assassin',
    classBarbarian: 'Barbarian',
    classDruid: 'Druid',
    classNecromancer: 'Necromancer',
    classPaladin: 'Paladin',
    classSorceress: 'Sorceress',
    classWarlock: 'Warlock',
    tagAmazon: 'Spears, bows and javelins, striking from afar.',
    tagAssassin: 'Martial arts, traps and the shadows.',
    tagBarbarian: 'Two hands, a whirlwind and a war cry.',
    tagDruid: 'Shapeshifting, storms and the wild.',
    tagNecromancer: 'Bones, curses and the risen dead.',
    tagPaladin: 'Auras, shields and holy might.',
    tagSorceress: 'Fire, ice and lightning from afar.',
    tagWarlock: "Grimoires and bound demons, from Resurrected's files.",
    deepestTitle: 'The deepest clears',
    deepestLead: 'Live from the online boards: the deepest Terror tier proven in Softcore, and the heroes who reached it.',
    deepestPlaceholder: 'The online boards are loading.',
    deepestLabel: 'Deepest Softcore tier',
    deepestHeroesLabel: 'The deepest heroes',
    deepestBy: 'Softcore',
    needTitle: 'What you need',
    needLink: 'Getting started',
    discordTitle: 'Join the Discord',
    discordText: "Bug reports, ideas, and every build's changes as they land.",
    discordJoin: 'Join the server',
    redditTitle: 'r/diablo2survivors',
    redditText: 'Talk builds, share runs and ask questions with other players on Reddit.',
    redditJoin: 'Join on Reddit',
  },
  ko: {
    lead: '서바이버라이크로 만나는 디아블로 II의 세계. 내 게임으로 무료로.',
    play: '브라우저에서 플레이',
    app: '데스크톱 앱 받기',
    appAndroid: 'Android 앱 받기',
    osWindows: 'Windows',
    osMac: 'Mac',
    osLinux: 'Linux',
    osAndroid: 'Android',
    alsoFor: '다른 OS',
    allReleases: '모든 릴리스',
    ownNote: '직접 가진 디아블로 II 또는 디아블로 II: 레저렉션이 필요합니다. 파일은 기기에 남습니다.',
    howTitle: '한 판의 흐름',
    howLead: '영웅을 고르고 막으로 들어가면, 몰려오는 무리 속에서 기술이 저절로 시전됩니다.',
    act1: '1막',
    act2: '2막',
    act3: '3막',
    act4: '4막',
    act5: '5막',
    boss1: '안다리엘',
    boss2: '두리엘',
    boss3: '메피스토',
    boss4: '디아블로',
    boss5: '바알',
    bossKey: '막의 끝에는 우두머리가 기다립니다.',
    classesTitle: '여덟 직업',
    classesLead: '원작의 일곱 직업과 레저렉션의 악마술사. 직업마다 기술 트리와 장비, 플레이 방식이 다릅니다.',
    classAmazon: '아마존',
    classAssassin: '어쌔신',
    classBarbarian: '바바리안',
    classDruid: '드루이드',
    classNecromancer: '네크로맨서',
    classPaladin: '팔라딘',
    classSorceress: '소서리스',
    classWarlock: '악마술사',
    tagAmazon: '창과 활, 투창으로 멀리서 공격합니다.',
    tagAssassin: '무술과 덫, 그림자를 다룹니다.',
    tagBarbarian: '양손 무기와 소용돌이, 함성.',
    tagDruid: '변신과 폭풍, 야생의 힘.',
    tagNecromancer: '뼈와 저주, 되살아난 망자.',
    tagPaladin: '오라와 방패, 신성한 힘.',
    tagSorceress: '불과 얼음, 번개를 멀리서 쏩니다.',
    tagWarlock: '레저렉션 파일의 마법서와 소환한 악마.',
    deepestTitle: '가장 깊은 클리어',
    deepestLead: '온라인 순위표의 실시간 기록: 소프트코어에서 검증된 가장 깊은 공포 영역 단계와 그곳에 도달한 영웅들.',
    deepestPlaceholder: '온라인 순위표를 불러오는 중입니다.',
    deepestLabel: '소프트코어 최고 단계',
    deepestHeroesLabel: '가장 깊이 내려간 영웅',
    deepestBy: '소프트코어',
    needTitle: '필요한 것',
    needLink: '시작하기',
    discordTitle: '디스코드에 참여하세요',
    discordText: '버그 제보, 아이디어, 그리고 빌드마다 바뀌는 내용을 바로.',
    discordJoin: '서버 참여',
    redditTitle: 'r/diablo2survivors',
    redditText: 'Reddit에서 다른 플레이어들과 빌드와 기록, 질문을 나눠 보세요.',
    redditJoin: 'Reddit에서 참여하기',
  },
};

const CLASS_NAMES: Record<LbClass, { en: string; ko: string }> = {
  amazon: { en: 'Amazon', ko: '아마존' },
  assassin: { en: 'Assassin', ko: '어쌔신' },
  barbarian: { en: 'Barbarian', ko: '바바리안' },
  druid: { en: 'Druid', ko: '드루이드' },
  necromancer: { en: 'Necromancer', ko: '네크로맨서' },
  paladin: { en: 'Paladin', ko: '팔라딘' },
  sorceress: { en: 'Sorceress', ko: '소서리스' },
  warlock: { en: 'Warlock', ko: '악마술사' },
};

function runTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export interface DeepestHero {
  tier: number;
  name: string | null;
  class: LbClass;
  time: number;
}

/** Hides the deepest section unless the boards answered with at least one clear. */
export function applyDeepestState(
  parts: { section: { hidden: boolean | string } | null; band: { hidden: boolean | string } | null },
  result: { ok: boolean; heroes: DeepestHero[] },
): boolean {
  const show = result.ok && result.heroes.length > 0;
  if (!show) {
    if (parts.section) parts.section.hidden = true;
    if (parts.band) parts.band.hidden = true;
  }
  return show;
}

/** The deepest proven Softcore heroes from /tiers: deepest tier first, one row per hero, up to five. */
export function shapeDeepest(tiers: TiersResponse | null | undefined): DeepestHero[] {
  if (!tiers?.highest) return [];
  const seen = new Set<string>();
  const out: DeepestHero[] = [];
  for (const t of [...tiers.tiers].sort((x, y) => y.tier - x.tier)) {
    const who = t.best.name ?? `${t.best.class}:${t.tier}`;
    if (seen.has(who)) continue;
    seen.add(who);
    out.push({ tier: t.tier, ...t.best });
    if (out.length === 5) break;
  }
  return out;
}

export interface DownloadChoice {
  app: HTMLAnchorElement | null;
  appOs: HTMLElement | null;
  alsoFor: Iterable<HTMLAnchorElement>;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

/** Points the main download button at this machine's app and hides its duplicate link in Also for. */
export function wireDownloadChoice({ app, appOs, alsoFor, userAgent, platform, maxTouchPoints }: DownloadChoice): void {
  const android = isAndroid(userAgent);
  const os = desktopOs(platform, userAgent, maxTouchPoints);
  if (app) {
    if (android) {
      app.href = './' + ANDROID_APK;
      const label = app.querySelector<HTMLElement>('[data-t="app"]');
      if (label) label.dataset.t = 'appAndroid';
    } else {
      app.href = DOWNLOADS[os];
    }
  }
  const osKey = android ? 'osAndroid' : os === 'mac' ? 'osMac' : os === 'linux' ? 'osLinux' : 'osWindows';
  if (appOs) appOs.dataset.t = osKey;
  for (const link of alsoFor) {
    if (android ? link.dataset.os === 'android' : link.dataset.os === os) link.hidden = true;
  }
}

function init(): void {
  wireDownloadChoice({
    app: document.getElementById('app') as HTMLAnchorElement | null,
    appOs: document.getElementById('app-os'),
    alsoFor: document.querySelectorAll<HTMLAnchorElement>('.also-for a[data-os]'),
    userAgent: navigator.userAgent,
    platform: (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '',
    maxTouchPoints: navigator.maxTouchPoints,
  });
  let lang: Lang = 'en';

  let deepest: DeepestHero[] = [];
  const section = document.getElementById('deepest');
  const band = document.getElementById('deepest-band');
  const grid = document.getElementById('deepest-grid');
  const placeholder = document.getElementById('deepest-placeholder');
  const list = document.getElementById('deepest-list');

  const drawDeepest = () => {
    if (!deepest.length || !grid || !list) return;
    const top = deepest[0];
    const tier = document.getElementById('deep-tier');
    const by = document.getElementById('deep-by');
    if (tier) tier.textContent = String(top.tier);
    if (by) {
      const name = document.createElement('b');
      name.textContent = top.name ?? CLASS_NAMES[top.class][lang];
      const cls = document.createElement('span');
      cls.style.color = `var(--c-${top.class})`;
      cls.textContent = ` ${CLASS_NAMES[top.class][lang]}`;
      by.replaceChildren(name, cls, `, ${runTime(top.time)}, ${TEXT[lang].deepestBy}`);
    }
    list.replaceChildren(
      ...deepest.map((r, i) => {
        const li = document.createElement('li');
        const rk = document.createElement('span');
        rk.className = 'rk';
        rk.textContent = String(i + 1);
        const who = document.createElement('span');
        who.className = 'who';
        const b = document.createElement('b');
        b.textContent = r.name ?? CLASS_NAMES[r.class][lang];
        const small = document.createElement('small');
        small.textContent = CLASS_NAMES[r.class][lang];
        who.append(b, small);
        const t = document.createElement('span');
        t.className = 'tier';
        t.style.color = `var(--c-${r.class})`;
        t.textContent = String(r.tier);
        li.append(rk, who, t);
        return li;
      }),
    );
    grid.hidden = false;
    if (placeholder) placeholder.hidden = true;
  };

  markOrigin();
  startSite({
    text: TEXT,
    onApply: (next) => {
      lang = next;
      drawDeepest();
    },
  });

  void (async () => {
    try {
      const base = (globalThis as { __d2ApiBase?: string }).__d2ApiBase || location.origin;
      const response = await fetch(`${base}/tiers`, { cache: 'no-store' });
      if (!response.ok) throw new Error('tiers');
      deepest = shapeDeepest((await response.json()) as TiersResponse);
      if (!applyDeepestState({ section, band }, { ok: true, heroes: deepest })) return;
      drawDeepest();
    } catch {
      applyDeepestState({ section, band }, { ok: false, heroes: [] });
    }
  })();
}

if (typeof document !== 'undefined') init();

