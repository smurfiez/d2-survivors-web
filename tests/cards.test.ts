// Three level-up cards fit their column (HOR-188): a Blaze card's three-line evolution was cut off at the bottom, the
// column outgrown by three long cards. Every card a class can be offered, every skill and passive at every rank, its
// evolution line waiting or ready, a respec, an attribute, a +1 to a tree, measured in D2's font16 as D2Hud lays it out
// (cardLayout.ts), at its most compact: the three tallest a class can be offered at once fit each layout. The font's
// metrics come from the extracted public/d2/ui.json; without it (CI) the test skips.
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { baseSkills, classPassives, kitFor, ROSTER, type Kit, type SkillId } from '../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS } from '../src/game/classes/kit.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import { CLASS_TREES, type SkillPage } from '../src/game/classes/trees.ts';
import type { PassiveId } from '../src/game/types.ts';
import { ATTRIBUTE_POINTS, ATTRIBUTES, choiceKey, describeChoice, evolutionText, newBuild, PASSIVES, shortEvolutionLine, type Build, type Choice } from '../src/game/upgrades.ts';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';
import { CARD_TEXT_WIDTH, choiceLines, linesHeight, MOST_COMPACT, type Compact } from '../src/game/cardLayout.ts';
import { fileURLToPath } from 'node:url';

const UI_JSON = fileURLToPath(new URL('../public/d2/ui.json', import.meta.url));
const info: FontInfo | undefined = existsSync(UI_JSON) ? JSON.parse(new TextDecoder().decode(readFileSync(UI_JSON))).fonts?.font16 : undefined;
// Widths and heights are all the tests need: no glyph is drawn.
const font = info && new BitmapFont(info, {} as ImageData);

/**
 * The layouts, as Chrome lays style.css out: the cards' text width, the list's room (#choices at its tallest) once the
 * title has given way to it (Compact 4), the card's border and padding top and bottom, and the gap between cards.
 * Desktop is one layout in the 800×600 frame whatever the window. The slot rows over the cards (HOR-352) took the
 * hint's line, 9 px taller.
 */
const LAYOUTS = [
  { name: 'desktop', width: CARD_TEXT_WIDTH, room: 413, chrome: 8, gap: 4 },
];
const ICON = 48;

interface Card {
  key: string;
  height: number;
  card: string;
  kind: 'respec' | 'new' | 'other';
}

/** A build of `kit` at character `level`, holding `skills` at their levels and every passive in `passives`. */
function build(kit: Kit, level: number, skills: SkillId[] = [], skillLevel = (_: SkillId) => 1, passives: PassiveId[] = []): Build {
  return {
    ...newBuild(kit),
    level,
    skills: skills.map((id) => ({ id, level: skillLevel(id), cooldown: 0 })),
    passives: Object.fromEntries(passives.map((id) => [id, 1])),
  };
}

/** Every choice `kit` can be offered, at every rank. */
function choices(kit: Kit): Choice[] {
  const skills = Object.keys(kit.skills) as SkillId[];
  const out: Choice[] = [];
  for (const id of skills) {
    for (let level = 1; level <= SKILLS[id].maxLevel; level++) out.push({ type: 'skill', id, level });
  }
  for (const id of [...SHARED_PASSIVE_IDS, ...classPassives(kit)] as PassiveId[]) {
    // A catalyst names the skill it evolves, or none; any of its skills may be the one.
    const evolves = skills.filter((s) => SKILLS[s].evolution?.passive === id);
    for (let level = 1; level <= PASSIVES[id].maxLevel; level++) {
      out.push({ type: 'passive', id, level });
      for (const skill of evolves) out.push({ type: 'passive', id, level, evolves: skill });
    }
  }
  // A late skill in place of an early one of its tree, its levels now and banked.
  const bases = baseSkills(kit);
  for (const id of bases.filter((s) => REQ_LEVELS[s] >= 18)) {
    for (const replaces of bases.filter((s) => REQ_LEVELS[s] < 18 && SKILLS[s].tree === SKILLS[id].tree)) {
      const max = SKILLS[id].maxLevel;
      for (let level = 1; level <= max; level++) {
        for (let banked = 0; level + banked <= max; banked++) out.push({ type: 'respec', id, replaces, level, banked });
      }
    }
  }
  for (const attribute of ATTRIBUTES) out.push({ type: 'attribute', attribute, points: 20 * ATTRIBUTE_POINTS });
  CLASS_TREES[kit.id].trees.forEach((tree, i) => {
    const icon = skills.find((s) => SKILLS[s].tree === i + 1) ?? skills[0];
    for (let level = 1; level <= 3; level++) out.push({ type: 'tree', tree: (i + 1) as SkillPage, name: tree.name, level, icon });
  });
  out.push({ type: 'potion' }, { type: 'gold' });
  return out;
}

/** The builds a card is described against: its evolution waiting on everything, on its level alone, or ready. */
function builds(kit: Kit): Build[] {
  const skills = Object.keys(kit.skills) as SkillId[];
  const passives = [...SHARED_PASSIVE_IDS, ...classPassives(kit)] as PassiveId[];
  return [build(kit, 1), build(kit, 99, skills, () => 1, passives), build(kit, 99, skills, (id) => SKILLS[id].maxLevel, passives)];
}

/** A card's height in `layout`: its lines beside its icon, and its border and padding. */
function cardHeight(choice: Choice, b: Build, layout: (typeof LAYOUTS)[number], compact: Compact) {
  const lines = choiceLines(describeChoice(choice, b), layout.width, font, compact);
  return Math.max(ICON, linesHeight(lines, layout.width, font!)) + layout.chrome;
}

describe.skipIf(!font)('level-up cards in font16', () => {
  for (const layout of LAYOUTS) {
    test(`the three tallest a class is offered fit the ${layout.name} column`, () => {
      const over: string[] = [];
      for (const { id: cls } of ROSTER) {
        const kit = kitFor(cls)!;
        // The tallest card of each key, as a level-up offers a skill or passive once. A respec comes once the skill slots
        // are full (rollChoices): at most one, with no new skill beside it, nor the skill it offers.
        const tallest = new Map<string, Card>();
        for (const b of builds(kit)) {
          for (const choice of choices(kit)) {
            const kind = choice.type === 'respec' ? 'respec' : choice.type === 'skill' && choice.level === 1 ? 'new' : 'other';
            const key = `${kind}|${choiceKey(choice)}`;
            const height = cardHeight(choice, b, layout, MOST_COMPACT);
            const view = describeChoice(choice, b);
            if (height > (tallest.get(key)?.height ?? 0)) tallest.set(key, { key: choiceKey(choice), height, card: `${view.title} (${view.subtitle})`, kind });
          }
        }
        const sorted = [...tallest.values()].sort((a, b) => b.height - a.height);
        const distinct = (cards: Card[]) => cards.filter((c, i) => cards.findIndex((d) => d.key === c.key) === i);
        // The tallest three without a respec, or with the tallest respec and two others.
        const respec = sorted.find((c) => c.kind === 'respec');
        const sets = [
          distinct(sorted.filter((c) => c.kind !== 'respec')).slice(0, 3),
          ...(respec ? [[respec, ...distinct(sorted.filter((c) => c.kind === 'other' && c.key !== respec.key)).slice(0, 2)]] : []),
        ];
        const three = sets.sort((a, b) => b.reduce((sum, c) => sum + c.height, 0) - a.reduce((sum, c) => sum + c.height, 0))[0];
        const total = three.reduce((sum, c) => sum + c.height, 0) + 2 * layout.gap;
        if (total > layout.room) over.push(`${cls}: ${three.map((c) => `${c.card} ${c.height}`).join(', ')} = ${total} > ${layout.room}`);
      }
      expect(over).toEqual([]);
    });
  }

  test("the report's cards, which outgrew the desktop column in full, fit it without their synergies", () => {
    const kit = kitFor('sorceress')!;
    const b = build(kit, 12);
    const offer: Choice[] = [
      { type: 'skill', id: 'blaze', level: 1 },
      { type: 'passive', id: 'frw', level: 1, evolves: 'blaze' },
      { type: 'skill', id: 'chargedBolt', level: 1 },
    ];
    const desktop = LAYOUTS[0];
    // The title's still there until Compact 4.
    const room = 376;
    const total = (compact: Compact) => offer.reduce((sum, c) => sum + cardHeight(c, b, desktop, compact), 2 * desktop.gap);
    expect(total(0)).toBeGreaterThan(room);
    expect(total(1)).toBeLessThanOrEqual(room);
  });
});

describe('a card short of room', () => {
  const kit = kitFor('sorceress')!;
  const view = describeChoice({ type: 'skill', id: 'blaze', level: 3 }, build(kit, 12, ['blaze'], () => 2));

  test('leaves out its synergy, then shortens its evolution, then puts its name and level on one line', () => {
    const texts = (compact: Compact) => choiceLines(view, 278, font, compact).map((line) => line.text);
    expect(texts(1)).toEqual(['Blaze', 'Level 2 to 3', view.text, 'Evolves into Fire Wall: max 3/8, Faster Run/Walk, from level 18']);
    expect(texts(2)).toEqual(['Blaze', 'Level 2 to 3', view.text, 'Into Fire Wall: max 3/8, Faster Run/Walk, level 18']);
    if (font) expect(texts(3)).toEqual(['Blaze - Level 2 to 3', view.text, 'Into Fire Wall: max 3/8, Faster Run/Walk, level 18']);
  });

  test("a long name shares its line with the subtitle's brief words when the full ones don't fit (HOR-352)", () => {
    if (!font) return;
    const sentry = describeChoice({ type: 'skill', id: 'chargedBoltSentry', level: 8 }, build(kitFor('assassin')!, 30, ['chargedBoltSentry'], () => 7));
    expect(sentry.subtitle).toBe('Level 7 to 8 (max)');
    expect(choiceLines(sentry, 250, font, 3)[0].text).toBe('Charged Bolt Sentry - Level 8');
    // Room enough: the full words, and two lines before Compact 3.
    expect(choiceLines(sentry, 400, font, 3)[0].text).toBe('Charged Bolt Sentry - Level 7 to 8 (max)');
    expect(choiceLines(sentry, 250, font, 2).slice(0, 2).map((line) => line.text)).toEqual(['Charged Bolt Sentry', 'Level 7 to 8 (max)']);
  });

  test("a catalyst's evolution in fewer words, and a ready one as it was", () => {
    const passive = describeChoice({ type: 'passive', id: 'frw', level: 1, evolves: 'blaze' }, build(kit, 12, ['blaze'], () => 3));
    expect(evolutionText(shortEvolutionLine(passive.evolution!))).toBe('Blaze into Fire Wall, needs: max 3/8, level 18');
    const ready = describeChoice({ type: 'skill', id: 'blaze', level: 8 }, build(kit, 20, ['blaze'], () => 7, ['frw'])).evolution!;
    expect(shortEvolutionLine(ready)).toBe(ready);
  });
});
