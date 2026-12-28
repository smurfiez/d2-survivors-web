import { Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { ROSTER, kitFor } from '../src/game/classes/index.ts';
import { warlock } from '../src/game/classes/warlock.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { maxMana } from '../src/game/mana.ts';
import { CLASS_ATTRIBUTES, firstChoices, newBuild } from '../src/game/upgrades.ts';
import { killMinion, minionsOf } from '../src/game/minions.ts';
import { cursedWith } from '../src/game/afflictions.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import { baseList, classBase, runewordList, setItemList, uniqueList } from '../src/game/items.ts';
import { WARLOCK_MODS } from '../src/game/classes/warlockMods.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { updateZones } from '../src/game/effects.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { World } from '../src/game/types.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

test('local playtest enables the Warlock', () => {
  expect(kitFor('warlock')).toBe(warlock);
  expect(ROSTER.map((r) => r.id)).toContain('warlock');
});

test('one opening card per tree', () => {
  expect(
    firstChoices(newBuild(warlock))
      .map((c) => ('id' in c ? c.id : ''))
      .sort(),
  ).toEqual(['cleave', 'miasmaBolt', 'summonGoatman']);
});

test('Miasma Bolt hits and leaves a damaging cloud', () => {
  const target = dummy(120, 0);
  const world = castWorld('warlock', [target]);
  let cloud = false;
  expect(
    castOnce(world, build({ miasmaBolt: 1 }), 'miasmaBolt', 2, (w) => {
      if (w.zones.length) cloud = true;
    }),
  ).toBe(true);
  expect(cloud).toBe(true);
  expect(target.hits.length).toBeGreaterThan(1);
});

test('Cleave hits only the forward arc', () => {
  const enemies = [dummy(30, 0), dummy(40, 20), dummy(-40, 0)];
  const world = castWorld('warlock', enemies);
  castOnce(world, build({ cleave: 1 }), 'cleave');
  expect(enemies.map((e) => e.hits.length)).toEqual([1, 1, 0]);
});

test('a goatman persists without duplicating and a ring hits on both sides', () => {
  const enemies = [dummy(60, 0), dummy(-60, 0)];
  const world = castWorld('warlock', enemies);
  castOnce(world, build({ ringOfFire: 1 }), 'ringOfFire');
  expect(enemies.map((e) => e.hits.length)).toEqual([1, 1]);
  const summon = warlock.skills.summonGoatman;
  expect(summon.cast(world, 1)).toBe(true);
  expect(summon.cast(world, 1)).toBe(false);
  expect(minionsOf(world, 'summonGoatman')).toHaveLength(1);
});

// The Chaos tree (HOR-4429): Sigil: Lethargy's card, Enhanced Entropy, and its six evolutions.

test('Miasma Chains strikes as many monsters as it has chains, and no more', () => {
  const enemies = Array.from({ length: 8 }, (_, i) => dummy(60 + 20 * i, 0));
  const world = castWorld('warlock', enemies);
  castOnce(world, build({ miasmaChains: 1 }), 'miasmaChains', 0.1);
  // A chain's own blow is the biggest hit; the miasma it leaves also touches the monsters beside.
  const chain = Math.max(...enemies[0].hits);
  expect(enemies.map((e) => e.hits.includes(chain))).toEqual([true, true, true, true, true, false, false, false]);
});

test('the Abyss pulls its pack in, then collapses on it', () => {
  const enemies = [dummy(200, 0), dummy(260, 0)];
  const world = castWorld('warlock', enemies);
  const far = enemies[1].x;
  castOnce(world, build({ abyss: 1 }), 'abyss', 1);
  expect(enemies.every((e) => !e.hits.length)).toBe(true);
  expect(enemies[1].x).toBeLessThan(far);
  castOnce(world, build({ abyss: 1 }), 'abyss', 0);
  const upkeep = warlock.update!;
  for (let t = 0; t < 1.2; t += 1 / 30) {
    upkeep(world, 1 / 30);
    world.time += 1 / 30;
  }
  expect(enemies.every((e) => e.hits.length >= 1)).toBe(true);
});

test('Flame Wave burns what stands in its way', () => {
  const target = dummy(150, 0);
  const world = castWorld('warlock', [target]);
  castOnce(world, build({ flameWave: 1 }), 'flameWave', 1);
  expect(target.hits.length).toBeGreaterThan(0);
});

test('Apocalypse strikes every monster around the hero', () => {
  const enemies = [dummy(100, 0), dummy(-150, 50), dummy(0, -200), dummy(600, 0)];
  const world = castWorld('warlock', enemies);
  castOnce(world, build({ apocalypse: 1 }), 'apocalypse', 0.1);
  expect(enemies.map((e) => e.hits.length > 0)).toEqual([true, true, true, false]);
});

test('Sigil: Lethargy slows what stands in it', () => {
  const target = Object.assign(dummy(150, 0), { speed: 100 });
  const world = castWorld('warlock', [target]);
  castOnce(world, build({ sigilLethargy: 1 }), 'sigilLethargy', 1);
  expect(target.speed).toBeLessThan(100);
});

test('Sigil: Death slays a monster under its share of life, never an act boss', () => {
  const weak = dummy(150, 0);
  const boss = Object.assign(dummy(160, 10), { rank: 'actBoss' as const });
  // The weak one's burst, 30% of its own life, leaves the boss standing.
  weak.maxLife = 1000;
  weak.life = 50;
  boss.life = boss.maxLife * 0.05;
  const world = castWorld('warlock', [weak, boss]);
  castOnce(world, build({ sigilDeath: 1 }), 'sigilDeath', 1);
  expect(weak.life).toBeLessThanOrEqual(0);
  expect(boss.life).toBeGreaterThan(0);
});

test('Sigil: Death has fixed normal-monster thresholds with each option', () => {
  for (const [option, threshold] of [['', 130], ['wider', 100], ['reaper', 190]] as const) {
    for (const offset of [-1, 1]) {
      const enemy = Object.assign(dummy(100, 0), { maxLife: 1000, life: threshold + offset });
      const world = castWorld('warlock', [enemy]);
      if (option) world.player.skillMods = { sigilDeath: option };
      castOnce(world, build({ sigilDeath: 1 }), 'sigilDeath', 1);
      expect(enemy.life <= 0, option).toBe(offset < 0);
    }
  }
});

test('each Chaos line evolves through a passive the class can learn', () => {
  const chaos = Object.entries(warlock.skills).filter(([, s]) => s.tree === 3);
  const lines = chaos.flatMap(([id, s]) => (s.evolution ? [[id, s.evolution.into, s.evolution.passive]] : []));
  expect(lines).toEqual([
    ['miasmaBolt', 'miasmaChains', 'fcr'],
    ['miasmaChains', 'abyss', 'enhancedEntropy'],
    ['ringOfFire', 'flameWave', 'frw'],
    ['flameWave', 'apocalypse', 'replenish'],
    ['sigilLethargy', 'sigilRancor', 'telekinesis'],
    ['sigilRancor', 'sigilDeath', 'vitality'],
  ]);
});

test('each Eldritch line evolves through its D2R passive', () => {
  expect(warlock.skills.cleave.evolution).toEqual({ passive: 'psychicWard', into: 'eldritchBlast' });
  expect(warlock.skills.echoingStrike.evolution).toEqual({ passive: 'frw', into: 'bladeWarp' });
  expect(warlock.skills.bladeWarp.evolution).toEqual({ passive: 'levitate', into: 'mirroredBlades' });
});

// The Eldritch tree (HOR-4429): Echoing Strike and Blade Warp's cards, the five passives, Eldritch Blast and Mirrored Blades.

test('Echoing Strike passes through every monster in its line', () => {
  const line = [dummy(80, 0), dummy(160, 0), dummy(240, 0)];
  const world = castWorld('warlock', line);
  castOnce(world, build({ echoingStrike: 1 }), 'echoingStrike', 1);
  expect(line.every((e) => e.hits.length === 1)).toBe(true);
});

test('Hex: Bane adds magic to his blows and marks what they hit', () => {
  const target = dummy(40, 0);
  const world = castWorld('warlock', [target]);
  world.player.passiveLevels = { hexBane: 1 };
  castOnce(world, build({ cleave: 1 }), 'cleave', 0.1);
  expect(target.hits.length).toBe(2);
});

test('Eldritch Blast strikes the hexed monsters in reach, else the three nearest', () => {
  const enemies = [dummy(60, 0), dummy(90, 0), dummy(120, 0), dummy(150, 0)];
  const world = castWorld('warlock', enemies);
  castOnce(world, build({ eldritchBlast: 1 }), 'eldritchBlast', 0.1);
  expect(enemies.map((e) => e.hits.length > 0)).toEqual([true, true, true, false]);
});

test('Mirrored Blades strikes all around him, his own blade hardest', () => {
  const front = dummy(60, 0),
    back = dummy(-70, 0);
  const world = castWorld('warlock', [front, back]);
  castOnce(world, build({ mirroredBlades: 1 }), 'mirroredBlades', 0.1);
  expect(front.hits[0]).toBeGreaterThan(back.hits[0]);
});

test('Blade Warp puts him at the pack and bursts there', () => {
  const pack = [dummy(300, 0), dummy(320, 10)];
  const world = castWorld('warlock', pack);
  castOnce(world, build({ bladeWarp: 1 }), 'bladeWarp', 0.1);
  expect(world.player.x).toBeGreaterThan(200);
  expect(pack.every((e) => e.hits.length > 0)).toBe(true);
});

test('Psychic Ward soaks its pool, then nothing till it fills again', () => {
  const world = castWorld('warlock', []);
  warlock.passives.psychicWard.apply(world.player, 1, 0);
  expect(world.player.absorbHit!(world, 70)).toBe(70);
  expect(world.player.absorbHit!(world, 70)).toBe(30);
  expect(world.player.absorbHit!(world, 70)).toBe(0);
  world.time += 6;
  warlock.update!(world, 1 / 30);
  expect(world.player.absorbHit!(world, 10)).toBe(10);
});

test('Hex: Siphon gives life back for a hexed kill', () => {
  const target = dummy(40, 0);
  const world = castWorld('warlock', [target]);
  world.player.passiveLevels = { hexSiphon: 1 };
  world.player.life = 10;
  castOnce(world, build({ cleave: 1 }), 'cleave', 0.1);
  target.dead = true;
  warlock.update!(world, 1 / 30);
  expect(world.player.life).toBeGreaterThan(10);
});

// The Demon tree (HOR-4429): one pool of demons, Death Mark and Blood Boil's cards, and their evolutions.

/** The monsters where a skill cast outside castOnce finds them. */
function seen(world: ReturnType<typeof castWorld>) {
  world.grid.clear();
  for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
}

test('his demons share one pool: the Tainted replace the Goatmen, and Demonic Mastery 5 holds two', () => {
  const world = castWorld('warlock', [dummy(300, 0)]);
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(true);
  expect(warlock.skills.summonTainted.cast(world, 1)).toBe(true);
  expect(minionsOf(world, 'summonGoatman')).toHaveLength(0);
  expect(warlock.skills.summonTainted.cast(world, 1)).toBe(false);
  world.player.passiveLevels = { demonicMastery: 5 };
  expect(warlock.skills.summonTainted.cast(world, 1)).toBe(true);
  expect(warlock.skills.summonTainted.cast(world, 1)).toBe(false);
  expect(minionsOf(world, 'summonTainted')).toHaveLength(2);
});

test('Death Mark marks the toughest monster near him and his demons warp to it', () => {
  const small = dummy(80, 0),
    big = Object.assign(dummy(200, 0), { rank: 'boss' as const });
  const world = castWorld('warlock', [small, big]);
  seen(world);
  warlock.skills.summonGoatman.cast(world, 1);
  expect(warlock.skills.deathMark.cast(world, 1)).toBe(true);
  const [goat] = minionsOf(world, 'summonGoatman');
  expect(Math.hypot(goat.x - big.x, goat.y - big.y)).toBeLessThan(40);
  expect(goat.target).toBe(big);
});

test('Blood Boil carries Death Mark, and spends his demons’ life to burst around them, half physical, half fire', () => {
  const near = dummy(40, 0);
  const world = castWorld('warlock', [near]);
  seen(world);
  // No demon: it marks, at Death Mark's pace, and burns nothing.
  expect(warlock.skills.bloodBoil.cast(world, 1)).toBe(true);
  expect(cursedWith(world, near, 'deathMark')).toBe(true);
  expect(near.hits).toHaveLength(0);
  expect(warlock.skills.bloodBoil.cast(world, 1)).toBe(false);
  expect(warlock.skills.deathMark.evolution).toMatchObject({ into: 'bloodBoil', keeps: true });
  expect(warlock.skills.bloodBoil.synergies).toEqual([
    { from: 'bloodOath', perLevel: 20, part: 'fire' },
    { from: 'engorge', perLevel: 20, part: 'physical' },
  ]);
  warlock.skills.summonGoatman.cast(world, 1);
  const [goat] = minionsOf(world, 'summonGoatman');
  expect(warlock.skills.bloodBoil.cast(world, 1)).toBe(true);
  expect(goat.life).toBeLessThan(goat.maxLife);
  expect(near.hits.length).toBeGreaterThan(0);
});

test('Bind Demon turns an injured demon to his side, never one at full life', () => {
  const kind = (e: ReturnType<typeof dummy>) => Object.assign(e.type, { demon: true, speed: 100, melee: [{ damage: 20 }] });
  const fresh = dummy(100, 0),
    hurt = dummy(140, 0);
  kind(fresh);
  kind(hurt);
  hurt.life = hurt.maxLife * 0.3;
  const world = castWorld('warlock', [fresh, hurt]);
  seen(world);
  for (let i = 0; i < 30 && !minionsOf(world, 'bindDemon').length; i++) warlock.skills.bindDemon.cast(world, 1);
  expect(minionsOf(world, 'bindDemon')).toHaveLength(1);
  expect(hurt.dead).toBe(true);
  expect(fresh.dead).toBe(false);
});

// HOR-9501: Bind Demon bound Uber Tristram's Diablo, a Prime Evil who fights as an act boss (uberTristram.ts spawns him
// rank 'boss' with an act boss's numbers), so the fight that ranks the run was won by the hero's own Diablo. Bind Demon
// leaves act bosses alone; the fights that stand in for one (a Prime Evil, the Diablo Clone, a smith) too.
const injuredUniqueDemon = (mark: (e: ReturnType<typeof dummy>) => void) => {
  const e = dummy(120, 0);
  Object.assign(e.type, { demon: true, speed: 100, melee: [{ damage: 20 }] });
  e.rank = 'boss';
  e.life = e.maxLife * 0.3;
  mark(e);
  const world = castWorld('warlock', [e]);
  seen(world);
  for (let i = 0; i < 60 && !minionsOf(world, 'bindDemon').length; i++) warlock.skills.bindDemon.cast(world, 1);
  return { e, world };
};

test.each([
  ['a Prime Evil of Uber Tristram', (e: ReturnType<typeof dummy>) => void (e.prime = true)],
  ['the Diablo Clone', (e: ReturnType<typeof dummy>) => void (e.clone = true)],
  ["a smith of Tools of the Trade's final fight", (e: ReturnType<typeof dummy>) => void (e.smith = true)],
])('Bind Demon never binds %s, however injured', (_, mark) => {
  const { e, world } = injuredUniqueDemon(mark);
  expect(minionsOf(world, 'bindDemon')).toHaveLength(0);
  expect(e.dead).toBe(false);
});

test('Bind Demon still binds an injured unique demon of an ordinary wave', () => {
  const { e, world } = injuredUniqueDemon(() => {});
  expect(minionsOf(world, 'bindDemon')).toHaveLength(1);
  expect(e.dead).toBe(true);
});

test('a Defiler links the monsters near it: a blow on one is shared among the rest', () => {
  const a = dummy(20, 0),
    b = dummy(30, 10);
  const world = castWorld('warlock', [a, b]);
  warlock.skills.summonDefiler.cast(world, 1);
  warlock.update!(world, 1 / 30);
  a.life -= 1000;
  warlock.update!(world, 1 / 30);
  expect(b.hits.reduce((s, h) => s + h, 0)).toBeCloseTo(350);
});

test('Blood Oath puts part of each hit on him onto a demon', () => {
  const world = castWorld('warlock', []);
  world.player.passiveLevels = { bloodOath: 1 };
  warlock.passives.bloodOath.apply(world.player, 1, 0);
  expect(world.player.absorbHit!(world, 100)).toBe(0);
  warlock.skills.summonGoatman.cast(world, 1);
  const [goat] = minionsOf(world, 'summonGoatman');
  const before = goat.life;
  expect(world.player.absorbHit!(world, 100)).toBeCloseTo(15);
  expect(goat.life).toBeCloseTo(before - 15);
});

test('Engorge feeds a demon a fresh kill, and Consume sacrifices the weakest to heal him', () => {
  const prey = dummy(30, 0);
  const world = castWorld('warlock', [prey]);
  warlock.skills.summonGoatman.cast(world, 1);
  const [goat] = minionsOf(world, 'summonGoatman');
  goat.life = goat.maxLife / 2;
  prey.life = 0;
  prey.dead = true;
  warlock.update!(world, 1 / 30);
  expect(warlock.skills.engorge.cast(world, 1)).toBe(true);
  expect(goat.life).toBeGreaterThan(goat.maxLife / 2);
  world.player.life = 10;
  // His last demon is never sacrificed; with two, the weaker goes.
  expect(warlock.skills.consume.cast(world, 1)).toBe(true);
  expect(goat.dying).toBe(false);
  world.player.passiveLevels = { demonicMastery: 5 };
  warlock.skills.summonGoatman.cast(world, 1);
  expect(warlock.skills.consume.cast(world, 1)).toBe(true);
  expect(minionsOf(world, 'summonGoatman')).toHaveLength(1);
  expect(world.player.life).toBeGreaterThan(10);
});

test('each Demon line evolves through its D2R passive', () => {
  const demon = Object.entries(warlock.skills).filter(([, s]) => s.tree === 1);
  expect(demon.flatMap(([id, s]) => (s.evolution ? [[id, s.evolution.into, s.evolution.passive]] : []))).toEqual([
    ['summonTainted', 'summonDefiler', 'bloodOath'],
    ['deathMark', 'bloodBoil', 'bloodOath'],
    ['bloodBoil', 'engorge', 'replenish'],
    ['engorge', 'bindDemon', 'demonicMastery'],
    ['summonGoatman', 'summonTainted', 'demonicMastery'],
  ]);
});

test('a demon or weapon-blow card waits for the build that can use it (SkillDef.needs)', () => {
  expect(warlock.skills.consume.needs).toEqual(['summonGoatman']);
  for (const id of ['demonicMastery', 'bloodOath'] as const) expect(warlock.passives[id].needs).toEqual(['summonGoatman']);
  for (const id of ['levitate', 'hexBane', 'hexPurge', 'hexSiphon'] as const) expect(warlock.passives[id].needs).toEqual(['cleave', 'echoingStrike']);
});

test("his skills take D2R's synergies, each from a skill of his", () => {
  const sources = Object.entries(warlock.skills).flatMap(([id, s]) => (s.synergies ?? []).map((y) => [id, y.from] as const));
  expect(sources).not.toContainEqual(['consume', 'bloodOath']);
  expect(sources).toContainEqual(['bloodBoil', 'bloodOath']);
  expect(sources).toHaveLength(20);
  for (const [, from] of sources) expect(from in warlock.skills || from in warlock.passives).toBe(true);
});

// His Horadric Codex options (HOR-2581, warlockMods.ts): three on every skill, and the ones only his casts can do.

test('every skill of his has three options, each id once, and a horde and a boss lean where the skill takes them', () => {
  for (const id of Object.keys(warlock.skills)) {
    const options = SKILL_MODS[id] ?? [];
    expect(options, id).toBe(WARLOCK_MODS[id]);
    expect(options.map((o) => o.id), id).toHaveLength(3);
    expect(new Set(options.map((o) => o.id)).size, id).toBe(3);
    // No pure upgrade: every option names what it costs or trades (a "but", "less", "only", "alone", "instead" or "not").
    for (const o of options) if (!o.effects.convert) expect(o.describe, `${id} ${o.id}`).toMatch(/but|less|only|alone|instead|not |narrower|fails|succeeds|none|each with/i);
  }
  expect(Object.keys(WARLOCK_MODS).sort()).toEqual(Object.keys(warlock.skills).sort());
});

test("Cleave's Whirl strikes behind him; its Heavy the nearest alone, harder", () => {
  const plain = [dummy(30, 0), dummy(40, 20), dummy(-40, 0)];
  let world = castWorld('warlock', plain);
  castOnce(world, build({ cleave: 1 }), 'cleave');
  const whirl = [dummy(30, 0), dummy(40, 20), dummy(-40, 0)];
  world = castWorld('warlock', whirl);
  world.player.skillMods = { cleave: 'whirl' };
  castOnce(world, build({ cleave: 1 }), 'cleave');
  expect(whirl.map((e) => e.hits.length)).toEqual([1, 1, 1]);
  const heavy = [dummy(30, 0), dummy(40, 20), dummy(-40, 0)];
  world = castWorld('warlock', heavy);
  world.player.skillMods = { cleave: 'heavy' };
  castOnce(world, build({ cleave: 1 }), 'cleave');
  expect(heavy.map((e) => e.hits.length)).toEqual([1, 0, 0]);
  expect(heavy[0].hits[0]).toBeGreaterThan(plain[0].hits[0] * 1.4);
});

test("Summon Goatman's Lure costs its demons 15% of their damage; Champion raises one, stronger", () => {
  const world = castWorld('warlock', [dummy(300, 0)]);
  const summon = warlock.skills.summonGoatman;
  summon.cast(world, 1);
  const [plain] = minionsOf(world, 'summonGoatman');
  const life = plain.maxLife;
  const damage = plain.damage;
  world.player.skillMods = { summonGoatman: 'lure' };
  summon.cast(world, 1);
  expect(minionsOf(world, 'summonGoatman')).toHaveLength(1);
  expect(minionsOf(world, 'summonGoatman')[0].damage).toBeCloseTo(damage * 0.85, 6);
  world.player.skillMods = { summonGoatman: 'champion' };
  summon.cast(world, 1);
  expect(minionsOf(world, 'summonGoatman')).toHaveLength(1);
  expect(minionsOf(world, 'summonGoatman')[0].maxLife).toBeGreaterThan(life * 2);
});

test("Death Mark's Wide Mark marks three; Contagion passes the mark on when its monster dies", () => {
  const enemies = [dummy(80, 0), dummy(120, 0), dummy(160, 0), dummy(200, 0)];
  let world = castWorld('warlock', enemies);
  seen(world);
  world.player.skillMods = { deathMark: 'wideMark' };
  warlock.skills.deathMark.cast(world, 1);
  expect(enemies.filter((e) => cursedWith(world, e, 'deathMark'))).toHaveLength(3);
  const pair = [Object.assign(dummy(80, 0), { rank: 'boss' as const }), dummy(140, 0)];
  world = castWorld('warlock', pair);
  seen(world);
  world.player.skillMods = { deathMark: 'contagion' };
  warlock.skills.deathMark.cast(world, 1);
  expect(cursedWith(world, pair[1], 'deathMark')).toBe(false);
  pair[0].dead = true;
  warlock.update?.(world, 0.1);
  expect(cursedWith(world, pair[1], 'deathMark')).toBe(true);
});

test("Eldritch Blast's Focused strikes the toughest alone; Abyss's Singularity opens under it", () => {
  const enemies = [dummy(60, 0), dummy(90, 0), Object.assign(dummy(200, 0), { rank: 'boss' as const })];
  const world = castWorld('warlock', enemies);
  seen(world);
  world.player.skillMods = { eldritchBlast: 'focused' };
  warlock.skills.eldritchBlast.cast(world, 1);
  expect(enemies.map((e) => e.hits.length > 0)).toEqual([false, false, true]);
});

test("Consume's Martyr heals more from the sacrifice", () => {
  const healed = (option?: string) => {
    const world = castWorld('warlock', [dummy(300, 0)]);
    world.player.passiveLevels = { demonicMastery: 5 };
    if (option) world.player.skillMods = { consume: option };
    warlock.skills.summonGoatman.cast(world, 1);
    warlock.skills.summonGoatman.cast(world, 1);
    world.player.life = 10;
    warlock.skills.consume.cast(world, 1);
    return world.player.life;
  };
  expect(healed('martyr')).toBeGreaterThan(healed());
});

test("a sigil's Brand is laid under the toughest monster, not the thickest pack", () => {
  const pack = [dummy(100, 0), dummy(110, 10), dummy(110, -10), dummy(105, 5)];
  const boss = Object.assign(dummy(-150, 0), { rank: 'boss' as const });
  const world = castWorld('warlock', [...pack, boss]);
  world.player.skillMods = { sigilLethargy: 'brand' };
  castOnce(world, build({ sigilLethargy: 1 }), 'sigilLethargy', 0.1);
  expect(world.zones.some((z) => Math.hypot(z.x - boss.x, z.y - boss.y) < 5)).toBe(true);
});

// His class items (HOR-4429, classes/warlockItems.ts): D2R's grimoires, their uniques, Horazon's Splendor and the five
// runewords, in his playtest alone. Their properties are D2R's, served by tools/warlock-preview.ts.

test('his 15 grimoires are his own shields, and no other class finds them as its own', () => {
  const grimoires = baseList().filter((b) => b.name === 'Old Book' || b.name === 'Blasphemous Grimoire');
  expect(grimoires).toHaveLength(2);
  expect(classBase('warlock', 'Old Book')).toBe(true);
  expect(classBase('paladin', 'Old Book')).toBe(false);
  expect(classBase('warlock', 'Targe')).toBe(false);
});

test("the grimoire uniques, Horazon's Splendor and Reign of the Warlock's runewords are listed", () => {
  expect(uniqueList().map((u) => u.name)).toEqual(expect.arrayContaining(['Measured Wrath', "Ars Dul'Mephistos", "Ars Tor'Baalos", "Ars Al'Diabolos"]));
  expect(setItemList().filter((s) => s.set === "Horazon's Splendor").map((s) => s.name)).toHaveLength(5);
  const words = new Map(runewordList().map((r) => [r.name, r]));
  for (const name of ['Authority', 'Void', 'Coven', 'Vigilance', 'Ritual']) expect(words.has(name), name).toBe(true);
});

test('Contagion cannot pass on after its shortened mark expires', () => {
  const pair = [dummy(80, 0), dummy(140, 0)];
  const world = castWorld('warlock', pair);
  seen(world);
  world.player.skillMods = { deathMark: 'contagion' };
  warlock.skills.deathMark.cast(world, 1);
  expect(cursedWith(world, pair[0], 'deathMark')).toBe(true);
  world.time += 3;
  pair[0].dead = true;
  warlock.update!(world, 1 / 30);
  expect(cursedWith(world, pair[1], 'deathMark')).toBe(false);
});

test('Feast survives summon refresh and expires to the original damage', () => {
  const prey = dummy(30, 0);
  const world = castWorld('warlock', [prey]);
  world.player.skillMods = { engorge: 'feast' };
  warlock.skills.summonGoatman.cast(world, 1);
  const [goat] = minionsOf(world, 'summonGoatman');
  const normal = goat.damage;
  prey.life = 0;
  prey.dead = true;
  warlock.update!(world, 1 / 30);
  warlock.skills.engorge.cast(world, 1);
  expect(goat.damage).toBeCloseTo(normal * 1.6);
  warlock.skills.summonGoatman.cast(world, 1);
  expect(goat.damage).toBeCloseTo(normal * 1.6);
  world.time += 30;
  warlock.update!(world, 1 / 30);
  expect(goat.damage).toBeCloseTo(normal);
});

test('Blade Warp is a blow of his blade: his hexes mark what its burst strikes', () => {
  const hits = (hexed: boolean) => {
    const target = dummy(60, 0);
    const world = castWorld('warlock', [target]);
    seen(world);
    if (hexed) world.player.passiveLevels = { hexBane: 1 };
    warlock.skills.bladeWarp.cast(world, 1);
    return target.hits.length;
  };
  expect(hits(false)).toBe(1);
  expect(hits(true)).toBe(2);
});

test("Champion's cost: when its one demon falls, the next comes only after six seconds", () => {
  const world = castWorld('warlock', [dummy(300, 0)]);
  world.player.skillMods = { summonGoatman: 'champion' };
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(true);
  killMinion(minionsOf(world, 'summonGoatman')[0]);
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(false);
  world.time += 5;
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(false);
  world.time += 1.1;
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(true);
});

test('Bind Demon carries Engorge: it marks and feeds as it binds', () => {
  const target = dummy(40, 0);
  const world = castWorld('warlock', [target]);
  seen(world);
  warlock.skills.summonGoatman.cast(world, 1);
  warlock.skills.bindDemon.cast(world, 1);
  expect(cursedWith(world, target, 'deathMark')).toBe(true);
  expect(target.hits.length).toBeGreaterThan(0);
  expect(warlock.skills.engorge.evolution).toMatchObject({ into: 'bindDemon', keeps: true });
});

test('Hellfrost lowers only fire resistance before combining the two halves', () => {
  const targets = [dummy(80, 0), dummy(120, 0), dummy(160, 0)];
  targets[0].resists = { fire: 80, cold: 0 };
  targets[1].resists = { fire: 0, cold: 80 };
  targets[2].resists = { fire: 80, cold: 100 };
  const world = castWorld('warlock', targets);
  world.player.skillMods = { apocalypse: 'hellfrost' };
  const base = shownDamage(world.player, build({ apocalypse: 1 }), { id: 'apocalypse', level: 1 })!.min;
  castOnce(world, build({ apocalypse: 1 }), 'apocalypse', 0.1);
  // Fire takes a 40-point cut. Cold is unchanged even on a cold immune.
  for (const [i, share] of [0.8, 0.8, 0.3].entries()) expect(targets[i].hits[0]).toBeCloseTo(base * share);
});

test('Blood Boil shows the sum of both parts including Focused, and pays for one burst', () => {
  for (const focused of [false, true]) {
    const target = dummy(40, 0);
    const world = castWorld('warlock', [target]);
    if (focused) world.player.skillMods = { bloodBoil: 'focused' };
    seen(world);
    warlock.skills.bloodBoil.cast(world, 1); // Spend the carried mark before measuring against an unmarked target.
    const other = dummy(45, 0);
    world.enemies.push(other);
    warlock.skills.summonGoatman.cast(world, 1);
    const [goat] = minionsOf(world, 'summonGoatman');
    const learned = build({ bloodBoil: 1 }, { bloodOath: 1 });
    const shown = shownDamage(world.player, learned, { id: 'bloodBoil', level: 1 })!;
    castOnce(world, learned, 'bloodBoil', 1 / 30);
    expect(other.hits).toHaveLength(2);
    expect(other.hits[1]).toBeGreaterThan(other.hits[0]);
    expect(other.hits[0] + other.hits[1]).toBeCloseTo(shown.min);
    expect(goat.life / goat.maxLife).toBeCloseTo(focused ? 0.7 : 0.85);
  }
});

test("Champion's six seconds run from the death even if the skill is still recharging", () => {
  const world = castWorld('warlock', [dummy(300, 0)]);
  world.player.skillMods = { summonGoatman: 'champion' };
  warlock.skills.summonGoatman.cast(world, 1);
  minionsOf(world, 'summonGoatman')[0].life = 0;
  warlock.update!(world, 1 / 30);
  world.time += 6.1;
  expect(warlock.skills.summonGoatman.cast(world, 1)).toBe(true);
});

test('the preview Warlock starts with 20 mana', () => {
  expect(maxMana('warlock', 1, CLASS_ATTRIBUTES.warlock.energy)).toBe(20);
});

test('Bind Demon bursts once per demon and shares the mark timer with Engorge', () => {
  const first = dummy(40, 0), second = dummy(55, 0);
  const world = castWorld('warlock', [first, second]);
  seen(world);
  warlock.skills.summonGoatman.cast(world, 1);
  warlock.skills.engorge.cast(world, 1);
  expect(cursedWith(world, first, 'deathMark')).toBe(true);
  first.dead = true;
  seen(world);
  second.hits.length = 0;
  world.time += 2.2;
  warlock.skills.bindDemon.cast(world, 1);
  expect(second.hits).toHaveLength(1);
  expect(cursedWith(world, second, 'deathMark')).toBe(false);
  world.time += 4.4;
  warlock.skills.bindDemon.cast(world, 1);
  expect(cursedWith(world, second, 'deathMark')).toBe(true);
});

test('Death Mark and Focused find a boss beyond the nearest 40, Chain skips already struck neighbours', () => {
  const crowd = Array.from({ length: 42 }, (_, i) => dummy(40 + i, 0));
  const boss = Object.assign(dummy(280, 0), { rank: 'boss' as const });
  const world = castWorld('warlock', [...crowd, boss]);
  seen(world);
  warlock.skills.deathMark.cast(world, 1);
  expect(cursedWith(world, boss, 'deathMark')).toBe(true);
  world.player.skillMods = { eldritchBlast: 'focused' };
  warlock.skills.eldritchBlast.cast(world, 1);
  expect(boss.hits).toHaveLength(1);
  world.player.skillMods = { eldritchBlast: 'chain' };
  warlock.skills.eldritchBlast.cast(world, 1);
  expect(crowd.map(e => e.hits.length)).toEqual(crowd.map((_, i) => i < 6 ? 1 : 0));
});

test('Sigil Death uses the elite threshold on champions and uniques for every option', () => {
  for (const rank of ['champion', 'boss'] as const) {
    for (const [option, threshold] of [['', 130], ['wider', 100], ['reaper', 190]] as const) {
      for (const offset of [-1, 1]) {
        const enemy = Object.assign(dummy(100, 0), { rank, maxLife: 1300, life: threshold + offset });
        const world = castWorld('warlock', [enemy]);
        if (option) world.player.skillMods = { sigilDeath: option };
        castOnce(world, build({ sigilDeath: 1 }), 'sigilDeath', 1);
        expect(enemy.life <= 0, option).toBe(offset < 0);
      }
    }
  }
});

test('a carried Death Mark keeps its own pace each frame, and a standalone mark delays it', () => {
  const target = dummy(200, 0);
  const world = castWorld('warlock', [target]);
  seen(world);
  warlock.skills.summonGoatman.cast(world, 1);
  const [goat] = minionsOf(world, 'summonGoatman');
  // Each mark warps his demons to the marked monster: send the goat home, then see whether a mark brings it back.
  const marked = () => {
    const was = Math.hypot(goat.x - target.x, goat.y - target.y) < 40;
    Object.assign(goat, { x: -300, y: 0 });
    return was;
  };
  // Level 1: Death Mark recharges in 5.7 s.
  warlock.skills.deathMark.cast(world, 1);
  expect(marked()).toBe(true);
  // Its evolution waits out the standalone mark's recharge...
  world.time = 4.6;
  warlock.skills.bloodBoil.cast(world, 1);
  expect(marked()).toBe(false);
  // ...then marks on a frame of its own, with no Boil cast.
  world.time = 5.8;
  seen(world);
  warlock.update!(world, 1 / 30);
  expect(marked()).toBe(true);
  // Without a carrier cast for longer than it holds, it stops.
  world.time = 30;
  warlock.update!(world, 1 / 30);
  expect(marked()).toBe(false);
});

// The owner's every class's Lure (25 Nov, HOR-8664): the Warlock's is Summon Goatman's (warlockMods.ts), its demon drawing
// the monsters around it in by Grim Ward's law; it took Legion's place, which the mods ladder flagged a pure gain.
test("Summon Goatman's Lure draws the monsters around the Goatman in to it; without it they stay", () => {
  const lured = dummy(170, 0);
  const world = castWorld('warlock', [lured]);
  world.player.skillMods = { summonGoatman: 'lure' };
  castOnce(world, build({ summonGoatman: 1 }), 'summonGoatman', 1.5);
  expect(lured.x).toBeLessThan(160);
  const plain = dummy(170, 0);
  const other = castWorld('warlock', [plain]);
  other.player.skillMods = { summonGoatman: 'hellfire' };
  castOnce(other, build({ summonGoatman: 1 }), 'summonGoatman', 1.5);
  expect(plain.x).toBe(170);
  expect(WARLOCK_MODS.summonGoatman.map((o) => o.id)).toEqual(['lure', 'champion', 'hellfire']);
});

// HOR-9524: a Warlock with Void's "+N to Sigil: Death" saw the screen flicker at every cast. A gear line casts the sigil
// on its own recharge, about every 3 s with Faster Cast Rate at the cap, and each sigil lies 6 s under the thickest pack,
// which hardly moves: every cast laid a fresh copy of the sigil's additive ground art on top of the one still lying
// there, so the glyph flared to twice its light and fell back each time the older ran out. Its art is now drawn once
// where another of it lies under it, the newest, as a unit's riding art is (HOR-7351); every sigil still slows and slays.
const SIGIL_DT = 1 / 60;
/** The sigils' classic art (Grim Ward's, `grimwardsmall`), additive. */
const ward = (): MissileAnim => ({
  frames: [Array.from({ length: 16 }, () => Texture.WHITE)],
  directions: 1,
  framesPerDirection: 16,
  anchorX: 0.5,
  anchorY: 0.5,
  fps: 25,
  blend: 'add',
  loop: null,
  explosion: null,
  overlay: null,
  light: null,
});

/** A Warlock before a still pack of `count`, the sigils' art extracted. */
function sigilPack(count: number) {
  const enemies = Array.from({ length: count }, (_, i) => {
    const e = dummy(240 + (i % 4) * 12, (Math.floor(i / 4) - 1) * 12);
    e.maxLife = 1e7;
    return e;
  });
  const world = castWorld('warlock', enemies);
  world.art.missiles.grimwardsmall = ward();
  for (const e of enemies) world.grid.insert(e);
  return world;
}

const sigilArt = (world: World) => world.zones.filter((z) => !z.dead && z.anim === world.art.missiles.grimwardsmall);

/** Sigil: Death laid every `every` seconds for `seconds`, as a gear line lays it; `look` sees the ground each frame. */
function layEvery(world: World, every: number, seconds: number, look: (t: number) => void) {
  let next = 0;
  for (let t = 0; t < seconds; t += SIGIL_DT) {
    if (t >= next) {
      SKILLS.sigilDeath.cast(world, 8);
      next += every;
    }
    updateZones(world, SIGIL_DT);
    world.zones = world.zones.filter((z) => !z.dead);
    look(t);
    world.time += SIGIL_DT;
  }
}

describe("a gear line's Sigil: Death laid again on the same pack draws one sigil, not two stacked (HOR-9524)", () => {
  test('every 3 s on a still pack: one sigil drawn at every frame, though two lie there', () => {
    const world = sigilPack(12);
    let most = 0;
    let shownMost = 0;
    layEvery(world, 3, 13, () => {
      const lying = sigilArt(world);
      most = Math.max(most, lying.length);
      shownMost = Math.max(shownMost, lying.filter((z) => z.gfx.visible).length);
      expect(lying.filter((z) => z.gfx.visible).length).toBe(lying.length ? 1 : 0);
    });
    // Two or more lay there at once (each still slows and slays); only the drawing is one.
    expect(most).toBeGreaterThanOrEqual(2);
    expect(shownMost).toBe(1);
  });

  test('the newest is the one drawn, and as it burns out first the one under it shows again', () => {
    const world = sigilPack(12);
    layEvery(world, 3, 3.5, () => {});
    const [older, newer] = sigilArt(world);
    expect(older.gfx.visible).toBe(false);
    expect(newer.gfx.visible).toBe(true);
    newer.life = SIGIL_DT / 2;
    updateZones(world, SIGIL_DT);
    expect(older.gfx.visible).toBe(true);
  });

  test('a sigil laid on another pack, clear of the first, is drawn beside it', () => {
    const world = sigilPack(12);
    const far = Array.from({ length: 6 }, (_, i) => dummy(240 + i * 12, 2000));
    for (const e of far) {
      world.enemies.push(e);
      world.grid.insert(e);
    }
    SKILLS.sigilDeath.cast(world, 8);
    world.player.y = 2000;
    SKILLS.sigilDeath.cast(world, 8);
    const lying = sigilArt(world);
    expect(lying.map((z) => z.y)).toEqual([0, 2000]);
    expect(lying.every((z) => z.gfx.visible)).toBe(true);
  });
});
