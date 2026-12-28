// HOR-9426: the Act I Rogue wears a quiver (Arrows) in her left hand, as the hero does (HOR-715). The owner, 14 Dec:
// "quiver d2s is like an offhand. act1 merc should be able to use it." Arrows only, beside her bow, which they never
// take off; Bolts never (she wields no crossbow). The other types' left hands are as they were. Her quiver's stats
// count on her as the hero's quiver counts on the hero, and the one rule (mercGear.ts mercDoll) is what the game, the
// online server (serverRules.ts, through mercDollOn.ts hirelingDoll) and the leaderboard read, so they agree.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { HirelingRow, HirelingTypeInfo } from '../src/game/hirelingArt.ts';
import { ARROWS, BOLTS, rollBase, type Item } from '../src/game/items.ts';
import { mercBlow, mercPlayer, mercStats } from '../src/game/merc.ts';
import { hasLeftHand, mercDisplaced, mercDoll, mercFits, mercSlotFor, mercWearer } from '../src/game/mercGear.ts';
import { mercGameFlags, type MercInput } from '../src/game/leaderboard.ts';
import type { MercView } from '../src/game/mercView.ts';
import { runWriteFault, serverRules } from '../src/game/online/serverRules.ts';
import type { Save } from '../src/game/meta.ts';
import type { MercType } from '../src/game/hire.ts';
import { mercFits as recordMercFits } from '../src/leaderboard/integrity.ts';
import { MERC_LEFT_HAND } from '../src/leaderboard/rules.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';

const item = (base: string, type: Item['type'], mods: Item['mods'] = []): Item => ({ id: `${base}-${mods.length}`, base, type, rarity: mods.length ? 'magic' : 'normal', name: base, level: 1, mods });
const arrows = (mods: Item['mods'] = []) => item(ARROWS, 'quiver', mods);
const bolts = () => item(BOLTS, 'quiver');
const bow = () => item('Long Bow', 'weapon');
const OTHERS: MercType[] = ['desert', 'ironWolf', 'barbarian', 'frostGrump'];

describe('her left hand takes Arrows (HOR-9426)', () => {
  test('Arrows fit her left hand, nothing else there; no other type takes a quiver anywhere', () => {
    expect(hasLeftHand('rogue')).toBe(true);
    expect(mercFits('rogue', arrows(), 'shield')).toBe(true);
    expect(mercFits('rogue', bolts(), 'shield')).toBe(false);
    expect(mercFits('rogue', item('Buckler', 'shield'), 'shield')).toBe(false);
    expect(mercFits('rogue', bow(), 'shield')).toBe(false);
    expect(mercFits('rogue', arrows(), 'weapon')).toBe(false);
    for (const type of OTHERS) for (const slot of ['weapon', 'shield', 'head', 'body'] as const) expect(mercFits(type, arrows(), slot)).toBe(false);
    // The other types' left hands as they were.
    expect(OTHERS.filter(hasLeftHand)).toEqual(['ironWolf', 'barbarian', 'frostGrump']);
    expect(mercFits('ironWolf', item('Buckler', 'shield'), 'shield')).toBe(true);
  });

  test('her doll shows the left hand; a right-click puts Arrows there; they and her bow never take each other off', () => {
    const base = { level: 30, strength: 50, dexterity: 50 };
    expect(mercDoll('rogue', 'rogue', {}, base).slots.map((s) => s.slot)).toContain('shield');
    expect(mercDoll('desert', 'desert', {}, base).slots.map((s) => s.slot)).not.toContain('shield');
    expect(mercSlotFor('rogue', arrows(), {})).toBe('shield');
    expect(mercSlotFor('rogue', arrows(), { weapon: bow() })).toBe('shield');
    expect(mercDisplaced(arrows(), { weapon: bow() }, 'shield')).toEqual([]);
    expect(mercDisplaced(bow(), { shield: arrows() }, 'weapon')).toEqual([]);
    // Another type's two-handed weapon still clears his left hand, and a shield still a two-handed weapon.
    expect(mercDisplaced(item('Two-Handed Sword', 'weapon'), { shield: item('Long Sword', 'weapon') }, 'weapon')).toEqual(['shield']);
    expect(mercDisplaced(item('Long Sword', 'weapon'), { weapon: item('Two-Handed Sword', 'weapon') }, 'shield')).toEqual(['weapon']);
  });

  test("her quiver's stats count on her: its Enhanced Damage on her blow, its resistance and Dexterity on her", () => {
    const quiver = arrows([
      { stat: 'enhancedDamage', value: 40 },
      { stat: 'fireResist', value: 20 },
      { stat: 'dexterity', value: 10 },
    ]);
    const bare = mercPlayer('rogue', 30, undefined, { weapon: bow() });
    const armed = mercPlayer('rogue', 30, undefined, { weapon: bow(), shield: quiver });
    const s = mercStats('rogue', 30);
    expect(mercBlow(armed, 'rogue', s)[1]).toBeGreaterThan(mercBlow(bare, 'rogue', s)[1]);
    expect((armed.resist?.fire ?? 0) - (bare.resist?.fire ?? 0)).toBe(20);
    const base = { level: 30, strength: s.strength, dexterity: s.dexterity };
    expect(mercWearer({ weapon: bow(), shield: quiver }, base).dexterity - mercWearer({ weapon: bow() }, base).dexterity).toBe(10);
  });
});

/** A type's Normal row as hirelings.json has it, with only what these tests read (as mercPanel.test.ts's). */
function info(name: string, weaponTypes: string[]): HirelingTypeInfo {
  const row: HirelingRow = {
    hireling: name, subType: 'Normal', id: 0, look: 'roguehire', act: 1, difficulty: 1, level: 3, gold: 100, expPerLevel: 100,
    hp: 45, hpPerLevel: 9, defense: 15, defensePerLevel: 8, str: 35, strEighthsPerLevel: 10, dex: 45, dexEighthsPerLevel: 16, ar: 10, arPerLevel: 12,
    dmgMin: 1, dmgMax: 3, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8, weaponTypes, defaultChance: 75, skills: [],
    head: 2, torso: 1, weapon: 2, shield: 0, nameFirst: 'merc01', nameLast: 'merc41',
  };
  return { name, hireling: name, act: 1, looks: ['roguehire'], portrait: '', sounds: {}, hitDelay: 0, deathDelay: 0, names: ['Paige'], rows: [row] };
}

describe('online: the server takes on her quiver as the game does (HOR-9426)', () => {
  const CLS = 'amazon';
  beforeAll(() => serverRules.useTables(null, { types: { rogue: info('Rogue Scout', ['bow']), desert: info('Desert Mercenary', ['pole', 'spea']) } }));
  afterAll(() => serverRules.useTables(null, null));

  const saveWith = (type: MercType, quiver: Item): Save => {
    const save = serverRules.freshSave(false, 0) as unknown as Save;
    save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [{ ...quiver, at: { x: 0, y: 0 } }] };
    const weapon = type === 'rogue' ? bow() : item('Spear', 'weapon');
    save.mercs = { [CLS]: { active: type, hired: { [type]: { name: 0, picks: [], worn: { weapon } } } } } as unknown as Save['mercs'];
    return save;
  };
  const equip = (save: Save, owner: string, id: string) =>
    serverRules.apply(save as never, { kind: 'equip', cls: CLS, owner, item: id, stash: false } as never, 1, Date.UTC(2026, 11, 14));

  test('the Rogue: equipped beside her bow, and the batch that wears it is no fault', () => {
    const quiver = arrows([{ stat: 'enhancedDamage', value: 30 }]);
    const before = saveWith('rogue', quiver);
    const done = equip(before, 'rogue', quiver.id);
    expect(done.ok).toBe(true);
    const after = (done as { save: unknown }).save as Save;
    const worn = after.mercs?.[CLS]?.hired.rogue?.worn;
    expect(worn?.shield?.id).toBe(quiver.id);
    expect(worn?.weapon?.base).toBe('Long Bow');
    expect(runWriteFault(before, after, CLS)).toBeNull();
  });

  test('another type refuses it, and a save that puts one on him anyway is a fault', () => {
    const quiver = arrows();
    const before = saveWith('desert', quiver);
    expect(equip(before, 'desert', quiver.id).ok).toBe(false);
    const forged = structuredClone(before);
    forged.inventoryByClass[CLS] = [];
    forged.mercs![CLS]!.hired.desert!.worn = { weapon: item('Spear', 'weapon'), shield: quiver };
    expect(runWriteFault(before, forged, CLS)).toMatch(/in his shield/);
  });
});

describe('the leaderboard takes her quiver (HOR-9426)', () => {
  const view = (type: MercType, worn: MercView['worn']) => ({ view: { type, worn } as MercView, ranks: {}, wares: {} }) as unknown as MercInput;
  const record = (type: MercType, slots: string[]) =>
    ({ hero: { level: 40 }, merc: { type, level: 30, picks: [], gear: slots.map((slot) => ({ slot })) } }) as unknown as Pick<RunRecord, 'hero' | 'merc'>;

  test("the game's flags and the record's rules agree with her doll", () => {
    // Items as the game rolls them, which its reader takes back.
    const [longBow, quiver, crossbowQuiver] = [rollBase('Long Bow', 'normal', 1, 10), rollBase(ARROWS, 'normal', 1, 10), rollBase(BOLTS, 'normal', 1, 10)];
    expect(MERC_LEFT_HAND).toContain('rogue');
    expect(mercGameFlags(view('rogue', { weapon: longBow }))).toEqual([]);
    expect(mercGameFlags(view('rogue', { weapon: longBow, shield: quiver }))).toEqual([]);
    expect(mercGameFlags(view('rogue', { weapon: longBow, shield: crossbowQuiver }))).toEqual(['merc']);
    expect(mercGameFlags(view('desert', { shield: quiver }))).toEqual(['merc']);
    expect(recordMercFits(record('rogue', ['weapon', 'shield']))).toBe(true);
    expect(recordMercFits(record('desert', ['weapon', 'shield']))).toBe(false);
  });
});
