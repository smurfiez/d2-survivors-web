// The balance state report (HOR-2954, tools/balance/state-model.ts): the classes ranked from each source, buffs sized
// to the median and never a cut, a source that's down written down rather than fatal, and the kits read from source.
import { describe, expect, test } from 'vitest';
import { analyze, CLASSES, classifyTicket, geomean, median, renderMarkdown, RULES, scanKit, scanLife, smoothed, type ClassId, type Inputs, type KitSkill, type LiveStats } from '../tools/balance/state-model.ts';

const kit = (id: string, cls: ClassId, name: string, extra: Partial<KitSkill> = {}): KitSkill => ({
  id,
  cls,
  name,
  file: `src/game/classes/${cls}.ts`,
  line: 1,
  damage: true,
  evolved: false,
  evolves: false,
  helper: { name: `${id}Hit`, line: 2 },
  constants: [{ name: 'X', line: 3, value: '10' }],
  ...extra,
});

/** One board's statistics: each class's players there (runs the same), its median Hell time and held skills. */
function board(players: Record<ClassId, number>, skills: Partial<Record<ClassId, { id: string; share: number }[]>> = {}): LiveStats {
  return {
    generatedAt: '2026-10-24T12:00:00Z',
    totals: { runs: Object.values(players).reduce((a, b) => a + b, 0), players: Object.values(players).reduce((a, b) => a + b, 0), flagged: 0 },
    classes: CLASSES.map((c) => ({ class: c, runs: players[c], players: players[c], highestTier: 10, medianTime: { hell: 2000 }, medianLevel: 90 })),
    skills: Object.fromEntries(Object.entries(skills).map(([c, list]) => [c, list!.map((s) => ({ ...s, name: s.id, runs: 1 }))])),
    daily: [{ day: '2026-10-24', runs: 1, classes: {} }],
  };
}

const even = (n: number) => Object.fromEntries(CLASSES.map((c) => [c, n])) as Record<ClassId, number>;

/** Every class even but the Sorceress, who rarely reaches Hell, and the Paladin, who goes far. */
function inputs(over: Partial<Inputs> = {}): Inputs {
  const kits = [...CLASSES.map((c) => kit(`${c}Main`, c, `${c} Main`)), kit('chainLightning', 'sorceress', 'Chain Lightning'), kit('iceBolt', 'sorceress', 'Ice Bolt', { evolves: true })];
  const skills = { sorceress: [{ id: 'chainLightning', share: 0.7 }] };
  const ladderSkills = ['nightmare', 'hell', 'terror1'].flatMap((stage) => [
    ...CLASSES.map((c) => ({ cls: c, skill: `${c}Main`, stage, horde: 100, boss: 100 })),
    { cls: 'sorceress', skill: 'chainLightning', stage, horde: 25, boss: 25 },
    { cls: 'sorceress', skill: 'iceBolt', stage, horde: 10, boss: 10 },
  ]);
  return {
    now: '2026-10-24T12:00:00.000Z',
    commit: 'abc1234',
    build: '20261024.1',
    live: {
      api: 'https://example.test/api/leaderboard',
      overall: board(even(500), skills),
      boards: {
        normal: board(even(400)),
        hell: board({ ...even(100), sorceress: 10, paladin: 200 }, { sorceress: [{ id: 'chainLightning', share: 0.6 }] }),
        'tier-10': board({ ...even(40), sorceress: 1, paladin: 150 }),
      },
      error: null,
    },
    push: null,
    career: null,
    ladder: { dir: 'tools/harness/reports/ladder', date: '2026-10-24T10:00:00Z', archetypes: [], skills: ladderSkills },
    linear: null,
    linearError: 'no LINEAR_API_KEY and no --linear <file>',
    kits,
    life: CLASSES.map((cls) => ({ cls, lifePerLevel: cls === 'sorceress' ? 4 : 8, lifePerVitality: 12, line: 1 })),
    analytics: { clients: [], events: [] },
    ...over,
  };
}

describe('the maths', () => {
  test('median, geomean and the smoothed share', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(geomean([4, 1, null])).toBeCloseTo(2);
    expect(geomean([0, null])).toBeNull();
    expect(smoothed(0, 5)).toBeGreaterThan(smoothed(0, 500));
  });
});

describe('the report', () => {
  test('a class that rarely reaches Hell trails; its held skill under the median gets a buff to it, capped a patch', () => {
    const r = analyze(inputs());
    const sorc = r.classes.find((c) => c.id === 'sorceress')!;
    expect(sorc.standing).toBe('trails');
    expect(sorc.rank).toBe(1);
    const p = r.proposals.find((x) => x.target.id === 'chainLightning')!;
    expect(p.kind).toBe('class-damage');
    expect(p.change.multiplier).toBe(RULES.maxClassStep);
    expect(p.change.capped).toBe(true);
    expect(p.lever?.ref).toBe('src/game/classes/sorceress.ts:chainLightningHit');
    expect(p.harness.required).toBe(true);
  });

  test('a leader is a fact, never a proposal; no proposal lowers anything', () => {
    const r = analyze(inputs());
    expect(r.leaders.map((l) => l.cls)).toContain('paladin');
    expect(r.proposals.some((p) => p.target.cls === 'paladin')).toBe(false);
    for (const p of r.proposals) {
      if (p.change.multiplier != null) expect(p.change.multiplier).toBeGreaterThanOrEqual(RULES.minStep);
      for (const [k, v] of Object.entries(p.change.to ?? {})) expect(v).toBeGreaterThanOrEqual(Number(p.lever!.current.find((c) => c.name === k)!.value));
    }
  });

  test('a base that evolves is never a lone skill proposal', () => {
    const r = analyze(inputs());
    expect(r.skills.find((s) => s.id === 'iceBolt')!.inClass).toBeLessThan(RULES.skillUnder);
    expect(r.proposals.some((p) => p.target.id === 'iceBolt')).toBe(false);
  });

  test('every source down still makes a report, each one marked', () => {
    const r = analyze(inputs({ live: { api: 'x', overall: null, boards: {}, error: 'offline' }, ladder: null }));
    expect(r.sources.find((s) => s.id === 'leaderboard')!.status).toBe('down');
    expect(r.sources.find((s) => s.id === 'ladder')!.status).toBe('down');
    expect(r.sources.find((s) => s.id === 'linear')!.status).toBe('down');
    expect(r.classes.every((c) => c.standing === 'unknown')).toBe(true);
    expect(r.proposals).toEqual([]);
    expect(renderMarkdown(r, { json: 'x.json', title: 'T' })).toContain('| leaderboard | down |');
  });

  test('the Markdown opens with front matter naming the build, the commit and the JSON, then the rules', () => {
    const md = renderMarkdown(analyze(inputs()), { json: 'balance/state-latest.json', title: 'The state of the balance' });
    expect(md.startsWith('---\ndate: 2026-10-24\n')).toBe(true);
    expect(md).toContain('build: 20261024.1');
    expect(md).toContain('commit: abc1234');
    expect(md).toContain('json: balance/state-latest.json');
    expect(md.indexOf('## Rules')).toBeLessThan(md.indexOf('## Proposals'));
  });
});

describe('tickets', () => {
  const kits = [kit('bladeFury', 'assassin', 'Blade Fury'), kit('fury', 'druid', 'Fury'), kit('lightning', 'sorceress', 'Lightning'), kit('terror', 'necromancer', 'Terror'), kit('poisonNova', 'necromancer', 'Poison Nova'), kit('nova', 'sorceress', 'Nova')];
  test('the longest name wins, a one-word name counts only as written, and the game\'s own words are left out', () => {
    expect(classifyTicket('Trapsin and Blade Fury Assassins are weak', kits)).toMatchObject({ classes: ['assassin'], skills: ['bladeFury'], asks: 'buff' });
    expect(classifyTicket("Hell one-shots: Misshapen's 959-lightning hit at Terror 5", kits)).toMatchObject({ classes: [], skills: [] });
    expect(classifyTicket('poison nova does no dmg at all', kits)).toMatchObject({ classes: ['necromancer'], skills: ['poisonNova'] });
    expect(classifyTicket('[Balance] sorc sucks', kits).classes).toEqual(['sorceress']);
    expect(classifyTicket('Strafe kills 16.6× the median in Normal', kits).asks).toBe('nerf');
  });
});

describe('the kits from source', () => {
  test('a skill, its damage line\'s function and that function\'s constants', () => {
    const text = [
      'const BOLT = 40;',
      'const boltHit = (w: World, l: number) => BOLT * l;',
      'export const SPARK_SHARE = 0.5;',
      'export const kit = {',
      '  skills: {',
      '    bolt: {',
      "      name: 'Bolt',",
      '      evolution: { passive: \'warmth\', into: \'storm\' },',
      '      damage: (w, l) => ({ min: boltHit(w, l), per: \'a bolt\' }),',
      '    },',
      '    aura: {',
      "      name: 'Aura',",
      '      damage: 0,',
      '    },',
      '  },',
      '  passives: {',
    ].join('\n');
    const [bolt, aura] = scanKit('sorceress', text, 'f.ts');
    expect(bolt).toMatchObject({ id: 'bolt', name: 'Bolt', damage: true, evolves: true, helper: { name: 'boltHit', line: 2 }, constants: [{ name: 'BOLT', line: 1, value: '40' }] });
    expect(aura).toMatchObject({ id: 'aura', damage: false, helper: null });
  });

  test('CHARSTATS rows', () => {
    const rows = scanLife('const CHARSTATS = {\n  sorceress: { vit: 10, hpadd: 30, lifePerLevel: 4, lifePerVitality: 8 },\n};');
    expect(rows).toEqual([{ cls: 'sorceress', lifePerLevel: 4, lifePerVitality: 8, line: 2 }]);
  });
});
