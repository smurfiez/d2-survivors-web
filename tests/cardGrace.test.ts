// HOR-3652: a player tapping non-stop to walk took level-up cards they never meant to, and a gamepad's A or a
// belt key pressed for the run did the same. For 1.2 s after the cards appear nothing picks one, and a press already
// held as they came never does.
import { expect, test } from 'vitest';
import { CARD_GRACE_MS, CardGrace } from '../src/game/keyRoute.ts';

test('the grace is 1.2 s', () => {
  expect(CARD_GRACE_MS).toBe(1200);
});

test('a click picks only from a press that began after the grace', () => {
  let clock = 1000;
  const grace = new CardGrace(() => clock);
  grace.open();
  // A tap 1.1 s in, and its click: nothing.
  clock = 2100;
  grace.press();
  expect(grace.click()).toBe(false);
  // Its click lands after the grace: still nothing, the press began inside it.
  clock = 2300;
  expect(grace.click()).toBe(false);
  // A fresh tap after it picks.
  grace.press();
  expect(grace.click()).toBe(true);
});

test('a press held down as the cards appear never picks', () => {
  let clock = 0;
  const grace = new CardGrace(() => clock);
  // The finger went down on the run, then the cards came: no pointerdown since, so its lift picks nothing however late.
  clock = 500;
  grace.open();
  clock = 5000;
  expect(grace.click()).toBe(false);
});

test('a reroll or banish redraws the cards with a grace of its own', () => {
  let clock = 0;
  const grace = new CardGrace(() => clock);
  grace.open();
  clock = 1500;
  grace.press();
  expect(grace.click()).toBe(true);
  grace.open();
  expect(grace.click()).toBe(false);
  clock = 2000;
  grace.press();
  expect(grace.click()).toBe(false);
});

test('a key picks only when pressed after the grace', () => {
  let clock = 100;
  const grace = new CardGrace(() => clock);
  grace.open();
  clock = 100 + CARD_GRACE_MS - 1;
  expect(grace.key()).toBe(false);
  clock = 100 + CARD_GRACE_MS;
  expect(grace.key()).toBe(true);
});
