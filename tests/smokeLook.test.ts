// The smoke gate's look at the run in play (HOR-553): a level-up card that holds the run through the look is taken and
// the look made again; a game whose time stands still in play still fails (tools/harness/look.ts judgeLook). And the
// run's time behind cards given back to a wait, and a HUD read again as a card's cover comes off it (HOR-7934).
import { describe, expect, test } from 'vitest';
import { CARDS_MOST_MS, CardWait, hudSettling, judgeLook, screenNote, stepLine, type Look } from '../tools/harness/look.ts';

/** An 800 ms look at 60 fps, the run in play throughout and 4.9 game seconds passing (?speed=6). */
const look = (o: Partial<Look> = {}): Look => ({ hudState: 'playing', ms: 800, frames: 48, time: 4.9, play: { ms: 810, time: 4.9 }, ...o });

describe('judgeLook', () => {
  test('a run in play, time moving: nothing wrong', () => {
    expect(judgeLook(look())).toEqual([]);
  });

  test('a card that came up as the look began: again, not "game time stood still"', () => {
    // The act change's stacked cards (HOR-553): the HUD read found the run playing, then a card held it the whole look.
    expect(judgeLook(look({ time: 0, play: { ms: 0, time: 0 } }))).toBe('again');
  });

  test('a card that came up early in the look: again', () => {
    expect(judgeLook(look({ time: 0.3, play: { ms: 60, time: 0.3 } }))).toBe('again');
  });

  test('a card already up at the HUD read: again', () => {
    expect(judgeLook(look({ hudState: 'levelUp', time: 0, play: { ms: 0, time: 0 } }))).toBe('again');
  });

  test('a card late in the look: judged on the play before it', () => {
    expect(judgeLook(look({ time: 2.5, play: { ms: 420, time: 2.5 } }))).toEqual([]);
  });

  test('a frozen game, in play throughout with its time still: fails', () => {
    expect(judgeLook(look({ time: 0, play: { ms: 810, time: 0 } }))).toEqual(['game time stood still']);
  });

  test("time held as a level-up came due, its card open as the look ended: again (18 Nov, a Druid's first card)", () => {
    expect(judgeLook(look({ time: 0, play: { ms: 810, time: 0 }, after: 'levelUp' }))).toBe('again');
    // Still playing after it: a frozen game.
    expect(judgeLook(look({ time: 0, play: { ms: 810, time: 0 }, after: 'playing' }))).toEqual(['game time stood still']);
  });

  test('a page that stopped drawing fails, card or not', () => {
    expect(judgeLook(look({ frames: 1, play: { ms: 0, time: 0 } }))).toEqual(['1 frames in 0.8 s']);
    expect(judgeLook(look({ hudState: 'levelUp', frames: 2 }))).toEqual(['2 frames in 0.8 s']);
  });

  test('outside a run (no game time) only the frames count', () => {
    expect(judgeLook(look({ time: null, play: { ms: 810, time: 0 } }))).toEqual([]);
  });
});

describe("an act change's time apart from the cards after it (HOR-3293)", () => {
  test("the screen's seconds, and the cards that came after it, in the step's line", () => {
    expect(screenNote(1.94, 15)).toBe('screen 1.9s, 15 cards after');
    expect(screenNote(2, 1)).toBe('screen 2.0s, 1 card after');
    expect(screenNote(3.1, 0)).toBe('screen 3.1s');
  });

  test('a step with a note says it in brackets, the others as before', () => {
    expect(stepLine([['act change', 18.2, screenNote(1.9, 15)], ['save and exit', 0.4], ['continue', 6.4, screenNote(3.1, 0)]])).toBe(
      'act change 18s (screen 1.9s, 15 cards after), save and exit 0s, continue 6s (screen 3.1s)',
    );
  });
});

describe("a wait's time apart from the run's time behind level-up cards (HOR-7934, look.ts CardWait)", () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, pass: (ms: number) => void (t += ms) };
  };

  test("the Amazon at the Cairn Stones: 8 s of cards don't use up a stone's 10 s", () => {
    // 14 Nov's flake: cards came as the hero stood on stone 2, the grace refusing keys, and the wait ran out with the run
    // still behind them ("stone 2 never lit (then: levelUp ...)").
    const c = clock();
    const wait = new CardWait(10_000, c.now);
    for (let card = 0; card < 4; card++) {
      const from = c.now();
      c.pass(2000);
      wait.stood(from);
    }
    c.pass(9000);
    expect(wait.over).toBe(false);
    c.pass(1001);
    expect(wait.over).toBe(true);
  });

  test('a card that never takes a key still fails: CARDS_MOST_MS given back at most', () => {
    const c = clock();
    const wait = new CardWait(10_000, c.now);
    const from = c.now();
    c.pass(10 * 60_000);
    wait.stood(from);
    expect(wait.over).toBe(true);
    const fresh = new CardWait(10_000, c.now);
    const at = c.now();
    c.pass(CARDS_MOST_MS + 5000);
    fresh.stood(at);
    expect(fresh.over).toBe(false);
    c.pass(5001);
    expect(fresh.over).toBe(true);
  });
});

describe('a HUD read as a level-up card closes (HOR-7934, look.ts hudSettling)', () => {
  const hud = (o: Partial<Parameters<typeof hudSettling>[0]> = {}) => ({ state: 'playing', hud: 'visible', ctrlpnl: 'visible', ...o });

  test("in play with the card's cover still on the HUD: read again, not \"#hud none\"", () => {
    // The druid on his way to Act V: the card taken put the run in play, its cover came off the HUD a frame later.
    expect(hudSettling(hud({ hud: 'none' }))).toBe(true);
    expect(hudSettling(hud({ ctrlpnl: 'hidden' }))).toBe(true);
  });

  test('a HUD that shows, or a card still up, is read as it is', () => {
    expect(hudSettling(hud())).toBe(false);
    expect(hudSettling(hud({ state: 'levelUp', hud: 'none' }))).toBe(false);
  });
});
