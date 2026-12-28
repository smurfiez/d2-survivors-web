// HOR-2716: the website's leaderboards page shapes the API's answers for drawing (src/landing/lbShape.ts) and draws its
// charts as SVG strings (src/landing/lbCharts.ts). Both are pure; these hold the tier picker's pages, the charts' series,
// the page's query, and that the charts escape what the API sends and fit the width they're given. Its lines come in
// both languages (lbText.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { PlayerResponse, StatsResponse } from '../src/leaderboard/api.ts';
import { CLASSES, SLOTS } from '../src/leaderboard/rules.ts';
import { CHARM_PIECES, CHARMS_GRID } from '../src/game/d2hud.ts';
import { FLAGS, type GearRecord } from '../src/leaderboard/record.ts';
import { barChart, esc, fit, lineChart, xLabelIndexes } from '../src/landing/lbCharts.ts';
import { BODY_LOCS, CHARM_FRAME, charmCells, characterSheet, DOLL_ORDER, DOLL_SLOTS, iconSpot, itemPicture, lookOf, paperDoll, passiveRow, SHEET_ROWS, TREE, treePages, type ItemsManifest, type SkillIcons } from '../src/landing/lbHero.ts';
import {
  CLASS_COLOR,
  classShares,
  compareBoards,
  formatDay,
  formatShare,
  formatTime,
  highestTiers,
  buildWords,
  headlines,
  niceTicks,
  pageWindow,
  parseTier,
  playerClasses,
  playerName,
  readState,
  tierPages,
  writeState,
} from '../src/landing/lbShape.ts';
import { CLASS_NAMES, fill, FLAG_TEXT, LB_TEXT } from '../src/landing/lbText.ts';

const daily: StatsResponse['daily'] = [
  { day: '2026-10-20', runs: 2, classes: { amazon: { runs: 2, highestTier: 3, best: { hell: 2100 } } } },
  // 21 Oct: no run at all.
  { day: '2026-10-22', runs: 3, classes: { amazon: { runs: 1, highestTier: 1, best: { hell: 2200 } }, paladin: { runs: 2, highestTier: 5, best: { normal: 1900 } } } },
  { day: '2026-10-23', runs: 1, classes: { amazon: { runs: 1, highestTier: 4, best: { hell: 2000 } } } },
];

function stats(overrides: Partial<StatsResponse> = {}): StatsResponse {
  return {
    generatedAt: '2026-10-24T00:00:00.000Z',
    filter: { board: null, flagged: 'show' },
    totals: { runs: 6, players: 3, flagged: 1 },
    boards: { normal: 2, nightmare: 0, hell: 4, tiers: {} },
    classes: [
      { class: 'amazon', runs: 4, players: 2, highestTier: 4, medianTime: { hell: 2100 }, medianLevel: 80 },
      { class: 'paladin', runs: 2, players: 1, highestTier: 5, medianTime: { normal: 1900, hell: 2050 }, medianLevel: 60 },
      { class: 'sorceress', runs: 0, players: 0, highestTier: 0, medianTime: {}, medianLevel: 0 },
    ],
    skills: {},
    passives: {},
    builds: {},
    items: { overall: [], byClass: {} },
    daily,
    ...overrides,
  };
}

describe('times, days and shares as the page writes them', () => {
  test('a time is a clock, never rounded up to a faster one', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(377.9)).toBe('6:17');
    expect(formatTime(1712.4)).toBe('28:32');
    expect(formatTime(3729)).toBe('1:02:09');
  });

  test('a day in each language, the year only when it is not this one', () => {
    expect(formatDay('2026-10-23T05:00:00.000Z', 'en', 2026)).toBe('23 Oct');
    expect(formatDay('2026-10-23', 'ko', 2026)).toBe('10월 23일');
    expect(formatDay('2025-01-02', 'en', 2026)).toBe('2 Jan 2025');
    expect(formatDay('nonsense', 'en')).toBe('');
  });

  test('a share as a percentage, with a tenth under one', () => {
    expect(formatShare(0.4237)).toBe('42%');
    expect(formatShare(0.004)).toBe('0.4%');
    expect(formatShare(0)).toBe('0%');
  });
});

describe('the Terror tier picker', () => {
  const tiers = [1, 2, 9, 10, 11, 35, 120].map((tier) => ({ tier, runs: tier, players: 1, best: { time: 400, name: null, class: 'amazon' as const } }));

  test('pages of ten, only those with a run, each tier with its runs', () => {
    const pages = tierPages(tiers);
    expect(pages.map((p) => [p.from, p.to, p.runs])).toEqual([
      [1, 10, 22],
      [11, 20, 11],
      [31, 40, 35],
      [111, 120, 120],
    ]);
    expect(pages[0].tiers.map((t) => t.runs)).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 9, 10]);
  });

  test('a window of pages around the tier, and whether more lie either side', () => {
    const pages = tierPages(tiers);
    const near = pageWindow(pages, 120, 2);
    expect(near.pages.map((p) => p.from)).toEqual([31, 111]);
    expect(near.before?.from).toBe(11);
    expect(near.after).toBeNull();
    const low = pageWindow(pages, 1, 2);
    expect(low.pages.map((p) => p.from)).toEqual([1, 11]);
    expect(low.before).toBeNull();
    expect(low.after?.from).toBe(31);
    // A tier past every page still lands on the last.
    expect(pageWindow(pages, 9000, 5).pages.at(-1)!.from).toBe(111);
  });

  test('a typed tier is a whole number from 1 to 9999', () => {
    expect(parseTier(' 42 ')).toBe(42);
    expect(parseTier('0')).toBeNull();
    expect(parseTier('1.5')).toBeNull();
    expect(parseTier('10000')).toBeNull();
    expect(parseTier('')).toBeNull();
  });
});

describe('the charts’ series', () => {
  test('shares and highest tiers, the classes with none left out', () => {
    const s = stats();
    expect(classShares(s).map((c) => [c.cls, c.share])).toEqual([
      ['amazon', 4 / 6],
      ['paladin', 2 / 6],
      ['sorceress', 0],
    ]);
    expect(highestTiers(s)).toEqual([
      { cls: 'paladin', tier: 5 },
      { cls: 'amazon', tier: 4 },
    ]);
  });


  test('a build in a few words: its skills the class holds most first, and how many more', () => {
    const words = buildWords({ skills: ['a', 'b', 'c', 'd', 'e'], names: ['A', 'B', 'C', 'D', 'E'] }, [{ id: 'd' }, { id: 'b' }, { id: 'e' }]);
    expect(words.names).toEqual(['D', 'B', 'E']);
    expect(words.more).toBe(2);
    expect(words.all).toEqual(['D', 'B', 'E', 'A', 'C']);
    expect(buildWords({ skills: ['a'], names: ['A'] }, []).more).toBe(0);
  });

  test("the headline facts: the most played class, each class's most held build, the most worn unique", () => {
    const s = stats({
      builds: { amazon: [{ skills: ['x', 'y'], names: ['X', 'Y'], runs: 3, share: 0.75, highestTier: 4 }] },
      skills: { amazon: [{ id: 'y', name: 'Y', runs: 4, share: 1 }] },
      items: { overall: [{ id: 'Shako', name: 'Harlequin Crest', base: 'Shako', runs: 2, share: 1 / 3 }], byClass: {} },
    });
    const head = headlines(s);
    expect(head.played).toMatchObject({ cls: 'amazon', share: 4 / 6 });
    expect(head.builds).toEqual([{ cls: 'amazon', names: ['Y', 'X'], all: ['Y', 'X'], more: 0, share: 0.75, runs: 3, of: 4 }]);
    expect(head.unique?.name).toBe('Harlequin Crest');
    expect(headlines(stats({ classes: [] })).played).toBeNull();
  });

  test('round ticks: counts by 1, 2, 5 and tens; times on whole minutes', () => {
    expect(niceTicks(0, 50, 4)).toEqual([0, 20, 40]);
    expect(niceTicks(0, 3, 4)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(1800, 3000, 4, true)).toEqual([1800, 2100, 2400, 2700, 3000]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  test('seven class colours, one each, every class', () => {
    expect(Object.keys(CLASS_COLOR).sort()).toEqual([...CLASSES].sort());
    expect(new Set(Object.values(CLASS_COLOR)).size).toBe(CLASSES.length);
  });
});

describe('a run and a player', () => {
  test("gear on D2's paper doll: every slot on its body location's box, worn or empty", () => {
    const gear = [
      { slot: 'weapon', name: 'Grandfather', base: 'Colossus Blade', rarity: 'unique', item: { id: 'w', base: 'Colossus Blade' }, lines: [] },
      { slot: 'ring2', name: 'Ring of the Leech', base: null, rarity: 'magic', item: { id: 'r', base: 'Ring' }, lines: [] },
    ] as unknown as GearRecord[];
    const doll = paperDoll(gear);
    expect(doll.map((d) => d.slot)).toEqual(DOLL_ORDER);
    expect(doll.find((d) => d.slot === 'weapon')).toMatchObject({ rect: DOLL_SLOTS.rArm, gear: gear[0] });
    expect(doll.find((d) => d.slot === 'ring2')!.rect).toEqual(DOLL_SLOTS.lHand);
    expect(doll.find((d) => d.slot === 'head')!.gear).toBeNull();
    // ui.json's own boxes when it has them.
    expect(paperDoll(gear, { ...DOLL_SLOTS, rArm: [1, 2, 3, 4] })[2].rect).toEqual([1, 2, 3, 4]);
    for (const slot of SLOTS) expect(DOLL_SLOTS[BODY_LOCS[slot]], slot).toBeDefined();
  });

  test("her Charms window (HOR-1367): the game's 8×4 grid art (HOR-9458), each charm on its cells, one past the grid left off", () => {
    const charm = (b: string, at: [number, number]) => ({ at, item: { i: b, b, t: 'charm', r: 'm' as const, n: b, l: 1 } });
    const cells = charmCells([charm('Grand Charm', [0, 0]), charm('Large Charm', [4, 1]), charm('Small Charm', [2, 3]), charm('Grand Charm', [7, 1]), charm('Large Charm', [3, 3]), charm('Small Charm', [8, 0])]);
    expect(cells.map((c) => c.rect)).toEqual([
      [6, 5, 29, 87],
      [6 + 4 * 29, 5 + 29, 29, 58],
      [6 + 2 * 29, 5 + 3 * 29, 29, 29],
      [6 + 7 * 29, 5 + 29, 29, 87],
    ]);
    // The same cuts of inventory.png as the game's window (d2hud.ts CHARM_PIECES), which lays them 40 and 78 in on the
    // Quest Log's stone in the paper doll's place (centred: 241 px on its 320), its grid (CHARMS_GRID) six and five in.
    const [dx, dy] = [40, 78];
    expect(CHARM_PIECES.filter((p) => p.art === 'inventory')).toEqual(CHARM_FRAME.pieces.map(({ at, from }) => ({ at: [at[0] + dx, at[1] + dy], art: 'inventory', from })));
    expect(CHARMS_GRID).toEqual({ x: CHARM_FRAME.grid.x + dx, y: CHARM_FRAME.grid.y + dy, cell: CHARM_FRAME.grid.cell });
    expect(dx * 2 + CHARM_FRAME.width).toBe(321);
    const last = CHARM_FRAME.pieces.at(-1)!;
    expect([CHARM_FRAME.width, CHARM_FRAME.height]).toEqual([last.at[0] + last.from[2], last.at[1] + last.from[3]]);
  });

  test("an item's picture: a unique's own, else its base's, a ring's look kept by its id; none without the files", () => {
    const inv = (file: string) => ({ file, width: 28, height: 28 });
    const items: ItemsManifest = {
      bases: { 'Colossus Blade': { inv: [inv('items/invgsd.png')] }, Ring: { inv: [inv('items/invrin1.png'), inv('items/invrin2.png')] } },
      uniques: { Grandfather: { inv: [inv('items/invgsdu.png')] } },
    };
    const code = { unique: 'u', rare: 'r', magic: 'm', normal: 'n' } as const;
    const g = (name: string, base: string, rarity: keyof typeof code, id = 'x') => ({ i: id, b: base, t: 'weapon', r: code[rarity], n: name, l: 1, m: [] });
    expect(itemPicture(g('Grandfather', 'Colossus Blade', 'unique'), items)!.file).toBe('items/invgsdu.png');
    expect(itemPicture(g('Ghoul Edge', 'Colossus Blade', 'rare'), items)!.file).toBe('items/invgsd.png');
    expect(itemPicture(g('Gale Grip', 'Ring', 'rare', 'abc'), items)!.file).toBe(items.bases.Ring.inv[lookOf('abc') % 2].file);
    expect(itemPicture(g('Odd', 'No Such Base', 'magic'), items)).toBeNull();
    expect(itemPicture(g('Grandfather', 'Colossus Blade', 'unique'), null)).toBeNull();
  });

  test("skills on the class's three tree pages: hers lit with their level, the rest dimmed, at D2's slots", () => {
    const { pages, extra } = treePages('sorceress', {
      skills: [
        { id: 'fireBolt', name: 'Fire Bolt', level: 7, tree: 1 },
        { id: 'nope', name: 'Nope', level: 1, tree: 1 },
      ],
      passives: [],
    });
    expect(pages.map((p) => p.page)).toEqual([1, 2, 3]);
    const bolt = pages[0].slots.find((s) => s.id === 'fireBolt')!;
    expect(bolt).toMatchObject({ level: 7, row: 1, column: 2, x: TREE.left + TREE.stepX, y: TREE.top });
    expect(pages[0].slots.filter((s) => s.id !== 'fireBolt').every((s) => s.level === null)).toBe(true);
    expect(extra.map((s) => s.id)).toEqual(['nope']);
  });

  test("each skill's and aura's modifier on her tree and passive row by its name (HOR-3048); none where she had none on", () => {
    const { pages } = treePages('paladin', {
      skills: [
        { id: 'blessedHammer', name: 'Blessed Hammer', level: 8, tree: 2, mod: 'tightOrbit' },
        { id: 'zeal', name: 'Zeal', level: 8, tree: 1 },
      ],
      passives: [{ id: 'might', name: 'Might', level: 5, mod: 'crowd' }],
    });
    const slots = pages.flatMap((p) => p.slots);
    expect(slots.find((s) => s.id === 'blessedHammer')!.mod).toBe('Tight Orbit');
    expect(slots.find((s) => s.id === 'zeal')!.mod).toBeNull();
    const row = passiveRow('paladin', { passives: [{ id: 'might', name: 'Might', level: 5, mod: 'crowd' }] });
    expect(row.find((p) => p.id === 'might')!.mod).toBe('Crowd');
  });

  test('her passives in their own row, the shared ones with their D2 items', () => {
    const row = passiveRow('barbarian', {
      passives: [
        { id: 'vitality', name: 'Vitality', level: 5 },
        { id: 'gone', name: 'Gone', level: 2 },
      ],
    });
    expect(row.find((p) => p.id === 'vitality')).toMatchObject({ level: 5, icon: { item: 'charm' } });
    expect(row.at(-1)).toMatchObject({ id: 'gone', level: 2 });
    expect(row.filter((p) => p.level !== null)).toHaveLength(2);
  });

  test("her stats on D2's character screen: the boxed rows on their boxes, Life split, a resistance in its colour and red below zero", () => {
    const { boxes, rest } = characterSheet([
      { label: 'Strength', value: '319' },
      { label: 'Life', value: '2521 / 2600' },
      { label: 'Fire Resistance', value: '-47%' },
      { label: 'Cold Resistance', value: '4%' },
      { label: 'Gold Find', value: '+66%' },
      { label: 'Faster Cast Rate', value: '28% shorter cooldowns' },
      { label: 'Skills', value: '' },
    ]);
    expect(boxes.filter((b) => b.kind === 'value').map((b) => [b.text, b.rect, b.color])).toEqual([
      ['319', SHEET_ROWS.Strength.values[0], 'white'],
      ['2521', SHEET_ROWS.Life.values[0], 'white'],
      ['2600', SHEET_ROWS.Life.values[1], 'white'],
      ['-47%', SHEET_ROWS['Fire Resistance'].values[0], 'red'],
      ['4%', SHEET_ROWS['Cold Resistance'].values[0], 'white'],
      ['28%', SHEET_ROWS['Faster Cast Rate'].values[0], 'white'],
    ]);
    expect(boxes.at(-1)).toMatchObject({ stat: 'Faster Cast Rate', value: '28% shorter cooldowns' });
    expect(boxes.find((b) => b.stat === 'Fire Resistance')).toMatchObject({ kind: 'label', text: 'Fire Resist', color: 'red' });
    expect(boxes.find((b) => b.stat === 'Cold Resistance')!.color).toBe('blue');
    expect(rest).toEqual([{ label: 'Gold Find', value: '+66%' }]);
  });

  test("a skill icon's frame on its sheet, D2's pressed one beside it for a skill she hasn't", () => {
    const icons: SkillIcons = { size: 48, sheets: { sor: { file: 'ui/skillicons-sor.png', columns: 10 } }, skills: { 'Fire Bolt': { sheet: 'sor', frame: 12 } } };
    expect(iconSpot(icons, 'Fire Bolt')).toEqual({ file: 'ui/skillicons-sor.png', x: -96, y: -48 });
    expect(iconSpot(icons, 'Fire Bolt', true)).toEqual({ file: 'ui/skillicons-sor.png', x: -144, y: -48 });
    expect(iconSpot(icons, 'Nothing')).toBeNull();
    expect(iconSpot(null, 'Fire Bolt')).toBeNull();
  });

  test("a player's runs by class, each class's best on each board, her newest name", () => {
    const row = (id: string, cls: 'amazon' | 'paladin', board: string, time: number, level: number, name: string | null) => ({
      rank: 0,
      id,
      player: 'p',
      name,
      class: cls,
      level,
      time,
      endedAt: '2026-10-23T00:00:00.000Z',
      flags: [],
      continued: false,
      glow: false,
      board,
    });
    const player: PlayerResponse = {
      player: 'p',
      runs: [row('a', 'amazon', 'hell', 2100, 90, null), row('b', 'paladin', 'tier-3', 400, 95, 'Kashya'), row('c', 'amazon', 'hell', 2000, 85, 'Old'), row('d', 'amazon', 'normal', 1900, 40, null)],
    };
    const classes = playerClasses(player);
    expect(classes.map((c) => [c.cls, c.runs.length, c.level])).toEqual([
      ['amazon', 3, 90],
      ['paladin', 1, 95],
    ]);
    expect(classes[0].best.get('hell')!.id).toBe('c');
    expect(playerName(player)).toBe('Kashya');
    expect(['tier-12', 'hell', 'tier-3', 'normal'].sort(compareBoards)).toEqual(['normal', 'hell', 'tier-3', 'tier-12']);
  });
});

describe("the page's query", () => {
  test('reads a board, a class, the flagged filter, a run and a player; refuses anything else', () => {
    expect(readState('?board=tier-12&class=paladin&flagged=hide&run=abc_DEF-123')).toEqual({ tab: 'terror', tier: 12, cls: 'paladin', flagged: 'hide', run: 'abc_DEF-123', player: null, mode: 'sc', living: false });
    expect(readState('?board=terror')).toMatchObject({ tab: 'terror', tier: null });
    // A difficulty's board, from before the boards were Terror's alone (HOR-5970), opens Terror's.
    expect(readState('?board=hell')).toMatchObject({ tab: 'terror', tier: null });
    expect(readState('')).toEqual({ tab: 'terror', tier: null, cls: null, flagged: 'show', run: null, player: null, mode: 'sc', living: false });
    expect(readState('?board=tier-0&class=bard&flagged=all&run=<script>&player=a/b')).toEqual({ tab: 'terror', tier: null, cls: null, flagged: 'show', run: null, player: null, mode: 'sc', living: false });
  });

  test('writes back what it read, the defaults left out', () => {
    for (const q of ['?board=tier-12&class=paladin&flagged=hide&run=abc', '?player=0123456789abcdef', '']) expect(writeState(readState(q))).toBe(q);
    expect(writeState({ tab: 'terror', tier: null, cls: null, flagged: 'show', run: null, player: null, mode: 'sc', living: false })).toBe('');
  });
});

describe('the charts as SVG', () => {
  test('escapes what the API sends', () => {
    expect(esc(`<b a="1">'&`)).toBe('&lt;b a=&quot;1&quot;&gt;&#39;&amp;');
    const svg = barChart({ width: 600, label: 'x', rows: [{ label: '<img onerror=x>', value: 1, text: '1', color: '#fff', tip: { head: '"><script>', rows: [] } }] });
    expect(svg).not.toContain('<img');
    expect(svg).not.toContain('<script');
  });

  test('drawn at the width it is given, narrow or wide', () => {
    for (const width of [343, 1000]) {
      const line = lineChart({ width, labels: ['a', 'b', 'c'], series: [{ id: 'amazon', name: 'Amazon', color: '#3987e5', values: [3, null, 5] }], format: String, label: 'tiers' });
      expect(line).toContain(`width="${width}"`);
      expect(line).toContain('data-s="amazon"');
      // A tooltip a day that has a value: two of three.
      expect(line.match(/class="col"/g)).toHaveLength(2);
      const bars = barChart({ width, label: 'classes', rows: [{ label: 'Amazon', value: 2, text: '2', color: '#fff', tip: { head: 'a', rows: [] } }] });
      expect(bars).toContain(`viewBox="0 0 ${width} `);
    }
    expect(lineChart({ width: 400, labels: [], series: [], format: String, label: '' })).toBe('');
    expect(barChart({ width: 400, rows: [], label: '' })).toBe('');
  });

  test('a long label is cut to its room, whole in its tooltip', () => {
    expect(fit('Short', 200)).toBe('Short');
    expect(fit('A very long build of many skills', 74)).toBe('A very lo…');
    expect(xLabelIndexes(30, 300)).toEqual([0, 10, 19, 29]);
    expect(xLabelIndexes(3, 300)).toEqual([0, 1, 2]);
  });
});

describe("the page's lines", () => {
  test('every line in Korean too, with the same blanks', () => {
    for (const key of Object.keys(LB_TEXT.en)) {
      // A count of one ("1 run") is English's own; Korean has no plural.
      if (key.endsWith('One')) continue;
      expect(LB_TEXT.ko[key], key).toBeTruthy();
      expect(LB_TEXT.ko[key].match(/\{\d\}/g)?.sort() ?? [], key).toEqual(LB_TEXT.en[key].match(/\{\d\}/g)?.sort() ?? []);
    }
    for (const key of Object.keys(LB_TEXT.ko)) expect(LB_TEXT.en[key], key).toBeTruthy();
    for (const lang of ['en', 'ko'] as const) {
      expect(Object.keys(CLASS_NAMES[lang]).sort()).toEqual([...CLASSES].sort());
      expect(Object.keys(FLAG_TEXT[lang]).sort()).toEqual([...FLAGS].sort());
    }
    expect(fill('{1} of {0}', 3, 'x')).toBe('x of 3');
  });

  test('the page names its lines by data-t, each one the page has', () => {
    const html = readFileSync('leaderboards/index.html', 'utf8');
    for (const [, key] of html.matchAll(/data-t="([^"]+)"/g)) expect(LB_TEXT.en[key], key).toBeTruthy();
  });
});
