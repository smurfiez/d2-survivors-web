// The wiki (HOR-3881): its data read from the game's code, and its pages written from it, as the build writes them
// (tools/wiki/extract.ts).
import { seedRandom } from './random.ts';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
// The wiki is built with the Warlock in (tools/wiki/load.ts, HOR-4429): so are its tests.
vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));
import { useItemStats } from '../src/game/itemBoxLines.ts';
import { modResists } from '../src/game/randomUniques.ts';
import { describeItem, jewelAffixList, makeSetItem, makeUnique } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { UNIQUE_SLOTS } from '../src/game/uniquesTab.ts';
import { both, slugOf, wikiData } from '../src/wiki/data.ts';
import { groupOf, jewelRows, runewordCards, runewordLines, RUNEWORD_GROUP_ORDER } from '../src/wiki/items.ts';
import { CLASS_NOTES } from '../src/wiki/pages/classes/index.ts';
import { WRITTEN } from '../src/wiki/pages/index.ts';
import * as skillsPage from '../src/wiki/pages/skills.ts';
import * as terrorPage from '../src/wiki/pages/terror.ts';
import { renderWiki } from '../src/wiki/render.ts';
import { RUNEWORD_GROUPS, RUNEWORD_TYPES } from '../src/wiki/text.ts';

const data = wikiData();
const { pages, search } = renderWiki(data, 'test');
const paths = new Set(pages.map((p) => p.path));

describe('the wiki', () => {
  test('reads every class, each skill at every level, each in both languages', () => {
    expect(data.classes.map((c) => c.id).sort()).toEqual(['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock']);
    for (const c of data.classes) {
      expect(c.skills.length).toBeGreaterThan(10);
      for (const s of c.skills) {
        expect(s.levels).toHaveLength(s.maxLevel);
        expect(s.name.ko, s.id).toBeTruthy();
        for (const l of s.levels) expect(l.text.en, `${s.id} ${l.level}`).toBeTruthy();
      }
    }
  });

  test('every skill and passive has a page of its own, at a path of its name', () => {
    for (const c of data.classes) {
      for (const x of [...c.skills, ...c.passives]) {
        expect(x.slug).toBe(slugOf(x.name.en));
        expect(paths.has(`wiki/skills/${c.id}/${x.slug}/`), `${c.id}/${x.slug}`).toBe(true);
      }
    }
    for (const p of data.shared) expect(paths.has(`wiki/skills/all-classes/${p.slug}/`)).toBe(true);
    expect(search.every((e) => paths.has(e.path))).toBe(true);
  });

  test('the Terror page reads the tiers as the game plays them', () => {
    const tier = (n: number) => data.terror.rows.find((r) => r.tier === n)!;
    expect(tier(1)).toMatchObject({ monsterLevel: 86, players: 8, life: 1, damage: 1, xp: 1 });
    expect(tier(100).life).toBeGreaterThan(tier(50).life);
    expect(data.terror.waves.field).toHaveLength(data.terror.waves.count);
    expect(data.terror.fastClears.map((f) => f.jump)).toEqual([3, 2]);
  });

  test("the Terror page's affix table says what the game's mods add (HOR-8751)", () => {
    const page = pages.find((p) => p.path === 'wiki/terror/')!;
    const table = page.html.slice(page.html.indexOf('id="walls"'), page.html.indexOf('id="milestones"'));
    // One row a damage type, six in all, each with its affix, the tier it comes from and what it adds.
    expect(table.match(/<tr>/g)).toHaveLength(7);
    const from = (id: string) => data.terror.affixes.find((a) => a.id === id)!.from;
    expect(table).toContain(`<td>${from('stoneskin')}</td><td><span`);
    expect(table).toContain('+50% physical resistance');
    expect(table).toContain('+75% fire resistance');
    expect(table).toContain('+20% magic resistance');
    // The rules it rests on: Spectral Hit's +20%, a mod passing over an immunity, two immunities stopping it, a fifth.
    expect(table).toContain('<b>+20%</b>');
    expect(table).toContain('<b>75%</b>');
    expect(table).toContain('<b>100%</b>');
    expect(table).toContain('<b>two</b>');
    expect(table).toContain('<b>a fifth</b>');
    expect(modResists({ fire: 100 }, ['fire'])).toBeNull();
    expect(modResists({ fire: 100, cold: 100 }, ['stoneskin'])).toBeNull();
  });

  test('every link between the pages leads to one of them', () => {
    for (const page of pages) {
      const depth = page.path.split('/').filter(Boolean).length;
      for (const [, href] of page.html.matchAll(/<a [^>]*href="([^"]+)"/g)) {
        if (/^[a-z]+:/.test(href) || href.startsWith('#')) continue;
        const to = new URL(href, `https://x/${page.path}`).pathname.slice(1);
        if (!to.startsWith('wiki/')) continue;
        expect(paths.has(to), `${page.path} → ${href}`).toBe(true);
      }
      expect(page.html, page.path).toContain('../'.repeat(depth) + 'favicon-32.png');
    }
  });

  test('each English line has its Korean beside it', () => {
    for (const page of pages) {
      const en = page.html.match(/data-in="en"/g)?.length ?? 0;
      const ko = page.html.match(/data-in="ko"/g)?.length ?? 0;
      expect(ko, page.path).toBe(en);
    }
  });

  test('the written pages name code that exists', () => {
    for (const page of [skillsPage, terrorPage, ...WRITTEN, ...Object.values(CLASS_NOTES).map((n) => n!)]) {
      for (const file of page.covers) expect(existsSync(file), file).toBe(true);
      expect(page.checked).toMatch(/^[0-9a-f]{7,40}$/);
    }
  });

  test("each class's notes are on its own skills and passives, in both languages", () => {
    for (const [cls, notes] of Object.entries(CLASS_NOTES)) {
      const c = data.classes.find((x) => x.id === cls)!;
      const ids = new Set([...c.skills, ...c.passives].map((x) => x.id));
      for (const [id, lines] of Object.entries(notes!.notes(data))) {
        expect(ids.has(id), `${cls}: ${id}`).toBe(true);
        for (const l of lines) expect(l.ko.trim(), `${cls} ${id}: ${l.en}`).not.toBe('');
      }
      for (const s of notes!.overview(data)) for (const l of [s.title, ...(s.rules ?? [])]) expect(l.ko.trim(), `${cls}#${s.id}`).not.toBe('');
    }
  });

  test('every written page has its rules in both languages, none empty', () => {
    expect(new Set(WRITTEN.map((p) => p.slug)).size).toBe(WRITTEN.length);
    for (const page of WRITTEN) {
      expect(page.slug, page.slug).toMatch(/^[a-z0-9-]+(\/[a-z0-9-]+)*\/$/);
      const sections = page.sections(data);
      expect(sections.length, page.slug).toBeGreaterThan(0);
      for (const s of sections) {
        for (const line of [s.title, ...(s.intro ? [s.intro] : []), ...(s.rules ?? []), ...(s.tables ?? []).flatMap((t) => t.head)]) {
          expect(line.en.trim(), `${page.slug}#${s.id}`).not.toBe('');
          expect(line.ko.trim(), `${page.slug}#${s.id}: ${line.en}`).not.toBe('');
        }
      }
    }
  });

  test("the Uniques and Sets pages hold none of Diablo II's item data: the browser draws it from the files", () => {
    const listed = ['wiki/items/uniques/', 'wiki/items/sets/'].map((path) => pages.find((p) => p.path === path)!);
    for (const page of listed) {
      expect(page, 'the page').toBeDefined();
      expect(page.html).toContain('class="wiki-items"');
      expect(page.html).toContain('play/setup.html');
      expect(search.some((e) => e.path === page.path)).toBe(true);
      // Not even a name: the list is all the browser's. (The side contents name the game's own skills and passives, the
      // Druid's Ravenlore among them, after D2's helm.)
      const own = page.html.replace(/<nav class="wiki-toc"[\s\S]*?<\/nav>/, '');
      for (const slot of UNIQUE_SLOTS) for (const name of [slot.name, slot.set]) if (name) expect(own, `${page.path}: ${name}`).not.toContain(name);
    }
    // With the checkout's tables, no line of any item's box.
    const file = 'public/d2/itemstats.json';
    if (!existsSync(file)) return;
    useItemStats(JSON.parse(readFileSync(file, 'utf8')));
    try {
      // Not the Standard of Heroes' place (HOR-8678): a quest item, with no unique row and no lines.
      for (const slot of UNIQUE_SLOTS.filter((s) => !s.quest)) {
        const item = slot.rarity === 'unique' ? makeUnique(slot, 99, 99) : makeSetItem(slot, 99, 99);
        for (const line of describeItem(item, undefined, 99).lines) {
          if (line.text.length < 8) continue;
          for (const page of listed) expect(page.html, `${slot.name}: ${line.text}`).not.toContain(line.text);
        }
      }
    } finally {
      useItemStats(null);
    }
  });

  test("the Runewords page lists every runeword under each kind of item it takes, each at an anchor of its own", () => {
    const groups = runewordCards();
    expect(groups.map((g) => g.group)).toEqual(RUNEWORD_GROUP_ORDER);
    expect(Object.keys(RUNEWORD_GROUPS).sort()).toEqual([...RUNEWORD_GROUP_ORDER].sort());
    const cards = groups.flatMap((g) => g.cards);
    for (const def of RUNEWORDS) {
      const mine = cards.filter((c) => c.name === def.name);
      expect(mine.length, def.name).toBe(new Set(def.types.map(groupOf)).size);
      // Its first card at its name's anchor, as a page's path is its name's.
      expect(mine[0].id, def.name).toBe(slugOf(def.name));
      for (const t of def.types) expect(RUNEWORD_TYPES[t], `${def.name}: ${t}`).toBeDefined();
    }
    // Spirit in a sword and in a shield, its runes as each adds them.
    expect(cards.filter((c) => c.name === 'Spirit').map((c) => [c.id, c.slot])).toEqual([
      ['spirit', 'weapon'],
      ['spirit-shields', 'shield'],
    ]);
    // No two cards, and no card and a section of the page, share an anchor.
    const page = pages.find((p) => p.path === 'wiki/items/runewords/')!;
    const sections = [...page.html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
    const ids = [...cards.map((c) => c.id), ...sections, ...groups.map((g) => `g-${g.group}`)];
    expect(new Set(ids).size).toBe(ids.length);
    // By the item level each drops from, then its level.
    for (const g of groups) {
      const order = g.cards.map((c) => c.dropsFrom * 100 + c.level);
      expect(order, g.group).toEqual([...order].sort((a, b) => a - b));
    }
  });

  test("the Tools of the Trade page's lines are drawn in the browser from the game and the files (HOR-8848)", () => {
    const page = pages.find((p) => p.path === 'wiki/tools-of-the-trade/')!;
    expect(page.html).toContain('class="wiki-items" data-items="craftLines"');
    expect(page.html).toContain('wiki-craft-class');
    expect(page.html).toContain('wiki-craft-base');
    expect(page.html).toContain('play/setup.html');
    expect(page.html).toContain('"craftLines"');
  });

  test("the Runewords page holds none of Diablo II's runeword data: the browser draws its list from the files", () => {
    const page = pages.find((p) => p.path === 'wiki/items/runewords/')!;
    expect(page.html).toContain('class="wiki-items" data-items="runewords"');
    expect(page.html).toContain('play/setup.html');
    expect(page.html).toContain('id="wiki-data"');
    expect(search.some((e) => e.path === page.path)).toBe(true);
    // The Items page and the glossary link it.
    for (const from of ['wiki/items/', 'wiki/glossary/']) expect(pages.find((p) => p.path === from)!.html, from).toMatch(/href="(\.\.\/)*(wiki\/)?items\/runewords\/"|href="runewords\/"/);
    const file = 'public/d2/itemstats.json';
    if (!existsSync(file)) return;
    useItemStats(JSON.parse(readFileSync(file, 'utf8')));
    try {
      // Rolled from a seed: unseeded, Call to Arms's Battle Orders came +3 one time in five, the words of the page's own
      // example of a class base's skills (src/wiki/pages/items.ts), and the check failed on its own.
      seedRandom(2);
      const cards = runewordCards().flatMap((g) => g.cards);
      for (const card of cards) {
        const lines = runewordLines(card, 99);
        expect(lines?.length, card.id).toBeGreaterThan(0);
        for (const line of lines!) if (line.text.length >= 8) expect(page.html, `${card.id}: ${line.text}`).not.toContain(line.text);
      }
      // As the game rolls them: Famine's Enhanced Damage over its range (HOR-4341), Fortitude's life by character level (HOR-4305).
      const of = (id: string) => runewordLines(cards.find((c) => c.id === id)!, 99)!;
      expect(of('famine').find((l) => l.text.includes('Enhanced Damage'))?.range).toBe('[320-370]');
      expect(of('fortitude-armor').some((l) => /Life \(Based on Character Level\)/.test(l.text))).toBe(true);
    } finally {
      useItemStats(null);
    }
  });

  test("the Items page's jewel affixes (HOR-6125): every row the game rolls, drawn in the browser, none of it in the HTML", () => {
    const page = pages.find((p) => p.path === 'wiki/items/')!;
    expect(page.html).toContain('class="wiki-items" data-items="jewels"');
    expect(page.html).toContain('id="wiki-data"');
    const rows = jewelRows();
    expect(rows).toHaveLength(jewelAffixList().length);
    for (const r of rows) {
      expect(r.lines.length, r.name).toBeGreaterThan(0);
      expect(both(r.name).ko, r.name).toBeTruthy();
      for (const l of r.lines) expect(both(l.text).ko, `${r.name}: ${l.text}`).toBeTruthy();
      // A table's row would carry the name as a cell of its own.
      expect(page.html, r.name).not.toContain(`>${r.name}<`);
    }
    // As a jewel's box reads them: D2's Ruby at its best and what it rolls, and this game's top Phoenix, magic only.
    const of = (name: string, level: number) => rows.find((r) => r.name === name && r.level === level)!;
    expect(of('Ruby', 66).lines).toEqual([{ text: '+40% Enhanced Damage', range: '[31-40]' }]);
    expect(of('of the Phoenix', 66)).toMatchObject({ kind: 'suffix', magicOnly: true, lines: [{ text: '+50% to Fire Skill Damage', range: '[40-50]' }] });
  });
});
