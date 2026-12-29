import { describe, expect, test, vi } from 'vitest';
import { judge, type ReplayVerdict, type RunClaims } from '../online/src/replayJob.ts';
import { newBuild, rollChoices, wantsSecondPick, type Build } from '../src/game/upgrades.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { seededRandom } from '../src/game/simRandom.ts';
import { drawWith } from '../src/game/simRandom.ts';
import { seedRandom } from './random.ts';

function baseVerdict(over: Partial<ReplayVerdict> = {}): ReplayVerdict {
  return {
    v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 10, xp: 5,
    faults: [], essences: {}, goldDelta: 10, ticks: 300, seconds: 1, bootSeconds: 0, maxRssMB: 1, ...over,
  };
}
function claims(over: Partial<RunClaims> = {}): RunClaims {
  return { upTo: 1, items: [], gold: 10, xp: 5, died: null, tail: false, ...over };
}

describe('offer/epoch seed faults and forged deltas', () => {
  test('clean match passes with faults: []', () => {
    expect(judge(baseVerdict(), claims())).toEqual({ kind: 'proven', acts: [1], died: null });
  });
  test('seed fault codes are hard-rejected', () => {
    for (const fault of ['epoch_seed_mismatch', 'offer_seed_mismatch']) {
      const r = judge(baseVerdict({ faults: [fault] }), claims());
      expect(r.kind).toBe('refused');
      if (r.kind === 'refused') expect(r.why).toContain(fault);
    }
  });
  test('forged essence and gold claims are refused', () => {
    const essence = judge(baseVerdict({ essences: { terror: 1 } }), claims({ essences: { terror: 2 } }));
    expect(essence.kind).toBe('refused');
    if (essence.kind === 'refused') expect(essence.why).toContain('essence');
    const gold = judge(baseVerdict({ goldDelta: 5 }), claims({ gold: 9 }));
    expect(gold.kind).toBe('refused');
    if (gold.kind === 'refused') expect(gold.why).toContain('gold');
  });
});


describe('seeded offer rolls never touch the global simRandom stream', () => {
  function amazonFull(): Build {
    const kit = kitFor('amazon')!;
    const held = [
      ['magicArrow', 8], ['fireArrow', 8], ['jab', 8], ['impale', 8], ['powerStrike', 8], ['poisonJavelin', 8],
    ] as const;
    return { ...newBuild(kit), level: 40, skills: held.map(([id, level]) => ({ id, level, cooldown: 0 })) };
  }

  test('a full build drawing a respec uses the offered random stream, not simRandom', () => {
    const globalCalls = vi.fn(() => 0.5);
    drawWith(globalCalls);
    try {
      const a = rollChoices(amazonFull(), 100, undefined, 'hell', undefined, undefined, false, seededRandom(7));
      const b = rollChoices(amazonFull(), 100, undefined, 'hell', undefined, undefined, false, seededRandom(7));
      expect(globalCalls).not.toHaveBeenCalled();
      expect(a).toEqual(b);
      expect(a.some((c) => c.type === 'respec')).toBe(true);
    } finally {
      drawWith(null);
    }
  });

  test('wantsSecondPick uses the supplied random stream for its first-choice cards', () => {
    const hell = { ...newBuild(kitFor('sorceress')!, 'hell'), skills: [{ id: 'fireBolt' as const, level: 1, cooldown: 0 }] };
    const globalCalls = vi.fn(() => 0.5);
    drawWith(globalCalls);
    try {
      expect(wantsSecondPick(hell, 'hell', seededRandom(11))).toBe(true);
      expect(globalCalls).not.toHaveBeenCalled();
    } finally {
      drawWith(null);
    }
  });

  test('the default stream remains simRandom when no random is supplied', () => {
    const hell = { ...newBuild(kitFor('sorceress')!, 'hell'), skills: [{ id: 'fireBolt' as const, level: 1, cooldown: 0 }] };
    seedRandom(11);
    expect(wantsSecondPick(hell, 'hell')).toBe(true);
  });
});

describe('Game.offerLevelUp consumes pendingLevelUps and slotPicks before requesting offer seed', () => {
  async function loadGameProto() {
    (globalThis as Record<string, unknown>).window ??= globalThis;
    (globalThis as Record<string, unknown>).document ??= { hidden: false };
    const { Game } = await import('../src/game/Game.ts');
    return Game.prototype as unknown as Record<string, unknown>;
  }

  test('decrements pendingLevelUps synchronously before requestOfferSeed() runs and ignores re-entrant calls while waiting', async () => {
    const proto = await loadGameProto();
    let resolveSeed!: (seed: number) => void;
    const seenAtRequest: Array<{ pendingLevelUps: number; slotPicks: string[]; state: string }> = [];
    const run = {
      over: false,
      requestOfferSeed: vi.fn(() => {
        seenAtRequest.push({
          pendingLevelUps: game.hero.pendingLevelUps,
          slotPicks: [...game.hero.slotPicks],
          state: game.state,
        });
        return new Promise<number>((resolve) => {
          resolveSeed = resolve;
        });
      }),
    };
    const showSpy = vi.fn();
    const hero = { pendingLevelUps: 2, slotPicks: [] as string[] };
    const game = Object.create(proto) as any;
    Object.defineProperty(game, 'hero', { value: hero, configurable: true });
    Object.assign(game, {
      onlineRun: run,
      replayMode: false,
      offerSeedWaiting: false,
      stateNow: 'playing',
      input: { release: () => {} },
      through: (fn: () => void) => fn(),
      showLevelUpOffers: showSpy,
    });

    game.offerLevelUp();

    expect(run.requestOfferSeed).toHaveBeenCalledTimes(1);
    expect(seenAtRequest).toEqual([{ pendingLevelUps: 1, slotPicks: [], state: 'levelUp' }]);
    expect(game.offerSeedWaiting).toBe(true);

    // Re-entrant call while waiting for the offer seed must not double-decrement or re-request.
    game.offerLevelUp();
    expect(run.requestOfferSeed).toHaveBeenCalledTimes(1);
    expect(game.hero.pendingLevelUps).toBe(1);

    resolveSeed(12345);
    await Promise.resolve();
    await Promise.resolve();

    expect(game.offerSeedWaiting).toBe(false);
    expect(showSpy).toHaveBeenCalledWith(12345, undefined);
    expect(game.hero.pendingLevelUps).toBe(1);
  });

  test('shifts slotPicks synchronously before requestOfferSeed() runs and passes the shifted fill to showLevelUpOffers', async () => {
    const proto = await loadGameProto();
    let resolveSeed!: (seed: number) => void;
    const seenAtRequest: Array<{ pendingLevelUps: number; slotPicks: string[] }> = [];
    const run = {
      over: false,
      requestOfferSeed: vi.fn(() => {
        seenAtRequest.push({
          pendingLevelUps: game.hero.pendingLevelUps,
          slotPicks: [...game.hero.slotPicks],
        });
        return new Promise<number>((resolve) => {
          resolveSeed = resolve;
        });
      }),
    };
    const showSpy = vi.fn();
    const hero = { pendingLevelUps: 2, slotPicks: ['first', 'skill'] };
    const game = Object.create(proto) as any;
    Object.defineProperty(game, 'hero', { value: hero, configurable: true });
    Object.assign(game, {
      onlineRun: run,
      replayMode: false,
      offerSeedWaiting: false,
      stateNow: 'playing',
      input: { release: () => {} },
      through: (fn: () => void) => fn(),
      showLevelUpOffers: showSpy,
    });

    game.offerLevelUp();

    expect(seenAtRequest).toEqual([{ pendingLevelUps: 2, slotPicks: ['skill'] }]);

    // Re-entrant call while waiting must not shift the next slotPick.
    game.offerLevelUp();
    expect(game.hero.slotPicks).toEqual(['skill']);
    expect(game.hero.pendingLevelUps).toBe(2);

    resolveSeed(67890);
    await Promise.resolve();
    await Promise.resolve();

    expect(showSpy).toHaveBeenCalledWith(67890, 'first');
  });
});
