// A replay's checkpoints met against the world the run's batches were taken from (tools/replay/play.ts, HOR-7724). Two
// honest beta runs (14 Nov) were refused by the replay's own checking, not by anything the runs did:
// - A player's rAb1: a full batch ended on the tick the act's red portal took her, and the act's end batch followed at
//   that tick with 0 ticks and the same checksum. The replay met the first, awaited her items' hashes while the page's
//   travel went on (the veil, the next act), then read the world again for the second: "act 2: the world's checksum
//   differs from batch 20's".
// - A player's rAa4: at Baal's portal's tick she bought from Charsi's wares and chose CONTINUE TO NIGHTMARE, all in
//   act 5's tail, and three batches went meanwhile, each with 0 ticks and the world as the tail had left it so far. The
//   replay checked only once the whole tail had played: "act 5: the world's checksum differs from batch 185's".
// Both runs agree on every act with these rules, replayed on their own build (HOR-7724's comments).
// And the race they lost runs on real time (HOR-8133): an item's hash settles on a thread pool while the page's timers
// fire a macrotask at a time, so a box busy with other jobs lost it where an idle Mac won it. A player's rAa5x, on
// 263c99118's replay, was proven by three of the box's jobs and refused by three ("batch 705"); a real wait after each
// hash refused it every time, and HOR-7724's rules proved it every time. `realTime` (D2S_REPLAY_YIELD) makes those waits
// longer at will, for check.ts's --replay-yield.
import { describe, expect, it } from 'vitest';

type Check = { tick: number; sum: number; batch: { n: number } };
type CheckpointsOf = new (checks: readonly Check[]) => { pending: Check[]; meet(tick: number, world: () => number, met: (c: Check) => unknown): Promise<Check | null> };
type ReplayTail = (tail: readonly unknown[], play: { command(c: unknown): void; check(): Promise<boolean>; after(): Promise<void> }) => Promise<{ failed: string } | 'parted' | null>;
const { Checkpoints, replayTail, realTime, WINDOW } = (await import('../tools/replay/play.ts' as string)) as { Checkpoints: CheckpointsOf; replayTail: ReplayTail; realTime: <T>(work: Promise<T>) => Promise<T>; WINDOW: number };

/** A turn of the page's event loop: its timers run (a travel's veil, an act's load), as while an item's hash awaits. */
const aTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The page's world as the replay reads it: a checksum, and how often it was read. */
function page(sum: number) {
  const w = { sum, reads: 0, read: () => (w.reads++, w.sum) };
  return w;
}

describe("an act's checkpoints", () => {
  it("meets every checkpoint due at a tick against the one world, though the page's travel moves it on meanwhile (rAb1)", async () => {
    const world = page(0xa11ce);
    // Batch 19, a full one, ended on the tick the portal took her; batch 20, the act's end, 0 ticks at that tick.
    const checks = new Checkpoints([
      { tick: 930, sum: 0xa11ce, batch: { n: 19 } },
      { tick: 930, sum: 0xa11ce, batch: { n: 20 } },
    ]);
    // The tick began the travel: the next act's world comes as soon as the page's timers run.
    setTimeout(() => (world.sum = 0xbeef), 0);
    const met: number[] = [];
    const missed = await checks.meet(930, world.read, async (c) => {
      met.push(c.batch.n);
      await aTurn();
    });
    expect(missed).toBeNull();
    expect(met).toEqual([19, 20]);
    expect(checks.pending).toEqual([]);
    expect(world.sum).toBe(0xbeef);
    expect(world.reads).toBe(1);
  });

  it("reads the world only when a checkpoint is due, and parts only WINDOW ticks past one it can't meet", async () => {
    const world = page(1);
    const checks = new Checkpoints([{ tick: 100, sum: 2, batch: { n: 4 } }]);
    expect(await checks.meet(99, world.read, () => {})).toBeNull();
    expect(world.reads).toBe(0);
    // Within the window a frame's catch-up may still bring it.
    expect(await checks.meet(100 + WINDOW - 1, world.read, () => {})).toBeNull();
    expect(checks.pending).toHaveLength(1);
    expect(await checks.meet(100 + WINDOW, world.read, () => {})).toMatchObject({ batch: { n: 4 } });
  });

  it('meets the first of two due and holds the second where the world is still on its way to it', async () => {
    const world = page(5);
    const checks = new Checkpoints([
      { tick: 10, sum: 5, batch: { n: 1 } },
      { tick: 10, sum: 6, batch: { n: 2 } },
    ]);
    expect(await checks.meet(10, world.read, () => {})).toBeNull();
    expect(checks.pending.map((c) => c.batch.n)).toEqual([2]);
    world.sum = 6;
    expect(await checks.meet(11, world.read, () => {})).toBeNull();
    expect(checks.pending).toEqual([]);
  });
});

describe("an act's tail", () => {
  /** Charsi's wares after Baal: each buy changes the world (the rank on her hero), CONTINUE's travel moves it on. */
  function baalsScreen() {
    const world = page(0);
    const commands = ['buy', 'buy', 'buy', 'buy', 'onward'];
    const command = (c: unknown) => {
      if (c === 'buy') world.sum++;
      // The way on begins the next difficulty's travel, which the page's timers carry on with.
      if (c === 'onward') {
        world.sum = 100;
        setTimeout(() => (world.sum = 200), 0);
      }
    };
    return { world, commands, command };
  }

  it('meets the batches that went between its commands, each against the world the tail had left by then (rAa4)', async () => {
    const { world, commands, command } = baalsScreen();
    // The act's last tick is 900: after the 2nd buy, the 4th, and CONTINUE.
    const checks = new Checkpoints([
      { tick: 900, sum: 2, batch: { n: 185 } },
      { tick: 900, sum: 4, batch: { n: 186 } },
      { tick: 900, sum: 100, batch: { n: 187 } },
    ]);
    const met: number[] = [];
    const check = async () => !(await checks.meet(900, world.read, (c) => met.push(c.batch.n)));
    expect(await replayTail(commands, { command, check, after: aTurn })).toBeNull();
    expect(met).toEqual([185, 186, 187]);
    expect(checks.pending).toEqual([]);
  });

  it('says a command that throws, and stops where a checkpoint parts', async () => {
    const { world, command } = baalsScreen();
    const failing = (c: unknown) => {
      if (c === 'gone') throw new Error('no such item');
      command(c);
    };
    expect(await replayTail(['buy', 'gone', 'buy'], { command: failing, check: async () => true, after: aTurn })).toEqual({ failed: 'no such item' });
    expect(world.sum).toBe(1);
    let checked = 0;
    expect(await replayTail(['buy', 'buy', 'buy'], { command, check: async () => ++checked < 2, after: aTurn })).toBe('parted');
    expect(checked).toBe(2);
  });
});

describe("the replay's waits on real time (HOR-8133)", () => {
  /** The page's clock as boot.ts's pump turns it: one of its timers a macrotask, counted, till stopped. */
  function pump() {
    const p = { turns: 0, on: true };
    void (async () => {
      while (p.on) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        p.turns++;
      }
    })();
    return p;
  }

  it('gives the page D2S_REPLAY_YIELD more turns of its clock after each, and none by default', async () => {
    const was = process.env.D2S_REPLAY_YIELD;
    try {
      delete process.env.D2S_REPLAY_YIELD;
      const idle = pump();
      expect(await realTime(Promise.resolve('hash'))).toBe('hash');
      idle.on = false;
      expect(idle.turns).toBe(0);
      process.env.D2S_REPLAY_YIELD = '20';
      const busy = pump();
      expect(await realTime(Promise.resolve('hash'))).toBe('hash');
      busy.on = false;
      expect(busy.turns).toBeGreaterThanOrEqual(19);
    } finally {
      if (was === undefined) delete process.env.D2S_REPLAY_YIELD;
      else process.env.D2S_REPLAY_YIELD = was;
    }
  });

  it("meets an act's end batch against the world its full batch was met in, however long the hash between them takes (rAa5x)", async () => {
    const was = process.env.D2S_REPLAY_YIELD;
    process.env.D2S_REPLAY_YIELD = '20';
    try {
      const world = page(0x705);
      // Batch 704 ended on the tick Baal's way onward began the travel; batch 705, the act's end, 0 ticks at that tick.
      const checks = new Checkpoints([
        { tick: 11953, sum: 0x705, batch: { n: 704 } },
        { tick: 11953, sum: 0x705, batch: { n: 705 } },
      ]);
      // The travel's timers, a few turns of the page's clock in: Nightmare's world by the time a slow hash is in.
      let turns = 0;
      const travel = async () => {
        while (turns++ < 5) await new Promise<void>((resolve) => setImmediate(resolve));
        world.sum = 0x2;
      };
      void travel();
      const missed = await checks.meet(11953, world.read, () => realTime(Promise.resolve('hash')));
      expect(missed).toBeNull();
      expect(checks.pending).toEqual([]);
      expect(world.sum).toBe(0x2);
      expect(world.reads).toBe(1);
    } finally {
      if (was === undefined) delete process.env.D2S_REPLAY_YIELD;
      else process.env.D2S_REPLAY_YIELD = was;
    }
  });
});
