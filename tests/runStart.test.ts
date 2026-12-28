import { describe, expect, test } from 'vitest';
import { BankTally } from '../src/game/bankTally.ts';
import { LoadQueue } from '../src/game/deferred.ts';

// HOR-201: what a run's first frame doesn't wait for, and the MonsterBank's tally of looks no monster wore.
describe('LoadQueue', () => {
  test('runs loads straight away while not held', () => {
    const queue = new LoadQueue();
    const ran: string[] = [];
    queue.later(() => ran.push('a'));
    expect(ran).toEqual(['a']);
  });

  test('holds loads until released, then runs them in order, once', () => {
    const queue = new LoadQueue(true);
    const ran: string[] = [];
    queue.later(() => ran.push('sounds'));
    queue.later(() => ran.push('shrines'));
    expect(ran).toEqual([]);
    queue.release();
    expect(ran).toEqual(['sounds', 'shrines']);
    queue.release();
    queue.later(() => ran.push('after'));
    expect(ran).toEqual(['sounds', 'shrines', 'after']);
  });

  test('holds again for the next run', () => {
    const queue = new LoadQueue();
    const ran: string[] = [];
    queue.hold();
    expect(queue.held).toBe(true);
    queue.later(() => ran.push('next'));
    expect(ran).toEqual([]);
    queue.release();
    expect(queue.held).toBe(false);
    expect(ran).toEqual(['next']);
  });

  test('a released load that holds again keeps the rest queued', () => {
    const queue = new LoadQueue(true);
    const ran: string[] = [];
    queue.later(() => {
      ran.push('first');
      queue.hold();
    });
    queue.later(() => ran.push('second'));
    queue.release();
    expect(ran).toEqual(['first']);
    queue.release();
    expect(ran).toEqual(['first', 'second']);
  });
});

describe('BankTally', () => {
  test('counts a stay once, with every mode it fetched', () => {
    const tally = new BankTally();
    tally.fetch('fallen1', 10, true);
    tally.fetch('fallen1', 5, true);
    tally.fetch('fallen1', 0, true);
    expect(tally.looks).toBe(1);
    expect(tally.bytes).toBe(15);
  });

  test('a worn look is not unused; one dropped unworn is', () => {
    const tally = new BankTally();
    tally.fetch('fallen1', 10, true);
    tally.fetch('zombie1', 20, true);
    tally.wear('fallen1');
    tally.drop('fallen1');
    tally.drop('zombie1');
    expect(tally.unused).toBe(1);
    expect(tally.unusedBytes).toBe(20);
    expect(tally.unusedLooks).toEqual(['zombie1']);
    expect(tally.unusedAhead).toBe(0);
  });

  test('tells looks only asked for ahead from required ones, and starts a new stay after a drop', () => {
    const tally = new BankTally();
    tally.fetch('griswold', 30, false);
    tally.drop('griswold');
    tally.fetch('griswold', 30, false);
    tally.fetch('griswold', 0, true);
    tally.drop('griswold');
    expect(tally.looks).toBe(2);
    expect(tally.unused).toBe(2);
    expect(tally.unusedAhead).toBe(1);
    expect(tally.unusedAheadBytes).toBe(30);
    expect(tally.unusedLooks).toEqual(['griswold*', 'griswold']);
  });

  test('wearing or dropping a look it never fetched changes nothing', () => {
    const tally = new BankTally();
    tally.wear('andariel');
    tally.drop('andariel');
    expect(tally.unused).toBe(0);
    expect(tally.looks).toBe(0);
  });

  test('keeps the peak over the run and in each act', () => {
    const tally = new BankTally();
    tally.hold(0, 100);
    tally.hold(0, 80);
    tally.hold(1, 60);
    tally.hold(1, 120);
    expect(tally.peak).toBe(120);
    expect(tally.actPeaks).toEqual([100, 120]);
  });
});
