// Where The Siege's run meets its boons (HOR-8155): the one function the run calls at its run-level hook,
// offerRunLevel. The run (session 2's, HOR-8155 part 1) owns the bar's kills, the pause and the screen's door; this
// owns the hand. Wiring, for the run:
//
//   - Each kill: `boonKills(boons, 1)`; whenever `boons.owed` > 0 and the run may pause (as a level-up waits for its
//     moment, Game.offerLevelUp), set the state that holds the run (Game's 'levelUp') and call `offerRunLevel`.
//   - `host.showCards`: the level-up screen through the command door as the boon screen, Game's
//     `this.hud.showLevelUp(views, counts, this.logged('boons', actions))`, so each pick, reroll, skip and banish is a
//     command of the act's log (commands.ts SCREEN_CALLS.boons) and a replay presses it at the same tick.
//   - `host.wear`: the run's charms are the Charms window's and `boonCharm(boons)` (Game charmsFor), then
//     `refreshGear()`, which takes the old totals off and puts the new on.
//   - `host.closed`: the run goes on (Game: state 'playing', `cardsRest.closed()`), or the next owed hand comes.
//   - A saved run keeps `saveBoons(boons)` and CONTINUE puts it back with `restoreBoons`, before makePlayer wears it.
import type { Kit } from '../classes/index.ts';
import type { LevelUpActions } from '../hud.ts';
import type { ChoiceView } from '../upgrades.ts';
import type { Element, Player } from '../types.ts';
import { autoBoonPick, banishBoon, leaveChestBoon, pickBoon, rerollBoons, rollBoons, skipBoons, type BoonCard, type BoonState } from './boons.ts';
import { BOON_BANISH_HINT, boonView, heldBoons } from './boonsView.ts';

/** What the run gives the boon screen. */
export interface BoonHost {
  player: Player;
  kit: Kit;
  /** Whether she fights with her weapon (boons.ts weaponHero, HOR-8766): a caster is dealt no weapon skill. */
  weapon?: boolean;
  /** Shows the hand on the level-up screen, its buttons through the command door as the 'boons' screen. */
  showCards(views: ChoiceView[], counts: { kit: Kit; rerolls: number; skips: number; banishes: number }, actions: LevelUpActions): void;
  /** Puts the boons on her: the run's charms with boonCharm's, through refreshGear. */
  wear(): void;
  /** The hand is closed, by a pick or a skip: the run goes on. */
  closed(): void;
  /**
   * The run's Auto-pick (HOR-8856): whether it's on, its button's press, whether the button shows on this hand (the
   * run's first, and every hand while it's on), and her main damage element (boons.ts mainElement) it picks by.
   */
  auto?: { on(): boolean; set(on: boolean): void; shown(): boolean; main: Element | null };
}

/** The level-up screen's Auto-pick for a hand of `cards` (HOR-8856): the card it takes, and its button where it shows. */
function autoOf(host: BoonHost, cards: readonly BoonCard[]): LevelUpActions['auto'] {
  const auto = host.auto;
  if (!auto) return undefined;
  const best = autoBoonPick(cards, auto.main, host.weapon ?? true);
  return { on: auto.on(), best, ...(auto.shown() && { toggle: (on: boolean) => auto.set(on) }) };
}

/**
 * A run level's hand of boons, if one is owed: three cards from the run's seeded numbers (rollBoons), pick one (or
 * reroll, skip, banish) on the level-up screen. False when none is owed, or the pool has nothing left for her (then the
 * level passes with none). Each press does nothing it isn't allowed: a forged log's fourth reroll draws no hand.
 */
export function offerRunLevel(boons: BoonState, host: BoonHost, random?: () => number): boolean {
  if ((boons.chestOwed ?? 0) > 0) return offerChestBoon(boons, host, random);
  if (boons.owed <= 0) return false;
  const roll = () => rollBoons(boons, host.player, 3, random, host.weapon ?? true);
  let cards: BoonCard[] = roll();
  if (!cards.length) {
    boons.owed--;
    return false;
  }
  const show = () => {
    const views = cards.map((card) => boonView(card, boons, host.player));
    const counts = { kit: host.kit, rerolls: boons.rerolls, skips: boons.skips, banishes: boons.banishes };
    host.showCards(views, counts, {
      pick: (i) => {
        if (!cards[i]) return;
        pickBoon(boons, cards[i]);
        host.wear();
        host.closed();
      },
      reroll: () => {
        if (boons.rerolls <= 0) return;
        rerollBoons(boons);
        cards = roll();
        show();
      },
      skip: () => {
        if (boons.skips <= 0) return;
        skipBoons(boons);
        host.closed();
      },
      banish: (i) => {
        if (boons.banishes <= 0 || !cards[i]) return;
        banishBoon(boons, cards[i]);
        cards = roll();
        // A pool banished to nothing passes the level, as a skip that costs none.
        if (!cards.length) {
          boons.owed--;
          return host.closed();
        }
        show();
      },
      banishHint: BOON_BANISH_HINT,
      held: heldBoons(boons, host.player),
      auto: autoOf(host, cards),
    });
  };
  show();
  return true;
}

/**
 * A golden boon chest's card (HOR-8746): one boon from the run's seeded numbers, taken or left. Leaving is free, through
 * the screen's Done (the run logs it as the boon screen's skip, Game.offerBoons, so the replay leaves it too); no Reroll
 * or Banish. False when the pool has nothing left for her: the chest passes with none.
 */
function offerChestBoon(boons: BoonState, host: BoonHost, random?: () => number): boolean {
  const [card] = rollBoons(boons, host.player, 1, random, host.weapon ?? true);
  if (!card) {
    leaveChestBoon(boons);
    return false;
  }
  const leave = () => {
    leaveChestBoon(boons);
    host.closed();
  };
  const view = boonView(card, boons, host.player);
  host.showCards([view], { kit: host.kit, rerolls: 0, skips: 0, banishes: 0 }, {
    pick: (i) => {
      if (i !== 0) return;
      pickBoon(boons, card, true);
      host.wear();
      host.closed();
    },
    reroll: () => {},
    skip: leave,
    done: leave,
    banish: () => {},
    held: heldBoons(boons, host.player),
    auto: autoOf(host, [card]),
  });
  return true;
}
