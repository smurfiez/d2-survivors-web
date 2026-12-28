// The headless harness's seeded runs (HOR-513, tools/harness/seed.ts): --pin-math swaps the Math functions the game's
// play uses (sin, cos, atan, atan2, exp, log, pow, hypot) for ones in plain arithmetic, which any two engines agree on
// to the bit (HOR-1167: Node 26's V8 and Chrome 156's part on tan, exp, log and atan2, which the first pinned ones were
// built on). They must stay as exact as a game needs, and keep the special cases.
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SimRandom } from '../src/game/simRandom.ts';
import { seedRuns } from '../tools/harness/seed.ts';
import { firstDifference } from '../tools/harness/headless/parity.ts';
import { fileURLToPath } from 'node:url';

const PINNED = ['sin', 'cos', 'atan', 'atan2', 'exp', 'log', 'pow', 'hypot'] as const;
type Pinned = Record<(typeof PINNED)[number], (...args: number[]) => number>;
const native = { ...(Object.fromEntries(PINNED.map((name) => [name, Math[name]])) as Pinned), tan: Math.tan, random: Math.random };
afterEach(() => {
  Object.assign(Math, native);
  delete (globalThis as { game?: unknown }).game;
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { __d2sSeed?: unknown }).__d2sSeed;
});

function pinned(): Pinned {
  Object.assign(globalThis, { window: globalThis });
  seedRuns(1, 0, null, true);
  return Object.fromEntries(PINNED.map((name) => [name, Math[name]])) as Pinned;
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
/** How many doubles apart a and b are. */
function ulps(a: number, b: number) {
  if (Object.is(a, b)) return 0;
  if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
  const bits = new BigInt64Array(new Float64Array([a, b]).buffer);
  const [x, y] = [bits[0] < 0n ? -(bits[0] & 0x7fffffffffffffffn) : bits[0], bits[1] < 0n ? -(bits[1] & 0x7fffffffffffffffn) : bits[1]];
  return Number(x > y ? x - y : y - x);
}
/** The same inputs every run, as mathprobe.ts draws them. */
function inputs(n: number) {
  let s = 12345;
  const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  return Array.from({ length: n }, () => [r(), r()]);
}
const CASES: [(typeof PINNED)[number], (a: number, b: number) => number[]][] = [
  ['sin', (a) => [a * 200 - 100]],
  ['cos', (a) => [a * 200 - 100]],
  ['atan', (a) => [a * 100 - 50]],
  ['atan2', (a, b) => [a * 1e4 - 5e3, b * 1e4 - 5e3]],
  ['exp', (a) => [a * 1400 - 700]],
  ['log', (a) => [a * 1e9 + 1e-9]],
  ['pow', (a, b) => [a * 10, b * 3]],
  ['hypot', (a, b) => [a * 2000 - 1000, b * 2000 - 1000]],
];

describe('seed.ts --pin-math', () => {
  test('each agrees with the native one to an ulp or two (pow a few more), round the circle and far out', () => {
    const fns = pinned();
    for (const [name, args] of CASES) {
      let worst = 0;
      for (const [a, b] of inputs(20000)) worst = Math.max(worst, ulps(fns[name](...args(a, b)), native[name](...args(a, b))));
      expect([name, worst <= (name === 'pow' ? 16 : 2)]).toEqual([name, true]);
    }
    for (let x = -50; x <= 50; x += 0.0137) {
      expect(close(fns.sin(x), native.sin(x))).toBe(true);
      expect(close(fns.cos(x), native.cos(x))).toBe(true);
    }
    expect(Object.is(fns.sin(-0), -0)).toBe(true);
    expect(fns.sin(0)).toBe(0);
    expect(fns.cos(0)).toBe(1);
    expect(fns.sin(NaN)).toBeNaN();
    expect(fns.cos(Infinity)).toBeNaN();
    expect(Math.abs(fns.sin(1e22))).toBeLessThanOrEqual(1);
  });

  test('atan2, exp, log and hypot keep their special cases', () => {
    const { atan2, atan, exp, log, hypot } = pinned();
    const special: [number, number][] = [
      [atan2(0, -0), Math.PI],
      [atan2(-0, -1), -Math.PI],
      [atan2(-0, 1), -0],
      [atan2(1, 0), Math.PI / 2],
      [atan2(-1, -0), -Math.PI / 2],
      [atan2(Infinity, -Infinity), (3 * Math.PI) / 4],
      [atan2(1, -Infinity), Math.PI],
      [atan2(-1, Infinity), -0],
      [atan(Infinity), Math.PI / 2],
      [exp(0), 1],
      [exp(-Infinity), 0],
      [exp(800), Infinity],
      [exp(-740), native.exp(-740)],
      [log(1), 0],
      [log(0), -Infinity],
      [log(Infinity), Infinity],
      [log(5e-324), native.log(5e-324)],
      [hypot(), 0],
      [hypot(3, 4), 5],
      [hypot(-3), 3],
      [hypot(NaN, Infinity), Infinity],
      [hypot(1e200, 1e200), native.hypot(1e200, 1e200)],
      [hypot(1e-200, 1e-200), native.hypot(1e-200, 1e-200)],
    ];
    for (const [got, want] of special) expect(ulps(got, want)).toBeLessThanOrEqual(1);
    for (const nan of [atan2(NaN, 1), atan(NaN), exp(NaN), log(-1), log(NaN), hypot(NaN, 1)]) expect(nan).toBeNaN();
  });

  test("they use no engine's own sin, cos, tan, atan, exp or log, so any engine plays them the same (HOR-1167)", () => {
    // Every engine function they could lean on throws: the pinned ones must not notice.
    const thrower = (name: string) => () => {
      throw new Error(`the pinned Math called the engine's ${name}`);
    };
    for (const name of [...PINNED, 'tan', 'asin', 'acos', 'sinh', 'cosh', 'tanh', 'expm1', 'log1p', 'log2', 'log10', 'cbrt'] as const) (Math as unknown as Record<string, unknown>)[name] = thrower(name);
    const fns = pinned();
    // A digest of their bits on fixed inputs: the same number in any engine, Node's of any version as Chrome's.
    let digest = 0n;
    for (const [name, args] of CASES)
      for (const [a, b] of inputs(2000)) {
        const bits = new BigUint64Array(new Float64Array([fns[name](...args(a, b))]).buffer)[0];
        digest = (digest * 1000003n + bits) & 0xffffffffffffffffn;
      }
    expect(digest.toString(16)).toBe(DIGEST);
  });

  test('pow: whole powers by multiplication, the rest through exp and log, the special cases as before', () => {
    const { pow } = pinned();
    expect(pow(2, 10)).toBe(1024);
    expect(pow(-3, 3)).toBe(-27);
    expect(pow(2, -2)).toBe(0.25);
    expect(pow(1.1, 0)).toBe(1);
    expect(pow(0, 0.5)).toBe(0);
    expect(pow(-8, 1 / 3)).toBeNaN();
    for (let x = 0.01; x < 50; x *= 1.37) for (const y of [0.5, 1 / 3, 1.7, -2.25, 3]) expect(close(pow(x, y), native.pow(x, y))).toBe(true);
  });

  test("a run's world draws from the harness's seed, the same numbers each run, and Math.random is left alone (HOR-1647)", async () => {
    Object.assign(globalThis, { window: globalThis });
    const random = Math.random;
    seedRuns(7);
    expect(Math.random).toBe(random);
    // simRandom.ts reads the seed as it loads, as the page's modules do after seed.ts.
    vi.resetModules();
    const { SimRandom, runSeed } = await import('../src/game/simRandom.ts');
    expect(runSeed()).toBe(7);
    const draws = () => {
      const world = new SimRandom(runSeed());
      return [world.next(), world.next(), world.next()];
    };
    expect(draws()).toEqual(draws());
  });

  test("what's drawn before the run starts is seeded too (a carried kit's gear, HOR-515), apart from the run's own numbers", async () => {
    Object.assign(globalThis, { window: globalThis });
    seedRuns(7);
    vi.resetModules();
    const { SimRandom, simRandom } = await import('../src/game/simRandom.ts');
    const before = [simRandom(), simRandom()];
    const again = new SimRandom((7 ^ 0x5bd1e995) >>> 0);
    expect([again.next(), again.next()]).toEqual(before);
    expect(new SimRandom(7).next()).not.toBe(before[0]);
  });

  test("each act's numbers are its own: from the run's seed, the act and how many times it began", () => {
    const run = new SimRandom(7);
    run.actBegan(0);
    const first = run.next();
    run.next();
    run.actBegan(1);
    const second = run.next();
    run.actBegan(0);
    const again = run.next();
    const other = new SimRandom(7);
    other.actBegan(1);
    // Act II's numbers whatever was drawn before it; Act I begun a second time (the next difficulty) isn't its first.
    expect(other.next()).toBe(second);
    expect(new Set([first, second, again]).size).toBe(3);
    const fresh = new SimRandom(8);
    fresh.actBegan(0);
    expect(fresh.next()).not.toBe(first);
  });

  test("the game's powers go through Math.pow, which --pin-math pins: no `**` but squares and exact powers of 2 and 10", () => {
    // V8 versions differ by an ulp on `**` as on Math.pow (1.03 ** 12, 0.92 ** 6: HOR-515), and an operator can't be
    // pinned. A square (x ** 2) comes out the same in both, as do 2 ** n and 10 ** n.
    const found: string[] = [];
    const scan = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) scan(path);
        else if (path.endsWith('.ts'))
          new TextDecoder()
            .decode(readFileSync(path))
            .split('\n')
            .forEach((line, i) => {
              const code = line.replace(/\/\/.*$/, '').replace(/^\s*(\/\*\*|\*).*$/, '');
              for (const m of code.matchAll(/(\S+)\s*\*\*\s*(\S+)/g)) if (!/^\(?(2|10)$/.test(m[1].replace(/^.*[(*]/, '')) && !/^2\b/.test(m[2])) found.push(`${path.split('/src/game/')[1]}:${i + 1}: ${line.trim()}`);
            });
      }
    };
    scan(fileURLToPath(new URL('../src/game', import.meta.url)));
    expect(found).toEqual([]);
  });
});

describe('parity.ts firstDifference', () => {
  test("compares every field of the run's but the clocks', its provenance's time among them (HOR-1145, HOR-1167)", () => {
    const run = (playedAt: string, realSeconds: number, kills = 10) => ({ end: { kills }, realSeconds, source: { commit: 'abc', hero: 'h', world: 'w', dirty: false, playedAt } });
    expect(firstDifference(run('2026-10-20T01:00:00Z', 7), run('2026-10-20T01:00:13Z', 1))).toBeNull();
    expect(firstDifference(run('a', 7), run('b', 7, 11))).toBe('end.kills');
    expect(firstDifference({ source: { commit: 'abc' } }, { source: { commit: 'def' } })).toBe('source.commit');
  });
});

/** The pinned functions' digest on CASES (computed once; any engine must give it). */
const DIGEST = '862aac7c23ffa533';
