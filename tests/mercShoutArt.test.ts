// HOR-3658: "I can't see the Act V mercenary using his shouts." He cast them, but a hero of another class has only the
// art lent with his picks (Game.borrowGearArt, mercSkillKits), and Battle Cry's and Taunt's marks were the Barbarian's
// always-loaded art, lent to no one: their curse and its ring drew nothing over a Necromancer's monsters. They're lent with
// his picks now (skillArt.ts `lent`). With the extracted missiles.json only.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { hirelingBlows } from '../src/game/classes/barbarian.ts';
import { CLASS_ART, GLOBAL_MISSILES } from '../src/game/classes/skillArt.ts';
import { mercSkillKits } from '../src/game/merc.ts';
import '../src/game/mercs/index.ts';
import { SKILLS } from '../src/game/skills.ts';
import type { World } from '../src/game/types.ts';

const MISSILES = 'public/d2/missiles.json';
const extracted = existsSync(MISSILES);

describe.skipIf(!extracted)("the Act V mercenary's warcries draw over another class's monsters (HOR-3658)", () => {
  const manifest: Record<string, { explosion?: string; overlay?: string }> = extracted ? JSON.parse(readFileSync(MISSILES, 'utf8')) : {};
  /** What's lent with his picks: each skill's own art and its `lent`, with what each bursts into and leaves. */
  const lentWith = (picks: string[]) => {
    const lent = new Set<string>(GLOBAL_MISSILES);
    const queue = mercSkillKits('barbarian', picks).flatMap(([kit, id]) => [...(CLASS_ART[kit.id].skills[id]?.missiles ?? []), ...(CLASS_ART[kit.id].skills[id]?.lent ?? [])]);
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (lent.has(name)) continue;
      lent.add(name);
      for (const link of [manifest[name]?.explosion, manifest[name]?.overlay]) if (link) queue.push(link);
    }
    return lent;
  };
  /** A Necromancer's run with monsters round the mercenary, the art it asks for noted. */
  const necromancers = () => {
    const asked = new Set<string>();
    const world = castWorld('necromancer', [dummy(60, 0), dummy(90, 30), dummy(40, -50)]) as World;
    for (const e of world.enemies) world.grid.insert(e);
    world.art.missiles = new Proxy({}, { get: (_, name) => (typeof name === 'string' && asked.add(name), undefined) });
    return { world, asked };
  };

  test('his Battle Cry fires round him and asks for its mark, which his pick lends', () => {
    const { world, asked } = necromancers();
    expect(hirelingBlows.battleCry(world, 4, 0.4)).toBe(true);
    expect(asked.has('battlecry')).toBe(true);
    expect([...asked].filter((name) => name in manifest && !lentWith(['battleCry']).has(name))).toEqual([]);
  });

  test('his Taunt calls one out and asks for its mark, which his pick lends', () => {
    const { world, asked } = necromancers();
    expect(SKILLS.taunt.cast(world, 4)).toBe(true);
    expect(asked.has('taunt')).toBe(true);
    expect([...asked].filter((name) => name in manifest && !lentWith(['taunt']).has(name))).toEqual([]);
  });

  test('only with the pick: a Barbarian without Battle Cry borrows none of it', () => {
    expect(lentWith(['bash', 'stun']).has('battlecry')).toBe(false);
  });
});
