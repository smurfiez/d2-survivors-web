// The chaos harness's plan and reading (HOR-8181, tools/harness/chaos.ts), without a browser: every stress played about
// as often, each page's runs following from its stresses, the files a page never gets the same at every try, and a
// page's trace set beside its replay's naming the first parted tick and its sections.
import { describe, expect, it } from 'vitest';
import { CLASSES, fileDraw, firstStart, partedTick, planSweep, readTier, startLabel, STRESSES } from '../tools/harness/chaosPlan.ts';

const sweep = (over: Partial<Parameters<typeof planSweep>[0]> = {}) =>
  planSweep({ classes: [...CLASSES], tiers: ['normal', 1, 50, 150], runs: 2, seconds: 75, stresses: [...STRESSES], perPage: 3, seed: 1, ...over });

describe('the chaos sweep (HOR-8181)', () => {
  it('plays every class on every tier, each stress about as often, every page a desktop', () => {
    const pages = sweep();
    expect(pages).toHaveLength(7 * 4 * 2);
    for (const cls of CLASSES) for (const tier of ['normal', 1, 50, 150]) expect(pages.filter((p) => p.runs[0].cls === cls && p.tier === tier)).toHaveLength(2);
    const counts = STRESSES.map((s) => pages.filter((p) => p.stresses.includes(s)).length);
    // A REPLAY plays on tiers alone; every other stress on at least an eighth of the pages.
    for (const [i, n] of counts.entries()) expect(n, STRESSES[i]).toBeGreaterThanOrEqual(STRESSES[i] === 'replay' ? 5 : pages.length / 8);
    expect(pages.every((p) => p.tier !== 'normal' || !p.stresses.includes('replay'))).toBe(true);
  });

  it("follows a page's stresses with its runs: CONTINUE after SAVE AND EXIT, a tier's REPLAY, PLAY AGAIN or another offer", () => {
    for (const page of sweep()) {
      const kinds = page.runs.map((r) => r.start.kind);
      expect(kinds[0]).toBe(page.tier === 'normal' ? 'new' : 'terror');
      expect(kinds.includes('continue')).toBe(page.stresses.includes('continue'));
      expect(kinds.includes('replay')).toBe(page.tier !== 'normal' && page.stresses.includes('replay'));
      expect(page.runs.length > 1).toBe(page.stresses.some((s) => s === 'continue' || s === 'pages' || (s === 'replay' && page.tier !== 'normal')));
      // Every run but the last is left by SAVE AND EXIT, so the next starts from the camp.
      for (const run of page.runs.slice(0, -1)) expect(run.leave).toBe('exit');
      expect(page.runs.at(-1)!.leave).toBe('end');
      if (page.tier === 'normal' && page.stresses.includes('pages')) expect(page.runs.at(-1)!.start.kind).toBe('again');
    }
  });

  it("plays the endgame's modes as tiers: a Terror tier as the Pit, The Siege, The Infernal Siege, the craft (HOR-8155, HOR-8179, HOR-8111)", () => {
    expect(['1', 'siege', 'infernal', 'craft', 'normal'].map(readTier)).toEqual([1, 'siege', 'infernal', 'craft', 'normal']);
    expect(() => readTier('pit')).toThrow(/no tier/);
    expect(firstStart('siege')).toEqual({ kind: 'siege', infernal: false });
    expect(firstStart('infernal')).toEqual({ kind: 'siege', infernal: true });
    expect(firstStart('craft')).toEqual({ kind: 'craft' });
    expect(firstStart(50)).toEqual({ kind: 'terror', offer: 0 });
    expect(startLabel({ kind: 'siege', infernal: true })).toBe('infernal siege');
    const pages = sweep({ tiers: ['siege', 'infernal', 'craft'], classes: ['sorceress', 'barbarian'] });
    expect(pages.map((p) => p.id.split('-').slice(1).join('-'))).toEqual(['siege-sorceress', 'siege-sorceress', 'siege-barbarian', 'siege-barbarian', 'infernal-sorceress', 'infernal-sorceress', 'infernal-barbarian', 'infernal-barbarian', 'craft-sorceress', 'craft-sorceress', 'craft-barbarian', 'craft-barbarian']);
    for (const page of pages) {
      // A REPLAY is a Terror tier's alone; CONTINUE and a second run of the mode's own start play on every mode.
      expect(page.stresses).not.toContain('replay');
      expect(page.runs[0].start).toEqual(firstStart(page.tier));
      expect(page.runs.map((r) => r.start.kind).includes('continue')).toBe(page.stresses.includes('continue'));
      if (page.stresses.includes('pages')) expect(page.runs.at(-1)!.start).toEqual(firstStart(page.tier));
      expect(page.runs.every((r) => r.cls === page.runs[0].cls)).toBe(true);
    }
  });

  it('is the same plan for the same seed, another for another', () => {
    expect(JSON.stringify(sweep())).toBe(JSON.stringify(sweep()));
    expect(JSON.stringify(sweep({ seed: 2 }))).not.toBe(JSON.stringify(sweep()));
  });

  it('refuses the same files at every try, about the share it says', () => {
    const files = Array.from({ length: 2000 }, (_, i) => `/d2/sprites/monsters/look${i}.png`);
    const draws = files.map((f) => fileDraw(`never:${f}`, 7));
    expect(files.map((f) => fileDraw(`never:${f}`, 7))).toEqual(draws);
    const share = draws.filter((d) => d < 0.2).length / files.length;
    expect(share).toBeGreaterThan(0.17);
    expect(share).toBeLessThan(0.23);
  });

  it("names the first tick a page's checksum parts from its replay's, and the sections that part", () => {
    const tick = (all: number, monsters = 1, heroes = 2) => ({ all, monsters, heroes, dh: 0, state: 'playing' });
    expect(partedTick([tick(1), tick(2), tick(3)], [tick(1), tick(2), tick(3)]).tick).toBe(-1);
    const p = partedTick([tick(1), tick(2), tick(3, 5)], [tick(1), tick(2), tick(4, 6)]);
    expect(p.tick).toBe(2);
    expect(p.sections).toEqual(['monsters']);
    // Only what both traced is set side by side.
    expect(partedTick([tick(1)], [tick(1), tick(9)]).tick).toBe(-1);
  });
});
