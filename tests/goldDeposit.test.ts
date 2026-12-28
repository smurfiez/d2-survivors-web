// HOR-411: the run's gold (the HUD's) visibly goes into the bank (Charsi's purse, the inventory's gold box) at the
// run's end and at her wares after Baal.
import { describe, expect, test } from 'vitest';
import { DEPOSIT_DELAY, DEPOSIT_TIME, depositDone, Deposits, stillToMove } from '../src/game/goldDeposit.ts';

const ms = (seconds: number) => seconds * 1000;

describe('stillToMove', () => {
  test('all of it waits a moment, then it counts across to nothing', () => {
    expect(stillToMove(500, 0)).toBe(500);
    expect(stillToMove(500, DEPOSIT_DELAY)).toBe(500);
    const half = stillToMove(500, DEPOSIT_DELAY + DEPOSIT_TIME / 2);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(500);
    expect(stillToMove(500, DEPOSIT_DELAY + DEPOSIT_TIME)).toBe(0);
    expect(depositDone(DEPOSIT_DELAY + DEPOSIT_TIME)).toBe(true);
  });

  test('it only ever goes down', () => {
    let last = Infinity;
    for (let t = 0; t <= DEPOSIT_DELAY + DEPOSIT_TIME; t += 0.05) {
      const left = stillToMove(1234, t);
      expect(left).toBeLessThanOrEqual(last);
      last = left;
    }
  });
});

describe('Deposits', () => {
  test("the run's end: the HUD counts down to nothing, and Charsi's window then shows as much arriving, once", () => {
    const d = new Deposits();
    expect(d.shown(1234, 0)).toBe(1234);
    expect(d.deposit(1234, 0)).toBe(1234);
    expect(d.shown(1234, 0)).toBe(1234);
    expect(d.shown(1234, ms(DEPOSIT_DELAY + DEPOSIT_TIME / 2))).toBeLessThan(1234);
    expect(d.shown(1234, ms(DEPOSIT_DELAY + DEPOSIT_TIME))).toBe(0);
    expect(d.arrive()).toBe(1234);
    expect(d.arrive()).toBe(0);
  });

  test("Charsi's after Baal, then on into Nightmare: only what's found after goes in at the end", () => {
    const d = new Deposits();
    d.deposit(800, 0);
    expect(d.arrive()).toBe(800);
    // Found in Nightmare after: the HUD shows that, not what went in at Charsi's.
    expect(d.shown(950, ms(10))).toBe(150);
    expect(d.deposit(950, ms(20))).toBe(150);
    expect(d.shown(950, ms(30))).toBe(0);
    expect(d.arrive()).toBe(150);
  });

  test('nothing found, nothing moves', () => {
    const d = new Deposits();
    expect(d.deposit(0, 0)).toBe(0);
    expect(d.moving).toBeNull();
    expect(d.arrive()).toBe(0);
  });

  test('a new run starts with nothing gone in', () => {
    const d = new Deposits();
    d.deposit(300, 0);
    d.reset();
    expect(d.shown(40, 0)).toBe(40);
    expect(d.arrive()).toBe(0);
  });
});
