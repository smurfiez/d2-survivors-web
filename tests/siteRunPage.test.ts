// The website's run page (HOR-8691, src/site/leaderboard.ts runBody) reads a hero record of live's build and of the
// builds after it alike: here one in batch/next's shape, the mercenary with all seven of his slots full (HOR-8679), a
// crafted item (HOR-8111), an evolution renamed since the record was made, Charsi's wares, the second weapon set and a
// charm, rendered through the page's own code on a small stand-in for the browser's document.
import { describe, expect, it } from 'vitest';
import type { StoredRun, TopClass, TopResponse } from '../src/leaderboard/api.ts';

/** Just enough of an element for the run page: children, text, classes, attributes; events are noted, never fired. */
class StandIn {
  children: (StandIn | string)[] = [];
  className = '';
  id = '';
  title = '';
  type = '';
  disabled = false;
  hidden = false;
  dataset: Record<string, string> = {};
  style = { setProperty: () => undefined };
  classList = { add: () => undefined, remove: () => undefined, toggle: () => false };
  attrs: Record<string, string> = {};
  #text = '';
  readonly tagName: string;
  constructor(tagName: string) {
    this.tagName = tagName;
  }
  append(...nodes: (StandIn | string)[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: (StandIn | string)[]) {
    this.children = [...nodes];
  }
  set textContent(text: string) {
    this.#text = text;
    this.children = [];
  }
  get textContent(): string {
    return this.#text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(' ');
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  addEventListener() {}
  /** Every element under this one, itself first. */
  all(): StandIn[] {
    return [this, ...this.children.flatMap((c) => (typeof c === 'string' ? [] : c.all()))];
  }
}

const item = (n: string, b: string, r: string, extra: Record<string, unknown> = {}) => ({ i: n.toLowerCase().replace(/\W/g, ''), b, t: 'armor', r, n, l: 90, ...extra });

const RUN = {
  name: 'Tester',
  build: '20261127.1 · abc1234',
  board: { kind: 'tier', tier: 616 },
  time: 315.1,
  act: 2,
  endedAt: '2026-11-26T20:00:00.000Z',
  player: '0123456789abcdef',
  affixes: ['Extra Fast'],
  flags: [],
  notes: [],
  hero: {
    class: 'paladin',
    level: 99,
    xp: 0,
    glow: false,
    slots: 10,
    stats: [
      { label: 'Life', value: '4000 / 4000' },
      { label: 'Mana', value: '900 / 900' },
      { label: 'Damage', value: '12000k' },
    ],
    numbers: { life: 4000, strength: 200, dexterity: 150, vitality: 400, energy: 50, fireResist: 75, coldResist: 75, lightningResist: 80, poisonResist: 60, magicFind: 200 },
    attributes: { strength: 100, dexterity: 50, vitality: 300, energy: 0 },
    trees: [3, 0, 2],
    skills: [
      { id: 'blessedHammer', name: 'Blessed Hammer', level: 8, tree: 1, mod: 'someRenamedOption' },
      { id: 'charge', name: 'Charge', level: 4, tree: 1 },
    ],
    passives: [{ id: 'concentration', name: 'Concentration', level: 5 }],
    gear: [
      { slot: 'weapon', item: item('Hammer of the Test', 'War Hammer', 'c', { t: 'weapon', s: [['strength', 20]], x: [[['str', 2]], 7] }) },
      { slot: 'body', item: item('Enigma', 'Dusk Shroud', 'w', { s: [['item_allskills', 2], ['strength', 30]], f: { t: { s0: 4 }, hf: 1 } }) },
    ],
    swap: [{ slot: 'weapon', item: item('Spirit', 'Monarch', 'w', { s: [['item_allskills', 2]] }) }],
    charms: [{ at: [0, 0], item: item('Gheed’s Fortune', 'Grand Charm', 'u', { s: [['item_magicbonus', 40]] }) }],
    charsiRanks: { magicFind: [10, 12], vitality: [10, 0] },
  },
  merc: {
    type: 'desert',
    typeName: 'Desert Mercenary',
    name: 'Azrael',
    level: 98,
    dead: false,
    picks: [{ id: 'might', name: 'Might', level: 13, opensAt: 1 }],
    gear: [
      { slot: 'weapon', item: item('Infinity', 'Thresher', 'w') },
      { slot: 'head', item: item('Andariel’s Visage', 'Demonhead', 'u') },
      { slot: 'body', item: item('Fortitude', 'Archon Plate', 'w') },
      { slot: 'shield', item: item('Spirit Ward', 'Ward', 'u') },
      { slot: 'amulet', item: item('Mara’s Kaleidoscope', 'Amulet', 'u') },
      { slot: 'ring1', item: item('Raven Frost', 'Ring', 'u') },
      { slot: 'ring2', item: item('Dwarf Star', 'Ring', 'u') },
    ],
    stats: { strength: 200, dexterity: 150, damage: [1000, 2000], defense: 3000, life: 6000, lifeMax: 6000, resist: { fire: 75, cold: 75, lightning: 75, poison: 75 } },
    ranks: { life: 0, resist: 0, defense: 0 },
    wares: { life: 0, resist: 0, defense: 0 },
  },
} as unknown as StoredRun;

describe("the website's run page", () => {
  it('draws a hero of the next build: the mercenary with all seven slots, a crafted item, a renamed evolution', async () => {
    Object.assign(globalThis, { document: { createElement: (tag: string) => new StandIn(tag), getElementById: () => null } });
    const { runBody } = await import('../src/site/leaderboard.ts');
    const body = runBody('rTest123456', RUN, false) as unknown as StandIn[];
    const text = body.map((n) => n.textContent).join(' ');
    // The card: the player's name, the class, the tier and the time.
    for (const words of ['Tester', 'Paladin', '616', '5:15.1', 'Softcore', 'Extra Fast']) expect(text).toContain(words);
    // The gear: a crafted item named and called crafted, a runeword, the second weapon set and the charm.
    for (const words of ['Hammer of the Test', 'Enigma', 'Spirit', 'Gheed’s Fortune']) expect(text).toContain(words);
    // The mercenary's seven slots, each its item, in his order: D2's four, the amulet and the two rings.
    const merc = body.flatMap((n) => n.all()).find((n) => n.className === 'merc-gear')!;
    const slots = merc.children.map((c) => (c as StandIn).textContent);
    expect(slots).toHaveLength(7);
    expect(slots.map((s) => s.split(' ')[0])).toEqual(['Weapon', 'Head', 'Body', 'Off', 'Amulet', 'Ring', 'Ring']);
    for (const [i, name] of ['Infinity', 'Andariel’s Visage', 'Fortitude', 'Spirit Ward', 'Mara’s Kaleidoscope', 'Raven Frost', 'Dwarf Star'].entries()) expect(slots[i]).toContain(name);
    // An evolution this build no longer names reads as its own id; Charsi's wares and the tree picks are there.
    expect(text).toContain('Some Renamed Option');
    expect(text).toContain('10+12');
    expect(text).toContain('Concentration');
  });

  it('draws a record of live’s build, the mercenary with his four slots alone', async () => {
    const { runBody } = await import('../src/site/leaderboard.ts');
    const old = { ...RUN, merc: { ...RUN.merc!, gear: RUN.merc!.gear.slice(0, 4) } } as StoredRun;
    const merc = (runBody('rTest123456', old, true) as unknown as StandIn[]).flatMap((n) => n.all()).find((n) => n.className === 'merc-gear')!;
    expect(merc.children).toHaveLength(4);
  });
});

// HOR-9247 (the owner, 8 Dec: "Remove it: the item shows nothing after a failure", and of this page's "Hellforged:
// tempers lost" chip, "Yes, remove it"): the page marks the Hellforge only on an item that holds its doubling.
describe("the website's Hellforge mark", () => {
  it('is on an item that holds its doubling, and never on one whose Hellforge failed', async () => {
    const { hellforgeDoubled } = await import('../src/site/leaderboard.ts');
    const { packedCapLines, temperCap } = await import('../src/leaderboard/forge.ts');
    const STATS = ['strength', 'dexterity', 'vitality', 'energy', 'maxhp'];
    /** A rare ring of `n` temper lines (its cap 2 a line, 10 at most) with `f`. */
    const ring = (n: number, f?: Record<string, unknown>) => item('Rune Loop', 'Ring', 'r', { t: 'ring', s: STATS.slice(0, n).map((stat, i) => [stat, 10 + i]), ...(f && { f }) }) as never;
    expect([1, 2, 3, 5].map((n) => temperCap(packedCapLines(ring(n))))).toEqual([2, 4, 6, 10]);
    // A god tier, marked; one from before the mark, past its own cap: 5 lines at 20, and the small ones a flat 10
    // would miss, 2 lines at 8 and 1 line at 4.
    expect(hellforgeDoubled(ring(3, { t: { s0: 8, s1: 4 }, hf: 1, g: 1 }))).toBe(true);
    expect(hellforgeDoubled(ring(5, { t: { s0: 20 }, hf: 1 }))).toBe(true);
    expect(hellforgeDoubled(ring(2, { t: { s0: 4, s1: 4 }, hf: 1 }))).toBe(true);
    expect(hellforgeDoubled(ring(1, { t: { s0: 4 }, hf: 1 }))).toBe(true);
    // An item whose lines the page can't count: past the most Temper gives any item, as before.
    expect(hellforgeDoubled(ring(0, { t: { s0: 20 }, hf: 1 }))).toBe(true);
    expect(hellforgeDoubled(ring(0, { t: { s0: 8 }, hf: 1 }))).toBe(false);
    // A failed one: bare, tempered again, or back at its cap. A Cleaned god tier of an older record, a tempered item
    // never Hellforged, and no Forge at all.
    for (const it of [ring(5, { hf: 1 }), ring(5, { t: { s0: 4 }, hf: 1 }), ring(5, { t: { s0: 10 }, hf: 1 }), ring(2, { t: { s0: 4 }, hf: 1 }), ring(1, { t: { s0: 2 }, hf: 1 }), ring(3, { hf: 1, g: 1 }), ring(3, { t: { s0: 6 } }), ring(3)]) expect(hellforgeDoubled(it)).toBe(false);
  });

  it("draws ✦ on a doubled item's card, + on a tempered one, and nothing on one that only failed", async () => {
    Object.assign(globalThis, { document: { createElement: (tag: string) => new StandIn(tag), getElementById: () => null } });
    const { runBody } = await import('../src/site/leaderboard.ts');
    const gear = [
      { slot: 'body', item: item('Enigma', 'Dusk Shroud', 'w', { f: { t: { s0: 4 }, hf: 1 } }) },
      { slot: 'head', item: item('Harlequin Crest', 'Shako', 'u', { f: { hf: 1 } }) },
      { slot: 'ring1', item: item('Rune Loop', 'Ring', 'r', { f: { t: { s0: 8, s1: 4 }, hf: 1, g: 1 } }) },
    ];
    const run = { ...RUN, hero: { ...RUN.hero!, gear, swap: [], charms: [] }, merc: undefined } as unknown as StoredRun;
    const cards = (runBody('rTest123456', run, false) as unknown as StandIn[]).flatMap((n) => n.all()).filter((n) => n.tagName === 'button' && / slot-(body|head|ring1)\b/.test(` ${n.className}`));
    const markOf = (name: string) => cards.find((c) => c.textContent.includes(name))!.all().find((n) => n.className === 'slot-forge')?.textContent;
    expect(markOf('Enigma')).toBe('+');
    expect(markOf('Harlequin Crest')).toBeUndefined();
    expect(markOf('Rune Loop')).toBe('✦');
  });
});

// HOR-8750: what a class's top 20 use, drawn from /top's answer: each line its count of the players counted, its
// evolutions, and links to the clears that use it; a class with fewer players than 20 says how many.
describe("the website's view of what the top 20 use", () => {
  const runs = ['Ann', 'Bo', 'Cy'].map((name, i) => ({ id: `rTop${i}`.padEnd(17, '0'), player: `p${i}`, name, tier: 300 - i, time: 200 + i, level: 90 }));
  const TOP: TopClass = {
    runs,
    skills: [{ id: 'freezingArrow', name: 'Freezing Arrow', runs: [0, 1, 2], mods: [{ id: 'split', name: 'Split', runs: [0, 2] }] }],
    passives: [{ id: 'dodge', name: 'Dodge', runs: [1], mods: [] }],
    items: [{ id: 'Faith', name: 'Faith', r: 'w', runs: [0, 1] }],
  };
  const draw = async (top: TopClass, hc = false) => {
    Object.assign(globalThis, { document: { createElement: (tag: string) => new StandIn(tag), getElementById: () => null } });
    const { topView } = await import('../src/site/leaderboard.ts');
    return (topView(top, 20, 'amazon', hc) as unknown as StandIn[]).flatMap((n) => n.all());
  };

  it('counts each line of the players counted, with its evolutions, and opens on links to its clears', async () => {
    const all = await draw(TOP);
    const text = all.map((n) => n.textContent).join(' ');
    expect(text).toContain('Only 3 players have a clear with this class so far.');
    const counts = all.filter((n) => n.className === 'top-count').map((n) => n.textContent);
    expect(counts).toEqual(['3/3', '1/3', '2/3']);
    expect(all.find((n) => n.className === 'top-mods')!.textContent).toBe('Split 2');
    // Freezing Arrow's clears: under Split, then under none; each a link to its run.
    const line = all.find((n) => n.className === 'top-line')!;
    const groups = line.all().filter((n) => n.className === 'top-group');
    expect(groups.map((g) => g.children.map((c) => (typeof c === 'string' ? c : c.tagName === 'h4' ? c.textContent : c.textContent.split(' ')[0])))).toEqual([
      ['Split (2)', '1', '3'],
      ['No evolution (1)', '2'],
    ]);
    const links = line.all().filter((n) => n.className === 'top-run') as (StandIn & { href: string })[];
    expect(links.map((a) => a.href)).toEqual([0, 2, 1].map((i) => `#run=${runs[i].id}`));
    // Faith in its kind's tint; the players counted, each a link, best first.
    expect(all.find((n) => n.className.startsWith('top-n') && n.textContent === 'Faith')!.className).toBe('top-n q-runeword');
    const players = all.find((n) => n.className === 'top-players')!;
    expect(players.children.map((c) => (c as StandIn).textContent.split(' ').slice(0, 2).join(' '))).toEqual(['1 Ann', '2 Bo', '3 Cy']);
  });

  it("links Hardcore's clears as Hardcore's, and says nothing of a count with the full 20", async () => {
    const full = { ...TOP, runs: Array.from({ length: 20 }, (_, i) => ({ ...runs[0], id: `rFull${i}`.padEnd(17, '0') })) };
    const all = await draw(full, true);
    expect(all.map((n) => n.textContent).join(' ')).not.toContain('Only');
    expect((all.find((n) => n.className === 'top-run') as StandIn & { href: string }).href).toBe(`#run=${full.runs[0].id}&hc=1`);
  });
});

// HOR-9054: the Ladder, the page's first view: a class's top players as /top ranks them, or every class's together,
// deepest tier then fastest, the first 20; and the address that holds the view, so a shared link opens the same list.
describe("the website's Ladder", () => {
  const run = (name: string, tier: number, time: number) => ({ id: `r${name}`.padEnd(17, '0'), player: `p${name}`, name, tier, time, level: 99 });
  const TOP: TopResponse = {
    mode: 'softcore',
    computed: '2026-12-03T12:00:00.000Z',
    most: 3,
    classes: {
      barbarian: { runs: [run('Axe', 1328, 342), run('Bash', 1293, 313), run('Cry', 1288, 538)], skills: [], passives: [], items: [] },
      assassin: { runs: [run('Claw', 1564, 444), run('Dash', 1288, 400)], skills: [], passives: [], items: [] },
    },
  };

  it("ranks a class's players as the summary does, and every class together by tier, then time", async () => {
    Object.assign(globalThis, { document: { createElement: (tag: string) => new StandIn(tag), getElementById: () => null } });
    const { ladderRows } = await import('../src/site/leaderboard.ts');
    expect(ladderRows(TOP, 'barbarian').map((r) => r.name)).toEqual(['Axe', 'Bash', 'Cry']);
    expect(ladderRows(TOP, 'sorceress')).toEqual([]);
    // Every class: Claw's 1564 first; on 1288 the faster (Dash, 400) before Cry (538); the first `most` alone.
    const all = ladderRows(TOP, null);
    expect(all.map((r) => [r.name, r.cls])).toEqual([
      ['Claw', 'assassin'],
      ['Axe', 'barbarian'],
      ['Bash', 'barbarian'],
    ]);
    expect(ladderRows({ ...TOP, most: 5 }, null).map((r) => r.name)).toEqual(['Claw', 'Axe', 'Bash', 'Dash', 'Cry']);
  });

  it('reads the view from the address and writes it back the same', async () => {
    const { fromAddress, addressOf } = await import('../src/site/leaderboard.ts');
    expect(fromAddress('')).toEqual({ hc: false, tab: 'best', cls: null, tier: 0 });
    expect(addressOf(fromAddress(''))).toBe('');
    // The third-party copy's own address shape opens our Ladder on the class.
    expect(fromAddress('?mode=sc&class=Barbarian')).toEqual({ hc: false, tab: 'best', cls: 'barbarian', tier: 0 });
    for (const search of ['?class=barbarian', '?mode=hc&class=druid', '?mode=hc&view=tiers&class=druid&tier=207', '?view=top&class=paladin', '?mode=hc&view=level', '?view=find'])
      expect(addressOf(fromAddress(search))).toBe(search);
    // What the address can't hold falls back: Softcore has no By level, an unknown class is every class, top 20 needs a class.
    expect(fromAddress('?view=level').tab).toBe('best');
    expect(fromAddress('?class=wizard').cls).toBeNull();
    expect(fromAddress('?view=top').cls).toBe('amazon');
    expect(fromAddress('?view=tiers&tier=abc').tier).toBe(0);
  });
});
