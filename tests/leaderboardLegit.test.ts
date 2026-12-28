// What makes a run legit (HOR-2866, src/leaderboard/legit.ts): a test for each rule, the run it refuses and the legit
// run beside it that it never does.
import { describe, expect, test } from 'vitest';
import { breaches, buildFits, goneForGood, CHARMS_A_MILLISECOND, DAMAGE_A_KILL, DAMAGE_A_LIFE_SECOND, DAMAGE_A_SECOND, damageAKillFloor, DIFFICULTY_KILLS_A_MINUTE, damageASecondMost, FLOOR_KILLS, FIRST_BUILD, KILLS_COUNT_MARGIN, killsAMinuteMost, forgedProblem, idMillis, ITEMS_A_MILLISECOND, KILLS_A_MINUTE, RECENT_DAYS, refusals, shownDamage, SOFTCORE_TERROR_FROM, TERROR_GRACE_MS, temperedDamageScale, temperProblem, terrorBuildFits, TIME_LIMIT_RECORD, WAVES_RECORD, type LegitContext, type Release } from '../src/leaderboard/legit.ts';
import type { CharmRecord, RunRecord } from '../src/leaderboard/record.ts';
import { MOD_CEILINGS } from '../src/leaderboard/rolls.ts';
import { d2StatPointsAtClear, TIER_FASTEST_WAVES, TIER_TIME_FLOOR, TIER_TIME_LIMIT, tierLifeScale, tierMonsterCount } from '../src/leaderboard/rules.ts';
import { amazonRun, charmWindow, desertMerc, tierRun } from './leaderboardFixture.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-10-24T12:00:00Z');
const RELEASES: Release[] = [
  { id: '20261024.1', date: '2026-10-24', line: '20261024.1 · abcdef0' },
  { id: '20261023.3', date: '2026-10-23', line: '20261023.3 ·87f29d77' },
];
const TABLES = {
  uniques: {
    'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 1 }] },
    "Andariel's Visage": { props: [{ stats: [{ stat: 'item_allskills' }], min: 2, max: 2 }] },
    "Gheed's Fortune": {
      props: [
        { stats: [{ stat: 'item_magicbonus' }], min: 20, max: 40 },
        { stats: [{ stat: 'item_goldbonus' }], min: 80, max: 160 },
        { stats: [{ stat: 'item_reducedprices' }], min: 10, max: 15 },
      ],
    },
  },
  bases: { 'War Hat': { defense: [45, 53] as [number, number] } },
};
const ctx = (more: Partial<LegitContext> = {}): LegitContext => ({ releases: RELEASES, tables: TABLES, now: NOW, acceptDev: false, ...more });
const reasons = (run: RunRecord, more: Partial<LegitContext> = {}) => refusals(run, ctx(more));
/** A deep copy to edit. */
const run = (overrides: Partial<RunRecord> = {}) => JSON.parse(JSON.stringify(amazonRun(overrides))) as RunRecord;

test('a legit run breaks no rule: the fixture, her mercenary, a tier, a run that sends its pace', () => {
  expect(reasons(run())).toEqual([]);
  expect(reasons(run({ merc: desertMerc() }))).toEqual([]);
  expect(reasons(tierRun(12, 400))).toEqual([]);
  expect(reasons(run({ build: '20261025.1 · 1234567', pace: { kills: 9000, seconds: 1950, damage: 1e9, damageSeconds: 1950 } }), { releases: [{ id: '20261025.1', date: '2026-10-25' }, ...RELEASES] })).toEqual([]);
});

describe('build', () => {
  test('a release, its whole line its own', () => {
    expect(buildFits('20261024.1 · abcdef0', RELEASES, NOW)).toBe(true);
    expect(buildFits('20261024.1 ·abcdef0', RELEASES, NOW)).toBe(true);
    expect(buildFits('20261024.1 · 1234567', RELEASES, NOW)).toBe(false);
    expect(buildFits('20261024.2 · abcdef0', RELEASES, NOW)).toBe(false);
    expect(buildFits('dev · abcdef0+', RELEASES, NOW)).toBe(false);
  });

  test("a release's line with a changed file's + (HOR-6178: 20261103.2's desktop installers)", () => {
    expect(buildFits('20261024.1 ·abcdef0+', RELEASES, NOW)).toBe(true);
    expect(buildFits('20261024.1 ·1234567+', RELEASES, NOW)).toBe(false);
  });

  test(`none before the leaderboard's first (${FIRST_BUILD}); one replaced stays good ${RECENT_DAYS} days`, () => {
    const old: Release[] = [{ id: '20261024.1', date: '2026-10-24' }, { id: '20261023.3', date: '2026-10-23' }];
    expect(buildFits('20261023.3 · 87f29d77', old, NOW)).toBe(false);
    const later: Release[] = [{ id: '20261201.1', date: '2026-12-01' }, { id: '20261110.1', date: '2026-11-10' }, ...RELEASES];
    expect(buildFits('20261024.1 · abcdef0', later, Date.parse('2026-11-10T00:00:00Z') + (RECENT_DAYS - 1) * DAY)).toBe(true);
    expect(buildFits('20261024.1 · abcdef0', later, Date.parse('2026-11-10T00:00:00Z') + (RECENT_DAYS + 1) * DAY)).toBe(false);
    expect(buildFits('20261201.1 · 0000000', later, Date.parse('2027-06-01T00:00:00Z'))).toBe(true);
  });

  // The owner: the Softcore Terror boards show SOFTCORE_TERROR_FROM or newer alone, whenever a run was played or sent (1 Nov, 5 Nov).
  test(`a Softcore Terror run from before ${SOFTCORE_TERROR_FROM} is refused, played and sent whenever; Hardcore's and the difficulties' aren't`, () => {
    const live: Release[] = [
      { id: '20261105.4', date: '2026-11-05', at: '2026-11-05T15:00:00.000Z' },
      { id: '20261105.3', date: '2026-11-05', at: '2026-11-05T10:40:33.585Z', balance: true },
      { id: '20261105.2', date: '2026-11-04', at: '2026-11-04T19:31:38.024Z' },
    ];
    const tier = (build: string, endedAt: string) => tierRun(120, 300, { build: `${build} ·4e657e90`, endedAt });
    // Played before the release went live, and inside its grace: both refused now on Softcore's boards.
    expect(terrorBuildFits(tier('20261105.2', '2026-11-05T09:00:00.000Z'), live)).toBe(false);
    expect(terrorBuildFits(tier('20261105.2', '2026-11-05T11:30:00.000Z'), live)).toBe(false);
    expect(terrorBuildFits(tier('20261105.3', '2026-11-05T11:30:00.000Z'), live)).toBe(true);
    expect(terrorBuildFits(tier('20261105.4', '2026-11-05T16:00:00.000Z'), live)).toBe(true);
    // Hardcore's keep the grace; a difficulty run isn't a Terror run.
    expect(terrorBuildFits({ ...tier('20261105.2', '2026-11-05T09:00:00.000Z'), mode: 'hc' as const }, live)).toBe(true);
    expect(terrorBuildFits({ ...tier('20261105.2', '2026-11-05T09:00:00.000Z'), board: { kind: 'difficulty', difficulty: 'hell' } } as RunRecord, live)).toBe(true);
  });

  // HOR-5781: a player's runs queued before 1 Nov came back `build` eight times each, ahead of every new clear of his.
  test('a Terror run older than its boards, refused for build alone, is gone for good; any other refusal may be taken later', () => {
    const live: Release[] = [
      { id: '20261106.1', date: '2026-11-06', at: '2026-11-06T10:00:00.000Z' },
      { id: '20261105.3', date: '2026-11-05', at: '2026-11-05T10:40:33.585Z', balance: true },
      { id: '20261105.2', date: '2026-11-04', at: '2026-11-04T19:31:38.024Z' },
    ];
    const now = ctx({ releases: live, now: Date.parse('2026-11-06T12:00:00.000Z') });
    const old = tierRun(12, 400, { build: '20261105.2 ·4e657e90' });
    expect(refusals(old, now)).toContain('build');
    expect(goneForGood(old, now, ['build'])).toBe(true);
    // Another reason beside it, or a build the releases don't know (a release minutes old): a 422, tried again.
    expect(goneForGood(old, now, ['build', 'ranks'])).toBe(false);
    expect(goneForGood(tierRun(12, 400, { build: '20261106.2 ·0000000' }), now, ['build'])).toBe(false);
    // A difficulty's run and Hardcore's (which keeps the grace) aren't.
    expect(goneForGood({ ...old, board: { kind: 'difficulty', difficulty: 'hell' } } as RunRecord, now, ['build'])).toBe(false);
    expect(goneForGood({ ...old, mode: 'hc' as const }, now, ['build'])).toBe(false);
    // The service's releases unknown: nothing is.
    expect(goneForGood(old, { ...now, releases: null }, ['build'])).toBe(false);
  });

  // HOR-3851: a deep tier on 20261026.1, posted after the nerfs of 20261026.3 and .4.
  test(`a Terror run on a build a balance release replaced counts only if it ended within ${TERROR_GRACE_MS / 3_600_000} h of it going live`, () => {
    const live: Release[] = [
      { id: '20261027.2', date: '2026-10-27', at: '2026-10-27T13:25:55.000Z' },
      { id: '20261027.1', date: '2026-10-27', at: '2026-10-27T08:00:13.000Z', balance: true },
      { id: '20261026.4', date: '2026-10-26', at: '2026-10-26T21:53:47.000Z', balance: true },
      { id: '20261026.3', date: '2026-10-26', at: '2026-10-26T16:40:58.000Z', balance: true },
      { id: '20261026.2', date: '2026-10-26' },
      { id: '20261026.1', date: '2026-10-26' },
    ];
    // Hardcore's, which keeps the grace (Softcore's started over from SOFTCORE_TERROR_FROM, below).
    const tier = (build: string, endedAt: string) => ({ ...tierRun(200, 120, { build: `${build} ·0a1b2c3d`, endedAt }), mode: 'hc' as const });
    expect(terrorBuildFits(tier('20261026.1', '2026-10-27T10:30:00.000Z'), live)).toBe(false);
    // Played before the first nerf went live, sent whenever: it counts. Within the grace too, not past it.
    expect(terrorBuildFits(tier('20261026.1', '2026-10-26T16:00:00.000Z'), live)).toBe(true);
    expect(terrorBuildFits(tier('20261026.1', '2026-10-26T18:30:00.000Z'), live)).toBe(true);
    expect(terrorBuildFits(tier('20261026.1', '2026-10-26T18:45:00.000Z'), live)).toBe(false);
    // 20261027.2 only eased a rule: a 20261027.1 tab still counts after it; the newest always does.
    expect(terrorBuildFits(tier('20261027.1', '2026-10-28T12:00:00.000Z'), live)).toBe(true);
    expect(terrorBuildFits(tier('20261027.2', '2026-11-20T12:00:00.000Z'), live)).toBe(true);
    // Not a Terror run: the rule stays out of it.
    expect(terrorBuildFits({ ...tier('20261026.1', '2026-10-27T10:30:00.000Z'), board: { kind: 'difficulty', difficulty: 'hell' } } as RunRecord, live)).toBe(true);
    // A release from before `at` went live by its day's end, at the latest.
    const dated: Release[] = [{ id: '20261026.3', date: '2026-10-26', balance: true }, { id: '20261026.1', date: '2026-10-26' }];
    expect(terrorBuildFits(tier('20261026.1', '2026-10-27T01:30:00.000Z'), dated)).toBe(true);
    expect(terrorBuildFits(tier('20261026.1', '2026-10-27T02:30:00.000Z'), dated)).toBe(false);
  });

  test("unchecked without the releases; the local setup's dev builds pass", () => {
    const dev = run({ build: 'dev · abcdef0+', notes: ['debug'] });
    expect(reasons(dev)).toEqual(['build', 'debug']);
    expect(reasons(dev, { releases: null })).toEqual(['debug']);
    expect(reasons(dev, { acceptDev: true })).toEqual([]);
  });
});

test("a flagged run is refused, each flag its reason (the owner's call: no flagged run on the board), the game's own too", () => {
  expect(breaches(run({ flags: ['gear'] }), ctx())).toEqual([{ reason: 'gear', detail: 'flagged' }]);
  expect(reasons(run({ flags: ['points', 'skills', 'merc', 'level', 'time', 'attributes'] }))).toEqual(['points', 'attributes', 'level', 'time', 'skills', 'merc']);
});

test("the game's marks: debug, patched and edited refuse; an import alone doesn't", () => {
  expect(reasons(run({ notes: ['imported'] }))).toEqual([]);
  expect(reasons(run({ notes: ['debug'] }))).toEqual(['debug']);
  expect(reasons(run({ notes: ['patched'] }))).toEqual(['patched']);
  expect(reasons(run({ notes: ['imported', 'edited'] }))).toEqual(['edited']);
});

test("fields: a tier's run has its act; the pace's seconds hold the run's time and the meter's", () => {
  const tier = tierRun(5, 400);
  delete tier.act;
  expect(reasons(tier)).toEqual(['fields']);
  expect(reasons(run({ pace: { kills: 100, seconds: 1000, damage: 1e6, damageSeconds: 900 } }))).toEqual(['fields']);
  expect(reasons(run({ pace: { kills: 100, seconds: 2000, damage: 1e6, damageSeconds: 2500 } }))).toEqual(['fields']);
  expect(reasons(run({ pace: { kills: 100, seconds: 2000, damage: 1e6, damageSeconds: 600 } }))).toEqual([]);
});

test('level: 1-99, experience within what the level needs', () => {
  const r = run();
  r.hero.xp = 1e10;
  expect(reasons(r)).toEqual(['level']);
});

test('build: a Terror run sent from before the waves (record version 4) is refused; a difficulty run from then is not (HOR-3098)', () => {
  expect(reasons(tierRun(3, 400), { sent: WAVES_RECORD - 1 })).toEqual(['build']);
  expect(reasons(tierRun(3, 400), { sent: WAVES_RECORD })).toEqual([]);
  expect(reasons(tierRun(3, 400))).toEqual([]);
  expect(reasons(run(), { sent: WAVES_RECORD - 1 })).toEqual([]);
});

test("time: no faster than the bosses come, 30:00 a difficulty and a tier's waves' floor (HOR-3067)", () => {
  expect(reasons(run({ time: 1799 }))).toEqual(['time']);
  expect(reasons(run({ time: 1800 }))).toEqual([]);
  expect(reasons(tierRun(3, TIER_TIME_FLOOR - 1))).toEqual(['time']);
  expect(reasons(tierRun(3, TIER_TIME_FLOOR))).not.toContain('time');
});

test("time: a tier clear sent from the time limit's build past its 10 minutes is refused, an older build's isn't (HOR-3409)", () => {
  // The game ends a tier run at the limit as a death: a clear past it is a record it didn't make.
  expect(TIER_TIME_LIMIT).toBe(600);
  expect(reasons(tierRun(3, TIER_TIME_LIMIT + 2), { sent: TIME_LIMIT_RECORD })).toEqual(['time']);
  expect(reasons(tierRun(3, 3600), { sent: TIME_LIMIT_RECORD })).toEqual(['time']);
  // The boss falling in the frame that straddles the limit.
  expect(reasons(tierRun(3, TIER_TIME_LIMIT + 0.5), { sent: TIME_LIMIT_RECORD })).toEqual([]);
  expect(reasons(tierRun(3, TIER_TIME_LIMIT - 1), { sent: TIME_LIMIT_RECORD })).toEqual([]);
  // Played with no limit: a version 5 clear of an hour stands, and so does a stored run read back (no version sent).
  expect(reasons(tierRun(3, 3600), { sent: TIME_LIMIT_RECORD - 1 })).toEqual([]);
  expect(reasons(tierRun(3, 3600))).toEqual([]);
  // A difficulty's run has no limit.
  expect(reasons(run({ time: 3600 }), { sent: TIME_LIMIT_RECORD })).toEqual([]);
});

test("points: D2's for her level, all three Tomes, and 20 points' grace; a hero from before the chest cap past them is refused (the owner's call)", () => {
  const ceiling = d2StatPointsAtClear(93);
  // The fixture is at the ceiling itself.
  expect(5 * (71 + 23) + 5).toBe(ceiling);
  const r = run();
  // Twenty over, 525 at level 99, counts (POINTS_GRACE, the owner, 28 Oct, HOR-4068); one more doesn't.
  r.hero.points.unspent = 20;
  expect(reasons(r)).toEqual([]);
  r.hero.points.unspent = 21;
  expect(reasons(r)).toEqual(['points']);
});

test("attributes: as allocated, her points and Charsi's ranks", () => {
  const r = run();
  r.hero.attributes.strength = 999;
  expect(reasons(r)).toEqual(['attributes']);
});

describe('skills', () => {
  test("hers, within its maximum level, none twice, her slots' worth", () => {
    const other = run();
    other.hero.skills.push({ id: 'whirlwind', name: 'Whirlwind', level: 1, tree: 2 });
    expect(reasons(other)).toEqual(['skills']);
    const high = run();
    high.hero.skills[0].level = 9;
    expect(reasons(high)).toEqual(['skills']);
    const twice = run();
    twice.hero.skills.push({ ...twice.hero.skills[0] });
    expect(reasons(twice)).toEqual(['skills']);
    const slots = run();
    slots.hero.slots = 2;
    expect(reasons(slots)).toEqual(['skills']);
  });

  test("passives hers or every class's, within their maximum; tree picks within three", () => {
    const shared = run();
    shared.hero.passives.push({ id: 'telekinesis', name: 'Telekinesis', level: 5 });
    expect(reasons(shared)).toEqual([]);
    shared.hero.passives[2].level = 6;
    expect(reasons(shared)).toEqual(['skills']);
    const other = run();
    other.hero.passives.push({ id: 'ironSkin', name: 'Iron Skin', level: 1 });
    expect(reasons(other)).toEqual(['skills']);
    const trees = run();
    trees.hero.trees = [4, 3, 3];
    expect(reasons(trees)).toEqual(['skills']);
  });
});

describe('skill modifiers (HOR-3048)', () => {
  /** A Paladin with six skills and five auras, an option on `on` of them, skills first. */
  const paladin = (on: number) => {
    const skills = [['blessedHammer', 'swarm'], ['holyBolt', 'fan'], ['zeal', 'focus'], ['charge', 'trail'], ['holyShield', 'ward'], ['smite', 'pin']];
    const auras = [['might', 'crowd'], ['holyFire', 'pyre'], ['holyFreeze', 'glacier'], ['holyShock', 'arc'], ['concentration', 'momentum']];
    const r = run();
    r.hero.class = 'paladin';
    r.hero.skills = skills.map(([id, mod], i) => ({ id, name: id, level: 8, tree: 1, ...(i < on && { mod }) }));
    r.hero.passives = auras.map(([id, mod], i) => ({ id, name: id, level: 5, ...(i + skills.length < on && { mod }) }));
    return r;
  };

  test("a skill's and an aura's own options, up to a class's 10 points, are legit; none at all too", () => {
    expect(reasons(paladin(0))).toEqual([]);
    expect(reasons(paladin(8))).toEqual([]);
    expect(reasons(paladin(10))).toEqual([]);
  });

  test("an option not its skill's is refused as mods, naming the skill and the option", () => {
    const other = paladin(2);
    other.hero.skills[0].mod = 'fan';
    expect(breaches(other, ctx())).toEqual([{ reason: 'mods', detail: 'blessedHammer: fan' }]);
    const none = run();
    none.hero.passives[0].mod = 'blink';
    expect(reasons(none)).toEqual(['mods']);
    const proto = paladin(0);
    proto.hero.skills[0].mod = 'constructor';
    expect(reasons(proto)).toEqual(['mods']);
  });

  test('more options on than the 10 points a class holds is refused as modPoints', () => {
    expect(reasons(paladin(11))).toEqual(['modPoints']);
  });
});

describe('gear', () => {
  test("an item outside its rolls: a rare's mod, a unique's stat, its base's defense", () => {
    const rare = run();
    rare.hero.gear.push({ slot: 'ring1', item: { i: 'x1ring00mvjy7w6n', b: 'Ring', t: 'ring', r: 'r', n: 'Bone Band', l: 40, m: [['strength', 999]] } });
    expect(breaches(rare, ctx())).toEqual([{ reason: 'gear', detail: `ring1: strength 999 past its most, ${MOD_CEILINGS.strength}` }]);
    const crown = run();
    crown.hero.gear[0].item.s = [['item_allskills', 20]];
    expect(breaches(crown, ctx())).toEqual([{ reason: 'gear', detail: 'head: Peasant Crown: item_allskills 20 outside its row' }]);
    const armor = run();
    armor.hero.gear[0].item.d = 500;
    expect(reasons(armor)).toEqual(['gear']);
  });

  test('a slot twice', () => {
    const twice = run();
    twice.hero.gear.push({ ...twice.hero.gear[0] });
    expect(reasons(twice)).toEqual(['gear']);
  });

  test("without the item tables a unique's row isn't checked, a magic item's mods still are", () => {
    const crown = run();
    crown.hero.gear[0].item.s = [['item_allskills', 20]];
    expect(reasons(crown, { tables: null })).toEqual([]);
  });
});

describe('charms (HOR-1367)', () => {
  const charmed = (edit: (charms: ReturnType<typeof charmWindow>) => void = () => {}) => {
    const r = run();
    const charms = charmWindow();
    edit(charms);
    r.hero.charms = charms;
    return r;
  };
  const detail = (r: RunRecord) => breaches(r, ctx()).map((b) => `${b.reason} ${b.detail}`);

  test('a legit window breaks no rule', () => {
    expect(reasons(charmed())).toEqual([]);
  });

  test("a charm outside its base's rolls, a Gheed's outside its row, no charm at all", () => {
    expect(detail(charmed((c) => (c[1].item.m = [['life', 21]])))).toEqual(["gear charms: life 21 past a Small Charm's most, 20"]);
    expect(detail(charmed((c) => (c[0].item.m = [['skilltab0', 2]])))).toEqual(["gear charms: skilltab0 2 past a Grand Charm's most, 1"]);
    expect(detail(charmed((c) => (c[2].item.s = [['item_magicbonus', 41]])))).toEqual(["gear charms: Gheed's Fortune: item_magicbonus 41 outside its row"]);
    expect(detail(charmed((c) => (c[1].item = { ...amazonRun().hero.gear[0].item })))).toEqual(['gear charms: no charm in the Charms window']);
  });

  test("two on one cell, one past the grid's foot, a second Gheed's Fortune", () => {
    expect(detail(charmed((c) => (c[1].at = [0, 2])))).toEqual(['gear charms: two on one cell']);
    expect(detail(charmed((c) => (c[0].at = [3, 2])))).toEqual(['gear charms: one past the grid']);
    expect(detail(charmed((c) => c.push({ ...c[2], at: [3, 0] })))).toEqual(["gear charms: two of Gheed's Fortune"]);
  });
});

test("merc: a hire he can be, his gear within its rolls", () => {
  expect(reasons(run({ merc: desertMerc({ level: 95 }) }))).toEqual(['merc']);
  const visage = desertMerc();
  visage.gear[0].item.s = [['item_allskills', 9]];
  expect(reasons(run({ merc: visage }))).toEqual(['merc']);
});

describe('forged (HOR-3370)', () => {
  const at = (ms: number, prefix = 'k3j9x0aq') => prefix + ms.toString(36);
  const MS = Date.parse('2026-10-25T17:54:26.895Z');
  const grand = (i: string) => ({ i, b: 'Grand Charm', t: 'charm', r: 'm', n: "Bowyer's Grand Charm", l: 91, m: [['skilltab0', 1]] }) as CharmRecord['item'];
  const window = (ids: string[]) => ids.map((i, n): CharmRecord => ({ at: [n % 5, 0], item: grand(i) }));

  test("newId's ids pass: a short random part, the same millisecond twice, her mercenary's", () => {
    expect(idMillis(at(MS))).toBe(MS);
    expect(idMillis(at(MS, 'a'))).toBe(MS);
    const two = run();
    two.hero.charms = window([at(MS), at(MS, 'zz9')]);
    expect(reasons(two)).toEqual([]);
    expect(reasons(run({ merc: desertMerc() }))).toEqual([]);
  });

  test('an id the game never writes: an editor\'s hex before a date, words, a date before 2025', () => {
    expect(idMillis('7eec4dc61685a6d8d8c5mvo4niz3')).toBeNull();
    expect(idMillis('barb90_weapon')).toBeNull();
    expect(idMillis('k3j9x0aq00000001')).toBeNull();
    const hex = run();
    hex.hero.gear[0].item.i = '8e0ebac19d065b5emvnnc7eu';
    expect(breaches(hex, ctx())).toEqual([{ reason: 'forged', detail: 'head: an id the game never writes' }]);
    const charm = run();
    charm.hero.charms = window(['editmvmiwp1afdfe73f2edec']);
    expect(breaches(charm, ctx())).toEqual([{ reason: 'forged', detail: 'charms: an id the game never writes' }]);
    const merc = desertMerc();
    merc.gear[0].item.i = 'merc_weapon';
    expect(breaches(run({ merc }), ctx())).toEqual([{ reason: 'forged', detail: `merc ${merc.gear[0].slot}: an id the game never writes` }]);
  });

  test(`more than ${CHARMS_A_MILLISECOND} charms or ${ITEMS_A_MILLISECOND} items made in one millisecond`, () => {
    const charms = run();
    charms.hero.charms = window([at(MS, 'a'), at(MS, 'b'), at(MS, 'c')]);
    expect(breaches(charms, ctx())).toEqual([{ reason: 'forged', detail: 'charms: 3 made in one millisecond' }]);
    const spread = run();
    spread.hero.charms = window([at(MS, 'a'), at(MS, 'b'), at(MS + 1, 'c')]);
    expect(reasons(spread)).toEqual([]);
    const ring = (i: string) => ({ slot: 'ring1', item: { i, b: 'Ring', t: 'ring', r: 'r', n: 'Bone Band', l: 40, m: [['strength', 5]] } }) as RunRecord['hero']['gear'][number];
    const hero = (n: number) => ({ ...run().hero, gear: Array.from({ length: n }, (_, k) => ring(at(MS, `r${k}`))), charms: undefined });
    expect(forgedProblem({ hero: hero(ITEMS_A_MILLISECOND), merc: undefined })).toBeNull();
    expect(forgedProblem({ hero: hero(ITEMS_A_MILLISECOND + 1), merc: undefined })).toBe(`${ITEMS_A_MILLISECOND + 1} items made in one millisecond`);
  });
});

describe('numbers', () => {
  test('no resistance past 95', () => {
    const r = run();
    r.hero.numbers.fireResist = 96;
    expect(reasons(r)).toEqual(['numbers']);
    r.hero.numbers.fireResist = 95;
    expect(reasons(r)).toEqual([]);
  });

  test("a Terror tier run's screen shows Terror's hard cap, 97.5 (HOR-5902)", () => {
    const t = tierRun(40, 400);
    t.hero.numbers.lightningResist = 97.5;
    expect(reasons(t)).not.toContain('numbers');
    // Her screen rounds the cap, 97.5, to 98 (heroStats.ts), and the record sends the screen's number (HOR-6214).
    t.hero.numbers.lightningResist = 98;
    expect(reasons(t)).not.toContain('numbers');
    t.hero.numbers.lightningResist = 98.5;
    expect(reasons(t)).toContain('numbers');
    const hell = run();
    hell.hero.numbers.lightningResist = 97.5;
    expect(reasons(hell)).toContain('numbers');
  });

  test(`her screen's damage a second within ${DAMAGE_A_SECOND / 1e6} million`, () => {
    expect(shownDamage([{ label: 'Damage', value: '73.5k' }])).toBe(73_500);
    expect(shownDamage([{ label: 'Damage', value: '6,505k' }])).toBe(6_505_000);
    // HOR-9160's short numbers past millions.
    expect(shownDamage([{ label: 'Damage', value: '12.64B' }])).toBe(12_640_000_000);
    // A Spanish computer's record: its decimal mark is a comma.
    expect(shownDamage([{ label: 'Damage', value: '4,16T' }])).toBe(4_160_000_000_000);
    expect(shownDamage([{ label: 'Damage', value: '1-6' }])).toBe(1);
    expect(shownDamage([{ label: 'Life', value: '1,204' }])).toBeNull();
    const r = run();
    r.hero.stats.push({ label: 'Damage', value: '28314k' });
    expect(reasons(r)).toEqual([]);
    r.hero.stats[2].value = '419034k';
    expect(reasons(r)).toEqual(['numbers']);
  });

  test("her screen's most is raised by TEMPER_STEP for each Forge temper on her gear (HOR-6256, HOR-7514)", () => {
    const r = run();
    r.hero.stats.push({ label: 'Damage', value: '419034k' });
    expect(reasons(r)).toEqual(['numbers']);
    // Ten tempers on one worn item: five times the cap at 40% a temper, 1.5 billion.
    r.hero.gear[0].item.f = { t: { m0: 6, m1: 4 }, h: '0123456789abcdef' };
    expect(temperedDamageScale(r.hero)).toBe(5);
    expect(reasons(r)).toEqual([]);
    r.hero.stats[r.hero.stats.length - 1].value = '1501000k';
    expect(reasons(r)).toEqual(['numbers']);
  });

  // HOR-4054: her screen shows the hero she is, so its most goes by the deepest tier the record shows, the run's or
  // her save's, as the meter's does by the run's.
  test("her screen's most climbs with the deepest tier her record shows: the run's, or her save's", () => {
    const shown = (r: RunRecord, value: string) => (r.hero.stats.push({ label: 'Damage', value }), r);
    const tier300 = (value: string) => shown(tierRun(300, 400), value);
    expect(reasons(tier300('2,000,000k'))).toEqual([]);
    expect(reasons(tier300(`${Math.round((damageASecondMost(300) * 10) / 1000)}k`))).toEqual(['numbers']);
    // Normal replayed by a hero whose save has cleared tier 300: her climb record's deep.
    const deep = run();
    deep.climb = { heroId: 'h'.repeat(22), base: null, steps: [], top: 0, deep: 300 } as unknown as RunRecord['climb'];
    expect(reasons(shown(JSON.parse(JSON.stringify(deep)), '2,000,000k')).filter((x) => x === 'numbers')).toEqual([]);
    expect(reasons(shown(run(), '2,000,000k'))).toEqual(['numbers']);
  });
});

describe('pace', () => {
  const later = { releases: [{ id: '20261025.1', date: '2026-10-25' }, ...RELEASES] };
  const paced = (pace: RunRecord['pace']) => run({ build: '20261025.1 · 1234567', time: 1950, ...(pace && { pace }) });

  test(`a difficulty's kills a minute within ${DIFFICULTY_KILLS_A_MINUTE}, damage a second within ${DAMAGE_A_SECOND / 1e6} million`, () => {
    expect(reasons(paced({ kills: (DIFFICULTY_KILLS_A_MINUTE * 1950) / 60, seconds: 1950, damage: 0, damageSeconds: 1950 }), later)).toEqual([]);
    expect(reasons(paced({ kills: (DIFFICULTY_KILLS_A_MINUTE * 1950) / 60 + 100, seconds: 1950, damage: 0, damageSeconds: 1950 }), later)).toEqual(['pace']);
    expect(reasons(paced({ kills: 0, seconds: 1950, damage: DAMAGE_A_SECOND * 1951, damageSeconds: 1950 }), later)).toEqual(['pace']);
  });

  // HOR-5849: a hero Akara restarted at 99 keeps her gear, and no waves hold a difficulty's kills: a player's
  // Amazon's Normal clears past 4,000 a minute were refused.
  test(`a restarted hero's Normal clear past ${KILLS_A_MINUTE} a minute counts; a tier's doesn't`, () => {
    const fast = { kills: (6000 * 1950) / 60, seconds: 1950, damage: 0, damageSeconds: 1950 };
    expect(reasons(paced(fast), later)).toEqual([]);
    const tierPace = (kills: number) => tierRun(5, 120, { build: '20261025.1 · 1234567', pace: { kills, seconds: 120, damage: kills * 50_000, damageSeconds: 120 } });
    expect(reasons(tierPace(KILLS_A_MINUTE * 2), later)).toEqual([]);
    expect(reasons(tierPace(KILLS_A_MINUTE * 2 + 100), later)).toEqual(['pace']);
  });

  // HOR-8136: past tier 100 a tier holds more monsters, and a hero on the waves' hold kills them as fast as they come:
  // the most climbs with the count, 4,000 to about tier 117, 7,601 at 700.
  test('a tier\'s most kills a minute climbs with its count past tier 100', () => {
    for (const t of [1, 50, 100, 110]) expect(killsAMinuteMost(t)).toBe(KILLS_A_MINUTE);
    expect(killsAMinuteMost(700)).toBe(Math.ceil((KILLS_COUNT_MARGIN * tierMonsterCount(700) * 60) / TIER_FASTEST_WAVES));
    expect(killsAMinuteMost(700)).toBe(7601);
    for (let t = 100; t < 2000; t++) expect(killsAMinuteMost(t + 1)).toBeGreaterThanOrEqual(killsAMinuteMost(t));
    const deepPace = (kills: number) => tierRun(700, 200, { build: '20261025.1 · 1234567', pace: { kills: (kills * 200) / 60, seconds: 200, damage: ((kills * 200) / 60) * 2 * damageAKillFloor(700), damageSeconds: 200 } });
    // Part 2's fastest D2-like clear killed 3,995 a minute at tier 500 (docs/balance/2026-11-17-terror-difficulty.md).
    expect(reasons(deepPace(7000), later)).toEqual([]);
    expect(reasons(deepPace(7700), later)).toEqual(['pace']);
  });

  // HOR-4054: a clear deals its monsters' life, which climbs with the tier; the flat 300 million refused fast legit
  // clears somewhere past tier 150-200.
  describe(`a Terror tier's most climbs with its monsters' life (${DAMAGE_A_LIFE_SECOND / 1e6} million for each of tier 1's)`, () => {
    const tierPaced = (n: number, perSecond: number, seconds = 120) => tierRun(n, seconds, { build: '20261025.1 · 1234567', pace: { kills: 5000, seconds, damage: perSecond * seconds, damageSeconds: seconds } });
    /** The live runs' highest damage a second by their tier's life, 28 Oct: an Amazon's tier 13 in 113 s. */
    const LIVE_MOST = 4_460_000;

    test('the most: 300 million on a difficulty and to tier 31, then the tier\'s life', () => {
      expect(damageASecondMost(0)).toBe(DAMAGE_A_SECOND);
      expect(damageASecondMost(1)).toBe(DAMAGE_A_SECOND);
      expect(damageASecondMost(30)).toBe(DAMAGE_A_SECOND);
      expect(Math.round(damageASecondMost(100) / 1e6)).toBe(1516);
      expect(Math.round(damageASecondMost(131) / 1e6)).toBe(2345);
      expect(Math.round(damageASecondMost(250) / 1e6)).toBe(7156);
      expect(Math.round(damageASecondMost(400) / 1e6)).toBe(19838);
    });

    test.each([250, 400])("a legit fast clear at tier %i: the live runs' best for its life, kept", (n) => {
      const perSecond = LIVE_MOST * tierLifeScale(n);
      expect(perSecond).toBeGreaterThan(DAMAGE_A_SECOND);
      expect(reasons(tierPaced(n, perSecond), later)).toEqual([]);
      expect(reasons(tierPaced(n, perSecond * 5, 100), later)).toEqual([]);
    });

    test("the live runs of 28 Oct kept: a Paladin's tier 100 at 95 million a second, the top tier 131's 60.7", () => {
      expect(reasons(tierPaced(100, 95_300_000, 304), later)).toEqual([]);
      expect(reasons(tierPaced(131, 60_700_000, 498), later)).toEqual([]);
    });

    test.each([1, 300])('ten times past the most at tier %i refused; a difficulty run past 300 million too', (n) => {
      expect(reasons(tierPaced(n, damageASecondMost(n) * 10), later)).toEqual(['pace']);
      expect(reasons(tierPaced(n, damageASecondMost(n) * 1.01), later)).toEqual(['pace']);
      expect(reasons(paced({ kills: 0, seconds: 1950, damage: DAMAGE_A_SECOND * 1951, damageSeconds: 1950 }), later)).toEqual(['pace']);
    });
  });

  test("a few seconds' meter says nothing; every build after the first sends its pace", () => {
    expect(reasons(paced({ kills: 0, seconds: 1950, damage: DAMAGE_A_SECOND * 50, damageSeconds: 30 }), later)).toEqual([]);
    expect(reasons(paced(undefined), later)).toEqual(['pace']);
    // The first build sends none.
    expect(reasons(run())).toEqual([]);
  });

  // HOR-3906: an edited game on 20261027.1, tiers 51 to 219 in about 112 s each at 1,000-7,000 damage a kill: a game
  // edited so its monsters have almost no life, its waves whole.
  describe(`a Terror tier's damage a kill at least its floor (${DAMAGE_A_KILL.toLocaleString('en')} at tier 1, climbing with its monsters' life)`, () => {
    const tier = (n: number, pace: NonNullable<RunRecord['pace']>, extra: Partial<RunRecord> = {}) => tierRun(n, 112, { build: '20261025.1 · 1234567', pace, ...extra });
    const edited = (n: number, kills: number, damage: number) => tier(n, { kills, seconds: 112.4, damage, damageSeconds: 112.4 });

    test("the floor: tier 1's, and its monsters' life's climb", () => {
      expect(damageAKillFloor(1)).toBe(DAMAGE_A_KILL);
      expect(Math.round(damageAKillFloor(10))).toBe(8151);
      expect(Math.round(damageAKillFloor(50))).toBe(42740);
      expect(Math.round(damageAKillFloor(100))).toBe(117936);
      expect(Math.round(damageAKillFloor(200))).toBe(374861);
    });

    test('an edited game refused, at tier 51 and at 219; at 20 too, and Hardcore alike', () => {
      expect(reasons(edited(51, 4600, 4_200_000), later)).toEqual(['pace']);
      expect(reasons(edited(51, 4600, 32_000_000), later)).toEqual(['pace']);
      expect(reasons(edited(219, 6400, 43_000_000), later)).toEqual(['pace']);
      expect(reasons(edited(20, 4000, 7000 * 4000), later)).toEqual(['pace']);
      expect(reasons(edited(219, 6400, 43_000_000), { ...later, acceptDev: true })).toEqual(['pace']);
      expect(breaches({ ...edited(219, 6400, 43_000_000), mode: 'hc' }, ctx(later)).map((b) => b.reason)).toEqual(['pace']);
    });

    // The live runs' 5th percentile of damage a kill on 27 Oct, by band of tiers (all players, 20261027.x): each kept
    // at its band's highest tier, and at a fifth of it, where the floor is highest against it.
    const P5: [number, number][] = [
      [3, 53_000],
      [10, 81_000],
      [20, 146_000],
      [40, 263_000],
      [60, 555_000],
      [90, 951_000],
      [122, 1_680_000],
    ];
    test.each(P5)('a legit run kept: tier %i at its band\'s 5th percentile, %i a kill, and at a fifth of it', (n, perKill) => {
      const kills = 2600 + 15 * n;
      expect(reasons(tier(n, { kills, seconds: 150, damage: perKill * kills, damageSeconds: 150 }), later)).toEqual([]);
      expect(reasons(tier(n, { kills, seconds: 150, damage: (perKill / 5) * kills, damageSeconds: 150 }), later)).toEqual([]);
      expect(perKill / damageAKillFloor(n)).toBeGreaterThan(7);
    });

    test('a replay and the Cow tier alike; never a difficulty run; not under a minute of the meter or FLOOR_KILLS kills', () => {
      expect(reasons(tier(51, { kills: 4600, seconds: 112.4, damage: 4_200_000, damageSeconds: 112.4 }, { replay: true }), later)).toEqual(['pace']);
      expect(reasons(tier(51, { kills: 4600, seconds: 112.4, damage: 4_200_000, damageSeconds: 112.4 }, { act: 'cows' }), later)).toEqual(['pace']);
      expect(reasons(paced({ kills: 20_000, seconds: 1950, damage: 1000, damageSeconds: 1950 }), later)).toEqual([]);
      expect(reasons(tier(51, { kills: 4600, seconds: 112.4, damage: 0, damageSeconds: 0 }), later)).toEqual([]);
      expect(reasons(tier(51, { kills: FLOOR_KILLS - 1, seconds: 112.4, damage: 0, damageSeconds: 112.4 }), later)).toEqual([]);
      expect(reasons(tier(51, { kills: FLOOR_KILLS, seconds: 112.4, damage: 0, damageSeconds: 112.4 }), later)).toEqual(['pace']);
    });
  });
});

// HOR-7005, the owner, 6 Nov: "blue items with temper are not possible to be generated since patch Build 20261105.3, so
// those items should not be allowed anymore". Hers, her set put away, her charms and her mercenary's.
test('gear: a magic item holding tempers is refused, wherever it is worn; a rare one may hold them', () => {
  const ring = (r: 'm' | 'r', f?: { t: Record<string, number>; h: string }) => ({ i: 'mring001mvjy7w6n', b: 'Ring', t: 'ring' as const, r, n: r === 'm' ? 'Ring of Strength' : 'Bone Band', l: 40, m: [['strength', 5]] as [string, number][], ...(f && { f }) });
  const tempers = { t: { m0: 2 }, h: '0123456789abcdef' };
  const wearing = (item: ReturnType<typeof ring>) => {
    const r = run();
    r.hero.gear.push({ slot: 'ring1', item });
    return r;
  };
  expect(reasons(wearing(ring('m')))).toEqual([]);
  expect(reasons(wearing(ring('r', tempers)))).toEqual([]);
  expect(breaches(wearing(ring('m', tempers)), ctx())).toContainEqual({ reason: 'gear', detail: 'ring1: Ring of Strength: tempers on a magic item' });
  expect(temperProblem(ring('m', { t: {}, h: '0123456789abcdef' }))).toBeNull();
  const merc = run({ merc: desertMerc() });
  merc.merc!.gear.push({ slot: 'gloves', item: { ...ring('m', tempers), t: 'gloves', b: 'Leather Gloves', n: 'Gloves of Strength' } });
  expect(reasons(merc)).toContain('merc');
  const charm = run({ hero: { ...run().hero, charms: charmWindow() } });
  charm.hero.charms![1].item.f = tempers;
  expect(breaches(charm, ctx())).toContainEqual({ reason: 'gear', detail: 'charms: Small Charm of Vita: tempers on a magic item' });
});
