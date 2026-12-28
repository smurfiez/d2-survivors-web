// HOR-9432: the training ground's kept result. A is frozen with its setup, seconds and leading skills; B is read over
// as many seconds, a percentage only when the two are comparable, and what differs between them marked.
import { describe, expect, test } from 'vitest';
import { compare, compareRows, differences, keepResult, keptResultNote, KEEP_MIN, newSample, notComparable, noteHit, noteSetup, SETTLE, windowOpens, type Measure, type TrainingSetup } from '../src/game/trainingCompare.ts';

const SETUP: TrainingSetup = { kind: 'hellbovine', count: 10, tier: 50, undying: false };

function measure(seconds: number, damage: number, over: Partial<Measure> = {}): Measure {
  const sample = newSample();
  noteHit(sample, 0.5);
  noteSetup(sample, 0, []);
  return { seconds, damage, setup: { ...SETUP }, sample, ...over };
}

describe('keeping A', () => {
  test('freezes its DPS over its own seconds, its setup and its leading skills', () => {
    const a = keepResult(measure(30, 300_000), ['Blizzard', 'Frozen Orb', 'Glacial Spike', 'Ice Bolt']);
    expect(a.dps).toBe(10_000);
    expect(a.seconds).toBe(30);
    expect(a.setup).toEqual(SETUP);
    expect(a.leading).toEqual(['Blizzard', 'Frozen Orb', 'Glacial Spike']);
  });

  test("is a copy: changing the live setup or sample afterwards doesn't change it", () => {
    const m = measure(30, 300_000);
    const a = keepResult(m, []);
    m.setup.tier = 1;
    noteSetup(m.sample, 5, ['battleOrders']);
    expect(a.setup.tier).toBe(50);
    expect(a.summons).toBe(0);
    expect(a.effects).toEqual([]);
  });

  test('needs a few seconds of meter first', () => {
    expect(KEEP_MIN).toBeGreaterThanOrEqual(5);
  });

  test('a window opens SETTLE seconds past its first hit, never before one: a cold A and a mid-fight B both skip their ramp', () => {
    const s = newSample();
    expect(windowOpens(s, 60)).toBe(false);
    noteHit(s, 1.5);
    expect(windowOpens(s, 1.5 + SETTLE - 0.01)).toBe(false);
    expect(windowOpens(s, 1.5 + SETTLE)).toBe(true);
    expect(SETTLE).toBeGreaterThanOrEqual(2);
  });

  test("its note says the DPS, the seconds and the leading skills", () => {
    expect(keptResultNote(keepResult(measure(30.4, 304_000), ['Blizzard', 'Frozen Orb']))).toBe('10k over 30s · Blizzard · Frozen Orb');
    expect(keptResultNote(keepResult(measure(12, 0), []))).toBe('0 over 12s');
  });
});

describe('what makes A and B not comparable', () => {
  const a = keepResult(measure(30, 300_000), []);
  test('the same setup is comparable', () => {
    expect(notComparable(a, { ...SETUP })).toBeNull();
  });
  test('each change of the dummies says which, in a few words', () => {
    expect(notComparable(a, { ...SETUP, kind: 'deathmauler1' })).toBe('other target');
    expect(notComparable(a, { ...SETUP, count: 5 })).toBe('other count');
    expect(notComparable(a, { ...SETUP, count: 'boss' })).toBe('boss or not');
    expect(notComparable(a, { ...SETUP, tier: 1 })).toBe('other tier');
    expect(notComparable(a, { ...SETUP, undying: true })).toBe('unkillable or not');
  });
  test('an A that dealt nothing has no percentage to give', () => {
    expect(notComparable(keepResult(measure(30, 0), []), SETUP)).toBe('no damage kept');
  });
});

describe('B over an equal window', () => {
  const a = keepResult(measure(30, 300_000), []);
  test('before it has run as long as A: how far it is, no number or percentage', () => {
    const c = compare(a, measure(12, 132_000), null);
    expect(c).toEqual({ state: 'running', seconds: 12 });
  });
  test("once frozen at A's seconds: its DPS over them and the change", () => {
    // The live meter has run on past A's 30 seconds; the frozen measure is what counts.
    const c = compare(a, measure(45, 900_000), measure(30, 330_000));
    expect(c.state).toBe('done');
    if (c.state !== 'done') return;
    expect(c.dps).toBe(11_000);
    expect(c.change).toBeCloseTo(0.1, 9);
  });
  test("a B that deals nothing: its window opens once A's seconds pass with no hit, and ends as a 0 result", () => {
    const quiet = newSample();
    // No kept result (A's own window): it waits for a first hit.
    expect(windowOpens(quiet, 1000)).toBe(false);
    // B's: open at A's seconds with no hit, not before.
    expect(windowOpens(quiet, 29.9, 30)).toBe(false);
    expect(windowOpens(quiet, 30, 30)).toBe(true);
    // A hit came: SETTLE past it, as A's.
    noteHit(quiet, 2);
    expect(windowOpens(quiet, 2 + SETTLE - 0.01, 30)).toBe(false);
    expect(windowOpens(quiet, 2 + SETTLE, 30)).toBe(true);
    // Run its 30 seconds with nothing dealt: -100%, in red, not a wait.
    const zero = compare(a, measure(30, 0), measure(30, 0));
    expect(zero).toEqual({ state: 'done', dps: 0, change: -1, marks: [] });
    expect(compareRows(a, zero)[1]).toEqual({ name: 'Now (30s)', value: '0 -100%', color: 'red' });
  });
  test('a changed setup or a zero A: no percentage, whatever B did', () => {
    expect(compare(a, measure(45, 1, { setup: { ...SETUP, tier: 1 } }), measure(30, 1))).toEqual({ state: 'off', reason: 'other tier' });
    expect(compare(keepResult(measure(30, 0), []), measure(30, 9), measure(30, 9))).toEqual({ state: 'off', reason: 'no damage kept' });
  });
});

describe('differences marked', () => {
  const sample = (first: number | null, summons: number, effects: string[]) => {
    const s = newSample();
    if (first !== null) noteHit(s, first);
    noteSetup(s, summons, effects);
    return s;
  };
  const a = keepResult(measure(30, 300_000, { sample: sample(0.5, 3, ['battleOrders', 'aura:mercenary:might']) }), []);
  test('none when they match', () => {
    expect(differences(a, sample(1.2, 3, ['aura:mercenary:might', 'battleOrders']))).toEqual([]);
  });
  test('no warm-up mark: both windows open SETTLE past their first hit, wherever it came', () => {
    expect(differences(a, sample(2, 3, ['battleOrders', 'aura:mercenary:might']))).toEqual([]);
    expect(differences(a, sample(null, 3, ['battleOrders', 'aura:mercenary:might']))).toEqual([]);
  });
  test('summons: the most standing at once', () => {
    expect(differences(a, sample(0.5, 5, ['battleOrders', 'aura:mercenary:might']))).toEqual(['summons']);
  });
  test('effects: another set of active effects', () => {
    expect(differences(a, sample(0.5, 3, ['battleOrders']))).toEqual(['effects']);
    expect(differences(a, sample(4, 0, []))).toEqual(['summons', 'effects']);
  });
  test('the sample keeps the most summons and every effect seen over the window, the first hit only once', () => {
    const s = newSample();
    noteHit(s, 0.8);
    noteHit(s, 3);
    noteSetup(s, 4, ['battleOrders']);
    noteSetup(s, 2, ['shout']);
    expect(s.firstHit).toBe(0.8);
    expect(s.summons).toBe(4);
    expect([...s.effects].sort()).toEqual(['battleOrders', 'shout']);
  });
});

describe("the HUD's rows", () => {
  const a = keepResult(measure(30, 300_000), []);
  test('A in gold, B running in grey with its seconds of A alone: no number till it has run them', () => {
    expect(compareRows(a, compare(a, measure(12.7, 139_700), null))).toEqual([
      { name: 'Kept (30s)', value: '10k', color: 'gold' },
      { name: 'Now (12/30s)', value: '', color: 'grey' },
    ]);
  });
  test('B done: its change, green when higher and red when lower, and what differs under it', () => {
    const up = compare(a, measure(40, 0), measure(30, 330_000));
    expect(compareRows(a, up)).toEqual([
      { name: 'Kept (30s)', value: '10k', color: 'gold' },
      { name: 'Now (30s)', value: '11k +10%', color: 'green' },
    ]);
    const more = newSample();
    noteSetup(more, 2, []);
    const down = compare(a, measure(40, 0), measure(30, 270_000, { sample: more }));
    expect(compareRows(a, down)).toEqual([
      { name: 'Kept (30s)', value: '10k', color: 'gold' },
      { name: 'Now (30s)', value: '9k -10%', color: 'red' },
      { name: 'Differs', value: 'summons', color: 'grey' },
    ]);
    const even = compare(a, measure(40, 0), measure(30, 300_100));
    expect(compareRows(a, even)[1]).toEqual({ name: 'Now (30s)', value: '10k +0%', color: 'white' });
  });
  test('not comparable: A, and why in place of B', () => {
    expect(compareRows(a, compare(a, measure(10, 1, { setup: { ...SETUP, undying: true } }), null))).toEqual([
      { name: 'Kept (30s)', value: '10k', color: 'gold' },
      { name: 'Not comparable', value: 'unkillable or not', color: 'grey' },
    ]);
  });
});

describe('session only: nothing kept reaches the sim, a save or a replay', () => {
  test('A is plain numbers and names, no item, setup copied', () => {
    const a = keepResult(measure(30, 300_000), ['Blizzard']);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
  test('the module reads only number text and the dummies’ types: no save, world, sim or online code', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/game/trainingCompare.ts', 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
    expect(imports).toEqual(['./numberText.ts', './trainingGround.ts', './ui.ts']);
  });
  test('Game.ts holds it beside the world, never on it', async () => {
    const { readFileSync } = await import('node:fs');
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).not.toMatch(/world\.(kept|meterWindow)\b/);
    expect(game).toMatch(/private kept: \{ world: World; result: KeptResult \} \| null = null;/);
  });
  test("Game.ts measures both windows from where they opened, SETTLE past the first hit", async () => {
    const { readFileSync } = await import('node:fs');
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/if \(!live\.open && windowOpens\(live\.sample, seconds, this\.keptResult\(\)\?\.seconds\)\)/);
    expect(game).toMatch(/seconds: open \? world\.time - meter\.start - open\.seconds : 0/);
    expect(game).toMatch(/windowDone\(kept, seconds - live\.open\.seconds\)/);
  });
});
