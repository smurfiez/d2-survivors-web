// HOR-8155: The Siege's run-only levels and boons (src/game/siege/boons.ts). The pool (D2's damage types, Faster Cast
// Rate, the other classes' oskills D2's items give), the colours' steps and weights by the run's depth, the bar's
// curve, Reroll, Skip and Banish with Charsi's ranks, and the boons worn as the run's own charm through the gear's paths.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { elementPool } from '../src/game/combat.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { applyGear, gearTotals } from '../src/game/items.ts';
import { SimRandom } from '../src/game/simRandom.ts';
import {
  banishBoon,
  BOON_ALLOWANCE,
  boonBar,
  boonCharm,
  boonKey,
  boonKills,
  boonPool,
  boonValue,
  DAMAGE_STEPS,
  FCR_BREAKPOINTS,
  newBoons,
  pickBoon,
  rarityWeights,
  restoreBoons,
  rollBoons,
  runLevelKills,
  saveBoons,
  skipBoons,
  SKILL_MOST,
  SKILL_STEPS,
  VETTED_PASSIVES,
  VETTED_SKILLS,
  type Boon,
  type BoonCard,
} from '../src/game/siege/boons.ts';
import { boonView, heldBoons } from '../src/game/siege/boonsView.ts';
import { offerRunLevel, type BoonHost } from '../src/game/siege/boonsRun.ts';
import type { LevelUpActions } from '../src/game/hud.ts';
import type { ChoiceView } from '../src/game/upgrades.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { heldBoonLines, lentLines } from '../src/game/d2hud.ts';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';

const seeded = (seed: number) => {
  const r = new SimRandom(seed);
  return () => r.next();
};

describe('the pool: D2 item lines, another class only', () => {
  test("a Sorceress's: six damage types, Faster Cast Rate, the other classes' item oskills, none of her own", () => {
    const pool = boonPool('sorceress').map(boonKey);
    expect(pool.filter((k) => k.startsWith('damage:'))).toEqual(['damage:fire', 'damage:cold', 'damage:lightning', 'damage:poison', 'damage:magic', 'damage:physical']);
    expect(pool).toContain('fcr');
    expect(pool).toContain('skill:battleOrders');
    expect(pool).toContain('skill:valkyrie');
    expect(pool).toContain('passive:criticalStrike');
    for (const own of ['skill:teleport', 'skill:hydra', 'skill:meteor', 'passive:warmth', 'passive:fireMastery']) expect(pool).not.toContain(own);
  });

  test("a Druid's leaves out his own Werewolf, Werebear, Feral Rage and Lycanthropy; a Necromancer's has every vetted one", () => {
    const druid = boonPool('druid').map(boonKey);
    for (const own of ['skill:wearwolf', 'skill:wearbear', 'skill:arcticBlast', 'passive:feralRage', 'passive:shapeShifting']) expect(druid).not.toContain(own);
    const necro = boonPool('necromancer').map(boonKey);
    expect(necro.filter((k) => k.startsWith('skill:'))).toHaveLength(VETTED_SKILLS.length);
    expect(necro.filter((k) => k.startsWith('passive:'))).toHaveLength(VETTED_PASSIVES.length);
  });

  test('a hand is three different boons; Feral Rage and Lycanthropy only once a wereform is held', () => {
    const boons = newBoons('sorceress');
    const random = seeded(3);
    for (let i = 0; i < 400; i++) {
      const hand = rollBoons(boons, undefined, 3, random);
      expect(hand).toHaveLength(3);
      expect(new Set(hand.map((c) => boonKey(c.boon))).size).toBe(3);
      for (const c of hand) expect(['passive:feralRage', 'passive:shapeShifting']).not.toContain(boonKey(c.boon));
    }
    pickBoon(boons, { boon: { kind: 'skill', id: 'wearbear', cls: 'druid' } as Boon, rarity: 'normal', value: 1 });
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) for (const c of rollBoons(boons, undefined, 3, random)) seen.add(boonKey(c.boon));
    expect(seen.has('passive:shapeShifting')).toBe(true);
    expect(seen.has('passive:feralRage')).toBe(false);
  });
});

describe("the colours: D2's, by the run's depth", () => {
  test('each colour a bigger number of the same boon', () => {
    const boons = newBoons('barbarian');
    const fire: Boon = { kind: 'damage', element: 'fire' };
    expect((['normal', 'magic', 'rare', 'unique'] as const).map((r) => boonValue(boons, fire, r))).toEqual([...DAMAGE_STEPS]);
    const tp: Boon = { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon;
    expect((['normal', 'magic', 'rare', 'unique'] as const).map((r) => boonValue(boons, tp, r))).toEqual([...SKILL_STEPS]);
    const steps = (['normal', 'magic', 'rare', 'unique'] as const).map((r) => boonValue(boons, { kind: 'passive', id: 'criticalStrike', cls: 'amazon' } as Boon, r));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(steps).size).toBe(4);
  });

  test("Faster Cast Rate lands on her class's D2 breakpoints: white the next, gold four on", () => {
    const boons = newBoons('sorceress');
    const fcr: Boon = { kind: 'fcr' };
    expect(FCR_BREAKPOINTS.sorceress).toEqual([9, 20, 37, 63, 105, 200]);
    expect((['normal', 'magic', 'rare', 'unique'] as const).map((r) => boonValue(boons, fcr, r, { fcr: 0 }))).toEqual([9, 20, 37, 63]);
    // From 30 (gear's), the next are 37, 63, 105 and 200.
    expect((['normal', 'magic', 'rare', 'unique'] as const).map((r) => 30 + boonValue(boons, fcr, r, { fcr: 30 }))).toEqual([37, 63, 105, 200]);
    // Past her last, none: it isn't offered.
    expect(boonValue(boons, fcr, 'unique', { fcr: 200 })).toBe(0);
    const paladin = newBoons('paladin');
    expect(boonValue(paladin, fcr, 'normal', { fcr: 10 })).toBe(8);
  });

  test('white most at the start, gold none till the sixth run level, and the better colours more the deeper the run', () => {
    expect(rarityWeights(1)).toEqual([70, 25, 5, 0]);
    expect(rarityWeights(5)[3]).toBe(0);
    expect(rarityWeights(6)[3]).toBeGreaterThan(0);
    const share = (level: number) => {
      const w = rarityWeights(level);
      return (w[2] + w[3]) / w.reduce((a, b) => a + b, 0);
    };
    for (let l = 2; l <= 30; l++) expect(share(l)).toBeGreaterThanOrEqual(share(l - 1));
    // Drawn: at run level 1 about 5% yellow or gold; at 25 about 57%.
    const drawn = (level: number) => {
      const boons = newBoons('amazon');
      boons.level = level;
      const random = seeded(9);
      let good = 0;
      let all = 0;
      for (let i = 0; i < 2000; i++)
        for (const c of rollBoons(boons, undefined, 3, random)) {
          all++;
          if (c.rarity === 'rare' || c.rarity === 'unique') good++;
        }
      return good / all;
    };
    expect(drawn(1)).toBeLessThan(0.08);
    expect(drawn(25)).toBeGreaterThan(0.5);
  });

  test("a skill's boons stop at D2's 20: the last card gives what's left", () => {
    const boons = newBoons('paladin');
    const tp: Boon = { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon;
    boons.held['skill:teleport'] = SKILL_MOST - 2;
    expect(boonValue(boons, tp, 'unique')).toBe(2);
    boons.held['skill:teleport'] = SKILL_MOST;
    const random = seeded(4);
    for (let i = 0; i < 300; i++) expect(rollBoons(boons, undefined, 3, random).map((c) => boonKey(c.boon))).not.toContain('skill:teleport');
  });
});

describe('the run-only bar', () => {
  test('400 kills to the first run level, 16% more each (twice the first 200, the owner, 28 Nov: HOR-8726); about 15-19 in 25 minutes for a hero who lasts them', () => {
    expect([0, 1, 2, 9, 19].map(runLevelKills)).toEqual([400, 464, 538, 1521, 6711]);
    // The kills a minute of the Terror records (docs/balance/2026-11-17-terror-d2a-bosses.md), a 5-minute band each.
    const levelsIn = (perMinute: number[]) => {
      const boons = newBoons('sorceress');
      const firsts: number[] = [];
      let carry = 0;
      for (let s = 0; s < 25 * 60; s++) {
        carry += perMinute[Math.floor(s / 300)] / 60;
        const whole = Math.floor(carry);
        carry -= whole;
        if (boonKills(boons, whole)) firsts.push(s / 60);
      }
      return { levels: boons.level, firsts };
    };
    const strong = levelsIn([500, 750, 1100, 1600, 2200]);
    expect(strong.levels).toBeGreaterThanOrEqual(15);
    expect(strong.levels).toBeLessThanOrEqual(19);
    expect(strong.firsts[0]).toBeLessThan(1);
    const mid = levelsIn([350, 450, 550, 600, 650]);
    expect(mid.levels).toBeGreaterThanOrEqual(10);
    expect(mid.levels).toBeLessThanOrEqual(14);
    // A minute or so apart early, 2-3 minutes apart late.
    const gaps = mid.firsts.slice(1).map((t, i) => t - mid.firsts[i]);
    expect(gaps[0]).toBeLessThan(1.5);
    expect(gaps[gaps.length - 1]).toBeGreaterThan(2);
    expect(boonBar(newBoons('sorceress'))).toEqual({ level: 0, kills: 0, need: 400, share: 0 });
  });

  test('kills past a level carry on: one big batch owes every level it crossed', () => {
    const boons = newBoons('druid');
    expect(boonKills(boons, 400 + 464 + 10)).toBe(2);
    expect(boons).toMatchObject({ level: 2, kills: 10, owed: 2 });
  });
});

describe("Reroll, Skip and Banish: the run's own, two of each and one more a rank of Charsi's", () => {
  test("Charsi's Reroll, Skip and Banish ranks add one each a rank, as the level-up's", () => {
    expect(newBoons('sorceress')).toMatchObject({ rerolls: BOON_ALLOWANCE, skips: BOON_ALLOWANCE, banishes: BOON_ALLOWANCE });
    expect(newBoons('sorceress', { ranks: { rerolls: 3, skips: 1, banishes: 2 } } as never)).toMatchObject({ rerolls: 5, skips: 3, banishes: 4 });
  });

  /** A run's boon screen as a host: the hand showing, its presses. */
  function screen(cls: ClassName, ranks = {}) {
    const boons = newBoons(cls, { ranks } as never);
    const world = castWorld(cls);
    const shown: { views: ChoiceView[]; actions: LevelUpActions }[] = [];
    let wore = 0;
    let closed = 0;
    const host: BoonHost = {
      player: world.player,
      kit: {} as never,
      showCards: (views, _counts, actions) => void shown.push({ views, actions }),
      wear: () => void wore++,
      closed: () => void closed++,
    };
    return { boons, host, shown, world, counts: () => ({ wore, closed }) };
  }

  test('a reroll draws a new hand and spends one; past the last it does nothing', () => {
    const s = screen('barbarian', { rerolls: 1 });
    boonKills(s.boons, 400);
    expect(offerRunLevel(s.boons, s.host, seeded(1))).toBe(true);
    for (let i = 0; i < 5; i++) s.shown.at(-1)!.actions.reroll();
    expect(s.shown).toHaveLength(4);
    expect(s.boons.rerolls).toBe(0);
    expect(s.shown[1].views.map((v) => v.key)).not.toEqual(s.shown[0].views.map((v) => v.key));
  });

  test('a skip closes the hand with no boon; a banish takes the boon out of the run and draws again', () => {
    const s = screen('amazon');
    boonKills(s.boons, 400 + 464);
    offerRunLevel(s.boons, s.host, seeded(2));
    const banished = s.shown[0].views[1].key.slice('boon:'.length);
    s.shown[0].actions.banish(1);
    expect(s.boons.banished).toEqual([banished]);
    expect(s.boons.banishes).toBe(BOON_ALLOWANCE - 1);
    s.shown[1].actions.skip();
    expect(s.boons).toMatchObject({ skips: BOON_ALLOWANCE - 1, owed: 1, picks: [] });
    expect(s.counts()).toEqual({ wore: 0, closed: 1 });
    const random = seeded(7);
    for (let i = 0; i < 300; i++) expect(rollBoons(s.boons, undefined, 3, random).map((c) => boonKey(c.boon))).not.toContain(banished);
  });

  test('a pick holds the boon for the run and wears it; the same boon again adds to it', () => {
    const s = screen('necromancer');
    boonKills(s.boons, 400);
    offerRunLevel(s.boons, s.host, seeded(5));
    s.shown[0].actions.pick(0);
    expect(s.boons.owed).toBe(0);
    expect(s.boons.picks).toHaveLength(1);
    expect(s.counts()).toEqual({ wore: 1, closed: 1 });
    const fire: BoonCard = { boon: { kind: 'damage', element: 'fire' }, rarity: 'rare', value: 25 };
    pickBoon(s.boons, fire);
    pickBoon(s.boons, { ...fire, rarity: 'normal', value: 10 });
    expect(s.boons.held['damage:fire']).toBe(35);
    expect(offerRunLevel(s.boons, s.host)).toBe(false);
  });

  test('a saved run keeps its boons as they were', () => {
    const boons = newBoons('paladin', { ranks: { rerolls: 2 } } as never);
    boonKills(boons, 900);
    pickBoon(boons, { boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'magic', value: 2 });
    banishBoon(boons, { boon: { kind: 'fcr' }, rarity: 'normal', value: 9 });
    skipBoons(boons);
    expect(restoreBoons(JSON.parse(JSON.stringify(saveBoons(boons))))).toEqual(boons);
  });
});

describe("the boons worn: the run's own charm through the gear's paths", () => {
  test('damage, Faster Cast Rate and oskills as D2 item lines', () => {
    const boons = newBoons('sorceress');
    pickBoon(boons, { boon: { kind: 'damage', element: 'cold' }, rarity: 'unique', value: 40 });
    pickBoon(boons, { boon: { kind: 'damage', element: 'physical' }, rarity: 'magic', value: 15 });
    pickBoon(boons, { boon: { kind: 'fcr' }, rarity: 'normal', value: 9 });
    pickBoon(boons, { boon: { kind: 'skill', id: 'battleOrders', cls: 'barbarian' } as Boon, rarity: 'rare', value: 3 });
    pickBoon(boons, { boon: { kind: 'passive', id: 'criticalStrike', cls: 'amazon' } as Boon, rarity: 'magic', value: 2 });
    const charm = boonCharm(boons)!;
    expect(charm.type).toBe('charm');
    expect(boonCharm(boons)).toBe(charm);
    expect(charm.mods).toEqual([
      { stat: 'coldMastery', value: 40 },
      { stat: 'enhancedDamage', value: 15 },
      { stat: 'fcr', value: 9 },
      { stat: 'oskill:battleOrders', value: 3 },
      { stat: 'oskill:criticalStrike', value: 2 },
    ]);
    const world = castWorld('sorceress');
    const p = world.player;
    const cold = elementPool(p, 'cold');
    const fcr = p.fcr ?? 0;
    applyGear(p, gearTotals({}, [charm]), 1);
    expect(p.elementOwn?.cold).toBeCloseTo(0.4, 6);
    expect(elementPool(p, 'cold')).toBeGreaterThan(cold);
    expect(p.fcr).toBe(fcr + 9);
    expect(p.gearSkills).toMatchObject({ 'oskill:battleOrders': 3, 'oskill:criticalStrike': 2 });
    // A pick makes a new charm, so the run's refreshGear takes the old off and puts the new on.
    pickBoon(boons, { boon: { kind: 'fcr' }, rarity: 'normal', value: 11 });
    expect(boonCharm(boons)).not.toBe(charm);
  });

  test('no boon, no charm', () => {
    expect(boonCharm(newBoons('assassin'))).toBeNull();
  });
});

describe('the cards', () => {
  test("in D2's colours and words, another class's skill with its class", () => {
    const boons = newBoons('barbarian');
    const view = boonView({ boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'rare', value: 3 }, boons);
    expect(view).toMatchObject({ key: 'boon:skill:teleport', icon: 'teleport', title: 'Teleport', subtitle: 'Rare · Sorceress', text: '+3 to Teleport', rarity: 'rare', hint: 'Lasts this run' });
    boons.held['damage:fire'] = 15;
    expect(boonView({ boon: { kind: 'damage', element: 'fire' }, rarity: 'unique', value: 40 }, boons)).toMatchObject({ title: 'Fire Skill Damage', subtitle: 'Unique', text: '+40% to Fire Skill Damage', hint: 'Lasts this run · Held +15%', rarity: 'unique' });
    expect(boonView({ boon: { kind: 'damage', element: 'physical' }, rarity: 'normal', value: 10 }, boons).text).toBe('+10% Enhanced Damage');
    const p = castWorld('barbarian').player;
    const fcr = boonView({ boon: { kind: 'fcr' }, rarity: 'magic', value: 20 }, boons, p);
    expect(fcr.hint).toBe('Breakpoint 20% · Lasts this run');
    expect(fcr.text).toMatch(/^\+20% Faster Cast Rate: /);
  });

  test('a Faster Cast Rate card to a breakpoint from a pool with a fraction shows whole percents (HOR-9271)', () => {
    // Mana's Faster Cast Rate is a fraction, so the card's number to her breakpoint is one too: a player's card read
    // "+24.7499999999996602% Faster Cast Rate". The game's own lines round theirs (heroStats.ts, d2hud.ts manaLines).
    const boons = newBoons('barbarian');
    const p = castWorld('barbarian').player;
    p.fcr = 175 + 0.1 + 0.1 + 0.05;
    const card: BoonCard = { boon: { kind: 'fcr' }, rarity: 'normal', value: boonValue(boons, { kind: 'fcr' }, 'normal', p) };
    expect(card.value).not.toBe(Math.round(card.value));
    const view = boonView(card, boons, p);
    expect(view.text).toMatch(/^\+25% Faster Cast Rate: /);
    expect(view.hint).toBe('Breakpoint 200% · Lasts this run');
    pickBoon(boons, card);
    expect(boonView(card, boons, p).hint).toBe('Breakpoint 200% · Lasts this run · Held +25%');
    expect(heldBoons(boons).rows[0].line).toBe('+25% Faster Cast Rate');
    // Display only: the run holds the exact number.
    expect(boons.held['fcr']).toBe(card.value);
  });
});

describe('a skill or passive card says what it does in its hover box (HOR-8824)', () => {
  test("at the run's levels once picked, a skill's with her +all skills on top; none on a damage or Faster Cast Rate card", () => {
    const boons = newBoons('barbarian');
    const player = castWorld('barbarian').player;
    player.allSkills = 2;
    boons.held['skill:teleport'] = 1;
    const teleport = boonView({ boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'rare', value: 3 }, boons, player);
    expect(teleport.lent).toEqual({ id: 'teleport', level: 4, bonus: 2 });
    const lines = lentLines(teleport.lent!);
    expect(lines.slice(0, 2)).toEqual([
      { text: 'Teleport', color: 'blue' },
      { text: 'Level 4 (+2 from gear)', color: 'white' },
    ]);
    expect(lines[2].text.length).toBeGreaterThan(10);
    const passive = VETTED_PASSIVES[0];
    const card = boonView({ boon: { kind: 'passive', id: passive, cls: 'amazon' } as Boon, rarity: 'normal', value: 2 }, boons, player);
    expect(card.lent).toEqual({ id: passive, level: 2, bonus: 0 });
    expect(lentLines(card.lent!)[1]).toEqual({ text: 'Level 2', color: 'white' });
    expect(boonView({ boon: { kind: 'damage', element: 'fire' }, rarity: 'normal', value: 10 }, boons, player).lent).toBeUndefined();
    expect(boonView({ boon: { kind: 'fcr' }, rarity: 'normal', value: 10 }, boons, player).lent).toBeUndefined();
  });

  test("every class's every skill and passive card's box reads in Korean and both Chineses", () => {
    const unread: string[] = [];
    for (const [name, table, check] of [['ko', ko, untranslated], ['zh', zh, untranslatedChinese], ['zh-TW', zhTW, untranslatedChinese]] as const) {
      const translator = new Translator([table as Record<string, string>]);
      for (const cls of ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'] as ClassName[]) {
        const player = castWorld(cls).player;
        player.allSkills = 1;
        const boons = newBoons(cls);
        for (const boon of boonPool(cls)) {
          const view = boonView({ boon, rarity: 'magic', value: boonValue(boons, boon, 'magic', player) || 1 }, boons, player);
          for (const line of view.lent ? lentLines(view.lent) : []) if (check(translator, line.text) !== null) unread.push(`${name} ${cls} ${boonKey(boon)}: ${line.text}`);
        }
      }
    }
    expect(unread).toEqual([]);
  });
});

describe("the boons held, in the skill tree's place on the boon screen (HOR-8726)", () => {
  test('each boon once, in the order first picked, its best colour and its D2 line at the total', () => {
    const boons = newBoons('barbarian');
    expect(heldBoons(boons)).toEqual({ level: 0, rows: [] });
    const fire: BoonCard = { boon: { kind: 'damage', element: 'fire' }, rarity: 'normal', value: 10 };
    pickBoon(boons, { boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'magic', value: 2 });
    pickBoon(boons, fire);
    pickBoon(boons, { ...fire, rarity: 'unique', value: 40 });
    pickBoon(boons, { boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'normal', value: 1 });
    boons.level = 4;
    expect(heldBoons(boons)).toEqual({
      level: 4,
      rows: [
        { key: 'boon:skill:teleport', icon: 'teleport', title: 'Teleport', line: '+3 to Teleport', rarity: 'magic', lent: { id: 'teleport', level: 3, bonus: 0 } },
        { key: 'boon:damage:fire', icon: 'fireMastery', title: 'Fire Skill Damage', line: '+50% to Fire Skill Damage', rarity: 'unique' },
      ],
    });
  });

  test("the boon screen carries them, so it shows them and no tree of the hero's", () => {
    const boons = newBoons('amazon');
    boonKills(boons, 400);
    let held: LevelUpActions['held'];
    const host: BoonHost = { player: castWorld('amazon').player, kit: {} as never, showCards: (_v, _c, actions) => void (held = actions.held), wear: () => {}, closed: () => {} };
    offerRunLevel(boons, host, seeded(3));
    expect(held).toEqual({ level: 1, rows: [] });
  });
});

describe("a held skill or passive says what it does in the boons' panel too (HOR-8937)", () => {
  test("its box: the boon's name and line, then its level held and what it does, a skill's with her +all skills; a damage boon's as before", () => {
    const boons = newBoons('barbarian');
    const player = castWorld('barbarian').player;
    player.allSkills = 2;
    const passive = VETTED_PASSIVES[0];
    pickBoon(boons, { boon: { kind: 'skill', id: 'teleport', cls: 'sorceress' } as Boon, rarity: 'rare', value: 3 });
    pickBoon(boons, { boon: { kind: 'passive', id: passive, cls: 'amazon' } as Boon, rarity: 'normal', value: 2 });
    pickBoon(boons, { boon: { kind: 'damage', element: 'fire' }, rarity: 'normal', value: 10 });
    const [teleport, held, fire] = heldBoons(boons, player).rows;
    expect(teleport.lent).toEqual({ id: 'teleport', level: 3, bonus: 2 });
    expect(held.lent).toEqual({ id: passive, level: 2, bonus: 0 });
    expect(fire.lent).toBeUndefined();
    const lines = heldBoonLines(teleport);
    const about = lentLines(teleport.lent!);
    expect(lines).toEqual([
      { text: 'Teleport', color: 'yellow' },
      { text: '+3 to Teleport', color: 'blue' },
      ...about.slice(1),
      { text: 'Lasts this run', color: 'grey' },
    ]);
    expect(about[1]).toEqual({ text: 'Level 3 (+2 from gear)', color: 'white' });
    expect(about[2].text.length).toBeGreaterThan(10);
    expect(heldBoonLines(held)).toContainEqual(lentLines(held.lent!)[2]);
    expect(heldBoonLines(fire)).toEqual([
      { text: 'Fire Skill Damage', color: 'white' },
      { text: '+10% to Fire Skill Damage', color: 'blue' },
      { text: 'Lasts this run', color: 'grey' },
    ]);
  });
});

describe("every boon card reads in Korean, D2R's words (HOR-8155)", () => {
  test("each class's every boon at every colour: its name, colour and class, line and hint", () => {
    const translator = new Translator([ko as Record<string, string>]);
    const unread: string[] = [];
    for (const cls of ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'] as ClassName[]) {
      const player = castWorld(cls).player;
      const boons = newBoons(cls);
      for (const boon of boonPool(cls))
        for (const rarity of ['normal', 'magic', 'rare', 'unique'] as const) {
          boons.held[boonKey(boon)] = 1;
          const view = boonView({ boon, rarity, value: boonValue(boons, boon, rarity, player) || 1 }, boons, player);
          for (const line of [view.title, view.subtitle, view.brief ?? '', view.text, view.hint]) if (line && untranslated(translator, line) !== null) unread.push(`${cls} ${boonKey(boon)}: ${line}`);
        }
    }
    expect(unread).toEqual([]);
    expect(translator.translate('+3 to Teleport')).toMatch(/[가-힣]/);
  });
});
