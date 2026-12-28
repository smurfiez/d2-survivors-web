// HOR-832: a skill gear casts (a proc, a charge) draws as the skill does. A hero of another class has only the art
// borrowing lends her (classes/art.ts borrow): the skill's own (skillArt.ts `missiles`, with what each bursts into and
// leaves) and what it draws of its class's always set (`lent`). Every skill a unique casts, cast as gear casts it, asks
// for no missile art past those: Zakarum's Hand's Blizzard rained no shards on an Amazon, its shards being in the
// Sorceress's always set. With the extracted tables only (public/d2's itemstats.json and missiles.json).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, slain } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { kitFor, ROSTER, type SkillId } from '../src/game/classes/index.ts';
import { CLASS_ART, GLOBAL_MISSILES } from '../src/game/classes/skillArt.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { SKILLS } from '../src/game/skills.ts';
import { VETTED_SKILLS } from '../src/game/siege/boons.ts';
import type { World } from '../src/game/types.ts';

const STATS = 'public/d2/itemstats.json';
const MISSILES = 'public/d2/missiles.json';
const extracted = existsSync(STATS) && existsSync(MISSILES);
const DT = 1 / 60;

/** skills.txt's name as this game's ids go (itemStats.ts camelCase). */
const idOf = (skill: string) => {
  const id = skill.replace(/[^A-Za-z ]/g, '').replace(/ (\w)/g, (_, c: string) => c.toUpperCase());
  return id.charAt(0).toLowerCase() + id.slice(1);
};

describe.skipIf(!extracted)("gear's skills draw with the art they're lent (HOR-832)", () => {
  const stats = extracted ? JSON.parse(readFileSync(STATS, 'utf8')) : { uniques: {}, skills: {} };
  const manifest: Record<string, { explosion?: string; overlay?: string }> = extracted ? JSON.parse(readFileSync(MISSILES, 'utf8')) : {};
  // Every skill of this game's a unique casts: on striking, on attack, when struck, or by its charges.
  const cast = new Set<SkillId>();
  for (const unique of Object.values<{ props: { par?: number; stats: { stat: string }[] }[] }>(stats.uniques)) {
    for (const prop of unique.props) {
      if (!prop.stats.some((s) => /^item_(skillon(hit|attack|gethit)|charged_skill)$/.test(s.stat))) continue;
      const id = idOf(stats.skills[prop.par!]?.skill ?? '');
      if (id in SKILLS) cast.add(id as SkillId);
    }
  }

  // And The Siege's boons (HOR-8155): another class's skill worn as an oskill line (HOR-8756: Guided Arrow on a Druid
  // flew as the placeholder orb, its arrow in the Amazon's always set and lent to no one).
  for (const id of VETTED_SKILLS) cast.add(id);

  test('uniques cast Blizzard and dozens more', () => {
    expect(cast.has('blizzard')).toBe(true);
    expect(cast.size).toBeGreaterThan(30);
  });

  test.each([...cast].sort())('%s asks for no missile art borrowing leaves out', (id) => {
    const cls = ROSTER.find(({ id: c }) => Object.hasOwn(kitFor(c)!.skills, id))!.id;
    const art = CLASS_ART[cls].skills[id];
    const lent = new Set<string>(GLOBAL_MISSILES);
    const queue = [...(art?.missiles ?? []), ...(art?.lent ?? [])];
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (lent.has(name)) continue;
      lent.add(name);
      for (const link of [manifest[name]?.explosion, manifest[name]?.overlay]) if (link) queue.push(link);
    }
    const asked = new Set<string>();
    for (const seed of [1, 2, 3]) {
      seedRandom(seed);
      const world = castWorld(cls, [dummy(120, 0), dummy(160, 30), dummy(90, -40), slain(130, 10, 100)]) as World;
      world.art.missiles = new Proxy({}, { get: (_, name) => (typeof name === 'string' && asked.add(name), undefined) });
      world.element = SKILLS[id].element;
      world.source = `gear ${id}`;
      // The monsters in the grid before the cast, as a run's are: a curse finds its target there (HOR-6488: with none,
      // a curse laid nothing, and its overlay, never lent, went unseen).
      for (const e of world.enemies) world.grid.insert(e);
      SKILLS[id].cast(world, 1);
      const update = kitFor(cls)!.update;
      for (let t = 0; t < 5; t += DT) {
        world.grid.clear();
        for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
        updateProjectiles(world, DT);
        updateRings(world, DT);
        updateZones(world, DT);
        update?.(world, DT);
        world.time += DT;
        runTimers(world);
      }
    }
    expect([...asked].filter((name) => name in manifest && !lent.has(name))).toEqual([]);
  });
});
