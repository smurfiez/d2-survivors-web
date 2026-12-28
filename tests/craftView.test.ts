// Tools of the Trade's pick (HOR-8682, craftView.ts): it was a web panel in the browser's serif; then, the owner's word of
// 26 Nov, laid out as the level-up's screen ("like choosing a skill when leveling"): the cards in the level-up's column
// with their keys and icons, Reroll, Face The Smith and Raise under them as Reroll, Skip and Banish are (Raise pressed,
// the next card picked goes up), the item so far on the right. The screen as it stands, in Node's document
// (tools/harness/headless/env.ts).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';
import type { CraftPickActions, CraftPickView, CraftPrinter } from '../src/game/craftView.ts';

let craft: typeof import('../src/game/craftView.ts');
beforeAll(async () => {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  craft = await import('../src/game/craftView.ts');
});

const pressed: string[] = [];
const actions: CraftPickActions = {
  pick: (i) => pressed.push(`pick ${i}`),
  reroll: () => pressed.push('reroll'),
  raise: (i) => pressed.push(`raise ${i}`),
  leave: () => pressed.push('leave'),
};

const basePick: CraftPickView = {
  title: 'Wave 1 of 7',
  subtitle: "Pick the item's base",
  item: [],
  handicaps: [],
  cards: [
    {
      tier: 'Base',
      tone: 'normal',
      lines: [
        { text: 'Swirling Crystal', color: 'white' },
        { text: 'One-Hand Damage: 18 to 42', color: 'white' },
        { text: 'Required Level: 37', color: 'red' },
      ],
      icon: { url: 'data:image/png;base64,', width: 28, height: 84 },
      handicap: null,
      raise: false,
      cost: 0,
    },
  ],
  hatred: 3,
  destruction: 6,
  reroll: true,
  leave: false,
};

const linePick: CraftPickView = {
  title: 'Wave 2 of 7',
  subtitle: 'Pick a line for your item',
  item: [
    { text: 'Ghoul Gyre', color: 'orange' },
    { text: 'Swirling Crystal', color: 'orange' },
    { text: '+1 to Fire Skills', color: 'blue' },
    { text: 'Next wave: Terror 175', color: 'grey' },
  ],
  handicaps: ['All Resistances -30', '-10% Faster Run/Walk'],
  cards: [
    { tier: 'Magic', tone: 'magic', lines: [{ text: '+13% to Lightning Skill Damage', color: 'blue' }], icon: null, handicap: '-20% Faster Cast Rate', raise: true, cost: 2 },
    { tier: 'Unique', tone: 'unique', lines: [{ text: "Ignore Target's Defense", color: 'gold' }], icon: null, handicap: '+50% Monsters Each Wave', raise: false, cost: Infinity },
    { tier: 'Normal', tone: 'normal', lines: [{ text: '+10 to Attack Rating', color: 'white' }], icon: null, handicap: 'Monsters Have +10% Life', raise: true, cost: 1 },
  ],
  hatred: 3,
  destruction: 1,
  reroll: true,
  leave: true,
};

/** Each line as printed: its words, font and colour, as D2's bitmap font would be asked for them. */
const printed: { text: string; font: string; color: string | null }[] = [];
const print: CraftPrinter = (text, font, color) => {
  printed.push({ text, font, color });
  const node = document.createElement('canvas');
  node.dataset.text = text;
  return node;
};

// Node's document keeps what's appended and nothing more (no selectors): the screen's tree is walked.
const all = (node: any): any[] => [node, ...(node.children ?? []).flatMap(all)];
/** The screen shown last (body keeps the ones before: its stand-in's remove does nothing). */
const root = () => [...(document.body as any).children].reverse().find((n: any) => String(n.className).split(' ').includes('craft-pick'));
const byClass = (cls: string) => all(root()).filter((n) => String(n.className ?? '').split(' ').includes(cls));
const texts = () => all(root()).flatMap((n) => (n.dataset?.text !== undefined ? [n.dataset.text as string] : []));
const key = (k: string) => window.dispatchEvent(Object.assign(new Event('keydown'), { key: k }) as KeyboardEvent);

describe("Tools of the Trade's pick, as the level-up's screen (craftView.ts)", () => {
  test("the level-up's title in font42, the pick under it; a base's card with its art and D2 box lines", () => {
    const picks = new craft.CraftPicks();
    printed.length = 0;
    picks.show(basePick, actions, print);
    expect(String(root().className)).toBe('craft-pick d2');
    expect(printed.find((p) => p.text === 'Wave 1 of 7')).toEqual({ text: 'Wave 1 of 7', font: 'font42', color: null });
    expect(texts()).toContain("Pick the item's base");
    expect(texts()).toEqual(expect.arrayContaining(['Swirling Crystal', 'One-Hand Damage: 18 to 42', 'Required Level: 37']));
    expect(printed.find((p) => p.text === 'Required Level: 37')?.color).toBe('red');
    expect(byClass('craft-art')[0].children[0].width).toBe(28);
    // No handicap on a base: no reminder, no leave, nothing to raise; Reroll's essence still named.
    expect(texts()).not.toContain(craft.CRAFT_HANDICAP_HINT);
    expect(texts()).toContain(craft.CRAFT_SPEND_HINT);
    expect(byClass('craft-leave')[0].disabled).toBe(true);
    expect(byClass('craft-raise')[0].disabled).toBe(true);
    picks.hide();
    expect(picks.open).toBe(false);
  });

  test("a line's pick: each card's cost to raise, the item on the right, the three buttons as the level-up's", () => {
    const picks = new craft.CraftPicks();
    printed.length = 0;
    picks.show(linePick, actions, print);
    const shown = texts();
    expect(shown.filter((t) => t.includes('Swirling Crystal'))).toEqual(['Swirling Crystal']);
    expect(byClass('craft-item')).toHaveLength(1);
    expect(printed.find((p) => p.text === 'Ghoul Gyre')?.color).toBe('orange');
    expect(shown).toContain(craft.CRAFT_HANDICAP_HINT);
    // The handicaps taken, in red under the reminder, out of the item's box: in it they read as its lines (HOR-8805).
    const box = all(byClass('craft-item')[0]).flatMap((n) => (n.dataset?.text !== undefined ? [n.dataset.text] : []));
    expect(box).toEqual(['Ghoul Gyre', 'Swirling Crystal', '+1 to Fire Skills', 'Next wave: Terror 175']);
    const taken = all(byClass('craft-taken')[0]).flatMap((n) => (n.dataset?.text !== undefined ? [n.dataset.text] : []));
    expect(taken).toEqual(['All Resistances -30', '-10% Faster Run/Walk']);
    expect(printed.filter((p) => taken.includes(p.text)).map((p) => p.color)).toEqual(['red', 'red']);
    expect(shown.indexOf(craft.CRAFT_HANDICAP_HINT)).toBeLessThan(shown.indexOf('All Resistances -30'));
    // Each card's red handicap set apart from its line (HOR-8805).
    expect(readFileSync('src/game/craftView.css', 'utf8')).toMatch(/\.craft-handicap \{\s*margin-top: \d+px;/);
    // Each cost names its essence, one or many; the line under the buttons names what each spends.
    expect(shown.filter((t) => t.startsWith('Raise costs'))).toEqual(['Raise costs 2 Festering Essences', 'Raise costs 1 Festering Essence']);
    expect(shown).toContain(craft.CRAFT_SPEND_HINT);
    expect(byClass('craft-reroll')[0].textContent).toBe('Reroll (R) · 3');
    expect(byClass('craft-leave')[0].textContent).toBe('Face The Smith (F)');
    expect(byClass('craft-raise')[0].textContent).toBe('Raise (E) · 1');
    // Every card's icon has its room, empty on a line's, so the three line up as the level-up's do.
    expect(byClass('craft-art')).toHaveLength(3);
    pressed.length = 0;
    byClass('craft-card')[1].click();
    byClass('craft-leave')[0].click();
    expect(pressed).toEqual(['pick 1', 'leave']);
    picks.hide();
  });

  test('Raise is pressed as Banish is: the next card picked goes up, only one the hero can afford; again or Esc lets go', () => {
    const picks = new craft.CraftPicks();
    picks.show(linePick, actions, print);
    const cards = byClass('craft-card');
    pressed.length = 0;
    byClass('craft-raise')[0].click();
    expect(root().classList.contains('raising')).toBe(true);
    // The Magic costs 2 of the hero's 1, the Unique can't go up: only the Normal can be raised.
    expect(cards.map((c) => c.disabled)).toEqual([true, true, false]);
    cards[0].click();
    cards[2].click();
    expect(pressed).toEqual(['raise 2']);
    key('Escape');
    expect(root().classList.contains('raising')).toBe(false);
    expect(cards.map((c) => c.disabled)).toEqual([false, false, false]);
    key('E');
    key('3');
    key('E');
    key('1');
    expect(pressed).toEqual(['raise 2', 'raise 2', 'pick 0']);
    picks.hide();
  });

  test("without D2's interface the same lines as text in D2's colours, in the page's D2 font", () => {
    const picks = new craft.CraftPicks();
    picks.show(linePick, actions, null);
    expect(String(root().className)).toBe('craft-pick');
    expect(byClass('tone-orange').map((n) => n.textContent)).toEqual(['Ghoul Gyre', 'Swirling Crystal']);
    picks.hide();
    // The font the game loads (style.css --title-font), never a name no font answers to (it was 'Exocet').
    const css = readFileSync('src/game/craftView.css', 'utf8');
    expect(css).toMatch(/\.craft-pick \{[^}]*font-family: var\(--title-font\);/);
    expect(css).not.toMatch(/'Exocet'/);
    // In D2's frame as the level-up's: its column where .d2ui #level-up .choose is.
    expect(css).toMatch(/\.craft-pick\.d2 \.craft-choose \{\s*position: absolute;\s*left: 16px;\s*top: 14px;\s*width: 372px;/);
  });
});

// HOR-9272: the item's box on the right stood at a fixed 130 of the frame, and the run's rows at the top right reach
// past it with a Terror tier's affixes and DETAILED's damage a second (a player's Terror 125 Amazon): the opaque box was
// drawn over the DPS monitor. It stands under the rows' bottom, as the HUD measures it (d2hud.ts --info-bottom).
describe("Tools of the Trade's item box keeps clear of the run's rows and the damage a second", () => {
  const withHud = (infoBottom: string, run: () => void) => {
    const doc = document as any;
    const own = doc.getElementById;
    doc.getElementById = (id: string) => {
      const node = own(id);
      if (id === 'hud') node.style = { getPropertyValue: (name: string) => (name === '--info-bottom' ? infoBottom : '') };
      return node;
    };
    try {
      run();
    } finally {
      doc.getElementById = own;
    }
  };

  test("with the DPS monitor's rows down to 214, the box starts under them, not at 130 over them", () => {
    const picks = new craft.CraftPicks();
    withHud('214px', () => picks.show(linePick, actions, print));
    expect(byClass('craft-side')[0].style.top).toBe('222px');
    picks.hide();
  });

  test('with short rows it stays where it stood, at 130', () => {
    const picks = new craft.CraftPicks();
    withHud('70px', () => picks.show(linePick, actions, print));
    expect(byClass('craft-side')[0].style.top).toBe('130px');
    picks.hide();
  });

  test("the rows' bottom is the HUD's, drawn higher in a window taller than 4:3; a box too tall keeps its foot in the frame", () => {
    expect(craft.craftSideTop(300, 120, 100)).toBe(188);
    expect(craft.craftSideTop(214, 0, 300)).toBe(222);
    expect(craft.craftSideTop(214, 0, 420)).toBe(172);
    expect(craft.craftSideTop(214, 0, 520)).toBe(craft.SIDE_TOP);
  });
});
