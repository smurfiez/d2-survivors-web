// An evolved skill's base comes back to the level-up cards (HOR-1073): once Twister has become Tornado, Twister can be
// learned again as a new skill at level 1, in a slot of its own, as a D2 character keeps every skill he learns. It
// never evolves while its evolution is held (into a step the build lacks, it does: HOR-1448). An evolution that carries what its base does (a pack, a boon, an
// armor, a curse, a form: `keeps`) doesn't give it back.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { hardLevel, SKILLS, synergyBonus } from '../src/game/skills.ts';
import { kitFor, ROSTER, type Kit, type SkillId } from '../src/game/classes/index.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { applyChoice, catalystOf, evolutionState, newBuild, openChest, rollChoices, type Build, type Choice } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

const druid = kitFor('druid')!;

/** A build of `kit` at character `level`, holding these skills and passives at these levels. */
function build(kit: Kit, level: number, skills: Partial<Record<SkillId, number>> = {}, passives: Partial<Record<PassiveId, number>> = {}): Build {
  const held = Object.entries(skills) as [SkillId, number][];
  return { ...newBuild(kit), level, skills: held.map(([id, l]) => ({ id, level: l, cooldown: 0 })), passives };
}

/** Every skill card 200 hands offer `b`, as `id:level`. */
function offered(b: Build) {
  seedRandom(7);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) for (const c of rollChoices(b, 3)) if (c.type === 'skill') seen.add(`${c.id}:${c.level}`);
  return seen;
}

const world = () => ({ gold: 0, act: 0, player: newPlayer('druid', {} as HeroView) }) as unknown as World;

describe('an evolved base comes back (HOR-1073)', () => {
  test('a Druid holding Tornado, with a slot free, is offered Twister again at level 1', () => {
    const b = build(druid, 30, { tornado: 1, arcticBlast: 8 }, { frw: 3 });
    expect(offered(b).has('twister:1')).toBe(true);
    // Not while he holds no evolution of it and no Twister: that's the first pick it always was.
    expect(offered(build(druid, 30, { twister: 4, arcticBlast: 8 })).has('twister:1')).toBe(false);
  });

  test('taken, it fills a slot of its own beside its evolution', () => {
    const b = build(druid, 30, { tornado: 1 }, { frw: 3 });
    applyChoice(b, world(), { type: 'skill', id: 'twister', level: 1 } as Choice);
    expect(b.skills.map((s) => `${s.id}:${s.level}`)).toEqual(['tornado:1', 'twister:1']);
  });

  test('maxed beside its catalyst, it never evolves again: no evolution line, no badge, and a chest levels the build instead', () => {
    const b = build(druid, 40, { tornado: 1, twister: 8 }, { frw: 3, cycloneArmor: 1 });
    expect(evolutionState(b, 'twister')).toBeUndefined();
    expect(catalystOf(b, 'twister')).toBeNull();
    // Tornado, with Cyclone Armor, is what a chest evolves: into Hurricane, Twister staying as it is.
    expect(openChest(b, world(), true)[0].text).toBe('Tornado evolved into Hurricane!');
    expect(b.skills.map((s) => s.id)).toEqual(['hurricane', 'twister']);
    // Tornado gone into Hurricane, Twister's next step isn't held any more: the next chest evolves it (HOR-1448).
    expect(openChest(b, world(), true)[0].text).toBe('Twister evolved into Tornado!');
    // Tornado beside Hurricane, what it evolves into, never evolves: the chest after levels the build.
    const lines = openChest(b, world(), true);
    expect(lines.some((l) => /evolved/.test(l.text))).toBe(false);
    expect(b.skills.map((s) => s.id)).toEqual(['hurricane', 'tornado']);
  });

  test('two steps on, the first base comes back, never the evolution between', () => {
    const seen = offered(build(druid, 40, { hurricane: 1 }, { frw: 3, cycloneArmor: 3 }));
    expect(seen.has('twister:1')).toBe(true);
    expect([...seen].some((c) => c.startsWith('tornado:'))).toBe(false);
  });

  test("its levels don't take the evolution's synergy: Twister counts its maximum while it's held again", () => {
    // Tornado and Hurricane take Twister's levels as a synergy (druid.ts): an evolved base counts at its max, held or not.
    expect(hardLevel({ skills: [{ id: 'hurricane', level: 1 }], passives: {} }, 'twister')).toBe(8);
    expect(hardLevel({ skills: [{ id: 'hurricane', level: 1 }, { id: 'twister', level: 2 }], passives: {} }, 'twister')).toBe(8);
    expect(hardLevel({ skills: [{ id: 'twister', level: 2 }], passives: {} }, 'twister')).toBe(2);
  });

  test("an evolution that carries its base's doing doesn't give it back: Raven's pack, Oak Sage's spirit, the Werewolf", () => {
    const seen = offered(build(druid, 30, { summonSpiritWolf: 1, heartOfWolverine: 1, fury: 1 }, { ravenlore: 3, spiritKeeper: 3, feralRage: 3 }));
    for (const id of ['raven', 'oakSage', 'wearwolf']) expect(seen.has(`${id}:1`), id).toBe(false);
  });

  test('every class: each base that comes back is a base, never an evolution, and comes back at level 1 only', () => {
    for (const { id: cls } of ROSTER) {
      const kit = kitFor(cls);
      if (!kit) continue;
      for (const id of Object.keys(kit.skills) as SkillId[]) {
        const evolution = SKILLS[id].evolution;
        if (!evolution || SKILLS[id].evolved) continue;
        const b = build(kit, 60, { [evolution.into]: 1 });
        const back = [...offered(b)].filter((c) => c.startsWith(`${id}:`));
        expect(back, `${cls} ${id}`).toEqual(evolution.keeps ? [] : [`${id}:1`]);
      }
    }
  });
});

// HOR-1448: Fire Bolt → Fire Ball → Meteor, then Fire Bolt learned again and maxed beside Warmth: it never evolved,
// because the build held something along its chain (Meteor). But what it evolves into, Fire Ball, wasn't held, and a
// D2 Sorceress holds Fire Bolt, Fire Ball and Meteor at once. A base held again evolves into its next step when the
// build doesn't hold that step; never into one it holds (Twister beside Tornado stays Twister).
describe('a base held again evolves into a step its build lacks (HOR-1448)', () => {
  const sorceress = kitFor('sorceress')!;
  const sorcWorld = () => ({ gold: 0, act: 0, player: newPlayer('sorceress', {} as HeroView) }) as unknown as World;

  test("the player's Sorceress: Fire Bolt 8 beside Meteor and Warmth evolves into Fire Ball, and Meteor stays", () => {
    const b = build(sorceress, 46, { meteor: 1, staticField: 8, fireBolt: 8 }, { warmth: 5, enchant: 5 });
    expect(evolutionState(b, 'fireBolt')).toMatchObject({ into: 'fireBall', ready: true });
    expect(catalystOf(b, 'fireBolt')).toEqual({ id: 'warmth', held: true });
    expect(openChest(b, sorcWorld(), true)[0].text).toBe('Fire Bolt evolved into Fire Ball!');
    expect(b.skills.map((s) => s.id)).toEqual(['meteor', 'staticField', 'fireBall']);
    // Fire Ball beside Meteor, what it evolves into, never evolves again; Fire Bolt can come back once more.
    expect(evolutionState(b, 'fireBall')).toBeUndefined();
    expect(offered({ ...b, skills: b.skills.slice(0, 2) }).has('fireBolt:1')).toBe(true);
  });

  test('Twister beside Hurricane evolves into Tornado; beside Tornado it never evolves', () => {
    const b = build(druid, 40, { hurricane: 1, twister: 8 }, { frw: 3, cycloneArmor: 3 });
    expect(openChest(b, world(), true)[0].text).toBe('Twister evolved into Tornado!');
    expect(b.skills.map((s) => s.id)).toEqual(['hurricane', 'tornado']);
    expect(evolutionState(b, 'tornado')).toBeUndefined();
    expect(evolutionState(build(druid, 40, { tornado: 1, twister: 8 }, { frw: 3 }), 'twister')).toBeUndefined();
  });

  test("its synergy to the evolutions stays at its max: held again, maxed or evolved, it adds nothing (HOR-1456)", () => {
    const meteor = (skills: Partial<Record<SkillId, number>>) =>
      synergyBonus('meteor', { skills: (Object.entries(skills) as [SkillId, number][]).map(([id, level]) => ({ id, level })), passives: {} });
    const full = meteor({ meteor: 1 });
    expect(full).toBeGreaterThan(0);
    expect(meteor({ meteor: 1, fireBolt: 1 })).toBe(full);
    expect(meteor({ meteor: 1, fireBolt: 8 })).toBe(full);
    expect(meteor({ meteor: 1, fireBall: 1 })).toBe(full);
  });
});
