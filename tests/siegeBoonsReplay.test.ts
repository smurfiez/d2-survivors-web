// HOR-8155: The Siege's boons online. Each pick, reroll, skip and banish is a command of the boon screen's
// (commands.ts SCREEN_CALLS.boons), its hand drawn from the run's seeded numbers as the level-up's cards are. A run with
// boons is played with a player at the cards, its commands logged as Game's door logs them (by tick, screen, call and
// arguments, encoded as the act's input log holds them), then played again from the same seed with only the log
// pressing the buttons: the boons and every frame's checksum agree. A replay of another seed, or of a log with a press
// taken out, parts.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { checksum } from '../src/game/checksum.ts';
import { decodeArgs, encodeArgs, SCREEN_CALLS, type Command, type ItemIndex } from '../src/game/commands.ts';
import type { LevelUpActions } from '../src/game/hud.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { minionsOf } from '../src/game/minions.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { boonCharm, boonKills, newBoons, saveBoons, type BoonState } from '../src/game/siege/boons.ts';
import { offerRunLevel } from '../src/game/siege/boonsRun.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 30;
const NO_ITEMS: ItemIndex = { refOf: () => null, find: () => null };

interface Logged {
  tick: number;
  command: Command;
}

/**
 * Plays `seconds` of a Sorceress's run with boons: kills come at a hero's pace and fill the bar, each run level's hand
 * shows as the run would show it, and the world plays the boons she wears. With `player`, it presses the buttons and
 * the log takes each press; without, the log's presses are pressed at their ticks, as a replay does.
 */
function run(seed: number, seconds: number, player: ((hand: number, actions: LevelUpActions, boons: BoonState) => void) | null, log: Logged[] = []) {
  useSimRandom(new SimRandom(seed));
  const world: World = castWorld('sorceress', [dummy(60, 0), dummy(90, 30), dummy(90, -30), dummy(150, 0), dummy(-70, 50)]);
  for (const e of world.enemies) e.life = e.maxLife = 1e7;
  const boons = newBoons('sorceress', { ranks: { rerolls: 1, banishes: 1 } } as never);
  let worn: Item | null = null;
  let open: LevelUpActions | null = null;
  let hands = 0;
  let tick = 0;
  const sums: string[] = [];
  const wear = () => {
    // As Game.refreshGear: the old charm's totals off, the new one's on.
    const p = world.player;
    if (worn) applyGear(p, gearTotals({}, [worn]), -1);
    worn = boonCharm(boons);
    if (worn) applyGear(p, gearTotals({}, [worn]), 1);
    syncPassives(p, {});
  };
  // Game.logged: each press of a SCREEN_CALLS button goes into the log, then is done.
  const door = (actions: LevelUpActions): LevelUpActions => {
    const out = { ...actions };
    for (const call of SCREEN_CALLS.boons) {
      const fn = actions[call] as (...a: unknown[]) => void;
      (out as Record<string, unknown>)[call] = (...args: unknown[]) => {
        if (player) log.push({ tick, command: { screen: 'boons', call, args: encodeArgs(args, NO_ITEMS) } });
        fn(...args);
      };
    }
    return out;
  };
  const host = {
    player: world.player,
    kit: {} as never,
    showCards: (_views: unknown, _counts: unknown, actions: LevelUpActions) => void (open = door(actions)),
    wear,
    closed: () => void (open = null),
  };
  let next = 0;
  for (; tick < seconds / DT; tick++) {
    // A hero's pace: 1,400 kills a minute, so a run level about every 20-40 s at the bar's 400 (HOR-8726).
    boonKills(boons, tick % 3 === 0 ? 2 : 0);
    while (boons.owed > 0 && !open && offerRunLevel(boons, host)) {
      hands++;
      if (player) {
        while (open) player(hands, open, boons);
      } else {
        while (open && log[next]?.tick === tick) {
          const { command } = log[next++];
          if (!('screen' in command)) continue;
          const act = (open as unknown as Record<string, (...a: unknown[]) => void>)[command.call];
          act(...decodeArgs(command.args, NO_ITEMS));
        }
        if (open) throw new Error(`the replay's hand ${hands} at tick ${tick} waits on a press the log doesn't have`);
      }
    }
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateGearSkills(world, DT);
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    world.time += DT;
    runTimers(world);
    sums.push(JSON.stringify(checksum(world, { allies: minionsOf(world) })) + JSON.stringify(saveBoons(boons)));
  }
  return { boons: saveBoons(boons), sums, log };
}

/** A player at the cards: the first hand rerolled, the second's middle card banished, the fourth skipped, else a pick by the hand. */
const chooser = (hand: number, actions: LevelUpActions, boons: BoonState) => {
  if (hand === 1 && boons.rerolls === 3) return actions.reroll();
  if (hand === 2 && boons.banishes === 3) return actions.banish(1);
  if (hand === 4 && boons.skips === 2) return actions.skip();
  actions.pick(hand % 3);
};

describe("a run with The Siege's boons and its replay agree (HOR-8155)", () => {
  test('the log presses the same buttons at the same ticks: the same boons, the same world every frame', { timeout: 60000 }, () => {
    const played = run(41, 150, chooser);
    expect(played.boons.level).toBeGreaterThanOrEqual(5);
    expect(played.boons.picks.length).toBeGreaterThanOrEqual(3);
    expect(played.boons.rerolls).toBe(2);
    expect(played.boons.banished).toHaveLength(1);
    expect(played.boons.skips).toBe(1);
    expect(played.log.map((l) => (l.command as { call: string }).call)).toContain('reroll');
    // The commands go through JSON as the act's log holds them.
    const log = JSON.parse(JSON.stringify(played.log)) as Logged[];
    const replayed = run(41, 150, null, log);
    expect(replayed.boons).toEqual(played.boons);
    expect(replayed.sums).toEqual(played.sums);
  });

  test('another seed draws other hands: the same log never replays it into the same run', { timeout: 60000 }, () => {
    const played = run(41, 60, chooser);
    let other: ReturnType<typeof run> | null = null;
    try {
      other = run(42, 60, null, JSON.parse(JSON.stringify(played.log)));
    } catch {
      other = null;
    }
    expect(other?.sums).not.toEqual(played.sums);
  });

  test('a log missing a press parts from the run, or leaves the replay waiting at the cards: refused either way', { timeout: 60000 }, () => {
    const played = run(41, 90, chooser);
    const calls = played.log.map((l) => (l.command as { call: string }).call);
    // Without its banish, the hand's pick lands on another hand: other boons, another world.
    const banish = calls.indexOf('banish');
    expect(banish).toBeGreaterThan(-1);
    expect(run(41, 90, null, played.log.filter((_, i) => i !== banish)).sums).not.toEqual(played.sums);
    // Without a pick, the hand waits on a press the log doesn't have.
    const pick = calls.indexOf('pick');
    expect(() => run(41, 90, null, played.log.filter((_, i) => i !== pick))).toThrow(/waits on a press/);
  });
});
