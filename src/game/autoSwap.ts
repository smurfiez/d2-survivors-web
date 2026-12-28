// GAME OPTIONS' AUTO SWAP (HOR-6746; the owner, 8 Dec: "go with B", then "All lasting casts"): the hero presses W for
// herself so set II's gear casts what outlasts the swap back, as players did by hand and with macros. Set II's charges
// and "+N to <skill>" lines cast only while it's worn (gearSkills.ts), so a cast is worth the swap only if what it
// leaves keeps working once set I is back on. Those casts are lastingCasts.ts LASTING's, by what each leaves:
//  - a buff on her (Battle Orders, Battle Command, a passive's charge: Enchant, Fade, Bone Armor...): wanted once it has
//    under RENEW_LEFT seconds left, or isn't on her.
//  - a curse on monsters (Battle Cry, the Necromancer's curses): wanted while a monster within its reach isn't under it.
//    It lands only on what stands in reach as it's cast, so it's wanted again as each pack comes, on its own recharge.
//  - minions (a Valkyrie, golems, skeletons, ravens, wolves): wanted while fewer stand than her swaps have kept up. Each
//    swap whose cast raised one more swaps again when it's ready, until a cast raises none (her most): then only once
//    one falls.
// Each is swapped for only once its gear cast is ready, and she swaps back once it has cast (or LAND_WAIT has passed).
// Back on set I she swaps out again no sooner than SWAP_REST (HOR-9293, the owner, 9 Dec: "an internal cd on swap of 1
// second at least"): Call to Arms' three casts come ready on their own clocks and Battle Cry is wanted whenever a monster
// walks into reach, so she swapped out again the moment she was back.
// What lasts only while worn (an aura, a "+N to" line's passive, a proc, a damage spell, a Druid's spirit or form that
// goes with the item: druid.ts putAway) is never swapped for. A skill she holds herself the item never casts (gearSkills.ts),
// and one her skill strip rests (Player.restedGear) casts nothing: both are left out.
//
// Off by default. A setting of this browser's, kept in localStorage as PULL LOOT is (endPull.ts), and never in a run's
// log: what it does reaches the log as the W presses themselves (Game.ts autoSwapTurn, the `swap` command), so a run's
// replay presses W where the page did and needs no word of the option. The check runs on the player's page between
// ticks (Game.ts tick), never in a replay, which steps the world itself.
import { saveKeys } from './saveMode.ts';
import type { SetNumber } from './weaponSwap.ts';

const KEY = 'd2s:auto-swap';

let on: boolean | null = null;

/** Whether AUTO SWAP is on. */
export function autoSwap(): boolean {
  if (on === null) {
    try {
      on = localStorage.getItem(KEY) === '1';
    } catch {
      on = false;
    }
  }
  return on;
}

/** Turns it on or off, kept for next time where the browser lets it. */
export function setAutoSwap(value: boolean) {
  on = value;
  try {
    if (value) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** Forgets the cached setting, so the next read comes from storage again (tests). */
export function reloadAutoSwap() {
  on = null;
}

// A swap out still waiting when the run ends (HOR-9418: she dies, clears the tier, plays again, or saves and exits
// within LAND_WAIT of it) is AUTO SWAP's, not hers: the save keeps set II on, and the next run, starting AUTO SWAP
// afresh, read it as her own choice and never swapped back. So this page keeps, beside the option, which heroes AUTO
// SWAP left on set II, each by the save it's in (Softcore's, Hardcore's, online's: saveMode.ts saveKeys), and the next
// run on set II starts with that swap waiting (carriedSwapState): she swaps back on her first free tick, through the
// same W a hand presses, so the run's log holds it. Her own W forgets it. Kept in this browser (or the app) alone, as
// the option is: another device playing the same online save doesn't carry it.
const outKey = (cls: string, save: string) => `d2s:auto-swap-out:${save}:${cls}`;

/** Whether AUTO SWAP left `cls` on set II in `save` (the page's by default) with its swap back still waiting. */
export function autoSwapLeftOut(cls: string, save = saveKeys().save): boolean {
  try {
    return localStorage.getItem(outKey(cls, save)) === '1';
  } catch {
    return false;
  }
}

/** Keeps whether AUTO SWAP has `cls` on set II in `save` (the page's by default) with its swap back waiting. */
export function setAutoSwapLeftOut(cls: string, out: boolean, save = saveKeys().save) {
  try {
    if (out) localStorage.setItem(outKey(cls, save), '1');
    else localStorage.removeItem(outKey(cls, save));
  } catch {
    // No storage: this page's runs alone carry it.
  }
}

/** Seconds left on a buff at which she swaps to cast it again. */
export const RENEW_LEFT = 5;
/** The most seconds she stays on set II waiting for its casts before she swaps back anyway. */
export const LAND_WAIT = 2;
/** The least seconds on set I after a swap back before she swaps out again (HOR-9293). */
export const SWAP_REST = 1;
/** Seconds a cast isn't swapped for again after a swap it didn't cast in (its art still loading, a cast refused). */
export const MISS_REST = 15;

/** One of set II's lasting casts, as the page reads it each tick it may step. */
export type CastView = {
  id: string;
  /** When its gear cast is next ready, the earliest of set II's sources (0 if never cast). */
  readyAt: number;
  /** The latest of its sources' next ready times: it moves on as one casts. */
  castMark: number;
} & (
  // A buff: seconds left on her (negative or -Infinity: none).
  | { kind: 'buff'; left: number }
  // A curse: a monster in reach isn't under it.
  | { kind: 'curse'; missing: boolean }
  // A summon: its minions standing.
  | { kind: 'summon'; up: number }
);

/** What the page reads of the run for AUTO SWAP, each tick it may step. */
export interface SwapView {
  /** The world's time. */
  time: number;
  /** Whether a swap may happen now: a run in play, her hand empty, the other set not leaving her hands empty. */
  free: boolean;
  /** The set she wears now. */
  set: SetNumber;
  /** Set II's lasting casts, less those she holds herself and those she rests. */
  casts: readonly CastView[];
}

/** What AUTO SWAP keeps between ticks: the swap out waiting to come back, the casts resting after a miss, minions kept. */
export interface SwapState {
  out: { at: number; wanted: string[]; castMark: Record<string, number>; up: Record<string, number> } | null;
  /** When she last swapped back to set I (SWAP_REST). */
  backAt: number;
  rest: Record<string, number>;
  /** The most of each summon's minions her swaps have had standing. */
  full: Record<string, number>;
  /** The summons whose last cast raised one more: another may raise more still. */
  growing: Record<string, boolean>;
}

export const freshSwapState = (): SwapState => ({ out: null, backAt: -Infinity, rest: {}, full: {}, growing: {} });

/**
 * AUTO SWAP's state for `cls`'s new run in `save` (HOR-9418): afresh, but with a swap back waiting if she starts it on
 * set II where AUTO SWAP left her (autoSwapLeftOut). It waits for no cast, so nextSwap swaps her back once she is free.
 * On set I there is nothing to undo, and the mark is forgotten. A set II she put on herself starts with nothing
 * waiting, and stays.
 */
export function carriedSwapState(set: SetNumber, cls: string, save = saveKeys().save): SwapState {
  const state = freshSwapState();
  if (!autoSwapLeftOut(cls, save)) return state;
  if (set === 2) state.out = { at: -Infinity, wanted: [], castMark: {}, up: {} };
  else setAutoSwapLeftOut(cls, false, save);
  return state;
}

/** Whether `c` is wanted now: its gear cast is ready, and what it leaves runs low or is missing. */
function wanted(c: CastView, time: number, state: SwapState) {
  if (c.readyAt > time || (state.rest[c.id] ?? -Infinity) > time) return false;
  if (c.kind === 'buff') return c.left < RENEW_LEFT;
  if (c.kind === 'curse') return c.missing;
  return c.up < (state.full[c.id] ?? 1) || !!state.growing[c.id];
}

/**
 * The swap AUTO SWAP makes now, if any: 'out' to set II for the casts wanted, no sooner than SWAP_REST after the last swap
 * back, 'back' to set I once they've cast (or LAND_WAIT has passed), null for none. Keeps what it needs in `state`. A set II she put on herself (W, the tab) is hers:
 * nothing swaps her back from it.
 */
export function nextSwap(view: SwapView, state: SwapState): 'out' | 'back' | null {
  const out = state.out;
  if (out) {
    // Back on set I already (her own W, or the swap refused): nothing waits.
    if (view.set !== 2) {
      state.out = null;
      return null;
    }
    const mark = (id: string) => view.casts.find((c) => c.id === id)?.castMark ?? -Infinity;
    const cast = (id: string) => mark(id) > out.castMark[id];
    const landed = out.wanted.every(cast);
    if (!landed && view.time - out.at < LAND_WAIT) return null;
    if (!view.free) return null;
    for (const id of out.wanted) {
      const c = view.casts.find((x) => x.id === id);
      if (!cast(id)) {
        state.rest[id] = view.time + MISS_REST;
        if (c?.kind === 'summon') state.growing[id] = false;
      } else if (c?.kind === 'summon') {
        state.growing[id] = c.up > out.up[id];
        state.full[id] = Math.max(state.full[id] ?? 0, c.up);
      }
    }
    state.out = null;
    state.backAt = view.time;
    return 'back';
  }
  if (!view.free || view.set !== 1 || view.time - state.backAt < SWAP_REST) return null;
  const want = view.casts.filter((c) => wanted(c, view.time, state));
  if (!want.length) return null;
  state.out = {
    at: view.time,
    wanted: want.map((c) => c.id),
    castMark: Object.fromEntries(want.map((c) => [c.id, c.castMark])),
    up: Object.fromEntries(want.map((c) => [c.id, c.kind === 'summon' ? c.up : 0])),
  };
  return 'out';
}

/**
 * Set II's gear casts of each lasting skill, by the stat its cast's recharge is kept under (gearSkills.ts gearSkillsOf):
 * another class's "+N to <skill>" line is `oskill:<id>`, her own class's line (oskill or class-only) `own:<id>`, a charge
 * its own stat. A passive's "+N to" line she has while she wears it, as a proc casts on a blow: neither is one. `stats`
 * are set II's items' (items.ts gearTotals); `lasting` says whether a skill's cast lasts (lastingCasts.ts LASTING);
 * `ownSkill` whether it's her own class's; `passive` whether an id is a gear passive's (GEAR_PASSIVES), cast by charges
 * alone.
 */
export function lastingSources(stats: Readonly<Record<string, number | undefined>>, lasting: (id: string) => boolean, ownSkill: (id: string) => boolean, passive: (id: string) => boolean): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [stat, value] of Object.entries(stats)) {
    if (!value || value <= 0) continue;
    const [kind, id] = stat.split(':');
    if (!id || !lasting(id)) continue;
    const key = kind === 'charge' ? stat : passive(id) ? null : kind === 'oskill' ? (ownSkill(id) ? `own:${id}` : stat) : kind === 'skill' && ownSkill(id) ? `own:${id}` : null;
    if (key && !(out[id] ??= []).includes(key)) out[id].push(key);
  }
  return out;
}
