// The depth test's scorecard (HOR-5084, depthRows.ts): a build's wall, its kills and deaths against the median build,
// and whether it's in HOR-4942's band.
import { describe, expect, it } from 'vitest';
import { arenaKills, summarizeDepth, viable, type DepthRow } from '../tools/harness/depthRows.ts';

const row = (archetype: string, tier: number, seed: number, o: Partial<DepthRow>): DepthRow => ({
  way: 'off',
  archetype,
  cls: 'paladin',
  tier,
  seed,
  outcome: 'over',
  seconds: 600,
  deaths: 0,
  firstDeath: null,
  killers: [],
  kills: 1000,
  kpm: 100,
  bossAt: null,
  life: 2000,
  livesPerMinute: 0,
  taken: {},
  resisted: 0,
  dealt: {},
  realSeconds: 60,
  ...o,
});

const tiers = [10, 30, 60, 100];
const runs = (archetype: string, at: (tier: number) => Partial<DepthRow>) => tiers.flatMap((t) => [1, 2, 3].map((seed) => row(archetype, t, seed, at(t))));

describe('the depth scorecard', () => {
  const rows = [
    // Clears T10 clean, then dies from T30: its wall is deaths at T30.
    ...runs('dies', (t) => (t === 10 ? { outcome: 'cleared', seconds: 300 } : { deaths: 4, firstDeath: 100, kills: 1000 })),
    // Never dies, never clears: the timer at T10.
    ...runs('slow', () => ({ kpm: 50, kills: 500 })),
    // The median: clears T10 and T30 clean, then neither dies nor clears.
    ...runs('mid', (t) => (t <= 30 ? { outcome: 'cleared', seconds: 400, kpm: 120 } : { kpm: 100, deaths: t === 100 ? 1 : 0, firstDeath: t === 100 ? 300 : null })),
  ];
  const s = summarizeDepth(rows, { commit: 'test', made: '2026-10-31', level: 99, revives: 99, tiers });
  const b = (id: string) => s.builds.find((x) => x.archetype === id)!;

  it('names each build\'s wall', () => {
    expect(b('dies').wall).toEqual({ tier: 30, by: 'deaths' });
    expect(b('slow').wall).toEqual({ tier: 10, by: 'timer' });
    expect(b('mid').wall).toEqual({ tier: 60, by: 'timer' });
  });

  it('reads deaths per 1,000 kills over T30-100 and kills over T10-60', () => {
    expect(b('dies').deathsPer1k).toBe(4);
    expect(b('slow').deathsPer1k).toBe(0);
    expect(b('slow').scoreKpm).toBe(50);
  });

  it('puts a build in the band on both reads', () => {
    const m = s.medians.off;
    expect(viable(b('slow'), m).ok).toBe(false);
    expect(viable(b('dies'), m).ok).toBe(false);
    expect(viable(b('mid'), m).ok).toBe(true);
  });
});

describe("the arena's read beside the bot's", () => {
  it('gives each build its kills over its tiers against the median build', () => {
    const at = (archetype: string, k: number[]) => k.map((kills, i) => ({ archetype, cls: 'paladin', tier: [10, 30, 60][i], kills, boss: 0 }));
    const x = arenaKills([...at('a', [10, 10, 10]), ...at('b', [20, 20, 20]), ...at('c', [40, 10, 2.5])]);
    expect(x.get('paladin a')).toBeCloseTo(1, 6);
    expect(x.get('paladin b')).toBeCloseTo(2, 6);
    expect(x.size).toBe(3);
    expect(arenaKills(undefined).size).toBe(0);
  });
});
