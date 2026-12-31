// The front page (HOR-8691): the language, the big download button for the visitor's own system, the latest version
// from the desktop app's update feed (download/latest.yml, the file the app checks), and the deepest Terror tier cleared
// online with the deepest heroes, Softcore, live from the boards' tier list.
import type { TiersResponse } from '../leaderboard/api.ts';
import type { LbClass } from '../leaderboard/rules.ts';
import { CLASS_NAMES, get, runTime, tierShield, type Both } from './boards.ts';
import { startLang, type Lang } from './lang.ts';
import './site.css';

// A Mac's button names its chip: the browser can't tell an Intel Mac, whose app is the "macOS (Intel)" link (HOR-8713).
const OS_NAMES: Record<string, Both> = { windows: { en: 'Windows', ko: 'Windows' }, mac: { en: 'macOS (Apple silicon)', ko: 'macOS (Apple 실리콘)' }, linux: { en: 'Linux', ko: 'Linux' } };
const FOR: Both = { en: 'Download for', ko: '다운로드:' };
const BY: Both = { en: 'by', ko: '' };

/** The visitor's system, as well as a browser tells it; Windows when it can't. */
function visitorOs(): 'windows' | 'mac' | 'linux' {
  const ua = navigator.userAgent;
  if (/Mac OS X|Macintosh/.test(ua) && !/iPhone|iPad/.test(ua)) return 'mac';
  if (/Linux/.test(ua) && !/Android/.test(ua)) return 'linux';
  return 'windows';
}

const os = visitorOs();
const get_ = document.getElementById('get') as HTMLAnchorElement;
const mine = document.querySelector<HTMLAnchorElement>(`.hero-other a[data-os="${os}"]`);
if (mine) {
  get_.href = mine.getAttribute('href')!;
  // "Also for" names the others.
  mine.hidden = true;
}

/**
 * The deepest heroes, Softcore, from one answer (/tiers): each tier's best, deepest first, a hero once at their deepest.
 * The first is the deepest clear the plaque names, so the two never disagree. The tier list leaves out a run whose
 * replay hasn't agreed yet, as the boards do: only proven clears.
 */
let deepest: { tier: number; name: string | null; class: LbClass; time: number }[] = [];
const MODE: Both = { en: 'Softcore', ko: '소프트코어' };
const HEROES: Both = { en: 'The deepest heroes', ko: '가장 깊이 내려간 영웅' };

function drawLabel(lang: Lang) {
  document.getElementById('get-label')!.textContent = lang === 'ko' ? `${OS_NAMES[os].ko} 다운로드` : `${FOR.en} ${OS_NAMES[os].en}`;
}

function drawDescent(lang: Lang) {
  const top = deepest[0];
  if (!top) return;
  document.getElementById('deep-tier')!.textContent = String(top.tier);
  const by = document.getElementById('deep-by')!;
  const name = document.createElement('b');
  name.textContent = top.name ?? CLASS_NAMES[top.class][lang];
  const cls = document.createElement('span');
  cls.style.color = `var(--c-${top.class})`;
  cls.textContent = ` ${CLASS_NAMES[top.class][lang]}`;
  by.replaceChildren(lang === 'ko' ? '' : `${BY.en} `, name, cls, `, ${runTime(top.time)}, ${MODE[lang]}`);
  const cap = document.getElementById('deep-cap')!;
  cap.textContent = `${HEROES[lang]}, ${MODE[lang]}`;
  cap.hidden = false;
  document.getElementById('deep-list')!.replaceChildren(
    ...deepest.map((r, i) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = 'leaderboards/';
      a.style.setProperty('--cls', `var(--c-${r.class})`);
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
      t.className = 't';
      t.append(tierShield(r.tier, 'small'));
      a.append(rk, who, t);
      li.append(a);
      return li;
    }),
  );
}

const site = startLang((lang) => {
  drawLabel(lang);
  drawDescent(lang);
});

void fetch('download/latest.yml', { cache: 'no-cache' })
  .then((r) => (r.ok ? r.text() : ''))
  .then((feed) => {
    // the release build's version, 2026.1125.1, is the release 20261125.1.
    const version = /^version:\s*(\d{4})\.(\d{4})\.(\d+)\s*$/m.exec(feed);
    if (!version) return;
    document.getElementById('version-number')!.textContent = `${version[1]}${version[2]}.${version[3]}`;
    document.getElementById('version')!.hidden = false;
  })
  .catch(() => undefined);

void (async () => {
  const tiers = await get<TiersResponse>('/tiers');
  if (!tiers?.highest) return;
  const seen = new Set<string>();
  for (const t of [...tiers.tiers].sort((x, y) => y.tier - x.tier)) {
    const who = t.best.name ?? `${t.best.class}:${t.tier}`;
    if (seen.has(who)) continue;
    seen.add(who);
    deepest.push({ tier: t.tier, ...t.best });
    if (deepest.length === 5) break;
  }
  drawDescent(site.lang());
})();
