// The Hirelings part's tables (HOR-179, tools/extract-hirelings.ts): hireling.txt's rows in 1.14's shape from either
// install, the panel's slots, the names' keys and the component picks a look draws in.
import { describe, expect, it } from 'vitest';
import { asExpansionRows, hirelingSlots, lookComponents, nameKeys, parseHirelingRows, PANEL_ORIGIN, petIdx } from '../tools/extract-hirelings.ts';

/** A 1.14 row of the Fire Rogue at 3 (hireling.txt), with only the columns these tests read. */
const ROGUE_114 = {
  Hireling: 'Rogue Scout', SubType: 'Fire - Normal', Version: '100', Id: '0', Class: '271', Act: '1', Difficulty: '1', Level: '3',
  NameFirst: 'merc01', NameLast: 'merc41', Gold: '100', 'Exp/Lvl': '100', HP: '45', 'HP/Lvl': '9', Defense: '15', 'Def/Lvl': '8',
  Str: '35', 'Str/Lvl': '10', Dex: '45', 'Dex/Lvl': '16', AR: '10', 'AR/Lvl': '12', 'Dmg-Min': '1', 'Dmg-Max': '3', 'Dmg/Lvl': '2',
  Resist: '0', 'Resist/Lvl': '8', WType1: 'bow', WType2: '', DefaultChance: '75',
  Skill1: 'Inner Sight', Mode1: '4', Chance1: '10', ChancePerLvl1: '0', Level1: '1', LvlPerLvl1: '10',
  Skill2: 'Fire Arrow', Mode2: '4', Chance2: '25', ChancePerLvl2: '5', Level2: '1', LvlPerLvl2: '10',
  Skill3: '', Head: '2', Torso: '1', Weapon: '2', Shield: '0',
};

/** The same row as D2R's (patch 2.4) hireling.txt has it: four resistances, a third skill, no picks or weapon types. */
function d2rRow(row: Record<string, string>) {
  const { SubType, Resist, 'Resist/Lvl': perLevel, WType1, WType2, Head, Torso, Weapon, Shield, ...rest } = row;
  void [WType1, WType2, Head, Torso, Weapon, Shield];
  const resists = Object.fromEntries(['Fire', 'Cold', 'Lightning', 'Poison'].flatMap((e) => [[`Resist${e}`, Resist], [`Resist${e}/Lvl`, perLevel]]));
  return { ...rest, '*SubType': SubType, ...resists, Skill3: 'Exploding Arrow', Mode3: '4', Chance3: '0', ChancePerLvl3: '4', Level3: '1', LvlPerLvl3: '5' };
}

describe('hireling.txt', () => {
  it('keeps the expansion rows, in the file order', () => {
    const classic = { ...ROGUE_114, Version: '0', Level: '1' };
    expect(asExpansionRows([classic, ROGUE_114]).map((r) => r.Version)).toEqual(['100']);
  });

  it('parses a row with its units as the file has them, the empty skills left out', () => {
    const [row] = parseHirelingRows([ROGUE_114], (hcIdx) => (hcIdx === '271' ? 'roguehire' : ''));
    expect(row).toMatchObject({ hireling: 'Rogue Scout', id: 0, look: 'roguehire', difficulty: 1, level: 3, gold: 100, hp: 45, hpPerLevel: 9 });
    // Str/Dex/Dmg in 8ths a level, Resist in quarters, LvlPerLvl in 32nds: unconverted.
    expect(row).toMatchObject({ strEighthsPerLevel: 10, dexEighthsPerLevel: 16, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8 });
    expect(row.weaponTypes).toEqual(['bow']);
    expect(row.skills).toEqual([
      { skill: 'Inner Sight', id: 'innerSight', mode: 4, chance: 10, chancePerLevel: 0, level: 1, levelThirtySecondsPerLevel: 10 },
      { skill: 'Fire Arrow', id: 'fireArrow', mode: 4, chance: 25, chancePerLevel: 5, level: 1, levelThirtySecondsPerLevel: 10 },
    ]);
    expect([row.head, row.torso, row.weapon, row.shield]).toEqual([2, 1, 2, 0]);
  });

  it("reads D2R's in 1.14's shape: the picks, weapon types and one Resist back, 2.4's third skill and own sub-types gone", () => {
    const own = { ...d2rRow(ROGUE_114), Id: '36', Hireling: 'Barbarian' };
    const rows = asExpansionRows([d2rRow(ROGUE_114), own]);
    expect(rows).toHaveLength(1);
    const [fromD2r] = parseHirelingRows(rows, () => 'roguehire');
    const [from114] = parseHirelingRows([ROGUE_114], () => 'roguehire');
    expect(fromD2r).toEqual(from114);
  });

  it("puts 1.14's numbers back in D2R's Normal rows, and its sub-type names", () => {
    // 2.4 raised the Fire Rogue's price at 36, and calls the defensive Desert Mercenary by his aura.
    const rogue = d2rRow({ ...ROGUE_114, Level: '36', Gold: '6000', 'Exp/Lvl': '110' });
    const desert = d2rRow({ ...ROGUE_114, Hireling: 'Desert Mercenary', SubType: 'Defiance-Normal', Id: '7', Level: '9' });
    const [r, d] = parseHirelingRows(asExpansionRows([rogue, desert]), () => '');
    expect([r.gold, r.expPerLevel, r.skills.length]).toEqual([100, 100, 2]);
    expect(d.subType).toBe('Def-Normal');
    expect(d.weaponTypes).toEqual(['pole', 'spea']);
  });

  it("puts 1.14's numbers back in D2R's Nightmare and Hell rows too, 2.4's third skill gone (HOR-7941)", () => {
    // Left 2.4's, they changed hirelings.json and the data hash (src/game/dataHash.ts) with it: no simulation online
    // for a D2R player's own files. The Fire Rogue at Nightmare's 36: 1.14 has 308 life where 2.4 has 342.
    const nightmare = d2rRow({ ...ROGUE_114, Id: '2', Difficulty: '2', Level: '36', HP: '342' });
    const [row] = parseHirelingRows(asExpansionRows([nightmare]), () => '');
    expect(row.hp).toBe(308);
    expect(row.skills.map((s) => s.skill)).toEqual(['Inner Sight', 'Fire Arrow']);
  });
});

describe('pettype.txt', () => {
  it("reads idx as 1.14 has it, or a D2R row's place in the table, which has no idx column (HOR-7941)", () => {
    expect(petIdx({ 'pet type': 'hireable', idx: '7' }, 7)).toBe('7');
    expect(petIdx({ 'pet type': 'hireable' }, 7)).toBe('7');
    expect(petIdx({ 'pet type': 'golem' }, 3)).toBe('3');
  });
});

describe('the hireling panel', () => {
  // inventory.txt's Hireling2 at 800×600, and its Hireling row, which has the same slots relative to the panel.
  const at800 = {
    class: 'Hireling2', headLeft: '215', headTop: '68', headWidth: '54', headHeight: '51', torsoLeft: '213', torsoTop: '137', torsoWidth: '56',
    torsoHeight: '82', rArmLeft: '100', rArmTop: '107', rArmWidth: '55', rArmHeight: '112', lArmLeft: '331', lArmTop: '107', lArmWidth: '55',
    lArmHeight: '112',
  };

  it("places the slots relative to the panel's corner", () => {
    expect(PANEL_ORIGIN).toEqual({ x: 80, y: 60 });
    expect(hirelingSlots(at800)).toEqual({
      head: { x: 135, y: 8, width: 54, height: 51 },
      torso: { x: 133, y: 77, width: 56, height: 82 },
      rightArm: { x: 20, y: 47, width: 55, height: 112 },
      leftArm: { x: 251, y: 47, width: 55, height: 112 },
    });
  });

  it('keeps every slot inside the 320×432 panel', () => {
    for (const { x, y, width, height } of Object.values(hirelingSlots(at800))) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(320);
      expect(y + height).toBeLessThanOrEqual(432);
    }
  });
});

describe('the names', () => {
  it('runs NameFirst to NameLast, keeping the keys zero-padded as they are', () => {
    expect(nameKeys('merc01', 'merc41')).toHaveLength(41);
    expect(nameKeys('merc01', 'merc41').slice(0, 3)).toEqual(['merc01', 'merc02', 'merc03']);
    expect(nameKeys('merca201', 'merca221').at(-1)).toBe('merca221');
    expect(nameKeys('MercX101', 'MercX167')).toHaveLength(67);
    // 41 + 21 + 20 + 67: the design's 149.
    expect(nameKeys('merc01', 'merc41').length + nameKeys('merca201', 'merca221').length + nameKeys('merca222', 'merca241').length + 67).toBe(149);
  });

  it('gives a key it can\'t count through as it is', () => {
    expect(nameKeys('hireling', 'other')).toEqual(['hireling']);
  });
});

describe('the look', () => {
  // monstats2's roguehire, act3hire and act5hire1, with the columns lookComponents reads.
  const rogue = { HD: '1', HDv: '"lit,med"', TR: '1', TRv: 'lit', LG: '1', LGv: 'lit', LH: '1', LHv: '"sbw,lbw"', RH: '0', RHv: '' };
  const ironWolf = { HD: '1', HDv: 'lit', TR: '1', TRv: 'lit', RH: '1', RHv: 'lsd', SH: '1', SHv: 'buc' };
  const barbarian = { HD: '1', HDv: '"fhm,ghm"', TR: '1', TRv: '"lit,med,hvy"', RH: '1', RHv: '"axe,lsd"', LH: '1', LHv: '"axe,lsd"' };

  it("counts hireling.txt's picks from 1 in monstats2's lists: the Rogue's Weapon 2 is her long bow", () => {
    expect(lookComponents(rogue, { HD: 2, TR: 1, weapon: 2, SH: 0 })).toEqual({ HD: 'med', TR: 'lit', LG: 'lit', LH: 'lbw' });
  });

  it('takes the last listed past the end, and the first for 0', () => {
    expect(lookComponents(ironWolf, { HD: 2, TR: 2, weapon: 2, SH: 1 })).toEqual({ HD: 'lit', TR: 'lit', RH: 'lsd', SH: 'buc' });
    expect(lookComponents(barbarian, { HD: 0, TR: 0, weapon: 0, SH: 0 })).toEqual({ HD: 'fhm', TR: 'lit', RH: 'axe', LH: 'axe' });
  });

  it('gives the Barbarian his swords', () => {
    expect(lookComponents(barbarian, {}, { RH: 'lsd', LH: 'lsd', SH: 'buc' })).toEqual({ HD: 'fhm', TR: 'lit', RH: 'lsd', LH: 'lsd' });
  });
});
