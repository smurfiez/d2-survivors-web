// HOR-963: the death screen and the REPORT say what killed the hero: the monster, its skill or missile, the element,
// the life it took, a one-shot, and a burst of her last seconds.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { takeHit } from '../src/game/combat.ts';
import { deathCause, deathLines, describeDeath, missileSkill, noteHit, notePoison, resurrectCauseLine, struckBy, type Blow, type DeathCause } from '../src/game/deathCause.ts';
import { updateHostileMissiles } from '../src/game/monsterMissiles.ts';
import { afflict, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import type { Enemy, HostileMissile, World } from '../src/game/types.ts';

/** A monster of kind `kind`, ranked and named as the game spawns one. */
function monster(kind: string, rank: Enemy['rank'] = 'normal', name: string | null = null, mods: string[] = []) {
  const e = dummy(40, 0);
  return Object.assign(e, { rank, name, mods, type: { ...e.type, name: kind } }) as Enemy;
}

/** A sorceress of `life` at the origin, with no resistances, in a world whose missiles need no art. */
function hero(life = 600) {
  const world = castWorld('sorceress', []);
  Object.assign(world, { monsters: { hold() {}, missileInfo: () => null } });
  world.player.maxLife = life;
  world.player.life = life;
  world.player.resist = {};
  return world;
}

/** Runs the world on by `seconds`. */
const wait = (world: World, seconds: number) => (world.time += seconds);

const korean = new Translator([ko as Record<string, string>]);
const simplified = new Translator([zh as Record<string, string>]);
const traditional = new Translator([zhTW as Record<string, string>]);

describe('what killed the hero', () => {
  test("a melee blow: its parts in one frame are one blow, by the monster's own name", () => {
    const world = hero();
    const bishibosh = monster('Fallen Shaman', 'boss', 'Bishibosh', ['fire']);
    // A swing and its Fire Enchanted share land together, as enemies.ts strike() deals them.
    struckBy(bishibosh);
    takeHit(world, 150, true);
    takeHit(world, 50, false, 'fire');
    const cause = deathCause(world)!;
    expect(cause.blow.who).toBe('Bishibosh');
    expect(cause.blow.rank).toBe('unique');
    expect(cause.blow.amount).toBeCloseTo(600 - world.player.life, 6);
    expect(cause.blow.element).toBe('physical');
    expect(Object.keys(cause.blow.parts).sort()).toEqual(['fire', 'physical']);
    expect(deathLines(cause)).toEqual([`Slain by Bishibosh: ${Math.round(cause.blow.amount)} physical damage`]);
    expect(describeDeath(cause)).toMatch(/^-0\.0s Bishibosh \(unique; fire\): \d+ physical \+ \d+ fire \(life 600\/600\)/);
  });

  test('a missile: its skill by name, its shooter, and a one-shot said', () => {
    const world = hero(400);
    const knight = monster('Oblivion Knight', 'boss', 'Lord De Seis');
    world.hostiles.push({
      name: 'monbonespirit',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 6,
      damage: 300,
      effect: null,
      life: 5,
      age: 0,
      jitter: false,
      guided: null,
      retarget: 0,
      owner: knight,
      shooter: knight,
      mods: [],
      magic: true,
      anim: null,
      dead: false,
      sprite: { destroy() {}, position: { set() {} }, texture: Texture.EMPTY },
    } as unknown as HostileMissile);
    updateHostileMissiles(world, 1 / 60);
    const cause = deathCause(world)!;
    expect(cause.blow).toMatchObject({ who: 'Lord De Seis', what: 'Bone Spirit', element: 'magic' });
    const lines = deathLines(cause);
    expect(lines).toEqual([`Slain by Lord De Seis's Bone Spirit: ${Math.round(cause.blow.amount)} magic damage`, 'One blow took more than half your life']);
    expect(describeDeath(cause)).toContain('ONE-SHOT');
    // In Korean, D2R's words, the number after its element as D2R puts it.
    expect(korean.translate(lines[0])).toBe(`군주 사이스의 뼈 영혼에 쓰러졌습니다: 마법 피해 ${Math.round(cause.blow.amount)}`);
    expect(korean.translate(lines[1])).toBe('한 번의 공격에 생명력의 절반 이상을 잃었습니다');
  });

  test("a burst: her last seconds' hits, told when they took far more than the blow", () => {
    const world = hero(600);
    const shamans = monster('Fallen Shaman');
    // An early hit, out of the window by the end: not counted.
    struckBy(shamans, missileSkill('fireball'));
    takeHit(world, 100, false, 'fire');
    wait(world, 5);
    for (let i = 0; i < 5; i++) {
      takeHit(world, 80, false, 'fire');
      wait(world, 0.4);
    }
    const cause = deathCause(world)!;
    expect(cause.recent).toHaveLength(5);
    expect(cause.blow.what).toBe('Fire Ball');
    const lines = deathLines(cause);
    expect(lines[0]).toBe("Slain by Fallen Shaman's Fire Ball: 80 fire damage");
    expect(lines[1]).toBe('You took 400 damage in the last 2 seconds');
    expect(korean.translate(lines[1])).toBe('마지막 2초 동안 피해를 400 받았습니다');
    // A blow that alone took most of it: no burst line, a one-shot's.
    const one = hero(600);
    struckBy(monster('Blood Lord', 'champion'));
    takeHit(one, 20, true);
    takeHit(one, 1, true);
    wait(one, 0.5);
    takeHit(one, 400, true);
    expect(deathLines(deathCause(one)!)).toEqual(['Slain by Blood Lord: 400 physical damage', 'One blow took more than half your life']);
  });

  test('a volley: bolts from several monsters in one frame are a blow each, not one of their sum (HOR-2823)', () => {
    // The Discord report: a level-88 Necromancer at 71% lightning resistance in a continued Hell's City of the Damned,
    // "Slain by Damned: 2,285 lightning damage. One blow took more than half your life." A Damned's bolt there is 729
    // lightning (D2's 150-188 at level 84, DAMAGE_PER_D2, /players 8), 211 through her 71%: eleven of them land at once.
    const world = hero(1974);
    world.player.resist = { lightning: 71 };
    const bolt = (shooter: Enemy) =>
      ({
        name: 'bighead5',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 6,
        damage: 0,
        effect: { type: 'ltng', damage: 729, duration: 0 },
        life: 5,
        age: 0,
        jitter: false,
        guided: null,
        retarget: 0,
        owner: shooter,
        shooter,
        mods: [],
        magic: false,
        anim: null,
        dead: false,
        sprite: { destroy() {}, position: { set() {} }, texture: Texture.EMPTY },
      }) as unknown as HostileMissile;
    const damned = Array.from({ length: 11 }, () => monster('Damned'));
    world.hostiles.push(...damned.map(bolt));
    updateHostileMissiles(world, 1 / 60);
    const cause = deathCause(world)!;
    expect(cause.recent).toHaveLength(11);
    expect(cause.blow).toMatchObject({ who: 'Damned', what: null, element: 'lightning' });
    expect(cause.blow.amount).toBeCloseTo(729 * 0.29, 6);
    // What it was: one bolt, and the volley's 2,326 in the last second, not a one-shot of 2,326.
    expect(deathLines(cause)).toEqual(['Slain by Damned: 211 lightning damage', 'You took 2,326 damage in the last second']);
    expect(describeDeath(cause)).not.toContain('ONE-SHOT');
    // One monster's shots in one frame (a unique's Multiple Shots) are still its one blow.
    const one = hero(1974);
    one.player.resist = { lightning: 71 };
    const unique = monster('Damned', 'boss', 'Doom Spark');
    one.hostiles.push(bolt(unique), bolt(unique), bolt(unique));
    updateHostileMissiles(one, 1 / 60);
    expect(deathCause(one)!.recent).toHaveLength(1);
    expect(deathCause(one)!.blow.amount).toBeCloseTo(3 * 729 * 0.29, 6);
  });

  test("poison: a dose's ticks together, put down to what laid it, never a one-shot", () => {
    const world = hero(300);
    struckBy(monster('Andariel', 'actBoss', 'Andariel'));
    afflict(world, { type: 'pois', damage: 60, duration: 4 });
    // A plain blow from someone else in between doesn't take it from her.
    struckBy(monster('Dark Archer'));
    takeHit(world, 10, true);
    for (let t = 0; t < 4; t += 1 / 60) {
      const ticked = updatePlayerAfflictions(world, 1 / 60);
      notePoison(world, ticked);
      world.player.life -= ticked;
      wait(world, 1 / 60);
    }
    const cause = deathCause(world)!;
    expect(cause.blow).toMatchObject({ who: 'Andariel', what: 'poison', element: 'poison', poison: true });
    expect(cause.blow.amount).toBeCloseTo(240, 0);
    const lines = deathLines(cause);
    expect(lines[0]).toBe("Slain by Andariel's poison: 240 poison damage");
    expect(korean.translate(lines[0])).toBe('안다리엘의 독에 쓰러졌습니다: 독 피해 240');
  });

  test("her own Sacrifice is never what killed her", () => {
    const world = hero();
    struckBy(monster('Zombie'));
    takeHit(world, 30, true);
    wait(world, 0.1);
    // classes/paladin.ts sacrificeLife's note.
    noteHit(world, 20, 'physical', true);
    const cause = deathCause(world)!;
    expect(cause.blow.who).toBe('Zombie');
    expect(cause.recent.map((b) => b.what)).toEqual([null, 'Sacrifice']);
  });
});

describe('the cause line for a resurrect', () => {
  const cause = (blow: Partial<Blow>): DeathCause => {
    const full = {
      who: null,
      rank: null,
      mods: [],
      what: null,
      unit: null,
      t: 0,
      amount: 100,
      element: 'physical',
      parts: { physical: 100 },
      life: 1,
      maxLife: 600,
      ...blow,
    } as Blow;
    return { blow: full, recent: [full], at: 0 };
  };

  test('a plain blow names the monster alone', () => {
    expect(resurrectCauseLine(cause({ who: 'Bishibosh', amount: 200 }))).toBe('Took 200 physical damage from Bishibosh');
  });

  test("a monster's skill names the shooter's skill, and a number takes D2's commas", () => {
    expect(resurrectCauseLine(cause({ who: 'Lord De Seis', what: 'Bone Spirit', element: 'magic', amount: 1280 }))).toBe(
      "Took 1,280 magic damage from Lord De Seis's Bone Spirit",
    );
  });

  test('a missile of no named skill names only its shooter', () => {
    expect(resurrectCauseLine(cause({ who: 'Damned', what: null, element: 'lightning', amount: 211 }))).toBe('Took 211 lightning damage from Damned');
  });

  test('poison names the poisoner and poison', () => {
    expect(resurrectCauseLine(cause({ who: 'Andariel', what: 'poison', element: 'poison', amount: 240 }))).toBe(
      "Took 240 poison damage from Andariel's poison",
    );
  });

  test('an unknown source falls back to its skill, or a monster', () => {
    expect(resurrectCauseLine(cause({ who: null, what: null, element: 'fire', amount: 50 }))).toBe('Took 50 fire damage from a monster');
    expect(resurrectCauseLine(cause({ who: null, what: 'Bone Spirit', element: 'magic', amount: 75 }))).toBe(
      'Took 75 magic damage from Bone Spirit',
    );
  });

  test('the cause line reads in Korean, Simplified and Traditional Chinese', () => {
    const skill = resurrectCauseLine(cause({ who: 'Lord De Seis', what: 'Bone Spirit', element: 'magic', amount: 412 }));
    expect(korean.translate(skill)).toBe('군주 사이스의 뼈 영혼에 마법 피해를 412 받았습니다');
    expect(simplified.translate(skill)).toBe('受到希斯王的骨灵造成的 412 点魔法伤害');
    expect(traditional.translate(skill)).toBe('受到迪塞斯勳爵的骸骨之魂造成的 412 點魔法傷害');
    const plain = resurrectCauseLine(cause({ who: 'Andariel', what: null, element: 'poison', amount: 240 }));
    expect(korean.translate(plain)).toBe('안다리엘에게 독 피해를 240 받았습니다');
    expect(simplified.translate(plain)).toBe('受到安达莉尔造成的 240 点毒素伤害');
    expect(traditional.translate(plain)).toBe('受到安達莉爾造成的 240 點劇毒傷害');
  });
});
