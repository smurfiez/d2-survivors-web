// Live's online boards for the website (HOR-8691): where they are, a public read, and the little the front page and the
// leaderboard both draw with: the classes' names, a run's time, a tier's shield. Nothing is signed in.
import type { LbClass } from '../leaderboard/rules.ts';

export type Both = { en: string; ko: string };

/**
 * Live's boards (online/src/boards.ts). The server answers the website's own origin alone (CORS), so anywhere else, a
 * local preview (tools/site/serve.ts), the page asks its own origin, which passes the call on.
 */
export const API = globalThis.location?.hostname === 'd2survivors.example' ? 'https://api.d2survivors.example/v1/lb' : `${globalThis.location?.origin ?? ''}/v1/lb`;
/** Hardcore's boards' prefix, as record.ts HC_PREFIX (kept here: record.ts brings the whole record's reader). */
export const HC_PREFIX = 'hc-';

/** A public read of the boards, or null when the server doesn't answer 200. */
export async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${API}${path}`, { credentials: 'omit' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export const CLASS_NAMES: Record<LbClass, Both> = {
  amazon: { en: 'Amazon', ko: '아마존' },
  assassin: { en: 'Assassin', ko: '어쌔신' },
  barbarian: { en: 'Barbarian', ko: '바바리안' },
  druid: { en: 'Druid', ko: '드루이드' },
  necromancer: { en: 'Necromancer', ko: '네크로맨서' },
  paladin: { en: 'Paladin', ko: '팔라딘' },
  sorceress: { en: 'Sorceress', ko: '소서리스' },
  warlock: { en: 'Warlock', ko: '워록' },
};

/** Seconds as m:ss.s, as the game shows a run's time. */
export function runTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** A tier's shield (site.css .tier), burning redder the deeper it is. A big one holds its number; a small one is too small
 *  to read four digits in, so it is a bare mark with the number written beside it (`.tier-tag`, the owner, 5 Dec:
 *  readable, and never the number twice). `bare`: the caller writes the number itself. */
export function tierShield(tier: number, size: '' | 'big' | 'small' = '', bare = false): HTMLElement {
  const el = document.createElement('span');
  const mark = bare || size === 'small';
  el.className = `tier${size ? ` ${size}` : ''}${tier >= 1000 ? ' long' : ''}${mark ? ' bare' : ''}`;
  el.textContent = mark ? '' : String(tier);
  el.style.setProperty('--heat', String(Math.min(1, Math.log10(Math.max(1, tier)) / 3.3)));
  el.setAttribute('aria-hidden', 'true');
  if (bare || !mark) return el;
  const tag = document.createElement('span');
  tag.className = 'tier-tag';
  const n = document.createElement('b');
  n.textContent = String(tier);
  tag.append(el, n);
  return tag;
}
