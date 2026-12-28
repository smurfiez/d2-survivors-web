// CONTINUE of a run of The Siege (HOR-8617, runSave.ts, siege/siege.ts): an act boss's fall saves the run past him at
// once, into the act of his first red portal with no treat, at the clock his fall stopped; and a checkpoint mid-act
// keeps the Siege clock where it stands, so CONTINUE never brings a boss back nor rewinds the tier.
import { describe, expect, it } from 'vitest';
import type { ClassName } from '../src/game/classes/index.ts';
import { savedRun, type Save } from '../src/game/meta.ts';
import type { RunHost } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { continueDoor, newSiege, noteDepth, readSiegeRun, siegeActCleared, siegePlayed, siegeSaved, siegeTier, type SiegeRun } from '../src/game/siege/siege.ts';
import { siegeRunOf } from '../src/game/online/siegeCheck.ts';
import type { World } from '../src/game/types.ts';

const CLS: ClassName = 'sorceress';

const pastHell = (): Save =>
  ({
    version: 9,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { [CLS]: 'hell' },
    baalSlain: { [CLS]: 'hell' },
    terror: { [CLS]: { open: 6, best: 5, offers: [] } },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
  }) as unknown as Save;

/** A run of The Siege as Game keeps it (Game.ts runHost: its Siege clock as siegeSaved folds it at the world's time). */
function siegeRun(began: number) {
  const save = pastHell();
  const world = { act: 0, time: began, actStart: began, kills: 0, killsFrom: 0, belt: null, player: { revives: 0 }, pickups: [] } as unknown as World & { siege: SiegeRun };
  world.siege = newSiege(false, began);
  const counters = { xp: 0, level: 90, pendingLevelUps: 0, pendingChests: [] as boolean[], buildFullAt: null, continuedAt: 0, pastBaal: 1 } as Record<string, unknown>;
  const build = { level: 90, skills: [], passives: {}, banished: new Set(), attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: [] };
  const host = {
    world,
    build,
    cls: () => CLS,
    difficulty: () => 'hell',
    run: () => ({ ...counters, siege: siegeSaved(world.siege, world.time, world.time) }),
  } as unknown as RunHost;
  const saver = new RunSaver(() => save, host);
  saver.started(CLS, true);
  return { save, world, counters, saver };
}

describe('CONTINUE of a run of The Siege (HOR-8617)', () => {
  it("comes back at the clock a checkpoint left mid-act, never the act's start's", () => {
    const { save, world, saver } = siegeRun(400);
    // Act II begins 10:00 in: the act's start saved there.
    world.time = world.actStart = 1000;
    world.act = 1;
    saver.actBegan(2, 0);
    expect(siegePlayed(savedRun(save, CLS)!.run.siege!, savedRun(save, CLS)!.time)).toBe(600);
    // Five minutes into the act, its tier deeper: a checkpoint keeps the clock where it stands.
    world.time = 1300;
    noteDepth(world.siege, world.time);
    saver.checkpoint();
    const saved = savedRun(save, CLS)!;
    expect(saved.time).toBe(1000);
    expect(siegePlayed(saved.run.siege!, saved.time)).toBe(900);
    expect(siegeTier(saved.run.siege!, saved.time)).toBe(siegeTier(world.siege, 1300));
    expect(saved.run.siege!.deepest).toBe(world.siege.deepest);
    // Read back as a saved run, and the server's reading of a CONTINUE's played time is the same clock.
    expect(readSiegeRun(saved.run.siege)).not.toBeNull();
    expect(siegeRunOf({ heroes: { [CLS]: { run: saved } } }, CLS, 'continue', null)).toEqual({ infernal: false, played: 900, jumps: 0, level: 0 });
  });

  it("is saved past a fallen act boss at once, into his first plain door's act, the clock where his fall stopped it", () => {
    const { save, world, saver } = siegeRun(0);
    world.time = world.actStart = 300;
    world.act = 2;
    saver.actBegan(3, 0);
    // The thief of this act, met or not, goes with it.
    (world as unknown as { thief: unknown }).thief = { act: 2, at: 40 };
    world.time = 600;
    siegeActCleared(world.siege, 300, world.time);
    const doors = [{ act: 0, thief: 60 }, { act: 1 }, { act: 0, cow: true as const }];
    expect(continueDoor(doors)).toEqual({ act: 1 });
    saver.actWon(continueDoor(doors).act + 1);
    let saved = savedRun(save, CLS)!;
    expect(saved.act).toBe(2);
    expect(saved.time).toBe(600);
    expect(saved.run.siege!.acts).toBe(1);
    expect(saved.run.siege!.held).toBeUndefined();
    expect(siegePlayed(saved.run.siege!, saved.time)).toBe(600);
    expect(saved.run.thief).toBeUndefined();
    // Ten minutes at his portals: the checkpoint keeps the same clock and act.
    world.time = 1200;
    saver.checkpoint();
    saved = savedRun(save, CLS)!;
    expect(saved.act).toBe(2);
    expect(siegePlayed(saved.run.siege!, saved.time)).toBe(600);
  });

  it('takes a door with no treat: the roll always has one', () => {
    expect(continueDoor([{ act: 0 }, { act: 2 }, { act: 4 }])).toEqual({ act: 0 });
    expect(continueDoor([{ act: 0, cow: true }, { act: 2, thief: 90 }, { act: 4 }])).toEqual({ act: 4 });
  });

  it('reads a saved clock whose start stands before world time 0', () => {
    expect(readSiegeRun({ infernal: false, began: -120, jumps: 0, acts: 2, deepest: 30 })).toEqual({ infernal: false, began: -120, jumps: 0, acts: 2, deepest: 30 });
  });
});
