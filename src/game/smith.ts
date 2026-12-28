// The act's blacksmith by its portal (HOR-489): as an act boss falls and the field clears, the act's own smith stands
// beside the way on, as D2's towns have theirs. Walking up to her (or him) opens the trade window the game already
// has (Game.ts openTown), under the smith's name and voice: sell, buy, gamble and the stash, the run held meanwhile.
// Pure, for the tests and the extractor (tools/extract-units.ts reads SMITHS); smithView.ts draws one.
import { floorDistance } from './actPortal.ts';

export type SmithId = 'charsi' | 'fara' | 'hratli' | 'halbu' | 'larzuk';

export interface Smith {
  /** Her name, as D2 writes it (monstats.txt NameStr's string). */
  name: string;
  /** The act (0-4) whose town she keeps, whose palette she's drawn in. */
  act: number;
}

/** D2's five blacksmiths, one a town: the Rogue Encampment's, Lut Gholein's, Kurast Docks', the Fortress's, Harrogath's. */
export const SMITHS: Record<SmithId, Smith> = {
  charsi: { name: 'Charsi', act: 0 },
  fara: { name: 'Fara', act: 1 },
  hratli: { name: 'Hratli', act: 2 },
  halbu: { name: 'Halbu', act: 3 },
  larzuk: { name: 'Larzuk', act: 4 },
};

/**
 * The smith by the portal out of act `act` (0-4), or null where none stands: the Secret Cow Level's way back to its
 * act. Larzuk stands by Baal's (HOR-3375), as each act's smith by hers, so a full inventory can be sold or swapped
 * before his screen.
 */
export function smithFor(act: number, farm = false): SmithId | null {
  if (farm) return null;
  return (Object.keys(SMITHS) as SmithId[]).find((id) => SMITHS[id].act === act) ?? null;
}

/** Her lines as the window opens and as it closes (audio.json, tools/extract-audio.ts NAMED). */
export const greeting = (id: SmithId) => `${id}.greeting`;
export const farewell = (id: SmithId) => `${id}.farewell`;

/**
 * How near walking up to her opens her window, in subtiles of D2's floor (D2 talks to an NPC from a couple of subtiles
 * off, not on top of her).
 */
export const SMITH_REACH = 3;
/** And how far she must walk off again before walking up opens it once more, so closing it doesn't reopen it. */
export const SMITH_LEAVE = 5;

/**
 * Whether a point `dx`, `dy` world units from the smith's feet is on her body: what a click calls her from and what
 * lights her under the pointer (HOR-1046), one box for both, so a lit smith is one a click reaches.
 */
export const onSmith = (dx: number, dy: number) => Math.abs(dx) <= 20 && dy <= 8 && dy >= -80;

/** Whether the hero `dx`, `dy` world units from the smith's feet stands within her reach. */
export const inSmithReach = (dx: number, dy: number) => floorDistance(dx, dy) <= SMITH_REACH;

/**
 * Whether SHOW ITEMS is held, D2's Alt or the pad's button, which stops a walk-up opening the smith's window (HOR-5758).
 * Options' always-on SHOW ITEMS never counts, or a player with it on could never walk up to her.
 */
export const lootingHeld = (input: { altHeld: boolean; padItems: boolean }) => input.altHeld || input.padItems;

/**
 * Walking up to her (HOR-489): her window opens as the hero comes within reach, once; it opens again only after she
 * has walked off (SMITH_LEAVE) and come back, so closing it beside her leaves her in the field, or once she's called
 * on again: a click or tap on her, or the pad's interact, as D2 talks to an NPC clicked on.
 */
export class SmithWalkUp {
  private armed = true;

  /**
   * The pad's interact (HOR-511) with the hero `toSmith` from her and `toPortal` from the portal: true when it calls on
   * her rather than taking the portal. The nearer of the two until her window has opened; from then until the hero
   * walks off (SMITH_LEAVE) the portal, as a D2 player beside an NPC they've talked to clicks the way on (HOR-1077).
   */
  padCalls(toSmith: number, toPortal: number): boolean {
    return this.armed && toSmith < toPortal;
  }

  /** Sent to her by a click, a tap or the pad, not walked up to: SHOW ITEMS held doesn't stop it. */
  private called = false;

  /** The hero was sent to her: her window opens as she comes within reach, however near she stood. */
  call() {
    this.armed = true;
    this.called = true;
  }

  /** The call is dropped (the hero steered off, or a click went elsewhere): a walk-up with SHOW ITEMS held waits again. */
  drop() {
    this.called = false;
  }

  /**
   * A click or tap, `onHer` when on her body (onSmith), `onLoot` when it picked out gear on the floor: one on her calls
   * on her, unless it's for loot lying over her (HOR-5758); one anywhere else drops a call.
   */
  click(onHer: boolean, onLoot: boolean) {
    if (onHer && !onLoot) this.call();
    else this.drop();
  }

  /**
   * The hero is `dx`, `dy` from the smith's feet this frame, `looting` while SHOW ITEMS is held (lootingHeld): true when
   * that opens her window. Walked up to with SHOW ITEMS held, it stays shut until it's let go in reach (HOR-5758: loot
   * lies at her feet at an act's end, and D2 talks to an NPC only on a click; holding Alt is for loot).
   */
  step(dx: number, dy: number, looting = false): boolean {
    if (!this.armed) {
      if (floorDistance(dx, dy) > SMITH_LEAVE) this.armed = true;
      return false;
    }
    if (!inSmithReach(dx, dy) || (looting && !this.called)) return false;
    this.armed = false;
    this.called = false;
    return true;
  }
}

/**
 * What a smith's window sells mid-run: her gear for the hero, her gamble and the stash, never Charsi's permanent ranks
 * (a rank bought mid-run is a power spike the pacing doesn't model; they stay between runs). Her Imbue is Charsi's
 * own, D2's quest reward from her: no other smith has it.
 */
export function smithWares(id: SmithId) {
  return { ranks: false, gear: true, gamble: true, stash: true, imbue: id === 'charsi' };
}
