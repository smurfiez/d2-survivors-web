// HOR-9429: the loot filter's panel as the owner approved it (14 Dec, "build it in a new session but i'll need
// screenshots"): the same rules and saves, with (A) the chosen line's every action as words, (B) one live sentence from
// lootFilter.ts outcome() saying what the line's items really get and which line wins, (C) the Uniques tab's cards on
// the panel (PER ITEM), a grey Filter tag, a finger's FILTER · KEEP · SELL and a Marked view, and (D) the gear kinds'
// lines on a page 2, PRESET from CUSTOM asking before it replaces every line.
import { describe, expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import { makeUnique, uniqueList, type GearType, type Item, type ItemRarity } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import {
  ACTION_NAMES,
  BY_KIND_HINT,
  BY_KIND_NAME,
  CHASED_JEWEL_STATS,
  ETH_RULES,
  FILTER_LABEL,
  KIND_PAGE,
  lineActions,
  LOOT_PRESETS,
  LOOT_RULES,
  lootAction,
  outcome,
  outcomeLines,
  OUTCOME_VERBS,
  OFF_SELLING_HINT,
  PER_ITEM_HINT,
  PER_ITEM_NAME,
  perItem,
  PRESET_ASK,
  readLootFilter,
  RULE_NAMES,
  TWIN_CHOICE_TAP,
  TWIN_CHOICE_WORDS,
  withEthOnly,
  withTwinChoice,
  type LootAction,
  type LootFilter,
  type LootRule,
  type Outcome,
} from '../src/game/lootFilter.ts';
import { BUILTIN_LOOT_PROFILES, activeLootProfile } from '../src/game/lootProfiles.ts';

const KINDS: Exclude<GearType, 'essence'>[] = ['weapon', 'shield', 'quiver', 'head', 'body', 'gloves', 'belt', 'boots', 'ring', 'amulet', 'charm', 'jewel'];
const item = (rarity: ItemRarity, type: Exclude<GearType, 'essence'>, chased = false): Item => ({
  id: `${rarity} ${type}`,
  base: type,
  type,
  rarity,
  name: `${rarity} ${type}`,
  level: 30,
  mods: chased ? [{ stat: [...CHASED_JEWEL_STATS][0], value: 5 } as Item['mods'][number]] : [],
});

/** A seeded run of filters: every line at any of its actions, the switches either way, some cards marked. */
function filters(count: number): LootFilter[] {
  let seed = 9429;
  const next = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const out: LootFilter[] = [{}, ...LOOT_PRESETS.map((preset) => preset.filter)];
  for (let i = 0; i < count; i++) {
    const filter: LootFilter = {};
    for (const rule of LOOT_RULES) if (next() < 0.45) filter[rule] = pick(lineActions(rule));
    if (next() < 0.3) filter.ethOnly = { collected: true };
    if (next() < 0.3) filter.chaseJewels = false;
    out.push(filter);
  }
  return out;
}

/** What `o` says an item gets, where its lines are `named` (as lootAction names them), chased or not: its own line's unless another line or switch it names says otherwise. */
function said(o: Outcome, named: (LootRule | 'chase')[]): LootAction {
  const hits = o.except.filter((e) => named.includes(e.rule as LootRule | 'chase'));
  if (hits.some((e) => e.rule === 'chase')) return 'pick';
  if (hits.some((e) => e.does === 'keep')) return 'pick';
  const rank: Record<LootAction, number> = { pick: 0, sell: 1, hidesell: 2, hide: 3 };
  const own: LootAction = o.does === 'keep' ? 'pick' : o.does === 'better' ? 'sell' : o.does;
  return hits.map((e) => e.does as LootAction).reduce((a, b) => (rank[b] > rank[a] ? b : a), own);
}

describe('outcome(): what a line says happens is what lootAction does (B)', () => {
  test('every rarity, kind and NOT FOR MY CLASS line, for every magic and rare item it names, chased jewels too, across 400 filters', () => {
    let checked = 0;
    for (const filter of filters(400)) {
      for (const rule of LOOT_RULES.filter((r) => r !== 'collected' && r !== 'runeword' && r !== 'codex')) {
        const o = outcome(filter, rule);
        for (const rarity of ['magic', 'rare'] as const) {
          for (const type of KINDS) {
            if (rarity === 'rare' && type === 'charm') continue;
            for (const own of [true, false]) {
              for (const chased of type === 'jewel' ? [false, true] : [false]) {
                // The items this line names: its rarity's, its kind's, or another class's.
                const names = rule === rarity || rule === type || (rule === 'other' && !own);
                if (!names) continue;
                const lines: (LootRule | 'chase')[] = [rarity, type, ...(own ? [] : ['other' as const]), ...(chased ? ['chase' as const] : [])].filter((line) => line !== rule);
                // The sentence names each other line against this one alone: exact where at most one other line has a say
                // (another class's item has three, so one of the other two at PICK UP, which changes nothing).
                const others = lines.filter((line): line is LootRule => line !== 'chase');
                if (others.length > 1 && !others.some((line) => (filter[line] ?? (line === 'charm' || line === 'jewel' ? 'keep' : 'pick')) === 'pick')) continue;
                const truth = lootAction(filter, item(rarity, type, chased), own);
                const where = `${JSON.stringify(filter)} ${rule}: ${rarity} ${type} own=${own} chased=${chased}`;
                // CHASED JEWELS wins over every line; a line's sentence names it where its own items are concerned.
                if (chased && filter.chaseJewels !== false) {
                  expect(truth, where).toBe('pick');
                  if (own) expect(said(o, lines), where).toBe('pick');
                  checked++;
                  continue;
                }
                expect(said(o, lines), where).toBe(truth);
                checked++;
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10000);
  });

  test('IN MY COLLECTION and RUNEWORDS: a kept twin as the line says, an ethereal one picked up with its switch ON, a card at KEEP or SELL counted as winning', () => {
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
    for (const filter of filters(200)) {
      for (const rule of ['collected', 'runeword'] as const) {
        const o = outcome(filter, rule);
        const rarity = rule === 'collected' ? 'unique' : 'runeword';
        const twin = { rarity, type: 'head', base: 'xap', name: 'Not On Any Card' } as const;
        for (const better of [false, true]) {
          const truth = lootAction(filter, twin, true, true, better);
          const expected = o.does === 'better' ? (better ? 'pick' : 'sell') : o.does === 'keep' ? 'pick' : o.does;
          expect(truth, `${rule} ${JSON.stringify(filter)}`).toBe(expected);
          // Ethereal: picked up where the switch is ON and named as an exception.
          const eth = lootAction(filter, twin, true, true, better, true);
          if (o.except.some((e) => e.rule === 'eth')) expect(eth).toBe('pick');
          else expect(eth).toBe(truth);
        }
      }
    }
    // The cards: each line counts its own, and lootAction keeps or sells them whatever the line says.
    const marked = withTwinChoice(withTwinChoice(withTwinChoice({ collected: 'sell' }, shako, 'keep'), { rarity: 'unique', name: 'The Gnasher' }, 'sell'), { rarity: 'runeword', name: 'Spirit' }, 'sell');
    expect(outcome(marked, 'collected').cards).toEqual({ keep: 1, sell: 1 });
    expect(outcome(marked, 'runeword').cards).toEqual({ keep: 0, sell: 1 });
    expect(perItem(marked)).toEqual({ keep: 1, sell: 2 });
    expect(outcome({ collected: 'sell' }, 'collected').cards).toBeNull();
    expect(lootAction(marked, { rarity: 'unique', type: 'head', base: 'uap', name: 'Harlequin Crest' }, true, true)).toBe('pick');
    expect(lootAction(marked, { rarity: 'unique', type: 'axe', base: 'axe', name: 'The Gnasher' } as never, true, true)).toBe('sell');
    expect(outcomeLines(outcome(marked, 'collected'))).toEqual(['Uniques and set items you have: sold as you walk onto them', 'Uniques tab: 1 at KEEP and 1 at SELL, over this line']);
  });

  test('the Codex as its line says, and no other line names it', () => {
    for (const action of lineActions('codex')) {
      const o = outcome({ codex: action, magic: 'keep' }, 'codex');
      expect(o.except).toEqual([]);
      expect(lootAction({ codex: action }, { rarity: 'normal', type: 'quest', base: 'hcx' }, true)).toBe(action);
    }
  });
});

describe('the red sentence: what the player probably meant to keep (B)', () => {
  test("CHARMS not at KEEP under a stricter MAGIC ITEMS: red on both lines, as HOR-4878's warning was; never for a preset", () => {
    for (const filter of [{ magic: 'sell', charm: 'pick' }, { magic: 'hide', charm: 'pick' }, { magic: 'hide', charm: 'sell' }, { magic: 'hidesell', charm: 'pick' }] as LootFilter[]) {
      expect(outcome(filter, 'charm').warn, JSON.stringify(filter)).toBe(true);
      expect(outcome(filter, 'magic').warn, JSON.stringify(filter)).toBe(true);
    }
    for (const filter of [{ magic: 'sell' }, { magic: 'hidesell', charm: 'hide' }, { magic: 'pick', charm: 'pick' }] as LootFilter[]) expect(outcome(filter, 'charm').warn, JSON.stringify(filter)).toBe(false);
    for (const preset of LOOT_PRESETS) for (const rule of ['charm', 'magic', 'jewel'] as const) expect(outcome(preset.filter, rule).warn, `${preset.name} ${rule}`).toBe(false);
    // Said plainly: every magic charm is MAGIC ITEMS's.
    expect(outcomeLines(outcome({ magic: 'sell', charm: 'pick' }, 'charm'))).toEqual(['Magic charms: sold by the MAGIC ITEMS line']);
    expect(outcomeLines(outcome({ magic: 'sell', charm: 'pick' }, 'magic'))[0]).toBe('Magic items: sold as you walk onto them, except JEWELS (at KEEP), and CHARMS too');
  });

  test('QUIVERS not at KEEP under a stricter NOT FOR MY CLASS: red on both, as HOR-6928\'s warning was', () => {
    for (const filter of [{ other: 'sell' }, { other: 'hidesell' }, { other: 'hide', quiver: 'sell' }] as LootFilter[]) {
      expect(outcome(filter, 'quiver').warn, JSON.stringify(filter)).toBe(true);
      expect(outcome(filter, 'other').warn, JSON.stringify(filter)).toBe(true);
    }
    expect(outcome({ other: 'sell', quiver: 'keep' }, 'quiver').warn).toBe(false);
    expect(outcome({}, 'quiver').warn).toBe(false);
  });

  test("the proposal's examples: the lines at KEEP named, and the cards that win over IN MY COLLECTION", () => {
    expect(outcomeLines(outcome({ magic: 'hidesell', gloves: 'keep' }, 'magic'))).toEqual(['Magic items: hidden and sold as you walk onto them, except GLOVES, CHARMS, JEWELS (at KEEP)']);
    expect(outcomeLines(outcome({ magic: 'sell', jewel: 'sell' }, 'jewel'))).toEqual(['Magic and rare jewels: sold as you walk onto them, except CHASED JEWELS (picked up)']);
    expect(outcomeLines(outcome({ rare: 'sell', gloves: 'keep', chaseJewels: false }, 'rare'))).toEqual(['Rare items: sold as you walk onto them, except GLOVES, JEWELS (at KEEP)']);
    // HOR-4909: AMULETS at KEEP names magic and rare amulets, so it can't read as keeping a kept unique's twin.
    expect(outcomeLines(outcome({ amulet: 'keep', collected: 'sell' }, 'amulet'))).toEqual(['Magic and rare amulets: picked up, whatever another line says']);
    expect(outcomeLines(outcome({}, 'magic'))).toEqual(['Magic items: picked up']);
    // A kind's line under MAGIC ITEMS and RARE ITEMS that both do otherwise decides none of its items: the sentence
    // names who does, and lootAction agrees for every magic and rare weapon.
    const both: LootFilter = { magic: 'sell', rare: 'sell' };
    expect(outcomeLines(outcome(both, 'weapon'))).toEqual(['Magic and rare weapons: MAGIC ITEMS and RARE ITEMS decide (sold)']);
    for (const rarity of ['magic', 'rare'] as const) for (const own of [true, false]) expect(lootAction(both, item(rarity, 'weapon'), own)).toBe('sell');
    const split: LootFilter = { magic: 'hide', rare: 'sell', other: 'hidesell', chaseJewels: false };
    expect(outcomeLines(outcome(split, 'jewel'))).toEqual(['Magic and rare jewels: picked up, whatever another line says']);
    expect(outcomeLines(outcome({ ...split, jewel: 'pick' }, 'jewel'))).toEqual(['Magic and rare jewels: MAGIC ITEMS (hidden) and RARE ITEMS (sold) decide', 'Except NOT FOR MY CLASS (hidden and sold)']);
    expect(outcomeLines(outcome({ magic: 'hide', rare: 'hide', other: 'sell' }, 'other'))).toEqual(['Gear not for your class: MAGIC ITEMS and RARE ITEMS decide (hidden)', 'Except CHARMS, JEWELS (at KEEP)', 'It takes QUIVERS too']);
    // One rarity alone still reads as the line's own, with its exception.
    expect(outcomeLines(outcome({ magic: 'sell' }, 'weapon'))).toEqual(['Magic and rare weapons: picked up, except MAGIC ITEMS (sold)']);
    // HIDDEN (HOR-9428): never picked up.
    expect(OUTCOME_VERBS.hide).toContain('never picked up');
  });
});

describe('the save and lootAction are as they were', () => {
  test('a filter reads back exactly as saved, every key the panel sets, and an old one as it did', () => {
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
    const saved: LootFilter = withEthOnly(withTwinChoice({ magic: 'hidesell', rare: 'sell', gloves: 'keep', collected: 'better', charm: 'pick', chaseJewels: false }, shako, 'keep'), 'collected', true);
    expect(readLootFilter(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(Object.keys(readLootFilter({ magic: 'sell', weapon: 'hide' })!)).toEqual(['magic', 'weapon']);
    // Page 2 is drawing only: its lines are the save's own keys.
    for (const rule of KIND_PAGE) expect(LOOT_RULES).toContain(rule);
    expect(ETH_RULES).toEqual(['collected', 'runeword']);
  });
});

/** A stub surface: text 8 px a letter, and every press target kept. */
function stubSurface(width = 800) {
  const targets: { label: string; x: number; y: number; width: number; height: number }[] = [];
  const drawn: string[] = [];
  const surface = {
    view: { portrait: false, x: 0, y: 0, width, height: 600, scale: 1, top: 0, bottom: 600 },
    text: (text: string) => {
      drawn.push(text);
      return { width: text.length * 8, height: 16 };
    },
    printFit: (_g: unknown, text: string) => {
      drawn.push(text);
    },
    picture: () => {},
    color: (name: string) => name,
    target: (label: string, x: number, y: number, w: number, h: number) => targets.push({ label, x, y, width: w, height: h }),
    show: vi.fn(),
  };
  const g = { drawImage: () => {}, fillRect: () => {}, fillStyle: '' } as unknown as CanvasRenderingContext2D;
  return { surface, g, targets, drawn };
}

async function screenModule() {
  vi.stubGlobal('window', globalThis);
  return import('../src/game/frontend/lootFilterScreen.ts');
}

async function wrappingPanel(start: LootFilter) {
  const { lootFilterScreen } = await screenModule();
  const view = { portrait: true, x: 250, y: -24.5, width: 300, height: 649, scale: 1.3, top: 11.5, bottom: 518.5 };
  const metrics = { font8: { cw: 4, lh: 8 }, font16: { cw: 8, lh: 16 }, font30: { cw: 12, lh: 30 } } as const;
  const make = (text: string, style: { font?: string; maxWidth?: number; color?: string } = {}) => {
    const m = metrics[(style.font ?? 'font16') as keyof typeof metrics] ?? metrics.font16;
    const lines = style.maxWidth ? Math.max(1, Math.ceil((text.length * m.cw) / style.maxWidth)) : 1;
    return { text, width: Math.min(text.length * m.cw, style.maxWidth ?? Infinity), height: lines * m.lh, color: style.color };
  };
  const drawn: { text: string; x: number; y: number; width: number; height: number }[] = [];
  const targets: { label: string; x: number; y: number; width: number; height: number }[] = [];
  const surface = {
    view,
    text: (text: string, style?: { font?: string; maxWidth?: number; color?: string }) => make(text, style ?? {}),
    printFit: (g: CanvasRenderingContext2D, text: string, x: number, y: number, style: { font?: string; maxWidth?: number; color?: string }, maxWidth: number) => {
      const c = make(text, style);
      const sc = Math.min(1, maxWidth / Math.max(1, c.width));
      const w = c.width * sc;
      const h = c.height * sc;
      g.drawImage(c as unknown as CanvasImageSource, Math.round(x - w / 2), Math.round(y), w, h);
      return h;
    },
    picture: () => {},
    color: (name: string) => name,
    target: (label: string, x: number, y: number, w: number, h: number) => targets.push({ label, x, y, width: w, height: h }),
    show: vi.fn(),
  };
  const g = {
    drawImage: (img: { text: string; width: number; height: number }, x: number, y: number, w?: number, h?: number) => {
      drawn.push({ text: img.text, x, y, width: w ?? img.width, height: h ?? img.height });
    },
    fillRect: () => {},
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D;
  let filter = start;
  const back = vi.fn();
  const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
  const screen = lootFilterScreen(c, back, true);
  const draw = () => {
    targets.length = 0;
    drawn.length = 0;
    screen.draw(g, 0);
  };
  draw();
  const at = (label: string) => {
    const t = targets.find((t) => t.label === label);
    if (!t) throw new Error(`no ${label} in ${targets.map((t) => t.label).join(', ')}`);
    return [t.x + t.width / 2, t.y + t.height / 2] as const;
  };
  const click = (label: string) => {
    screen.pointerMove!(...at(label), 0);
    draw();
    screen.pointerDown!(...at(label), 0);
    draw();
  };
  return { screen, view, targets, drawn, draw, filter: () => filter, back, click, at };
}

async function panel(start: LootFilter, width = 800) {
  const { lootFilterScreen } = await screenModule();
  const { surface, g, targets, drawn } = stubSurface(width);
  let filter = start;
  const back = vi.fn();
  const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
  const screen = lootFilterScreen(c, back, true);
  const draw = () => {
    targets.length = 0;
    drawn.length = 0;
    screen.draw(g, 0);
  };
  draw();
  const at = (label: string) => {
    const t = targets.find((t) => t.label === label);
    if (!t) throw new Error(`no ${label} in ${targets.map((t) => t.label).join(', ')}`);
    return [t.x + t.width / 2, t.y + t.height / 2] as const;
  };
  /** A mouse: over `label`, then a click there. */
  const click = (label: string) => {
    screen.pointerMove!(...at(label), 0);
    draw();
    screen.pointerDown!(...at(label), 0);
    draw();
  };
  const key = (code: string) => {
    screen.key!({ code } as KeyboardEvent, 0);
    draw();
  };
  return { screen, filter: () => filter, targets, drawn, draw, click, key, back, at };
}

describe('the panel (A, C, D)', () => {
  test('the main page: summary, priority line, grouped sections and the gear kinds on page 2', async () => {
    const { HOW_NAME, DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING, PRIORITY_LINE } = await screenModule();
    const p = await panel({});
    const lines = p.targets.filter((t) => !t.label.includes(': ')).map((t) => t.label);
    expect(lines).toEqual([
      'PROFILES & SHARE',
      HOW_NAME,
      'MAGIC ITEMS',
      'RARE ITEMS',
      'NOT FOR MY CLASS',
      'CHARMS',
      'JEWELS',
      BY_KIND_NAME,
      'HORADRIC CODEX',
      'IN MY COLLECTION',
      'ETHEREAL UNIQUES',
      'RUNEWORDS',
      'ETHEREAL RUNEWORDS',
      PER_ITEM_NAME,
      'CHASED JEWELS',
      'AFFIX & ROLL RULES',
      'PREVIOUS MENU',
    ]);
    expect(p.drawn).toContain('OFF: Picks up everything, as D2 does');
    expect(p.drawn).toContain(PRIORITY_LINE);
    for (const heading of [DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING]) {
      expect(p.drawn).toContain(heading);
      expect(p.targets.some((t) => t.label === heading)).toBe(false);
    }
    // Summary, headings and title are not targets: a press there changes nothing.
    p.screen.pointerDown!(400, 5, 0);
    p.draw();
    expect(p.filter()).toEqual({});
    const cod = p.targets.find((t) => t.label === 'HORADRIC CODEX')!;
    const collection = p.targets.find((t) => t.label === 'IN MY COLLECTION')!;
    p.screen.pointerDown!(400, (cod.y + cod.height + collection.y) / 2, 0);
    p.draw();
    expect(p.filter()).toEqual({});
    p.click(BY_KIND_NAME);
    expect(p.targets.filter((t) => !t.label.includes(': ')).map((t) => t.label)).toEqual([...KIND_PAGE.map((rule) => RULE_NAMES[rule]), 'PREVIOUS MENU']);
    // Esc on page 2 goes back to page 1, BY KIND chosen (its hint is the live sentence); another Esc leaves.
    p.key('Escape');
    expect(p.back).not.toHaveBeenCalled();
    expect(p.drawn).toContain(BY_KIND_HINT);
    expect(p.targets.some((t) => t.label === BY_KIND_NAME)).toBe(true);
    p.key('Enter');
    expect(p.targets.some((t) => t.label === 'GLOVES')).toBe(true);
    p.click('PREVIOUS MENU');
    expect(p.targets.some((t) => t.label === 'MAGIC ITEMS')).toBe(true);
    p.key('Escape');
    expect(p.back).toHaveBeenCalledTimes(1);
  });

  test('keys skip headings and pages, and Esc returns to the main-page opener', async () => {
    const { HOW_NAME, PRIORITY_ROWS, DECIDES_HINT } = await screenModule();
    const p = await panel({});
    p.key('ArrowDown');
    expect(p.drawn).toContain(DECIDES_HINT);
    // Enter on HOW IT DECIDES opens the priority page, and Esc returns to it chosen on the main page.
    p.key('Enter');
    expect(p.targets.filter((t) => !t.label.includes(': ')).map((t) => t.label)).toEqual([...PRIORITY_ROWS.map((row) => row.label), 'PREVIOUS MENU']);
    p.key('Escape');
    expect(p.back).not.toHaveBeenCalled();
    expect(p.drawn).toContain(DECIDES_HINT);
    expect(p.targets.some((t) => t.label === HOW_NAME)).toBe(true);
    // First row opens the profile picker and Esc returns to it chosen: Enter opens it again.
    const q = await panel({});
    q.key('Enter');
    expect(q.targets.some((t) => t.label === 'HIDE MAGIC')).toBe(true);
    q.key('Escape');
    expect(q.back).not.toHaveBeenCalled();
    expect(q.targets.some((t) => t.label === 'MAGIC ITEMS')).toBe(true);
    q.key('Enter');
    expect(q.targets.some((t) => t.label === 'HIDE MAGIC')).toBe(true);
    q.key('Escape');
    q.key('Escape');
    expect(q.back).toHaveBeenCalledTimes(1);
  });

  test('the chosen line shows every action as a word, and a click on one sets it; the keys still step either way', async () => {
    const p = await panel({});
    p.screen.pointerMove!(...p.at('RARE ITEMS'), 0);
    p.draw();
    expect(p.targets.filter((t) => t.label.startsWith('RARE ITEMS: ')).map((t) => t.label)).toEqual(lineActions('rare').map((action) => `RARE ITEMS: ${ACTION_NAMES[action]}`));
    p.click('RARE ITEMS: HIDE AND SELL');
    expect(p.filter()).toEqual({ rare: 'hidesell' });
    p.click('RARE ITEMS: PICK UP');
    expect(p.filter()).toEqual({});
    // IN MY COLLECTION has BETTER ONLY; a switch shows ON and OFF.
    p.screen.pointerMove!(...p.at('IN MY COLLECTION'), 0);
    p.draw();
    p.click('IN MY COLLECTION: BETTER ONLY');
    expect(p.filter()).toEqual({ collected: 'better' });
    p.screen.pointerMove!(...p.at('ETHEREAL UNIQUES'), 0);
    p.draw();
    p.click('ETHEREAL UNIQUES: ON');
    expect(p.filter()).toEqual({ collected: 'better', ethOnly: { collected: true } });
    // The keys: down past HOW IT DECIDES to MAGIC ITEMS, either way through its actions.
    const k = await panel({});
    k.key('ArrowDown');
    k.key('ArrowDown');
    k.key('ArrowRight');
    expect(k.filter()).toEqual({ magic: 'keep' });
    k.key('Enter');
    expect(k.filter()).toEqual({ magic: 'hide' });
    k.key('ArrowLeft');
    k.key('ArrowLeft');
    expect(k.filter()).toEqual({});
  });

  test('a click on the chosen line\'s name steps it on, as before', async () => {
    const p = await panel({});
    const name = p.targets.find((t) => t.label === 'CHARMS')!;
    p.screen.pointerMove!(name.x + 4, name.y + name.height / 2, 0);
    p.draw();
    p.screen.pointerDown!(name.x + 4, name.y + name.height / 2, 0);
    expect(p.filter()).toEqual({ charm: 'hide' });
  });

  test("on a narrow view (a phone held upright) the chosen line's words wrap under it, each still a press of its own", async () => {
    const { DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING, PRIORITY_LINE } = await screenModule();
    const p = await panel({}, 390);
    p.screen.pointerMove!(...p.at('IN MY COLLECTION'), 0);
    p.draw();
    const words = p.targets.filter((t) => t.label.startsWith('IN MY COLLECTION: '));
    expect(words).toHaveLength(6);
    expect(new Set(words.map((w) => w.y)).size).toBeGreaterThan(1);
    for (const w of words) expect(w.x + w.width).toBeLessThanOrEqual(390 + 8);
    for (const t of p.targets) {
      expect(t.y, t.label).toBeGreaterThanOrEqual(0);
      expect(t.y + t.height, t.label).toBeLessThanOrEqual(548);
    }
    for (const text of [DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING, PRIORITY_LINE]) expect(p.drawn).toContain(text);
    p.click('IN MY COLLECTION: BETTER ONLY');
    expect(p.filter()).toEqual({ collected: 'better' });
  });

  test('on a narrow portrait phone over a run, wrapped text fits inside the view with no overlap, and summary/headings take no press', async () => {
    const { PRIORITY_LINE, DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING } = await screenModule();
    const terror = BUILTIN_LOOT_PROFILES.find((profile) => profile.name === 'Terror Farm')!;
    const start: LootFilter = { ...terror.filter, keepAll: ['Shako'], sellAll: ['Gnasher'] };
    const p = await wrappingPanel(start);
    const { view } = p;
    expect(p.drawn.some((block) => block.text === `Terror Farm: ${terror.hint}`)).toBe(true);
    expect(p.drawn.some((block) => block.text === PRIORITY_LINE)).toBe(true);
    for (const heading of [DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING]) expect(p.drawn.some((block) => block.text === heading)).toBe(true);
    for (const block of p.drawn) {
      expect(block.y, block.text).toBeGreaterThanOrEqual(view.top - 0.5);
      expect(block.y + block.height, block.text).toBeLessThanOrEqual(view.bottom + 0.5);
      expect(block.x, block.text).toBeGreaterThanOrEqual(view.x - 0.5);
      expect(block.x + block.width, block.text).toBeLessThanOrEqual(view.x + view.width + 0.5);
    }
    for (let i = 0; i < p.drawn.length; i++) {
      for (let j = i + 1; j < p.drawn.length; j++) {
        const a = p.drawn[i];
        const b = p.drawn[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX > 0.5 && overlapY > 0.5, `${a.text} overlaps ${b.text}`).toBe(false);
      }
    }
    for (const block of p.drawn.filter((block) => [DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING].includes(block.text) || block.text === PRIORITY_LINE || block.text.startsWith('Terror Farm: '))) {
      p.screen.pointerDown!(block.x + block.width / 2, block.y + block.height / 2, 0);
      expect(p.filter()).toEqual(start);
    }
    p.draw();
    expect(p.targets.some((t) => t.label === 'PROFILES & SHARE')).toBe(true);
    expect(p.targets.some((t) => t.label === 'PREVIOUS MENU')).toBe(true);
    p.screen.pointerMove!(...p.at('IN MY COLLECTION'), 0);
    p.draw();
    const words = p.targets.filter((t) => t.label.startsWith('IN MY COLLECTION: '));
    expect(words).toHaveLength(6);
    p.click('IN MY COLLECTION: BETTER ONLY');
    expect(p.filter().collected).toBe('better');
  });

  test('the live sentence for the chosen line, with the always-on priority line and the never-touched footnote', async () => {
    const { PRIORITY_LINE } = await screenModule();
    const p = await panel({ magic: 'sell', charm: 'pick' });
    p.screen.pointerMove!(...p.at('CHARMS'), 0);
    p.draw();
    expect(p.drawn).toContain(PRIORITY_LINE);
    expect(p.drawn).toContain('Magic charms: sold by the MAGIC ITEMS line');
    expect(p.drawn.some((text) => text.startsWith('Never hides or sells'))).toBe(true);
  });

  test('PER ITEM counts the cards at KEEP and SELL and is read only; BY KIND counts its lines set', async () => {
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
    const start = withTwinChoice(withTwinChoice({ boots: 'sell' }, shako, 'keep'), { rarity: 'unique', name: 'The Gnasher' }, 'sell');
    const p = await panel(start);
    expect(p.drawn).toContain('1 KEEP · 1 SELL');
    expect(p.drawn).toContain('1 SET');
    p.click(PER_ITEM_NAME);
    p.key('Enter');
    p.key('ArrowRight');
    expect(p.filter()).toEqual(start);
    expect(p.drawn).toContain(PER_ITEM_HINT.click);
    const none = await panel({});
    expect(none.drawn).toContain('NONE');
  });

  test('the unified picker: ACTIVE matches, CUSTOM asks twice, moving away cancels, a known profile loads in one press', async () => {
    const { ACTIVE_NAME } = await screenModule();
    const custom: LootFilter = { magic: 'sell', gloves: 'keep' };
    const p = await panel(custom);
    expect(p.drawn).toContain('CUSTOM: You set each line below');
    p.click('PROFILES & SHARE');
    for (const name of ['OFF', 'HIDE MAGIC', 'SELL MAGIC', 'SELL MAGIC AND RARE', 'MY CLASS ONLY', 'RARES FOR MY CLASS', 'Leveling', 'Terror Farm', 'Siege']) {
      expect(p.targets.some((t) => t.label === name), name).toBe(true);
    }
    p.click('HIDE MAGIC');
    expect(p.filter()).toEqual(custom);
    expect(p.drawn).toContain(PRESET_ASK.click);
    p.screen.pointerDown!(...p.at('HIDE MAGIC'), 0);
    p.draw();
    expect(p.filter()).toEqual({ magic: 'hide' });
    expect(activeLootProfile(p.filter())?.name).toBe('HIDE MAGIC');
    expect(p.drawn).toContain(ACTIVE_NAME);
    expect(p.drawn).toContain('LOAD');
    p.click('PREVIOUS MENU');
    expect(p.drawn).toContain('HIDE MAGIC: Leaves magic items except charms and jewels on the floor, unnamed');
    expect(p.drawn.some((text) => text.startsWith('CUSTOM:'))).toBe(false);
    // Moving off the asked row takes the question back and asks on the next row.
    const q = await panel(custom);
    q.click('PROFILES & SHARE');
    q.click('HIDE MAGIC');
    expect(q.drawn).toContain(PRESET_ASK.click);
    q.key('ArrowDown');
    q.key('Enter');
    expect(q.filter()).toEqual(custom);
    expect(q.drawn).toContain(PRESET_ASK.click);
    q.key('Enter');
    expect(activeLootProfile(q.filter())?.name).toBe('SELL MAGIC');
    // From a known profile one press loads a different ready profile.
    const off = await panel({});
    off.click('PROFILES & SHARE');
    off.click('Leveling');
    expect(activeLootProfile(off.filter())?.name).toBe('Leveling');
    expect(off.filter().ethUpgrade).toBe(true);
  });

  test('OFF with Uniques-tab SELL marks says so in the summary and profile hint', async () => {
    const p = await panel({ sellAll: ['Shako'] });
    expect(p.drawn).toContain(`OFF: ${OFF_SELLING_HINT}`);
    p.click('PROFILES & SHARE');
    expect(p.drawn).toContain(OFF_SELLING_HINT);
  });

  test("a finger: the first tap on a line with words only shows them; one without words acts at once, as before", async () => {
    vi.resetModules();
    vi.doMock('../src/game/config.ts', async (original) => ({ ...(await original<typeof import('../src/game/config.ts')>()), TOUCH: true }));
    try {
      const tap = (p: Awaited<ReturnType<typeof panel>>, label: string) => {
        p.screen.pointerDown!(...p.at(label), 0);
        p.draw();
      };
      const p = await panel({});
      tap(p, 'MAGIC ITEMS');
      expect(p.filter()).toEqual({});
      expect(p.targets.some((t) => t.label === 'MAGIC ITEMS: SELL')).toBe(true);
      tap(p, 'MAGIC ITEMS: SELL');
      expect(p.filter()).toEqual({ magic: 'sell' });
      // BY KIND turns the page on one tap, and PREVIOUS MENU there turns it back; on page 1 it leaves.
      tap(p, BY_KIND_NAME);
      expect(p.targets.some((t) => t.label === RULE_NAMES.weapon)).toBe(true);
      tap(p, 'PREVIOUS MENU');
      expect(p.targets.some((t) => t.label === BY_KIND_NAME)).toBe(true);
      tap(p, 'PREVIOUS MENU');
      expect(p.back).toHaveBeenCalledTimes(1);
    } finally {
      vi.doUnmock('../src/game/config.ts');
      vi.resetModules();
    }
  });
});

describe('texts', () => {
  test('priority copy qualifies quest items and SELL-card exceptions', async () => {
    const { PRIORITY_ROWS } = await screenModule();
    expect(PRIORITY_ROWS[0].text).toContain('quest items other than the Horadric Codex and the Standard of Heroes');
    expect(PRIORITY_ROWS[2].text).toContain("kept twins, except Annihilus, Hellfire Torch and Gheed's Fortune");
  });

  test('every new string reads in Korean, Simplified and Traditional Chinese, the live sentences whole', async () => {
    vi.stubGlobal('window', globalThis);
    const { HOW_NAME, ACTIVE_NAME, DROPS_HEADING, UNIQUES_HEADING, OVERRIDES_HEADING, READY_HEADING, SAVED_HEADING, SHARE_HEADING, DECIDES_HINT, PRIORITY_LINE, PRIORITY_ROWS } = await screenModule();
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
    const marked = withTwinChoice(withTwinChoice({ collected: 'better', magic: 'sell', charm: 'pick' }, shako, 'keep'), { rarity: 'unique', name: 'The Gnasher' }, 'sell');
    const english = [
      HOW_NAME,
      ACTIVE_NAME,
      DROPS_HEADING,
      UNIQUES_HEADING,
      OVERRIDES_HEADING,
      READY_HEADING,
      SAVED_HEADING,
      SHARE_HEADING,
      DECIDES_HINT,
      PRIORITY_LINE,
      ...PRIORITY_ROWS.flatMap((row) => [row.label, row.text]),
      BY_KIND_NAME,
      BY_KIND_HINT,
      PER_ITEM_NAME,
      PER_ITEM_HINT.click,
      PER_ITEM_HINT.tap,
      PRESET_ASK.click,
      PRESET_ASK.tap,
      FILTER_LABEL,
      TWIN_CHOICE_TAP,
      ...Object.values(TWIN_CHOICE_WORDS),
      ...Object.values(OUTCOME_VERBS),
      'Marked',
      'No card at KEEP or SELL',
      'NONE',
      '3 KEEP · 1 SELL',
      '4 SET',
    ];
    const tables = { ko, zh, zhTW } as Record<string, Record<string, string>>;
    for (const [lang, table] of Object.entries(tables)) {
      const translator = new Translator([table]);
      const check = lang === 'ko' ? untranslated : untranslatedChinese;
      for (const text of english) expect(check(translator, text), `${lang} ${text}`).toBeNull();
      // Every line's sentence under every filter, put together from its translated pieces: no English left.
      for (const filter of [marked, withEthOnly({ collected: 'sell', runeword: 'hide' }, 'runeword', true), ...filters(150)]) {
        for (const rule of LOOT_RULES) {
          for (const line of outcomeLines(outcome(filter, rule), (english) => translator.translate(english))) expect(line, `${lang} ${rule} ${JSON.stringify(filter)}`).not.toMatch(/[A-Za-z]/);
        }
      }
    }
  });
});

