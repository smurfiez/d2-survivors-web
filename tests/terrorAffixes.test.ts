// The Terror tiers' affixes (HOR-548, HOR-531's spec §2.2): D2's monster mods given to a whole tier run. The pool and
// the tier each opens at, how many a tier has and how they stack, who carries each, and the save's check of them. The
// offers' save round trip with affixes is in terror.test.ts.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { spawnEnemy } from '../src/game/enemies.ts';
import { bankHero, loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { monsterBarView } from '../src/game/monsterBar.ts';
import { healingPotion, POTION_LIFE } from '../src/game/belt.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { beltTakes, drink } from '../src/game/pickups.ts';
import { MINION_MODS, type RollsOn } from '../src/game/randomUniques.ts';
import { freshTierHero, offerAffixes, offersPay, openTerror, rollOffers, terrorOf, tierRun } from '../src/game/terror.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import {
  affixCount,
  affixLine,
  affixNames,
  AFFIXES,
  affixOf,
  allPossessed,
  beltShut,
  countAffixes,
  eliteMods,
  healShare,
  HORDE_FROM,
  hordeMods,
  LESS_HEALING,
  MORE_PACKS,
  namedAffixes,
  packShare,
  NO_PAY,
  payLine,
  rollAffixes,
  runPay,
  tierAura,
  tierPay,
  validAffixes,
} from '../src/game/terrorAffixes.ts';
import type { World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

/** A Hell world for spawnEnemy on tier `tier` with `affixes` (elites.test.ts's spawnWorld). */
function tierWorld(tier: number, affixes: string[]) {
  const world = castWorld('sorceress', []);
  return Object.assign(world, {
    difficulty: 'hell',
    pastBaal: 2,
    terror: tierRun(tier, affixes),
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

const slot = (id: string) => affixOf(id)!.slot;
/** A shooter and a melee monster, for Multiple Shots (randomUniques.ts rollsOn), as elites.test.ts has them. */
const SHOOTER: RollsOn = { ranged: [{}], speed: 60, family: 'corruptrogue' };
const MELEE: RollsOn = { ranged: [], speed: 50, family: 'brute' };

describe('the pool, with the tier each opens at', () => {
  test("the spec's table: monumod.txt's mods, Possessed and More Elite Packs, four auras, the two hero penalties", () => {
    const at = Object.fromEntries(AFFIXES.map((a) => [a.id, a.from]));
    expect(at).toEqual({
      strong: 1,
      fast: 1,
      curse: 1,
      fire: 1,
      cold: 1,
      lightning: 1,
      manahit: 1,
      spectralhit: 2,
      stoneskin: 2,
      multishot: 2,
      possessed: 3,
      packs: 3,
      might: 4,
      fanaticism: 4,
      conviction: 4,
      holyFreeze: 4,
      healing: 5,
      nobelt: 7,
    });
  });

  test('every affix has a name the lists show, in D2 words where D2 has them', () => {
    expect(affixNames(['fire', 'strong', 'might'])).toEqual(['Extra Strong', 'Fire Enchanted', 'Might Aura']);
    expect(affixLine(['manahit', 'stoneskin'])).toBe('Mana Burn · Stone Skin');
    expect(affixLine([])).toBe('');
    for (const a of AFFIXES) expect(a.name.length).toBeGreaterThan(0);
  });

  test("nothing rolls before its tier: tier 1's pool is the seven tier-1 mods", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 400; seed++) {
      seedRandom(seed);
      for (const id of rollAffixes(1)) seen.add(id);
    }
    expect([...seen].sort()).toEqual(['cold', 'curse', 'fast', 'fire', 'lightning', 'manahit', 'strong']);
    // By tier 7 every affix has rolled.
    const all = new Set<string>();
    for (let seed = 0; seed < 600; seed++) {
      seedRandom(seed);
      for (const id of rollAffixes(7)) all.add(id);
    }
    expect(all.size).toBe(AFFIXES.length);
  });
});

describe('how many, and how they stack', () => {
  test('1 at tiers 1-2, 2 at 3-4, 3 at 5-7, 4 at 8-11, 5 from 12', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 30, 999].map(affixCount)).toEqual([1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 5]);
  });

  test('a roll has its count, none twice, at most one aura and one Enchanted, the penalties as one', () => {
    for (let tier = 1; tier <= 20; tier++) {
      for (let seed = 0; seed < 60; seed++) {
        seedRandom(seed * 31 + tier);
        const rolled = rollAffixes(tier);
        expect(countAffixes(rolled), `tier ${tier} seed ${seed}`).toBe(affixCount(tier));
        expect(new Set(rolled).size).toBe(rolled.length);
        expect(rolled.filter((id) => slot(id) === 'aura').length).toBeLessThanOrEqual(1);
        expect(rolled.filter((id) => slot(id) === 'enchanted').length).toBeLessThanOrEqual(1);
        expect(rolled.every((id) => affixOf(id)!.from <= tier)).toBe(true);
        expect(validAffixes(rolled, tier)).toBe(true);
      }
    }
  });

  test('the two hero penalties count as one affix: from tier 7 a roll can hold both', () => {
    expect(countAffixes(['strong', 'healing', 'nobelt'])).toBe(2);
    expect(countAffixes(['healing'])).toBe(1);
    let both = false;
    for (let seed = 0; seed < 400 && !both; seed++) {
      seedRandom(seed);
      const rolled = rollAffixes(8);
      both = rolled.includes('healing') && rolled.includes('nobelt');
      if (both) expect(rolled).toHaveLength(5);
    }
    expect(both).toBe(true);
  });

  test("an Enchanted and an aura are each one kind of roll, as likely as Extra Strong (D2R's one enchant a game)", () => {
    const runs = 4000;
    let strong = 0;
    let enchanted = 0;
    let aura = 0;
    for (let seed = 0; seed < runs; seed++) {
      seedRandom(seed);
      const [one] = rollAffixes(1);
      if (one === 'strong') strong++;
      if (slot(one) === 'enchanted') enchanted++;
      if (rollAffixes(4).some((id) => slot(id) === 'aura')) aura++;
    }
    // Tier 1: 5 kinds of roll, each about a fifth.
    expect(strong / runs).toBeCloseTo(0.2, 1);
    expect(enchanted / runs).toBeCloseTo(0.2, 1);
    // Tier 4: two of 11 kinds, so an aura in 2 of 11 rolls.
    expect(aura / runs).toBeCloseTo(2 / 11, 1);
  });

  test('seeded: the same seed rolls the same affixes, as the harness needs', () => {
    seedRandom(7);
    const first = rollOffers(5);
    seedRandom(7);
    expect(rollOffers(5)).toEqual(first);
    // And a seed of its own, past Math.random.
    let state = 1;
    const fixed = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
    const a = rollAffixes(9, fixed);
    state = 1;
    expect(rollAffixes(9, fixed)).toEqual(a);
  });

  test("?affixes= names them for a test run: known ones, none twice, one aura and one Enchanted, the pool's order", () => {
    expect(namedAffixes(['fire', 'strong', 'fire', 'wobbly', 'cold', 'might', 'conviction', 'nobelt'])).toEqual(['strong', 'fire', 'might', 'nobelt']);
    expect(namedAffixes([])).toEqual([]);
  });

  test("the save's check: what the tier could have rolled, nothing else", () => {
    expect(validAffixes(['strong'], 1)).toBe(true);
    expect(validAffixes(['strong', 'fire'], 3)).toBe(true);
    expect(validAffixes([], 1)).toBe(false);
    expect(validAffixes(['strong'], 3)).toBe(false);
    expect(validAffixes(['might'], 1)).toBe(false);
    expect(validAffixes(['fire', 'cold'], 3)).toBe(false);
    expect(validAffixes(['might', 'conviction'], 4)).toBe(false);
    expect(validAffixes(['strong', 'strong'], 3)).toBe(false);
    expect(validAffixes(['strong', 'healing', 'nobelt'], 7)).toBe(false);
    expect(validAffixes(['strong', 'fast', 'healing', 'nobelt'], 7)).toBe(true);
    expect(validAffixes('strong', 1)).toBe(false);
    expect(validAffixes([1], 1)).toBe(false);
  });
});

describe('who carries them', () => {
  test("an elite takes the tier's monster mods it hasn't: none twice, Multiple Shots on a shooter only", () => {
    const affixes = ['strong', 'fire', 'multishot'];
    expect(eliteMods(affixes, ['fire', 'teleport'], true, MELEE)).toEqual(['fire', 'teleport', 'strong']);
    expect(eliteMods(affixes, ['champion'], false, SHOOTER)).toEqual(['champion', 'strong', 'fire', 'multishot']);
    // Possessed, More Elite Packs and the hero penalties are no monster's mods.
    expect(eliteMods(['possessed', 'packs', 'healing'], ['ghostly'], false, MELEE)).toEqual(['ghostly']);
  });

  test("an aura: every unique bears it as Aura Enchanted, in place of its own; a champion doesn't", () => {
    expect(tierAura(['strong', 'conviction'])).toBe('conviction');
    expect(tierAura(['strong'])).toBeNull();
    expect(eliteMods(['conviction'], ['strong'], true, MELEE)).toEqual(['strong', 'aura']);
    expect(eliteMods(['conviction'], ['aura'], true, MELEE)).toEqual(['aura']);
    expect(eliteMods(['conviction'], ['champion'], false, MELEE)).toEqual(['champion']);
    const world = tierWorld(4, ['conviction', 'strong']);
    for (const name of ['Gloom Fang the Hungry', 'Lord De Seis']) {
      const unique = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name, mods: eliteMods(world.terror!.affixes, ['aura'], true, MELEE) });
      expect(unique.aura?.id, name).toBe('conviction');
      // At the tier's monster level (85 + 4) and a unique's +3: Conviction 92 / 8 = 11.
      expect(unique.aura?.level).toBe(11);
    }
  });

  test('from tier 6 the horde takes the mods a minion carries (MINION_MODS), never Cursed or Stone Skin', () => {
    const affixes = ['strong', 'curse', 'cold', 'stoneskin', 'might'];
    expect(hordeMods(affixes, HORDE_FROM - 1, MELEE)).toEqual([]);
    expect(hordeMods(affixes, HORDE_FROM, MELEE)).toEqual(['strong', 'cold']);
    for (const id of hordeMods(AFFIXES.map((a) => a.id), 20, SHOOTER)) expect(MINION_MODS).toContain(id);
  });

  test('Possessed Champions, More Elite Packs ×1.5, Healing -40%, No Potions in the Belt', () => {
    expect(allPossessed(['possessed'])).toBe(true);
    expect(allPossessed(['strong'])).toBe(false);
    expect(packShare(['packs'])).toBe(MORE_PACKS);
    expect(MORE_PACKS).toBe(1.5);
    expect(packShare([])).toBe(1);
    expect(healShare(['healing'])).toBe(LESS_HEALING);
    expect(LESS_HEALING).toBeCloseTo(0.6, 10);
    expect(beltShut(['nobelt'])).toBe(true);
  });
});

describe('each mod on a tier elite, as HOR-455 built it', () => {
  const champion = (affixes: string[], own = ['champion'], type = MELEE) => {
    const world = tierWorld(2, affixes);
    return { world, e: spawnEnemy(world, 'zombie', 0, 0, { rank: 'champion', mods: eliteMods(affixes, own, false, type) }) };
  };
  const plain = champion([]).e;

  test('Extra Strong: +100% damage; Extra Fast: faster', () => {
    expect(champion(['strong']).e.might / plain.might).toBeCloseTo(2, 6);
    expect(champion(['fast']).e.speed / plain.speed).toBeCloseTo(1.4, 6);
    expect(champion(['fast']).e.haste / plain.haste).toBeCloseTo(1.5, 6);
  });

  test('Cursed, the Enchanteds, Spectral Hit, Stone Skin, Mana Burn, Multiple Shots: on the elite, its resistances raised', () => {
    expect(champion(['curse']).e.mods).toContain('curse');
    expect(champion(['fire']).e.resists?.fire).toBeGreaterThanOrEqual(75);
    expect(champion(['cold']).e.resists?.cold).toBeGreaterThanOrEqual(75);
    expect(champion(['lightning']).e.resists?.lightning).toBeGreaterThanOrEqual(75);
    expect(champion(['spectralhit']).e.resists?.fire).toBeGreaterThanOrEqual(20);
    expect(champion(['stoneskin']).e.resists?.physical).toBeGreaterThanOrEqual(50);
    expect(champion(['manahit']).e.manaBurn).toBeGreaterThan(0);
    expect(champion(['multishot'], ['champion'], SHOOTER).e.mods).toContain('multishot');
    expect(champion(['multishot']).e.mods).not.toContain('multishot');
  });

  test("the monster bar names the tier's mods with its own", () => {
    const { world, e } = champion(['strong', 'fire']);
    expect(monsterBarView(world, e)).toMatchObject({ traits: 'Undead Champion Extra Strong Fire Enchanted', traitsColor: 'blue' });
  });

  test('Healing -40%: a potion and a rejuvenation heal 60% of theirs', () => {
    const world = tierWorld(5, ['healing', 'strong', 'fire']);
    world.player.maxLife = 10000;
    world.player.life = 1;
    drink(world, 'potion');
    expect(world.player.life).toBeCloseTo(1 + healingPotion(world.difficulty, world.act).life * POTION_LIFE[world.player.cls] * LIFE_SCALE * LESS_HEALING, 6);
    world.player.life = 1;
    drink(world, 'rejuvenation');
    expect(world.player.life).toBeCloseTo(1 + world.player.maxLife * LESS_HEALING, 6);
  });

  test('No Potions in the Belt: a potion walked onto at full life is drunk, not stowed', () => {
    const shut = tierWorld(7, ['nobelt', 'strong', 'fire', 'fast']);
    const open = tierWorld(7, ['strong', 'fire', 'fast']);
    for (const world of [shut, open]) {
      world.belt = { rows: 4, columns: [[], [], [], []] };
      world.player.life = world.player.maxLife;
    }
    expect(beltTakes(shut)).toBe(false);
    expect(beltTakes(open)).toBe(true);
  });
});

describe('in the save', () => {
  test("an offer's affixes go with it through the save and its codes", async () => {
    seedRandom(3);
    const save = loadSave('sorceress');
    save.unlocked = { sorceress: 'hell' };
    bankHero(save, freshTierHero('sorceress'));
    openTerror(save, 'sorceress');
    const offers = terrorOf(save, 'sorceress')!.offers;
    for (const offer of offers) expect(validAffixes(offer.affixes, 1)).toBe(true);
    writeSave(save, true);
    expect(terrorOf(loadSave('sorceress'), 'sorceress')!.offers).toEqual(offers);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && terrorOf(read.save, 'sorceress')!.offers).toEqual(offers);
    expect(offerAffixes(offers[0])).toBe(affixLine(offers[0].affixes));
  });

  test("a stored save from part 1, its offers without affixes, keeps its offers' acts with new ones", () => {
    seedRandom(4);
    const save = loadSave('sorceress');
    save.unlocked = { sorceress: 'hell' };
    bankHero(save, freshTierHero('sorceress'));
    openTerror(save, 'sorceress');
    const acts = terrorOf(save, 'sorceress')!.offers.map((o) => o.act);
    for (const offer of terrorOf(save, 'sorceress')!.offers) offer.affixes = [];
    writeSave(save, true);
    const after = terrorOf(loadSave('sorceress'), 'sorceress')!;
    expect(after.offers.map((o) => o.act)).toEqual(acts);
    for (const offer of after.offers) expect(validAffixes(offer.affixes, 1)).toBe(true);
  });
});

describe('what they pay (HOR-549, HOR-5245)', () => {
  test("D2's NoDrop at /players 3, 5 and 7 for 1, 2 and 3 affixes: gold drops ×1.6, ×2.0 and ×2.3, 7's past 3", () => {
    expect(tierPay(1, []).drops).toBe(1);
    expect(tierPay(1, ['strong']).drops).toBeCloseTo(1.63, 2);
    expect(tierPay(3, ['strong', 'fire']).drops).toBeCloseTo(2.03, 2);
    expect(tierPay(5, ['strong', 'fire', 'curse']).drops).toBeCloseTo(2.27, 2);
    expect(tierPay(12, ['strong', 'fire', 'curse', 'fast', 'packs']).drops).toBe(tierPay(5, ['strong', 'fire', 'curse']).drops);
  });

  test('the rest goes by the tier: +3% Magic Find and gold a tier to 40, +1% after with no cap; +1% experience, +2% items', () => {
    expect(tierPay(12, [])).toMatchObject({ magicFind: 36, gold: 0.36 });
    expect(tierPay(40, [])).toMatchObject({ magicFind: 120, gold: 1.2 });
    expect(tierPay(72, [])).toMatchObject({ magicFind: 152, gold: 1.52 });
    expect(tierPay(100, [])).toMatchObject({ magicFind: 180, gold: 1.8, experience: 2, items: 3 });
    // Past tier 40 Magic Find climbs +1% a tier (HOR-5627), and gold +1% (HOR-5676).
    expect(tierPay(300, [])).toMatchObject({ magicFind: 380, gold: 3.8 });
    expect(tierPay(12, []).experience).toBeCloseTo(1.12, 10);
    expect(tierPay(12, []).items).toBeCloseTo(1.24, 10);
    // The affixes move the gold drops alone.
    const { drops: _a, ...one } = tierPay(12, ['strong']);
    const { drops: _b, ...five } = tierPay(12, ['strong', 'fire', 'curse', 'fast', 'packs']);
    expect(one).toEqual(five);
    expect(tierPay(12, ['strong', 'fast', 'healing', 'nobelt'])).toEqual(tierPay(12, ['strong', 'fast', 'healing']));
    expect(NO_PAY).toEqual({ drops: 1, magicFind: 0, experience: 1, gold: 0, items: 1 });
    expect(runPay({})).toBe(NO_PAY);
    expect(runPay({ terror: tierRun(3, ['strong', 'fire']) }).magicFind).toBe(9);
  });

  test('every tier pays more than the one before it', () => {
    for (let tier = 1; tier < 300; tier++) {
      const [now, next] = [tierPay(tier, []), tierPay(tier + 1, [])];
      for (const key of ['magicFind', 'gold', 'experience', 'items'] as const) expect(next[key]).toBeGreaterThan(now[key]);
    }
  });

  test('the TERROR panel says what the offers pay, one line for the three, in English and Korean (HOR-550)', () => {
    // No items share: the Pit's monsters drop none and its boss's items go by the tier's picks (HOR-8682).
    expect(payLine(1)).toBe('Pays +3% MF · +1% XP · +3% gold · +2% items');
    expect(payLine(12)).toBe('Pays +36% MF · +12% XP · +36% gold · +24% items');
    expect(payLine(72)).toBe('Pays +152% MF · +72% XP · +152% gold · +144% items');
    seedRandom(550);
    for (const tier of [1, 3, 5, 8, 12]) expect(offersPay(rollOffers(tier))).toBe(payLine(tier));
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate(payLine(12))).toBe('보상: 마법 발견 +36% · 경험치 +12% · 골드 +36% · 아이템 +24%');
  });
});
