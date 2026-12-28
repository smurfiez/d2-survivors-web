// The Frost Grump (HOR-9101, docs/design/2026-12-04-christmas-merc.md): our own fifth hireling, a Frozen Horror in green.
// His rows, his hiring at Kashya only in the Christmas event and kept for good once hired, his gear, his body's cold, his
// six picks, his look's knobs and his portrait's crop; and in a run, Shock Wave's stomp and Heart of Wolverine on the
// hero.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { BUILT, HIRE_LEVEL, HIRE_PRICE, hireable, MERC_TYPES, readMercs, TEMPLATE, type HireSave } from '../src/game/hire.ts';
import { actAs, bringMerc, mercOwnResistOf, mercPicks, mercPlayer, mercSkillMissiles, mercStats } from '../src/game/merc.ts';
import { kindOf } from '../src/game/mercKinds.ts';
import { hasLeftHand, mercDisplaced, mercDoll, mercFits, mercSlotFor } from '../src/game/mercGear.ts';
import { MERC_POOL, MERC_TEMPLATE, pickAbout } from '../src/game/mercView.ts';
import { withOwnHirelings, type HirelingsManifest } from '../src/game/hirelingArt.ts';
import { GRUMP_LOOK, GRUMP_SIZE, GRUMP_TINT, wolverineBoon } from '../src/game/mercs/frostGrump.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { summonWolverine } from '../src/game/summonAuras.ts';
import { physicalPool } from '../src/game/combat.ts';
import { headBox } from '../src/game/mercs/frostGrumpPortrait.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { commit, type ActionBody } from '../src/game/saveActions.ts';
import type { Item } from '../src/game/items.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import { isFrozen } from '../src/game/afflictions.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { gearSpiritBoon } from '../src/game/classes/druid.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';

const CLS = 'sorceress';
const item = (base: string, type: Item['type']): Item => ({ id: base, base, type, rarity: 'normal', name: base, level: 1, mods: [] });
const DT = 1 / 60;

describe('his table (frostGrumpInfo.ts)', () => {
  test('a fifth type, built, joining at 15 for 100 gold with Arctic Blast and Maul', () => {
    expect(MERC_TYPES).toContain('frostGrump');
    expect(BUILT).toContain('frostGrump');
    expect(HIRE_LEVEL.frostGrump).toBe(15);
    expect(HIRE_PRICE.frostGrump).toBe(100);
    expect(TEMPLATE.frostGrump).toEqual(['arcticBlast', 'maul']);
    expect(MERC_TEMPLATE.frostGrump).toEqual(['arcticBlast', 'maul']);
    expect(MERC_POOL.frostGrump).toEqual(['arcticBlast', 'maul', 'shockWave', 'hurricane', 'cycloneArmor', 'heartOfWolverine']);
  });
  test("his rows: life about 200, 700 and 1,350 at 15, 45 and 78, none below 15, and he grows past 78", () => {
    expect(mercStats('frostGrump', 1).level).toBe(15);
    expect([15, 45, 78].map((l) => mercStats('frostGrump', l).life)).toEqual([200, 700, 1350]);
    expect(mercStats('frostGrump', 90).life).toBeGreaterThan(1350);
  });
  test("every reader of the Hirelings part's table gets him beside D2's four, with his 20 names", () => {
    const manifest = withOwnHirelings({ types: {} } as unknown as HirelingsManifest);
    expect(manifest.types.frostGrump?.name).toBe('Frost Grump');
    expect(manifest.types.frostGrump?.names).toHaveLength(20);
  });
});

describe('hired at Kashya in the Christmas event, kept for good', () => {
  test('open only while the event runs', () => {
    const save: HireSave = { gold: 1000 };
    expect(hireable(save, 'frostGrump')).toBe(false);
    expect(hireable(save, 'frostGrump', true)).toBe(true);
  });

  const fresh = (): Save => Object.assign(loadSave(CLS), { gold: 10_000 });
  let seed = 1;
  const at = (save: Save, body: ActionBody, stamp?: number) => commit(save, { ...body, seed: seed++, ...(stamp !== undefined && { stamp }) });

  test("online, the server's stamp decides: 24 December hires him, 10 January is shut", () => {
    const save = fresh();
    expect(at(save, { kind: 'hire', cls: CLS, type: 'frostGrump', name: 3 }, Date.UTC(2027, 0, 10))).toMatchObject({ ok: false, error: 'shut' });
    expect(at(save, { kind: 'hire', cls: CLS, type: 'frostGrump', name: 3 }, Date.UTC(2026, 11, 24))).toMatchObject({ ok: true });
    expect(save.mercs?.[CLS]?.active).toBe('frostGrump');
    expect(save.mercs?.[CLS]?.hired.frostGrump?.picks).toEqual(['arcticBlast', 'maul']);
  });

  test('after the event the one hired is taken back free, and read back from the save', () => {
    const save = fresh();
    expect(at(save, { kind: 'hire', cls: CLS, type: 'frostGrump', name: 0 }, Date.UTC(2026, 11, 21))).toMatchObject({ ok: true });
    save.hireOpen = 1;
    expect(at(save, { kind: 'hire', cls: CLS, type: 'rogue', name: 0 }, Date.UTC(2027, 1, 1))).toMatchObject({ ok: true });
    expect(at(save, { kind: 'takeBack', cls: CLS, type: 'frostGrump' }, Date.UTC(2027, 1, 2))).toMatchObject({ ok: true });
    expect(save.mercs?.[CLS]?.active).toBe('frostGrump');
    const read = readMercs(JSON.parse(JSON.stringify(save.mercs)), [CLS]);
    expect(read?.[CLS]?.hired.frostGrump?.picks).toEqual(['arcticBlast', 'maul']);
    expect(read?.[CLS]?.active).toBe('frostGrump');
  });
});

describe('his gear (§5)', () => {
  test('axes, maces and clubs, never a sword; a helm or a Druid pelt; no shield', () => {
    expect(mercFits('frostGrump', item('Hand Axe', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('frostGrump', item('Mace', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('frostGrump', item('Club', 'weapon'), 'weapon')).toBe(true);
    expect(mercFits('frostGrump', item('Short Sword', 'weapon'), 'weapon')).toBe(false);
    expect(mercFits('frostGrump', item('Cap', 'head'), 'head')).toBe(true);
    expect(mercFits('frostGrump', item('Wolf Head', 'head'), 'head')).toBe(true);
    expect(mercFits('barbarian', item('Wolf Head', 'head'), 'head')).toBe(false);
    expect(mercFits('frostGrump', item('Buckler', 'shield'), 'shield')).toBe(false);
  });
  test('a second one-handed axe, mace or club in his left hand, never beside a two-hander (HOR-9179)', () => {
    const [axe, flail, maul] = [item('Hand Axe', 'weapon'), item('Flail', 'weapon'), item('Maul', 'weapon')];
    expect(hasLeftHand('frostGrump')).toBe(true);
    expect(mercFits('frostGrump', flail, 'shield')).toBe(true);
    expect(mercFits('frostGrump', item('Club', 'weapon'), 'shield')).toBe(true);
    expect(mercFits('frostGrump', maul, 'shield')).toBe(false);
    expect(mercFits('frostGrump', item('Short Sword', 'weapon'), 'shield')).toBe(false);
    // Right-click puts the second into the empty left hand; a two-hander takes it off again.
    expect(mercSlotFor('frostGrump', flail, { weapon: axe })).toBe('shield');
    expect(mercSlotFor('frostGrump', flail, {})).toBe('weapon');
    expect(mercSlotFor('frostGrump', flail, { weapon: maul })).toBe('weapon');
    expect(mercDisplaced(maul, { weapon: axe, shield: flail }, 'weapon')).toEqual(['shield']);
    expect(mercDoll('frost-grump', 'frostGrump', {}, { level: 60, strength: 100, dexterity: 100 }).slots.map((s) => s.slot)).toContain('shield');
  });
});

describe('his body', () => {
  test("his own cold on his row's resistances, and Cyclone Armor's winds once it opens", () => {
    const plain = mercPlayer('frostGrump', 45);
    expect(plain.resist!.cold! - plain.resist!.fire!).toBe(25);
    const winds = mercPlayer('frostGrump', 45, ['cycloneArmor', 'maul']);
    expect(winds.resist!.fire!).toBeGreaterThan(plain.resist!.fire!);
    expect(winds.resist!.cold! - winds.resist!.fire!).toBe(25);
    expect(winds.resist!.poison).toBe(plain.resist!.poison);
    // Open at its D2 required level, below his first.
    expect(REQ_LEVELS.cycloneArmor).toBeLessThanOrEqual(HIRE_LEVEL.frostGrump);
  });
  test("his panel reads what his kind adds, as his body has it", () => {
    expect(mercOwnResistOf(null, 'frostGrump', 45, { picks: ['arcticBlast', 'maul'] })).toEqual({ cold: 25 });
    const winds = mercOwnResistOf(null, 'frostGrump', 45, { picks: ['cycloneArmor', 'maul'] });
    expect(winds.fire).toBeGreaterThan(0);
    expect(winds.cold).toBe(winds.fire! + 25);
    expect(mercOwnResistOf(null, 'barbarian', 45, {})).toEqual({});
  });
  test("a Druid's body swinging an axe on Strength", () => {
    const kind = kindOf('frostGrump')!;
    expect(kind.cls).toBe('druid');
    expect(kind.weapon).toEqual({ bonus: { str: 1, dex: 0 }, type: 'axe' });
    expect(mercPlayer('frostGrump', 45).weaponBonus).toEqual({ str: 1, dex: 0 });
  });
});

describe('his picks and his look', () => {
  test('Cyclone Armor is no cast: never rolled as an attack', () => {
    const at45 = mercStats('frostGrump', 45);
    expect(mercPicks('frostGrump', ['cycloneArmor', 'maul'], at45).map((p) => p.id)).toEqual(['maul']);
    expect(mercPicks('frostGrump', ['arcticBlast', 'shockWave'], at45).map((p) => p.id).sort()).toEqual(['arcticBlast', 'shockWave']);
  });
  test("Shock Wave and Hurricane lend their missiles' art", () => {
    expect(mercSkillMissiles('frostGrump', ['shockWave', 'heartOfWolverine'])).toEqual(['shockwave']);
    expect(mercSkillMissiles('frostGrump', ['hurricane'])).toEqual(['hurricaneswoosh', 'hurricanerock', 'hurricanetree']);
  });
  test("the Frozen Horror's look of his own, drawn smaller in green; his breath is his cast's mode", () => {
    const kind = kindOf('frostGrump')!;
    expect(GRUMP_LOOK).toBe('frozenhorror1');
    expect(kind.drawn).toEqual({ scale: GRUMP_SIZE, tint: GRUMP_TINT });
    expect(kind.ownLook).toBeTypeOf('function');
    expect(kind.melee).toBe(true);
    const merc = { player: mercPlayer('frostGrump', 45) } as never;
    expect(kind.swing?.(merc, 'arcticBlast')?.mode).toBe('SC');
    expect(kind.swing?.(merc, 'hurricane')?.mode).toBe('SC');
    expect(kind.swing?.(merc, 'maul')?.mode).toBe('A1');
  });
});

describe('his portrait (frostGrumpPortrait.ts)', () => {
  /** A frame `width` × `height` with its pixels in [x0, x1) × [y0, y1). */
  const frame = (width: number, height: number, x0: number, x1: number, y0: number, y1: number) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
    return { data, width, height };
  };
  test("his head and shoulders: the top of his pixels, the portrait's shape, centred on him", () => {
    const box = headBox(frame(120, 110, 40, 80, 10, 110))!;
    expect(box.y).toBe(10);
    expect(box.h).toBe(65);
    expect(box.w / box.h).toBeCloseTo(44 / 39, 1);
    expect(box.x + box.w / 2).toBeCloseTo(59.5, 0);
  });
  test('none for an empty frame', () => {
    expect(headBox(frame(10, 10, 0, 0, 0, 0))).toBeNull();
  });
});

describe('in a run', () => {
  test("Shock Wave's every third blow stomps: everything round him is struck and frozen", () => {
    seedRandom(4);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const near = dummy(20, 0);
    const round = dummy(-60, 40);
    const world = castWorld('sorceress', [near, round], hero);
    // What updateEnemies fills each frame: the grid area hits search.
    for (const e of [near, round]) world.grid.insert(e);
    const grump = bringMerc(world, { type: 'frostGrump', name: 0, picks: ['shockWave', 'arcticBlast'], onDeath: () => {} })!;
    grump.player.x = 0;
    grump.player.y = 0;
    const kind = kindOf('frostGrump')!;
    for (let i = 0; i < 2; i++) actAs(world, grump.player, () => kind.skills.shockWave!.cast(world, grump, 1, 1, near));
    expect(round.hits).toHaveLength(0);
    actAs(world, grump.player, () => kind.skills.shockWave!.cast(world, grump, 1, 1, near));
    for (let t = 0; t < 1; t += DT) {
      runTimers(world);
      world.time += DT;
    }
    expect(round.hits.length).toBeGreaterThan(0);
    expect(isFrozen(world, round)).toBe(true);
  });

  test('with a weapon in each hand his blows go right, left, right, each with its own weapon (HOR-9179)', () => {
    seedRandom(4);
    const blows = (worn: Record<string, Item>) => {
      const hero = newPlayer('sorceress', {} as HeroView);
      hero.level = 60;
      const e = dummy(20, 0);
      const world = castWorld('sorceress', [e], hero);
      const grump = bringMerc(world, { type: 'frostGrump', name: 0, picks: ['arcticBlast', 'hurricane'], worn, onDeath: () => {} })!;
      const kind = kindOf('frostGrump')!;
      for (let i = 0; i < 4; i++) actAs(world, grump.player, () => kind.attack!(world, grump, e));
      return { hits: e.hits, left: !!grump.player.leftHand };
    };
    const axe = item('Hand Axe', 'weapon');
    const strong: Item = { ...item('Flail', 'weapon'), mods: [{ stat: 'enhancedDamage', value: 300 }] };
    const one = blows({ weapon: axe });
    expect(one.left).toBe(false);
    expect(new Set(one.hits.map(Math.round)).size).toBe(1);
    const two = blows({ weapon: axe, shield: strong });
    expect(two.left).toBe(true);
    expect(two.hits).toHaveLength(4);
    // The right hand's are the lone axe's; the left's, the stronger flail's.
    expect(two.hits[0]).toBeCloseTo(two.hits[2]!);
    expect(two.hits[1]).toBeCloseTo(two.hits[3]!);
    expect(two.hits[1]!).toBeGreaterThan(two.hits[0]! * 2);
  });

  test("Heart of Wolverine lays the spirit's boon on the hero while he stands, and takes it off as he falls", () => {
    seedRandom(6);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const world = castWorld('sorceress', [dummy(20, 0)], hero);
    const grump = bringMerc(world, { type: 'frostGrump', name: 0, picks: ['heartOfWolverine', 'maul'], onDeath: () => {} })!;
    const kind = kindOf('frostGrump')!;
    const pool = physicalPool(hero);
    const crit = strikeStats(hero).crit;
    const d2 = grump.stats.skills.find((k) => k.id === 'maul')!.d2Level;
    const boon = wolverineBoon(d2);
    expect(boon.damage).toBeGreaterThan(0);
    kind.upkeep!(world, grump, true, DT);
    expect(physicalPool(hero) - pool).toBeCloseTo(boon.damage, 6);
    expect(strikeStats(hero).crit - crit).toBeCloseTo(boon.crit, 6);
    expect(summonWolverine(world)).toBeCloseTo(boon.damage, 6);
    // Laid once: another frame adds nothing more.
    kind.upkeep!(world, grump, true, DT);
    expect(physicalPool(hero) - pool).toBeCloseTo(boon.damage, 6);
    kind.upkeep!(world, grump, false, DT);
    expect(physicalPool(hero)).toBeCloseTo(pool, 6);
    expect(strikeStats(hero).crit).toBeCloseTo(crit, 6);
    expect(summonWolverine(world)).toBe(0);
  });

  test("over the hero's own Heart of Wolverine (Wisp Projector's), the stronger counts, never both", () => {
    for (const level of [5, 30]) {
      seedRandom(7);
      const world = castWorld('paladin', [dummy(20, 0)]);
      const hero = world.player;
      hero.level = 60;
      hero.gearSkills = { [`charge:heartOfWolverine:${level}`]: 13 };
      castFor(world, build({}), 2, (w) => {
        syncPassives(w.player, {});
        updateGearSkills(w, DT);
      });
      const own = gearSpiritBoon('heartOfWolverine', level);
      expect(hero.blowDamage).toBeCloseTo(own.damage, 9);
      const crit = strikeStats(hero).crit;
      const grump = bringMerc(world, { type: 'frostGrump', name: 0, picks: ['heartOfWolverine', 'maul'], onDeath: () => {} })!;
      const boon = wolverineBoon(grump.stats.skills.find((k) => k.id === 'maul')!.d2Level);
      const ownCrit = 100 * own.rating * (0.06 / 75);
      kindOf('frostGrump')!.upkeep!(world, grump, true, DT);
      expect(hero.blowDamage).toBeCloseTo(Math.max(own.damage, boon.damage), 9);
      expect(strikeStats(hero).crit - crit).toBeCloseTo(Math.max(0, boon.crit - ownCrit), 9);
      expect(summonWolverine(world)).toBeCloseTo(Math.max(own.damage, boon.damage), 9);
    }
  });

  test("Heart of Wolverine's words: its numbers at his D2 level, none where it's unknown (a leaderboard record's)", () => {
    const boon = wolverineBoon(13);
    expect(pickAbout('frostGrump', 'heartOfWolverine', 1, 13)).toContain(`+${Math.round(boon.damage * 100)}% damage`);
    expect(pickAbout('frostGrump', 'heartOfWolverine', 1)).not.toMatch(/\d/);
  });

  test(`Heart of Wolverine waits for his level ${REQ_LEVELS.heartOfWolverine}, as D2's skill does`, () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 15;
    const world = castWorld('sorceress', [dummy(20, 0)], hero);
    const grump = bringMerc(world, { type: 'frostGrump', name: 0, picks: ['heartOfWolverine', 'maul'], onDeath: () => {} })!;
    const pool = physicalPool(hero);
    kindOf('frostGrump')!.upkeep!(world, grump, true, DT);
    expect(grump.stats.level).toBeLessThan(REQ_LEVELS.heartOfWolverine);
    expect(physicalPool(hero)).toBe(pool);
  });
});
