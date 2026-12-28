// The player's own font (HOR-9234): the desktop app's File > Font > Load a font file… (desktop/playerFont.ts) keeps a
// font file, and the game draws in it wherever it draws D2's font. D2's bitmap fonts are each drawn in it by
// fontStandIn.ts, at D2's own sizes, as a missing font is (HOR-2524); the HTML text's 'D2 Exocet' (webFont.ts) is the
// file itself; Hangul and Hanzi take its glyphs where it has them, else their script's font (ui.ts foreignCss).
// Display only: a page that's never drawn (a replay's, drawless.ts) never loads it, and nothing that plays reads it.
import { noteError } from './diagnostics.ts';
import { isDrawless } from './drawless.ts';

/** The family the player's font is loaded as, for the canvas text. */
export const PLAYER_FONT = 'D2S Player Font';

/** The desktop app's bridge as this file needs it (desktop/preload.ts d2app.font): missing on the website and in an older app. */
export interface FontBridge {
  font?(): Promise<{ name: string; bytes: Uint8Array } | null>;
  fontFailed?(): void;
}

/** The player's font, once loaded: its name (the menu's) and the bytes the HTML text's face is made from. */
let loaded: { name: string; bytes: Uint8Array<ArrayBuffer> } | null = null;

const desktopBridge = () => (globalThis as { d2app?: FontBridge }).d2app ?? null;

/** The family the canvas text draws D2's fonts in, when the player chose their own; null for D2's. */
export function playerFontFamily() {
  return loaded ? PLAYER_FONT : null;
}

/** The player's font's name as the menu shows it, for diagnostics; null for D2's. */
export function playerFontName() {
  return loaded?.name ?? null;
}

/**
 * Loads the font the player chose in the desktop app, once, before D2's fonts are built: its name, or null where there's
 * none (the website, D2's font chosen, a page that's never drawn) or it won't load (noted, and D2's font drawn instead).
 */
export async function loadPlayerFont(bridge: FontBridge | null = desktopBridge()): Promise<string | null> {
  if (loaded) return loaded.name;
  if (!bridge?.font || isDrawless() || typeof document === 'undefined' || typeof FontFace === 'undefined') return null;
  let font: Awaited<ReturnType<NonNullable<FontBridge['font']>>>;
  try {
    font = await bridge.font();
  } catch (error) {
    noteError('player font', error);
    return null;
  }
  if (!font || !(font.bytes instanceof Uint8Array) || !font.bytes.length) return null;
  try {
    // A copy of its own: what came over the bridge may sit in a shared buffer, which FontFace won't read.
    const bytes = new Uint8Array(font.bytes);
    document.fonts.add(await new FontFace(PLAYER_FONT, bytes).load());
    loaded = { name: String(font.name), bytes };
    return loaded.name;
  } catch (error) {
    // Chromium's font checks refuse some files the app took (AppleGothic.ttf): the app tells the player, D2's is drawn.
    noteError('player font', error);
    bridge.fontFailed?.();
    return null;
  }
}

/**
 * The player's font as the HTML text's 'D2 Exocet' (style.css's --title-font puts it first), in place of D2's traced
 * one: whether it took. The script fonts after it in the list draw what it has no glyph for.
 */
export async function wearPlayerFont(family: string): Promise<boolean> {
  if (!loaded || typeof FontFace === 'undefined') return false;
  try {
    document.fonts.add(await new FontFace(family, loaded.bytes).load());
    return true;
  } catch (error) {
    noteError('player font', error);
    return false;
  }
}

/** For tests: forgets the loaded font. */
export function resetPlayerFont() {
  loaded = null;
}
