// The hero damage diff (HOR-6469, tools/harness/heroDamage.ts): the game's functions it reads a hero with are where it
// looks for them, its rebuild of each fixed Terror hero (her level, her skills' damage, the same each time), and how it
// weighs two reads into her damage's ratio and a class's. That the rebuild matches the game's own screen is checked by
// the tool itself (hero-damage.ts --parity, booting the game), as a test can't boot it.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extracted, loadD2 } from './classArena.ts';
import { byClass, compareHeroes, GAME_MODULES, heroKey, readHero, type HeroRead, type Modules, type SkillRead } from '../tools/harness/heroDamage.ts';
import { campSelf, loadSave } from '../src/game/meta.ts';
import { saveKeys } from '../src/game/saveMode.ts';

async function modules(): Promise<Modules> {
  const m: Modules = {};
  for (const mod of GAME_MODULES) {
    // One the game doesn't have yet (or any more) is read around, as hero-damage.ts reads an older commit.
    if (mod.optional && !existsSync(`.${mod.path}`)) continue;
    const loaded = await import(/* @vite-ignore */ `..${mod.path}`);
    for (const name of mod.names) m[name] = loaded[name];
  }
  return m;
}

describe("the hero damage diff's read", () => {
  it('finds every function it reads a hero with in the game, by its name (an optional one read around)', async () => {
    const m = await modules();
    const missing = GAME_MODULES.filter((mod) => !mod.optional).flatMap((mod) => mod.names.filter((name) => typeof m[name] !== 'function').map((name) => `${mod.path} ${name}`));
    expect(missing).toEqual([]);
  });

  it.skipIf(!extracted)('rebuilds each fixed Terror hero at her level, with her skills, the same each time', async () => {
    loadD2();
    const m = await modules();
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress']) {
      const text = JSON.stringify(JSON.parse(readFileSync(`tools/harness/heroes/${cls}-terror.json`, 'utf8')).checkpoint);
      const read = () => {
        localStorage.setItem(saveKeys().save, text);
        return readHero(m, loadSave(cls as never), cls, cls);
      };
      const hero = read();
      localStorage.setItem(saveKeys().save, text);
      expect(hero.level, cls).toBe(campSelf(loadSave(cls as never), cls as never)!.run.level);
      expect(hero.skills.some((s) => (s.perSecond ?? 0) > 0), cls).toBe(true);
      for (const s of hero.skills) {
        expect(Number.isFinite(s.min) && Number.isFinite(s.max) && s.min <= s.max, `${cls} ${s.id}`).toBe(true);
        if (s.physical !== null) expect(s.physical, `${cls} ${s.id}`).toBeGreaterThanOrEqual(0);
      }
      // Nothing of one read stays for the next (a gear aura, a passive, a weapon's noted shares).
      expect(read(), cls).toEqual(hero);
    }
  });
});

const skill = (id: string, perSecond: number | null): SkillRead => ({ id, name: id, element: 'physical', level: 20, min: 1, max: 2, hits: 1, rate: 1, recharge: 1, crit: 0, perSecond, physical: 1 });
const hero = (id: string, skills: SkillRead[]): HeroRead => ({ id, cls: id.split('-')[0], archetype: '', level: 99, speed: { ias: null, fcr: null, gearFcr: null, weaponSpeed: null, castShare: null, attackShare: null }, skills });

describe("the hero damage diff's comparison", () => {
  it('reads a hero once, whatever her step or tier', () => {
    expect(heroKey('barbarian-deep2-x1.15')).toBe('barbarian-deep2');
    expect(heroKey('druid-fury-t100-solo')).toBe('druid-fury');
    expect(heroKey('paladin-t30-2')).toBe('paladin-t30-2');
  });

  it("weighs each skill by its share of her live damage, the sources the read doesn't hold left out", () => {
    const a = [hero('barbarian-deep1', [skill('frenzy', 100), skill('whirlwind', 50), skill('stun', 10)])];
    const b = [hero('barbarian-deep1', [skill('frenzy', 200), skill('whirlwind', 50), skill('stun', 10)])];
    const live = new Map([['barbarian-deep1', [['frenzy', 30], ['whirlwind', 10], ['crushing blow', 60]] as [string, number][]]]);
    const [h] = compareHeroes(a, b, live);
    expect(h.weighedBy).toBe('live');
    expect(h.covered).toBeCloseTo(0.4);
    // Frenzy ×2 at 3 parts, Whirlwind ×1 at 1: ×1.75.
    expect(h.ratio).toBeCloseTo(1.75);
    expect(h.skills.map((s) => s.id)).toEqual(['frenzy', 'whirlwind', 'stun']);
  });

  it("weighs by her damage a second on a where her live sources name none of her skills, and keeps a hero one side can't read", () => {
    const a = [hero('druid-deep1', [skill('fury', 300), skill('tornado', 100)]), { id: 'druid-deep2', error: 'no druid' }];
    const b = [hero('druid-deep1', [skill('fury', 150), skill('tornado', 100)]), hero('druid-deep2', [skill('fury', 1)])];
    const [one, two] = compareHeroes(a, b);
    expect(one.weighedBy).toBe('a');
    // Fury ×0.5 at 3/4 of her damage, Tornado ×1 at 1/4: ×0.625.
    expect(one.ratio).toBeCloseTo(0.625);
    expect(two.ratio).toBeNull();
    expect(two.error).toBe('a: no druid');
  });

  it("gives a class its heroes' middle ratio and their range", () => {
    const a = ['amazon-deep1', 'amazon-deep2', 'amazon-deep3'].map((id) => hero(id, [skill('strafe', 100)]));
    const b = [hero('amazon-deep1', [skill('strafe', 90)]), hero('amazon-deep2', [skill('strafe', 110)]), hero('amazon-deep3', [skill('strafe', 130)])];
    expect(byClass(compareHeroes(a, b))).toEqual([{ cls: 'amazon', heroes: 3, median: 1.1, min: 0.9, max: 1.3 }]);
  });
});
