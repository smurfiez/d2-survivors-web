// The run's gold going into the bank, on screen (HOR-411). The HUD's gold is the run's, the inventory's gold box the
// bank's, which Charsi spends. As the run ends the HUD's counts down to nothing, with D2's gold sound, and the next time
// Charsi's window opens, the bank's counts up by as much, "+N" over it, with the sound again; at her wares after Baal the
// run's gold so far goes in the same way. Pure, for the tests; Game.ts and d2hud.ts play it.

/** A moment for the screen to come up before the gold moves (seconds). */
export const DEPOSIT_DELAY = 0.6;
/** How long it takes to count across (seconds). */
export const DEPOSIT_TIME = 1.2;

/** How much of `amount` is still to move `seconds` into the deposit: all of it until DEPOSIT_DELAY, none at its end. */
export function stillToMove(amount: number, seconds: number) {
  const k = Math.min(1, Math.max(0, (seconds - DEPOSIT_DELAY) / DEPOSIT_TIME));
  // Fast at first and settling, as a counter rolling up.
  return Math.round(amount * (1 - k) ** 2);
}

/** Whether a deposit begun `seconds` ago is over. */
export const depositDone = (seconds: number) => seconds >= DEPOSIT_DELAY + DEPOSIT_TIME;

/**
 * What of the run's gold the player has seen go into the bank, and what of that the bank's gold box hasn't shown
 * arriving yet. The bank itself takes it as runSave.ts RunGold says (at the run's end, as the page hides, at Charsi's
 * after Baal); this is only what the screen shows of it.
 */
export class Deposits {
  /** The run's gold shown going in. */
  deposited = 0;
  /** Of that, what Charsi's window hasn't shown arriving. */
  arriving = 0;
  /** The one moving now, and when it began (ms, performance.now). */
  moving: { amount: number; at: number } | null = null;

  /** A run starts: nothing of it has gone in. */
  reset() {
    this.deposited = 0;
    this.arriving = 0;
    this.moving = null;
  }

  /** The run's gold found so far (`found`, RunGold.found) goes in, from `now`. Returns how much: what hadn't before. */
  deposit(found: number, now: number) {
    const amount = Math.max(0, found - this.deposited);
    if (amount <= 0) return 0;
    this.deposited += amount;
    this.arriving += amount;
    this.moving = { amount, at: now };
    return amount;
  }

  /** The run's gold the HUD shows at `now`: what hasn't gone in, and what of the last deposit is still on its way. */
  shown(found: number, now: number) {
    const left = this.moving ? stillToMove(this.moving.amount, (now - this.moving.at) / 1000) : 0;
    return Math.max(0, found - this.deposited) + left;
  }

  /** Charsi's window shows the gold arriving: how much, once. */
  arrive() {
    const amount = this.arriving;
    this.arriving = 0;
    return amount;
  }
}
