/**
 * What the MonsterBank fetched, how much of it no monster ever wore, and the most it held (HOR-201). The perf report and
 * the balance harness read it (game.bank.stats): a look prefetched for a minute that never comes is bytes a player
 * downloaded for nothing, which is what the bank's lookahead costs.
 *
 * A look's stay runs from the bank asking for it to the bank letting it go; each stay counts once, with the decoded bytes
 * of the modes it fetched (the look index's).
 */
export class BankTally {
  /** Stays begun, and the decoded bytes they fetched. */
  looks = 0;
  bytes = 0;
  /** Stays ended without a monster wearing the look, and their bytes. */
  unused = 0;
  unusedBytes = 0;
  /** Of those, the stays the act never required (only the lookahead or the next act's opening asked), and their bytes. */
  unusedAhead = 0;
  unusedAheadBytes = 0;
  /** The unused stays' looks in the order they ended; one only ever asked for ahead ends in '*'. */
  unusedLooks: string[] = [];
  /** The most decoded bytes held at once, over the run and in each act (by world.act). */
  peak = 0;
  actPeaks: number[] = [];
  /**
   * The most decoded bytes of looks held only for revived or converted monsters (MonsterBank.hold) at once, in each act
   * (HOR-308): the field no longer asks for them.
   */
  holdPeaks: number[] = [];
  private stays = new Map<string, { bytes: number; worn: boolean; required: boolean }>();

  /** The bank asks for `bytes` more of `look` (a stay begins if none is open); `required` when the act must have it. */
  fetch(look: string, bytes: number, required: boolean) {
    let stay = this.stays.get(look);
    if (!stay) {
      this.stays.set(look, (stay = { bytes: 0, worn: false, required: false }));
      this.looks++;
    }
    stay.bytes += bytes;
    this.bytes += bytes;
    if (required) stay.required = true;
  }

  /** A monster wears `look`. */
  wear(look: string) {
    const stay = this.stays.get(look);
    if (stay) stay.worn = true;
  }

  /** The bank lets go of `look`: its stay ends. */
  drop(look: string) {
    const stay = this.stays.get(look);
    if (!stay) return;
    this.stays.delete(look);
    if (stay.worn) return;
    this.unused++;
    this.unusedBytes += stay.bytes;
    if (!stay.required) {
      this.unusedAhead++;
      this.unusedAheadBytes += stay.bytes;
    }
    this.unusedLooks.push(stay.required ? look : `${look}*`);
  }

  /** Looks held only for revived or converted monsters come to `bytes` now, in act `act`. */
  holding(act: number, bytes: number) {
    this.holdPeaks[act] = Math.max(this.holdPeaks[act] ?? 0, bytes);
  }

  /** The bank holds `bytes` now, in act `act`. */
  hold(act: number, bytes: number) {
    this.peak = Math.max(this.peak, bytes);
    this.actPeaks[act] = Math.max(this.actPeaks[act] ?? 0, bytes);
  }
}
