// HOR-9429: the Uniques tab's side of the loot filter, in Node's document (tools/harness/headless/env.ts): a kept card's
// tag reads a grey Filter while its line decides (a grey Keep read as kept), a finger's first tap shows FILTER · KEEP ·
// SELL, the one set lit and each a tap, and the tab's fourth view, Marked, lists the cards at KEEP or SELL. A mouse
// keeps click = KEEP and right-click = SELL (HOR-9330, sellAllTag.test.ts).
import { beforeAll, describe, expect, test } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';
import type { Item } from '../src/game/items.ts';
import type { LootFilter, TwinChoice } from '../src/game/lootFilter.ts';

let character: typeof import('../src/game/character.ts');
let loot: typeof import('../src/game/lootFilter.ts');
let items: typeof import('../src/game/items.ts');
let tab: typeof import('../src/game/uniquesTab.ts');
beforeAll(async () => {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  character = await import('../src/game/character.ts');
  loot = await import('../src/game/lootFilter.ts');
  items = await import('../src/game/items.ts');
  tab = await import('../src/game/uniquesTab.ts');
});

const unique = (name: string) => items.makeUnique(items.uniqueList().find((u) => u.name === name)!, 60, 80);
const event = (pointerType = 'mouse') => ({ pointerType, stopPropagation() {}, preventDefault() {} }) as unknown as PointerEvent & MouseEvent;

function tag(item: Item, filter: LootFilter) {
  const chosen: TwinChoice[] = [];
  let armed: HTMLElement | null = null;
  const boxes: HTMLElement[][] = [];
  const tooltip = {
    lines: (lines: HTMLElement[]) => void boxes.push(lines),
    armLines: (lines: HTMLElement[], anchor: HTMLElement) => {
      armed = anchor;
      boxes.push(lines);
    },
    asks: (anchor: HTMLElement) => armed === anchor,
    hide: () => void (armed = null),
  };
  const node = character.keepTag(item, filter, tooltip, (_, choice) => chosen.push(choice));
  return { node, chosen, boxes };
}

describe("a kept card's tag (HOR-9429)", () => {
  test('reads Filter while its line decides, Keep at KEEP, Sell at SELL', () => {
    expect(loot.TWIN_LABELS).toEqual({ line: 'Filter', keep: 'Keep', sell: 'Sell' });
  });

  test("a finger's first tap shows FILTER · KEEP · SELL, the one set lit; a tap on a word sets it", () => {
    const shako = unique('Harlequin Crest');
    const t = tag(shako, { collected: 'sell' });
    t.node.onpointerdown!(event('touch'));
    t.node.onclick!(event('touch'));
    expect(t.chosen).toEqual([]);
    const box = t.boxes.at(-1)!;
    expect([box[0].textContent, box[2].textContent]).toEqual([loot.KEEP_ALL_OFF.collected, loot.TWIN_CHOICE_TAP]);
    expect(box[1].className).toBe('uq-choices');
    const picked: TwinChoice[] = [];
    const words = character.choiceWords('line', true, (choice) => picked.push(choice));
    expect(words.map((w) => [w.option, w.lit])).toEqual([
      ['line', true],
      ['keep', false],
      ['sell', false],
    ]);
    words[2].node.onclick!(event('touch'));
    // The one already set does nothing.
    words[0].node.onclick!(event('touch'));
    expect(picked).toEqual(['sell']);
    // A chase charm has no SELL to offer.
    expect(character.choiceWords('line', false, () => {}).map((w) => w.option)).toEqual(['line', 'keep']);
  });

  test('a mouse: click = KEEP, right-click = SELL, as HOR-9330 has them', () => {
    const shako = unique('Harlequin Crest');
    const click = tag(shako, { collected: 'sell' });
    click.node.onclick!(event());
    expect(click.chosen).toEqual(['keep']);
    const right = tag(shako, { collected: 'sell' });
    right.node.oncontextmenu!(event());
    expect(right.chosen).toEqual(['sell']);
  });
});

describe('the Uniques tab\'s Marked view (HOR-9429)', () => {
  test('lists the kept cards at KEEP or SELL, never one its line decides or one not kept', () => {
    const slot = (name: string) => tab.UNIQUE_SLOTS.find((s) => s.name === name)!;
    const filter = loot.withTwinChoice(loot.withTwinChoice({}, unique('Harlequin Crest'), 'keep'), unique('The Gnasher'), 'sell');
    expect(character.shownUnder('marked', slot('Harlequin Crest'), true, filter)).toBe(true);
    expect(character.shownUnder('marked', slot('The Gnasher'), true, filter)).toBe(true);
    expect(character.shownUnder('marked', slot("Andariel's Visage"), true, filter)).toBe(false);
    expect(character.shownUnder('marked', slot('Harlequin Crest'), false, filter)).toBe(false);
    expect(character.UNIQUES_SHOW_LABELS.marked).toBe('Marked');
    // The other three as they were.
    expect(character.shownUnder('all', slot("Andariel's Visage"), false, filter)).toBe(true);
    expect(character.shownUnder('kept', slot("Andariel's Visage"), true, filter)).toBe(true);
    expect(character.shownUnder('missing', slot("Andariel's Visage"), true, filter)).toBe(false);
  });
});
