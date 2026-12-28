// The skill modifiers in the leaderboard's statistics (HOR-3048, board.ts modShares): every option's share of the runs
// holding its skill, its medians beside the skill's other runs, the rarely picked and the well behind, the website's
// short lists (lbShape.ts modFindings) (the owner's report on the old service's data file went with it, 19 Dec 2026).
import { describe, expect, test } from 'vitest';
import { makeRecord } from '../src/game/leaderboard.ts';
import { refusals } from '../src/leaderboard/legit.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import type { StoredRun } from '../src/leaderboard/api.ts';
import { LeaderboardIndex, MOD_MIN_RUNS } from '../src/leaderboard/board.ts';
import { modFindings, modGap, modName } from '../src/landing/lbShape.ts';
import { amazonRun, tierRun } from './leaderboardFixture.ts';

let n = 0;
/** An Amazon's Hell clear in `time` seconds, Magic Arrow's option `mod` on (none with null). */
function hellRun(mod: string | null, time: number): StoredRun {
  const run = amazonRun({ runId: `r_mods_${String(++n).padStart(14, '0')}`, player: `p_mods_${String(n).padStart(15, '0')}`, time });
  if (mod) run.hero.skills[0].mod = mod;
  return { ...run, receivedAt: '2026-10-24T02:00:00.000Z' };
}

/** 22 Ricochet clears at 40:00, 20 Lance at 30:00, 5 with none at 30:00, no Volley; a Terror tier's few with Lance. */
function runs(): StoredRun[] {
  const out = [
    ...Array.from({ length: 22 }, () => hellRun('ricochet', 2400)),
    ...Array.from({ length: 20 }, () => hellRun('lance', 1800)),
    ...Array.from({ length: 5 }, () => hellRun(null, 1800)),
  ];
  for (const tier of [3, 5]) {
    const r = tierRun(tier, 500);
    r.runId = `r_mods_tier_${tier}_0000000`;
    r.hero.skills[0].mod = 'lance';
    out.push({ ...r, receivedAt: '2026-10-24T02:00:00.000Z' });
  }
  return out;
}

function stats() {
  const index = new LeaderboardIndex();
  for (const run of runs()) index.add(index.summarize(run));
  return index.stats({ now: Date.parse('2026-10-25T00:00:00Z') });
}

describe("the game's record", () => {
  test("each skill and aura she holds carries the option she has on; one she doesn't hold is left out", () => {
    const record = makeRecord({
      runId: 'r_mods_game_0000000001',
      player: 'p_mods_game_000000001',
      name: null,
      build: '20261024.1 · abcdef0',
      platform: 'web',
      lang: 'en',
      endedAt: '2026-10-24T00:00:00.000Z',
      board: { kind: 'difficulty', difficulty: 'hell' },
      time: 2400,
      continued: true,
      cls: 'paladin',
      level: 80,
      xp: 0,
      glow: false,
      hero: { skills: [{ id: 'blessedHammer', level: 8, cooldown: 0 }, { id: 'zeal', level: 8, cooldown: 0 }], passives: { might: 5, concentration: 3 }, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], slots: 10, history: [], unspent: 0 },
      mods: { blessedHammer: 'tightOrbit', might: 'crowd', holyBolt: 'fan' },
      equipped: {},
      ranks: {} as never,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats: [],
      numbers: { life: 1, strength: 0, dexterity: 0, vitality: 0, energy: 0, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
      imported: false,
    });
    expect(record.hero.skills.map((s) => [s.id, s.mod])).toEqual([
      ['blessedHammer', 'tightOrbit'],
      ['zeal', undefined],
    ]);
    expect(record.hero.passives.map((p) => [p.id, p.mod])).toEqual([
      ['might', 'crowd'],
      ['concentration', undefined],
    ]);
    const valid = validateRecord(JSON.parse(JSON.stringify(record)));
    if ('error' in valid) throw new Error(valid.error);
    expect(refusals(valid, { releases: null, tables: null, now: 0, acceptDev: true }).filter((r) => r === 'mods' || r === 'modPoints')).toEqual([]);
  });
});

describe('the statistics (HOR-3048)', () => {
  test("every option's share of the runs holding its skill, none's too, an option no run picked at 0", () => {
    const magic = stats().mods!.amazon!.find((s) => s.id === 'magicArrow')!;
    expect(magic.runs).toBe(49);
    expect(magic.options.map((o) => [o.id, o.runs])).toEqual([
      ['ricochet', 22],
      ['volley', 0],
      ['lance', 22],
    ]);
    expect(magic.none).toMatchObject({ id: '', runs: 5 });
    expect(magic.options[0].share).toBeCloseTo(22 / 49);
    // A skill with no options is left out: Guided Arrow has them, Valkyrie too; Dodge and Pierce none.
    expect(stats().mods!.amazon!.map((s) => s.id).sort()).toEqual(['guidedArrow', 'magicArrow', 'valkyrie']);
  });

  test(`an option under 15% is rarely picked; one ${MOD_MIN_RUNS} runs a side and 15% slower than its skill's others is well behind`, () => {
    const magic = stats().mods!.amazon!.find((s) => s.id === 'magicArrow')!;
    const [ricochet, volley, lance] = magic.options;
    expect(volley.rare).toBe(true);
    expect(ricochet.rare).toBeUndefined();
    expect(ricochet.median).toEqual({ hell: 2400 });
    expect(ricochet.others).toEqual({ hell: 1800 });
    expect(ricochet.behind).toBe(true);
    expect(lance.behind).toBeUndefined();
    // Lance's two Terror clears are too few for a median; its runs there are still counted.
    expect(lance.boards).toEqual({ hell: 20, tier: 2 });
    expect(lance.median.tier).toBeUndefined();
    // None is never rare or behind: it isn't an option to rework.
    expect(magic.none.rare).toBeUndefined();
    expect(modGap(ricochet)).toEqual({ board: 'hell', mine: 2400, others: 1800, gap: 1 / 3 });
  });

  test("the website's short lists: the least picked first, the furthest behind first, skills under the runs to judge left out", () => {
    const amazon = stats().mods!.amazon!;
    const { rare, behind } = modFindings(amazon, MOD_MIN_RUNS);
    // Guided Arrow's and Valkyrie's options no run picked: rarely picked, as Volley is.
    const ids = rare.map((f) => `${f.skill.id}.${f.option.id}`);
    expect(ids).toContain('magicArrow.volley');
    expect(ids.filter((id) => id.startsWith('magicArrow'))).toEqual(['magicArrow.volley']);
    expect(rare.every((f) => f.option.share === 0)).toBe(true);
    expect(modFindings(amazon, 50).rare).toEqual([]);
    expect(behind.map((f) => f.name)).toEqual(['Ricochet']);
    expect(modName('magicArrow', 'volley')).toBe('Volley');
    expect(modName('magicArrow', 'gone')).toBe('gone');
  });
});
