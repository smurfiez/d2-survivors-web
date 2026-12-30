// Options' pages and their lines (HOR-719, HOR-1221), in D2's own options' order: SOUND OPTIONS and VIDEO OPTIONS, then
// the game's own on GAME OPTIONS, then KEYBOARD (HOR-5672) and CONTROLLER, each a page one level down, so the first page
// has six lines and none but VIDEO OPTIONS has more than six on the website (AUTO UPDATE is the desktop app's and GAME
// FILES the website's: never both); VIDEO OPTIONS has eight since its SUMMONS and MERCENARY sliders (HOR-8666), nine in
// the desktop app with FULL SCREEN (HOR-4486), and the desktop app's GAME OPTIONS has HELP CHECK RUNS (HOR-8447), as it
// never runs on a phone. screens.ts
// optionsScreen draws them; this is only what each page holds, where.
import { keyNote, keyOf } from '../keys.ts';
import { LOOT_FILTER_HINT } from '../lootFilter.ts';

/** Options' first page, or one of its pages one level down. */
export type OptionsPage = 'main' | 'sound' | 'video' | 'game';
export type Slider = 'sfx' | 'music' | 'effects' | 'summons' | 'merc';
export type Toggle = 'mute' | 'otherMusic' | 'updates' | 'stats' | 'pull' | 'chests' | 'swap' | 'potion' | 'lang' | 'items' | 'damage' | 'ranges' | 'weather' | 'fullScreen';

export interface OptionRow {
  label: string;
  slider?: Slider;
  /** A setting read as `LABEL: VALUE`, flipped by choosing it. */
  toggle?: Toggle;
  /** Opens that page. */
  page?: Exclude<OptionsPage, 'main'>;
  /** The website's setup screen for the player's own game files (HOR-491). */
  files?: true;
  /** The pad's page (HOR-511, controllerScreen.ts). */
  controller?: true;
  /** The keyboard's page (HOR-5672, keyboardScreen.ts). */
  keyboard?: true;
  /** The LOOT FILTER's panel (HOR-1641, lootFilterScreen.ts). */
  lootFilter?: true;
  back?: true;
  /** What the line does, under the lines while it's chosen: only on a line whose label doesn't say it all. */
  hint?: string;
}

/**
 * Where Options is open: over a paused run; in the desktop app (its AUTO UPDATE); with GAME FILES to offer; in the
 * desktop app whose window can be flipped to and from full screen (its FULL SCREEN, HOR-4486); in a browser with an
 * audio session to choose on a touch screen, iOS Safari's (its OTHER MUSIC, HOR-6838).
 */
export interface OptionsPlace {
  inGame: boolean;
  updates: boolean;
  files: boolean;
  fullScreen?: boolean;
  otherMusic?: boolean;
  /** Ignored: this fork always keeps replay checking on and hides the HELP CHECK RUNS row. Kept for callers' types. */
  replays?: boolean;
}

/**
 * Options' hint on AUTO STATS (HOR-799): what it does, in D2's few words, on one line on a phone too (HOR-1221: its
 * longer wording wrapped on a 390-pixel phone). Its stat is the one the build's damage takes (HOR-1175, upgrades.ts
 * damageAttribute): Energy for spells, a weapon's for weapon skills, Strength for the Druid's beasts (HOR-2383). It
 * says autoAssign's Vitality share too: "on damage" alone read as a fault when a Sorceress's points went to Vitality
 * (HOR-2973, HOR-2991).
 */
export const AUTO_STATS_HINT = '3 on damage for 1 on Vitality';

/** PULL LOOT's hint (HOR-8113): what the act's end brings her (HOR-8004, pickups.ts pullEndPile), one line on a phone. */
export const PULL_LOOT_HINT = 'Gear and chests fly to you';

/** AUTO OPEN CHESTS's hint (openChests.ts): what the act's end does with its unopened chests, one line on a phone. */
export const OPEN_CHESTS_HINT = 'Chests open on their own';

/** AUTO SWAP's hint (HOR-6746, autoSwap.ts): what set II's gear casts that lasts, cast for her (lastingCasts.ts). */
export const AUTO_SWAP_HINT = "Casts set II's lasting skills";

/** AUTO POTION's hint (autoPotion.ts): drinks belt potions when life, mana or an affliction runs low. */
export const AUTO_POTION_HINT = 'Drinks belt potions when low';

/** OTHER MUSIC's hint (HOR-6838): with it on, the game's sound follows the ring/silent switch, as it did before HOR-3565. */
export const OTHER_MUSIC_HINT = "Plays beside other apps' music, and follows the silent switch";

const BACK: OptionRow = { label: 'PREVIOUS MENU', back: true };

/** SHOW ITEMS' key on Options' KEYBOARD (Alt, HOR-5672), which the two hints name, or null while it has none. */
const showItemsKey = () => keyOf('showItems');

/**
 * `page`'s lines, `where` it's open. Over a run there's no LANGUAGE (picking one reloads the page) and no GAME FILES (it
 * leaves for the setup screen). START OVER isn't Options' since HOR-7547: it's SAVES', on PLAY OFFLINE's screen.
 */
export function optionRows(page: OptionsPage, where: OptionsPlace): OptionRow[] {
  const outOfRun = !where.inGame;
  if (page === 'sound')
    return [
      { label: 'SOUND', slider: 'sfx' },
      { label: 'MUSIC', slider: 'music' },
      { label: 'MUTE', toggle: 'mute' },
      // An iPhone's music from another app playing on under the game's, off unless chosen (HOR-6838, audio.ts audioSessionType).
      ...(where.otherMusic ? [{ label: 'OTHER MUSIC', toggle: 'otherMusic', hint: OTHER_MUSIC_HINT } as const] : []),
      BACK,
    ];
  if (page === 'video')
    return [
      // The hero's own missiles, novas, fires and auras, faded for a busy build (HOR-842); never the monsters'.
      { label: 'SKILL EFFECTS', slider: 'effects', hint: 'Fades your own skills only' },
      // Her summons and her mercenary, faded the same way for a crowded screen (HOR-8666, unitFade.ts).
      { label: 'SUMMONS', slider: 'summons', hint: 'Fades your summons only' },
      { label: 'MERCENARY', slider: 'merc', hint: 'Fades your mercenary only' },
      // Every item's name on the floor, as D2's Alt (its Show Items) shows them (HOR-726): a phone's way, with no Alt.
      { label: 'SHOW ITEMS', toggle: 'items', hint: showItemsKey() ? `Names every item, as ${showItemsKey()} does` : 'Names every item on the floor' },
      // Each rolled property's range in the item boxes, as Alt shows it (HOR-3192): a phone's and a pad's way, with no Alt.
      { label: 'STAT RANGES', toggle: 'ranges', hint: showItemsKey() ? `Shows roll ranges, as ${showItemsKey()} does` : 'Shows roll ranges in item boxes' },
      // The HUD's damage a second under the run's rows, OFF, SIMPLE or DETAILED by skill (HOR-2583), as L steps it.
      { label: 'SHOW DAMAGE', toggle: 'damage', hint: `Damage a second, by skill${keyNote('dps')}` },
      // D2's rain and snow (HOR-4916, weatherOption.ts), on unless a phone starts lighter.
      { label: 'WEATHER', toggle: 'weather', hint: 'Rain and snow, as in Diablo II' },
      // The desktop app's window, full screen or not (HOR-4486, fullScreenOption.ts): F11 and the View menu's way, found.
      ...(where.fullScreen ? [{ label: 'FULL SCREEN', toggle: 'fullScreen' } as const] : []),
      BACK,
    ];
  if (page === 'game')
    return [
      // Banked stat points spent as they come on the stat the build's damage takes (HOR-389, HOR-1175, autoStats.ts).
      { label: 'AUTO STATS', toggle: 'stats', hint: AUTO_STATS_HINT },
      // What of the gear walked onto is picked up, hidden or sold (HOR-1641, lootFilter.ts), AUTO SELL's place (HOR-1265):
      // the save's, over a run too.
      { label: 'LOOT FILTER', lootFilter: true, hint: LOOT_FILTER_HINT },
      // The act's end pulling its gear and chests round her (HOR-8004), on unless turned off (HOR-8113, endPull.ts).
      { label: 'PULL LOOT', toggle: 'pull', hint: PULL_LOOT_HINT },
      // The act's end opening its unopened chests by itself (openChests.ts), on unless turned off.
      { label: 'AUTO OPEN CHESTS', toggle: 'chests', hint: OPEN_CHESTS_HINT },
      // Her W pressed for her to cast what lasts of set II's gear (HOR-6746, autoSwap.ts), off unless turned on.
      { label: 'AUTO SWAP', toggle: 'swap', hint: AUTO_SWAP_HINT },
      // Belt potions drunk when life, mana or an affliction runs low (autoPotion.ts), off unless turned on.
      { label: 'AUTO POTION', toggle: 'potion', hint: AUTO_POTION_HINT },
      // English or Korean (HOR-404).
      ...(outOfRun ? [{ label: 'LANGUAGE', toggle: 'lang' } as const] : []),
      // The desktop app looking for and downloading new builds (updates.ts); UPDATES until HOR-1221.
      ...(where.updates ? [{ label: 'AUTO UPDATE', toggle: 'updates', hint: 'Downloads each new build of the app' } as const] : []),
      // The website's setup screen: the player's own Diablo II or D2R files, extracted again or removed (HOR-491).
      ...(outOfRun && where.files ? [{ label: 'GAME FILES', files: true, hint: 'Where art and sound come from' } as const] : []),
      BACK,
    ];
  return [
    { label: 'SOUND OPTIONS', page: 'sound' },
    { label: 'VIDEO OPTIONS', page: 'video' },
    // Where AUTO STATS and LANGUAGE went (HOR-1221): said, so a player who knew them on this page finds them.
    { label: 'GAME OPTIONS', page: 'game', ...(outOfRun && { hint: 'Auto stats, language and more' }) },
    { label: 'KEYBOARD', keyboard: true },
    { label: 'CONTROLLER', controller: true },
    BACK,
  ];
}
