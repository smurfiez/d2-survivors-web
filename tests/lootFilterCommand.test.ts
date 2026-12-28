// A LOOT FILTER change as an online run logs it (HOR-9443, lootFilter.ts lootCommand): a kept card's KEEP or SELL as its
// key and choice, the lines alone without KEEP and SELL's lists, the whole filter otherwise; and a replay making the same
// filter from it (lootCommanded). 15 Dec, live: each KEEP or SELL logged the whole filter, a screen held the run while a
// player marked cards for ten minutes, the commands piled into one turn past a batch's body, the run's end was refused,
// and her Hardcore hero was locked a day.
import { describe, expect, test } from 'vitest';
import { lootCommand, lootCommanded, withTwinKey, type LootFilter, type TwinChoice } from '../src/game/lootFilter.ts';
import { TurnWriter } from '../src/game/inputLog.ts';
import { stableJson } from '../online/src/saveHash.ts';

const names = Array.from({ length: 400 }, (_, i) => `The Unique Item Number ${i}`);
const STILL = { move: { x: 0, y: 0 } };

/** The bytes one held turn of `commands` writes in the run's log (inputLog.ts TurnWriter, as Game.ts logCommand logs them). */
function turnBytes(commands: { game: string; args: unknown[] }[]): number {
  const w = new TurnWriter();
  w.write(STILL as never, commands as never);
  return w.bytes().length;
}

describe('a LOOT FILTER change as a run logs it', () => {
  test("a kept card's KEEP, SELL or LINE is its key and choice, and a replay makes the same filter of it", () => {
    let filter: LootFilter = { collected: 'hidesell', keepAll: names.slice(0, 300).sort(), sellAll: names.slice(300, 350).sort() };
    const choices: TwinChoice[] = ['keep', 'sell', 'line'];
    for (let i = 0; i < 200; i++) {
      const next = withTwinKey(filter, names[(i * 37) % names.length], choices[i % 3]);
      const command = lootCommand(filter, next);
      if (stableJson(next) !== stableJson(filter)) expect(command[0]).toBe('lootTwin');
      const [call, ...args] = command;
      expect(stableJson(lootCommanded(filter, call, args))).toBe(stableJson(next));
      filter = next;
    }
  });

  test("the lines alone go without KEEP and SELL's lists; a change of both, whole", () => {
    const filter: LootFilter = { collected: 'hidesell', keepAll: names.slice(0, 300).sort(), sellAll: ['Ethereal Edge'] };
    const rules: LootFilter = { ...filter, collected: 'pick', magic: 'sell' };
    const [call, ...args] = lootCommand(filter, rules);
    expect(call).toBe('lootRules');
    expect(JSON.stringify(args).length).toBeLessThan(100);
    expect(stableJson(lootCommanded(filter, call, args))).toBe(stableJson(rules));
    // A preset taken with its lists emptied: the whole filter.
    const whole: LootFilter = { collected: 'pick' };
    const again = lootCommand(filter, whole);
    expect(again[0]).toBe('lootFilter');
    expect(stableJson(lootCommanded(filter, again[0], again.slice(1)))).toBe(stableJson(whole));
  });

  test('ten minutes of marking cards while a screen holds the run stays a small turn', () => {
    let filter: LootFilter = { collected: 'hidesell', keepAll: names.slice(0, 300).sort() };
    const logged: { game: string; args: unknown[] }[] = [];
    const whole: { game: string; args: unknown[] }[] = [];
    for (let i = 0; i < 100; i++) {
      const next = withTwinKey(filter, names[300 + i], i % 2 ? 'keep' : 'sell');
      const [game, ...args] = lootCommand(filter, next);
      logged.push({ game, args });
      whole.push({ game: 'lootFilter', args: [next] });
      filter = next;
    }
    // Before: the whole filter each time, past a batch's 768 KB body (base64) in one turn.
    expect((turnBytes(whole) * 4) / 3).toBeGreaterThan(768 * 1024);
    // Now: a few KB.
    expect(turnBytes(logged)).toBeLessThan(8 * 1024);
  });

  test("a command that doesn't read sets nothing", () => {
    expect(lootCommanded({}, 'lootTwin', [42, 'keep'])).toBeNull();
    expect(lootCommanded({}, 'lootTwin', ['Shako', 'burn'])).toBeNull();
    expect(lootCommanded({}, 'lootTwin', ['x'.repeat(65), 'keep'])).toBeNull();
    expect(lootCommanded({}, 'lootRules', [null])).toBeNull();
  });
});
