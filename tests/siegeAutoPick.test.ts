// HOR-8856: The Siege's Auto-pick (the owner, 30 Nov: "a toggle on 1st pick of the run for autopick. in case ppl want to
// be idle"). The run's first boon hand shows the button; on, each hand's card is taken by the rule below, as a press of
// that card (the log holds only the press, so a replay needs none of it).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import type { LevelUpActions } from '../src/game/hud.ts';
import { autoBoonPick, mainElement, newBoons, type BoonCard } from '../src/game/siege/boons.ts';
import { offerRunLevel, type BoonHost } from '../src/game/siege/boonsRun.ts';
import { SimRandom } from '../src/game/simRandom.ts';

const card = (boon: BoonCard['boon'], rarity: BoonCard['rarity'] = 'normal', value = 10): BoonCard => ({ boon, rarity, value });
const fire = (rarity: BoonCard['rarity'] = 'normal', value = 10) => card({ kind: 'damage', element: 'fire' }, rarity, value);
const cold = (rarity: BoonCard['rarity'] = 'normal', value = 10) => card({ kind: 'damage', element: 'cold' }, rarity, value);
const fcr = (rarity: BoonCard['rarity'] = 'normal') => card({ kind: 'fcr' }, rarity, 1);
const teleport = (rarity: BoonCard['rarity'] = 'normal') => card({ kind: 'skill', id: 'teleport', cls: 'sorceress' } as BoonCard['boon'], rarity, 1);
const hydra = (rarity: BoonCard['rarity'] = 'normal') => card({ kind: 'skill', id: 'hydra', cls: 'sorceress' } as BoonCard['boon'], rarity, 1);

describe('the card Auto-pick takes (siege/boons.ts autoBoonPick)', () => {
  test("her main element's damage first, whatever the others' colour", () => {
    expect(autoBoonPick([cold('unique'), hydra('unique'), fire('normal')], 'fire', false)).toBe(2);
  });

  test('then Faster Cast Rate for a caster, never for a weapon hero', () => {
    expect(autoBoonPick([cold('rare'), fcr('normal'), hydra('magic')], 'fire', false)).toBe(1);
    expect(autoBoonPick([cold('rare'), fcr('unique'), hydra('magic')], 'physical', true)).toBe(2);
  });

  test("then another class's skill or passive, then any other damage; the rarer, then the bigger, then the first", () => {
    expect(autoBoonPick([cold('unique'), hydra('normal')], 'fire', false)).toBe(1);
    expect(autoBoonPick([cold('magic'), cold('rare')], 'fire', false)).toBe(1);
    expect(autoBoonPick([fire('rare', 25), fire('rare', 40)], 'fire', false)).toBe(1);
    expect(autoBoonPick([fire('rare', 25), fire('rare', 25)], 'fire', false)).toBe(0);
    expect(autoBoonPick([teleport()], null)).toBe(0);
  });

  test('Teleport last, whatever its colour: taken only when it is all the hand holds (HOR-9028)', () => {
    // Idle players don't want a hero charging about the field (#general-chat, 1 Dec: motion sickness).
    expect(autoBoonPick([teleport('unique'), cold('normal')], 'fire', false)).toBe(1);
    expect(autoBoonPick([teleport('unique'), fcr('normal')], 'physical', true)).toBe(1);
    expect(autoBoonPick([teleport('unique'), hydra('normal'), cold('normal')], 'fire', false)).toBe(1);
    expect(autoBoonPick([teleport('unique')], 'fire', false)).toBe(0);
  });
});

describe('her main element (siege/boons.ts mainElement)', () => {
  test("her highest-level damage skill's element; physical for a weapon blow; null with none", () => {
    expect(mainElement([{ id: 'fireBolt', level: 3 }, { id: 'frozenOrb', level: 9 }])).toBe('cold');
    expect(mainElement([{ id: 'zeal', level: 12 }, { id: 'holyBolt', level: 2 }])).toBe('physical');
    expect(mainElement([])).toBeNull();
  });
});

describe("the hand's Auto-pick (siege/boonsRun.ts)", () => {
  const seeded = (seed: number) => {
    const r = new SimRandom(seed);
    return () => r.next();
  };
  const hand = (auto: BoonHost['auto']) => {
    let shown: LevelUpActions | null = null;
    let cards = 0;
    const boons = newBoons('sorceress');
    boons.owed = 1;
    const host: BoonHost = {
      player: castWorld('sorceress').player,
      kit: {} as never,
      weapon: false,
      showCards: (views, _c, actions) => {
        shown = actions;
        cards = views.length;
      },
      wear: () => {},
      closed: () => {},
      auto,
    };
    offerRunLevel(boons, host, seeded(7));
    return { actions: shown as unknown as LevelUpActions, cards };
  };

  test('the button on the hand where it shows, off; its press sets the run', () => {
    let on = false;
    const { actions, cards } = hand({ on: () => on, set: (v) => void (on = v), shown: () => true, main: 'fire' });
    expect(actions.auto?.on).toBe(false);
    expect(actions.auto?.best).toBeGreaterThanOrEqual(0);
    expect(actions.auto?.best).toBeLessThan(cards);
    actions.auto!.toggle!(true);
    expect(on).toBe(true);
  });

  test('no button past the first hand while it is off; on, it takes its card on every hand', () => {
    expect(hand({ on: () => false, set: () => {}, shown: () => false, main: 'fire' }).actions.auto?.toggle).toBeUndefined();
    expect(hand({ on: () => true, set: () => {}, shown: () => true, main: 'fire' }).actions.auto?.on).toBe(true);
  });

  test('no Auto-pick where the run gives none', () => {
    expect(hand(undefined).actions.auto).toBeUndefined();
  });
});

describe('the screen and the run (hud.ts, Game.ts)', () => {
  const read = (path: string) => readFileSync(path, 'utf8');

  test('the button sits with Reroll, Skip and Banish, hidden till a hand shows it', () => {
    expect(read('play/index.html')).toContain('<button id="autopick" class="hidden"></button>');
    // Hidden by a rule of its own: no rule hides any .hidden element, so a hero's own level-up showed it greyed (30 Nov's smoke).
    expect(read('src/style.css')).toMatch(/#level-up \.actions #autopick\.hidden \{\s*display: none;/);
  });

  test('Auto-pick presses the card as a pick (logged as any), on that screen alone', () => {
    const hud = read('src/game/hud.ts');
    expect(hud).toContain('if (!autoOn || shown !== this.levelUpShown || this.levelUp.classList.contains(\'hidden\')) return;');
    expect(hud).toContain('actions.pick(auto.best);');
  });

  test('the run starts it off, and CONTINUE too: a new run of The Siege is a new world.siege', () => {
    const game = read('src/game/Game.ts');
    expect(game).toContain('if (this.autoPickRun !== siege) {');
    expect(game).toContain('shown: () => first || this.autoPick,');
  });
});
