// Akara's menu in the camp (HOR-1127, HOR-2277, the user's review of 22 Oct): what she offers the class's one hero, as
// plain lines, each with what it does under it. Pure, for the tests; Game.ts openAkara puts it over her and runs it.
//
//   Re-draft your skills          Keeps your level 60 and gear · free (or · 3,000 gold)
//                                 Cain's Tomes and Books come back to read again
//                                 (paid) Each paid re-draft costs 1,000 more, up to 20,000 gold
//   Reset your stats              Keeps your skills and level 60 · free (or · 3,000 gold)
//                                 Strength, Dexterity, Vitality and Energy come back to spend
//                                 (read) Lam Esen's Tomes come back to read again
//   Restore your last build       Your level 60 build from before your last reset · free (HOR-7957)
//                                 Kept until your hero's next Baal or Terror tier
//   Start over at level 1         Normal, Act I · keeps gear and Cain's gifts · free
//                                 Earns the golden glow (at 99) / Reach level 99 first to earn the golden glow
//   Earlier heroes (2)            a list of her retired copies, each to swap back in, then Back
//
// D2's Trade heads it (AKARA_TRADE, HOR-3298): her window, her potions for the next run's belt.
//
// The stats-only reset (HOR-8314, the owner's word from #suggestion, 19 Nov) is the re-draft's price and free resets
// (meta.ts resetHeroStats): her stat points back to spend on the character screen, her skills kept. Greyed, saying so,
// with no point placed and no Tome read.
//
// Each that can't be undone asks a second click (D2's AGAIN), which says what happens. The re-draft is always there once
// she has a bank (HOR-2387, the user: "the point is to be able to respec always"), a run of hers saved or not: it
// re-drafts the run too (meta.ts resetHero), so nothing undoes it (HOR-2241). Before her first Baal it says so, greyed.
// A start over or a swap replaces her, so with a run saved each says it ends it, "Ends your saved run (Act III,
// Nightmare) · free", and its second click warns in red and ends it first (meta.ts endHeroRun): a tier run banks her as
// it stands (HOR-2607), a Normal to Hell run's levels go with it (HOR-7682).
import { wholeNumber } from './numberText.ts';
import { RESTORE_LABEL, RESTORE_LASTS, RESTORE_REPLACES, restoreNote } from './buildKept.ts';
import { MAX_LEVEL, TOUCH } from './config.ts';
import type { TextColor } from './ui.ts';

/** A line under a menu line, in its colour. */
export interface AkaraNote {
  text: string;
  color: TextColor;
}

/** What a line does, for Game to run. */
export type AkaraKey = 'redraft' | 'reset' | 'stats' | 'restore' | 'restart' | 'earlier' | 'back' | 'wait' | `retired:${number}`;

export interface AkaraLine {
  key: AkaraKey;
  label: string;
  notes: AkaraNote[];
  disabled?: boolean;
}

/** What the menu goes by, read off the save (Game.ts openAkara). */
export interface AkaraFacts {
  /** The class's name: "Sorceress". */
  name: string;
  /** Her level as she stands, or null for a new hero at level 1 (no start over to offer). */
  level: number | null;
  /**
   * What she re-drafts, null with no bank (no Baal yet): her saved run where one is (HOR-2387), else her bank; its level,
   * the levels a re-draft still owes, and whether they have no room left.
   */
  bank: { level: number; redraft: number; waiting: boolean } | null;
  /**
   * A reset of hers is free (one for each difficulty she has beaten), else it costs `price` gold (meta.ts resetPrice,
   * rising with each paid), `affordable` or not: greyed when the bank is short.
   */
  free: boolean;
  price: number;
  affordable: boolean;
  /** How a paid one's price rises (meta.ts RESET_PRICE_STEP, RESET_PRICE_CAP), said under the line (HOR-3213). */
  rise?: { step: number; cap: number };
  /**
   * What the stats-only reset gives back (HOR-8314, meta.ts statsToReset): whether any stat point is placed or a Tome
   * read (`any`), and whether a Lam Esen's Tome is among them (`tomes`). Absent: no stats line (before her first Baal, as
   * the re-draft).
   */
  stats?: { any: boolean; tomes: boolean };
  /**
   * Her saved run, which a start over or a swap ends first (HOR-2387): its act ("Act III") and difficulty or tier ("Nightmare",
   * "Terror 7"), and the level its end leaves her at (meta.ts standingBank): a tier run's as it stands, banked first
   * (HOR-2607), any other's her bank's (HOR-7682), or 1 with no bank. Null with none.
   */
  saved: { act: string; where: string; back: number } | null;
  /** She glows already (HOR-2278). */
  glows: boolean;
  /** The furthest the class has open past Normal, which a start over shuts (HOR-2393, meta.ts restartHero); null for none. */
  shuts?: 'nightmare' | 'hell' | 'terror' | null;
  /** Her retired copies, the furthest along first: each one's level and where she stood ("Nightmare", "Terror 7"). */
  retired: { level: number; where: string }[];
  /**
   * Hardcore's save (HOR-3537): no swap, so no earlier heroes listed, and the hero a start over retires rests for good,
   * the second click says.
   */
  hardcore?: boolean;
  /** The build from before her last reset she can restore (HOR-7957, buildKept.ts restorable): its level; null with none. */
  restore?: { level: number } | null;
}

/** With D2's thousands commas: 1,280 (numberText.ts). */
const gold = wholeNumber;

/**
 * D2's Trade, first in her menu (HOR-3298, Game.ts openAkara): her window, her potions for the hero's next run's belt
 * (akaraWares.ts). The menu's other lines are akaraLines'.
 */
export const AKARA_TRADE = { label: 'Trade', note: "Potions for your next run's belt" } as const;

/** The second click's ask for each line that can't be undone. */
export const AGAIN_RESET = TOUCH ? 'Tap again to reset' : 'Click again to reset';
export const AGAIN_START = TOUCH ? 'Tap again to start over' : 'Click again to start over';
export const AGAIN_SWAP = TOUCH ? 'Tap again to swap' : 'Click again to swap';
export const AGAIN_RESTORE = TOUCH ? 'Tap again to restore' : 'Click again to restore';
/** The earlier heroes' list shows this many at most, the furthest along: the menu stands over Akara's head. */
export const AKARA_LIST = 8;
/** The second click's warning, in red, before what happens. */
const endsNow = (saved: NonNullable<AkaraFacts['saved']>): AkaraNote => ({ text: `This ends your saved run in ${saved.act}.`, color: 'red' });
/**
 * What a start over shuts, said on its second click (HOR-2393): the difficulties past Normal and the Terror tiers close
 * till she beats Baal on each again, the tiers reopening at tier 1 (meta.ts restartHero, shutLadder: the user's rule).
 */
export const SHUTS: Record<'nightmare' | 'hell' | 'terror', string[]> = {
  nightmare: ["Nightmare closes until your hero beats Normal's Baal again."],
  hell: ['Nightmare and Hell close until your hero beats Baal on each again.'],
  terror: ['Nightmare, Hell and Terror close until your hero beats Baal on each again.', 'Terror reopens at tier 1.'],
};
/** Under the re-draft (HOR-3213): Cain's Tomes and Books come back with her picks, as a Token of Absolution gives them. */
export const TOMES_BACK = "Cain's Tomes and Books come back to read again";
/** Under the stats-only reset (HOR-8314): what comes back, D2's four attributes by their names. */
export const STATS_BACK = 'Strength, Dexterity, Vitality and Energy come back to spend';
/** Under it too, once she has read one (HOR-8314): Lam Esen's Tomes go back to Cain, as the re-draft's do. */
export const STATS_TOMES = "Lam Esen's Tomes come back to read again";
/** The banner once it's done (Game.ts openAkara): where the points are spent. */
export const STATS_DONE = 'Your stat points are back to spend on the character screen';
/** In its place, greyed, with nothing placed and no Tome read. */
export const NO_STATS = 'No stat points placed yet';
/** In place of both for a hero with no bank (HOR-2387): nothing to re-draft or start over from till Baal falls to her. */
export const AFTER_BAAL = 'Re-draft or start over after your first Baal kill';

/**
 * The campfire's line under a hero Akara can start over (HOR-2601): players looked for a way to play a class from level 1
 * again, with one hero a class (HOR-2240), and never found her menu's Start over (HOR-2277). "This hero", never "her"
 * or "him": a hero is any class played by anyone (HOR-4080).
 */
export function startOverLine(): string {
  return 'Akara can start this hero over at level 1';
}

/** Akara's lines on `page` (her menu, or the earlier heroes' list), the line `armed` asking its second click. */
export function akaraLines(f: AkaraFacts, page: 'main' | 'earlier', armed: AkaraKey | null): AkaraLine[] {
  if (page === 'earlier') {
    const saved = f.saved;
    const now = saved ? saved.back : (f.level ?? 1);
    return [
      ...f.retired.slice(0, AKARA_LIST).map((copy, i): AkaraLine => {
        const key = `retired:${i}` as const;
        const notes: AkaraNote[] =
          armed === key
            ? [...(saved ? [endsNow(saved)] : []), { text: `Your level-${now} ${f.name} is kept at Akara.`, color: 'red' }, { text: AGAIN_SWAP, color: 'red' }]
            : saved
              ? [{ text: `Ends your saved run (${saved.act}, ${saved.where})`, color: 'grey' }]
              : [];
        return { key, label: `Level ${copy.level} · ${copy.where} · swap this hero in`, notes, disabled: false };
      }),
      { key: 'back', label: 'Back', notes: [] },
    ];
  }
  const lines: AkaraLine[] = [];
  const bank = f.bank;
  const saved = f.saved;
  if (bank && bank.redraft > 0 && !bank.waiting) {
    lines.push({ key: 'redraft', label: 'Re-draft your skills', notes: [{ text: `Level ${bank.level} · ${bank.redraft} levels to place`, color: 'gold' }] });
  } else if (bank) {
    const price = gold(f.price);
    const text = bank.waiting
      ? f.free
        ? `Level ${bank.level} · ${bank.redraft} levels waiting · free`
        : `Level ${bank.level} · ${bank.redraft} levels waiting · ${price} gold`
      : f.free
        ? `Keeps your level ${bank.level} and gear · free`
        : `Keeps your level ${bank.level} and gear · ${price} gold`;
    // What else it gives back (HOR-3213): Cain's Tomes and Books, to read again; and what a paid one comes to.
    const more: AkaraNote[] = [{ text: TOMES_BACK, color: 'grey' }, ...(f.rise && !f.free ? [{ text: `Each paid re-draft costs ${gold(f.rise.step)} more, up to ${gold(f.rise.cap)} gold`, color: 'grey' as const }] : [])];
    const notes: AkaraNote[] = armed === 'reset' ? [{ text: AGAIN_RESET, color: 'red' }] : [{ text, color: 'grey' }, ...more];
    lines.push({ key: 'reset', label: 'Re-draft your skills', notes, disabled: !f.affordable });
  } else {
    // Nothing to re-draft or start over from before her first Baal (the user's rule): a fresh climb's, or a restarted
    // hero's till she kills him again. One plain grey line.
    lines.push({ key: 'wait', label: AFTER_BAAL, notes: [], disabled: true });
  }
  if (bank && f.stats) {
    // The stats-only reset (HOR-8314): her skills kept, at the re-draft's price (meta.ts resetHeroStats).
    const price = gold(f.price);
    const text = f.free ? `Keeps your skills and level ${bank.level} · free` : `Keeps your skills and level ${bank.level} · ${price} gold`;
    const more: AkaraNote[] = [
      { text: STATS_BACK, color: 'grey' },
      ...(f.stats.tomes ? [{ text: STATS_TOMES, color: 'grey' as const }] : []),
      ...(f.rise && !f.free ? [{ text: `Each paid reset or re-draft costs ${gold(f.rise.step)} more, up to ${gold(f.rise.cap)} gold`, color: 'grey' as const }] : []),
    ];
    const notes: AkaraNote[] = !f.stats.any ? [{ text: NO_STATS, color: 'grey' }] : armed === 'stats' ? [{ text: AGAIN_RESET, color: 'red' }] : [{ text, color: 'grey' }, ...more];
    lines.push({ key: 'stats', label: 'Reset your stats', notes, disabled: !f.stats.any || !f.affordable });
  }
  // The build from before her last reset (HOR-7957), free, while her bank stands where the reset left it: its
  // second click says the new one goes.
  if (f.restore) {
    const notes: AkaraNote[] =
      armed === 'restore'
        ? [{ text: RESTORE_REPLACES, color: 'red' }, { text: AGAIN_RESTORE, color: 'red' }]
        : [
            { text: restoreNote(f.restore.level), color: 'grey' },
            { text: RESTORE_LASTS, color: 'grey' },
          ];
    lines.push({ key: 'restore', label: RESTORE_LABEL, notes });
  }
  if (bank && f.level !== null) {
    // With a run saved she starts over from where its end leaves her (HOR-2607, HOR-7682: meta.ts standingBank).
    const level = saved ? saved.back : f.level;
    const top = level >= MAX_LEVEL;
    const glow: AkaraNote = top
      ? { text: 'Earns the golden glow', color: 'gold' }
      : f.glows
        ? { text: 'Keeps the golden glow', color: 'gold' }
        : { text: 'Reach level 99 first to earn the golden glow', color: 'grey' };
    const happens = f.hardcore
      ? `Your level-${level} ${f.name} rests for good. A new one starts at level 1.`
      : top
        ? `Your level-${level} ${f.name} starts over and keeps the golden glow for good.`
        : `Your level-${level} ${f.name} starts over at level 1. A copy is kept at Akara.`;
    const notes: AkaraNote[] =
      armed === 'restart'
        ? [...(saved ? [endsNow(saved)] : []), { text: happens, color: 'red' }, ...(f.shuts ? SHUTS[f.shuts].map((text) => ({ text, color: 'red' as const })) : []), { text: AGAIN_START, color: 'red' }]
        : [{ text: saved ? `Ends your saved run (${saved.act}, ${saved.where}) · free` : "Normal, Act I · keeps gear and Cain's gifts · free", color: 'grey' }, glow];
    lines.push({ key: 'restart', label: 'Start over at level 1', notes });
  }
  // Hardcore has no swap (HOR-3537): the heroes Akara retired there rest for good, unlisted.
  if (f.retired.length && !f.hardcore) lines.push({ key: 'earlier', label: `Earlier heroes (${f.retired.length})`, notes: [] });
  return lines;
}
