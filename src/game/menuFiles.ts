// What D2's front end and Charsi's store panel need from the game files, and why they're not drawn when they aren't
// (HOR-2524). Without them the plain class select (classSelect.ts) and Charsi's plain card (hud.ts showTown) stand in,
// a cut-down game that looks finished: their players never said, and no report could tell those screens from D2's.
// So a manifest is fetched twice before it's given up, and what's missing is noted and said in REPORT's facts.
import { describe, noteError } from './diagnostics.ts';
import type { UiArt } from './ui.ts';

/** The fonts D2's front end draws with (Frontend.load): without one of them the plain class select stands in. */
export const MENU_FONTS = ['font16', 'font30', 'fontexocet10'] as const;

/** Charsi's store buttons up to the cancel (d2screens.ts CANCEL): fewer, and her plain card stands in. */
export const STORE_BUTTONS = 12;

/** How long the second try of a manifest waits after the first (ms). */
const RETRY_AFTER = 500;

/**
 * A manifest under d2/ (`url`, `name` for the note), tried twice, `wait` ms apart: null when neither loads it, with
 * why (an HTTP status, a network error, JSON that doesn't parse) noted.
 */
export async function loadManifest<T>(url: string, name: string, wait = RETRY_AFTER): Promise<T | null> {
  let why = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const response = await fetch(url);
      if (response.ok) return (await response.json()) as T;
      why = `HTTP ${response.status}`;
    } catch (error) {
      why = describe(error);
    }
  }
  noteError(`game files: ${name}`, why);
  return null;
}

/** Why D2's front end can't draw on `ui` (no ui.json, or which of its fonts are missing); null when it can. */
export function menusMissing(ui: UiArt | null): string | null {
  if (!ui) return 'no ui.json';
  const fonts = MENU_FONTS.filter((name) => !ui.fonts[name]);
  return fonts.length ? `no ${fonts.join(', ')}` : null;
}

/** Why Charsi's store panel can't draw on `ui` (d2screens.ts hasStoreArt); null when it can. */
export function storeMissing(ui: UiArt | null): string | null {
  if (!ui) return 'no ui.json';
  const buttons = ui.manifest.storeButtons?.length ?? 0;
  const lacks = [
    ...(ui.manifest.storePanel ? [] : ['no store panel']),
    ...(buttons < STORE_BUTTONS ? [`${buttons} store buttons`] : []),
    ...(ui.fonts.font16 ? [] : ['no font16']),
  ];
  return lacks.length ? lacks.join(', ') : null;
}

/** The fonts drawn by a stand-in and why (ui.ts standInFonts), for REPORT: "font16, font30 in Cinzel (font16: no font16.dc6 ...)"; null when none. */
export function standInsSaid(ui: UiArt | null): string | null {
  const standIns = ui?.standIns;
  if (!standIns) return null;
  const why = Object.entries(standIns.fonts);
  return `${why.map(([name]) => name).join(', ')} drawn in ${standIns.family} (${why.map(([name, reason]) => `${name}: ${reason}`).join('; ')})`;
}

/** Where this page's game files come from, for REPORT: the desktop app's extraction, the player's own in the browser, or the site's. */
export function filesSource({ desktop, own }: { desktop: boolean; own: boolean }) {
  return desktop ? 'desktop app' : own ? 'own files (browser)' : 'hosted';
}
