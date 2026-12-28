// HOR-4942: the depth test's heroes (tools/harness/depthRows.ts depthHero): every archetype of the ladder put on its
// class's fixed Terror hero is a kept hero the game reads (resume.ts readKept), holding the ladder's build and kit.
// With DEPTH_HEROES_OUT set (tools/harness/depth.ts), it writes them there, one file an archetype, at DEPTH_LEVEL.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { extracted, gearOf, mercEndgame } from './classArena.ts';
import { readMercSpec, TEMPLATE } from '../src/game/hire.ts';
import { ACCESSORIES, ARCHETYPES, learnedAt, STAGES, type Archetype } from '../tools/balance/ladder.ts';
import { atTier, depthHero, depthRowOf, TIER_SECONDS, varied, VARIANTS, type DepthBuild, type DepthVariant } from '../tools/harness/depthRows.ts';
import type { CheckpointFile } from '../tools/harness/checkpoints.ts';
import { readKept } from '../src/game/resume.ts';
import { heroMagicFind } from '../src/game/meta.ts';
import { withoutMagicFindRanks } from '../tools/harness/luckRows.ts';
import { makeUberCharm } from '../src/game/items.ts';
import { seedRandom } from './random.ts';
import { xpForLevel } from '../src/game/experience.ts';
import { TIER_TIME_LIMIT } from '../src/leaderboard/rules.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { PassiveId, SkillId } from '../src/game/classes/index.ts';

const HEROES = 'tools/harness/heroes';
const CLASSES = [...new Set(ARCHETYPES.map((a) => a.cls))];
const base = (cls: string): CheckpointFile => JSON.parse(readFileSync(join(HEROES, `${cls}-terror.json`), 'utf8'));
const TERROR = STAGES.find((s) => s.id === 'terror4')!;

/** Every class's Charsi's ranks the same: each ware at the most any fixed hero holds of it. */
function ranks() {
  const out: Record<string, number> = {};
  for (const cls of CLASSES) for (const [id, n] of Object.entries(base(cls).checkpoint.ranks as Record<string, number>)) out[id] = Math.max(out[id] ?? 0, n);
  return out;
}

/** `a` as the ladder's Terror stage holds it, on its class's fixed hero, at `level`, with `variant`'s change. */
function heroOf(a0: Archetype, level: number, belt: unknown, r: Record<string, number>, variant?: DepthVariant) {
  const a = { ...a0, skills: varied(a0.skills, variant?.skills) as SkillId[], passives: varied(a0.passives, variant?.passives) as PassiveId[] };
  const learned = learnedAt(a, TERROR);
  const kit = gearOf({ ...ACCESSORIES.terror[a.caster ? 'caster' : 'fighter'], ...a.weapons.terror, ...variant?.gear });
  const dexterity = variant?.dexterity && a.stat === 'strength' && (kit as { shield?: { type: string } }).shield?.type === 'shield' ? variant.dexterity : undefined;
  const build: DepthBuild = { cls: a.cls, id: a.id, stat: a.stat, skills: learned.skills.map((s) => ({ id: s.id, level: s.level })), passives: learned.passives as Record<string, number>, ...(dexterity && { dexterity }) };
  const stamp = { commit: 'test', hero: '', world: '' } as never;
  const file = depthHero(base(a.cls), build, kit as Record<string, unknown>, { level, xp: xpForLevel(level), ranks: r, belt, stamp });
  if (variant?.torch) file.checkpoint.charmsByClass[a.cls] = [{ ...torchOf(a.cls), at: { x: 0, y: 0 } }];
  return { build, kit, file };
}

/** D2's class order (charstats.txt), which a randclassskill's param counts in (itemStats.ts D2_CLASSES). */
const D2_ORDER = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'];

/** The Torch's middle roll of its +10-20 to all attributes and to all resistances. */
const TORCH_MIDDLE = 15;

/**
 * A Hellfire Torch of `cls`'s own (HOR-6202, VARIANTS.torch), as the game rolls one: the first of the seeded rolls whose
 * class is hers and whose attributes and resistances are both the middle of their range, so every class's is alike.
 * Rolled whole, its stats, mods and seed agree (its class can't be set after the roll: its mods are made from it).
 */
function torchOf(cls: string) {
  const want = D2_ORDER.indexOf(cls);
  for (let seed = 1; seed < 100_000; seed++) {
    seedRandom(seed);
    const torch = makeUberCharm('Hellfire Torch', 110);
    const value = (stat: string) => torch.stats?.find((s) => s.stat === stat);
    if (value('item_addclassskills')?.param === want && value('strength')?.value === TORCH_MIDDLE && value('fireresist')?.value === TORCH_MIDDLE) return torch;
  }
  throw new Error(`no Torch of ${cls} with the middle rolls`);
}

const belt = () => base('paladin').checkpoint.heroes.paladin.kept.world.belt;

describe.skipIf(!extracted)("the depth test's heroes (HOR-4942)", () => {
  test("every archetype's hero is a kept hero the game reads, with the ladder's skills, passives and kit", { timeout: 120_000 }, () => {
    const r = ranks();
    for (const a of ARCHETYPES) {
      const { build, kit, file } = heroOf(a, 99, belt(), r);
      const save = file.checkpoint;
      const kept = readKept(save.heroes[a.cls].kept, a.cls as ClassName);
      expect(kept, `${a.cls} ${a.id}`).not.toBeNull();
      expect(kept!.build.level).toBe(99);
      expect(kept!.build.skills.map((s) => [s.id, s.level])).toEqual(build.skills.map((s) => [s.id, s.level]));
      expect(kept!.build.passives).toEqual(build.passives);
      expect(Object.keys(save.equippedByClass[a.cls]).sort()).toEqual(Object.keys(kit).sort());
      expect(save.charmsByClass[a.cls]).toEqual([]);
      expect(save.mercs?.[a.cls]).toBeUndefined();
      expect(save.ranks).toEqual(r);
    }
  });

  test("a variant's change: its unique in the kit, its skills and passives in the build, still a hero the game reads", () => {
    const zealot = ARCHETYPES.find((a) => a.id === 'zealot')!;
    for (const [name, v] of Object.entries(VARIANTS)) {
      const { build, kit, file } = heroOf(zealot, 99, belt(), ranks(), v);
      expect(readKept(file.checkpoint.heroes.paladin.kept, 'paladin'), name).not.toBeNull();
      for (const [slot, [unique]] of Object.entries(v.gear ?? {})) expect((kit as Record<string, { name: string }>)[slot].name).toBe(unique);
      for (const id of v.skills?.drop ?? []) expect(build.skills.map((s) => s.id)).not.toContain(id);
      for (const id of v.passives?.drop ?? []) expect(build.passives).not.toHaveProperty(id);
    }
    expect(varied(['a', 'b', 'c'], { drop: ['b'], add: ['d', 'a'] })).toEqual(['a', 'c', 'd']);
    // The Torch's (HOR-6202): in the Charms window, its +3 her own class's, the same roll for every class.
    const torch = heroOf(zealot, 99, belt(), ranks(), VARIANTS.torch).file.checkpoint.charmsByClass.paladin;
    expect(torch).toHaveLength(1);
    expect(torch[0].name).toBe('Hellfire Torch');
    expect(torch[0].stats.find((s: { stat: string }) => s.stat === 'item_addclassskills')).toMatchObject({ param: 3, value: 3 });
    // Its mods say the same class: a roll, not a stat set after it.
    expect(torch[0].mods.find((m: { stat: string }) => m.stat.startsWith('classskills'))).toEqual({ stat: 'classskills3', value: 3 });
    expect(torch[0].mods.find((m: { stat: string }) => m.stat === 'strength')).toEqual({ stat: 'strength', value: 15 });
  });

  test('a tier opens alone, its one offer in the act given', () => {
    const data = atTier(base('amazon'), 'amazon', 60, 2);
    expect(data.checkpoint.terror.amazon).toMatchObject({ open: 60, best: 59, cleared: 59, offers: [{ tier: 60, act: 2, affixes: [] }, { tier: 60, act: 2 }, { tier: 60, act: 2 }] });
  });

  test("an uber's tier opens as its offer, its act the uber's (HOR-6202)", () => {
    expect(atTier(base('amazon'), 'amazon', 30, 2, 'sands').checkpoint.terror.amazon.offers[0]).toEqual({ tier: 30, act: 1, affixes: [], uber: 'sands' });
    expect(atTier(base('amazon'), 'amazon', 30, 2, 'tristram').checkpoint.terror.amazon.offers[0]).toEqual({ tier: 30, act: 0, affixes: [], finale: true });
  });

  test("a run's row: a time-up is no death, a last Resurrect's is", () => {
    expect(TIER_SECONDS).toBe(TIER_TIME_LIMIT);
    const meta = { way: 'off' as const, archetype: 'zealot', cls: 'paladin', tier: 100, seed: 1 };
    const record = (deaths: number[], end: number) => ({ realSeconds: 1, end: { reason: 'died', time: 1000 + end }, tiers: [{ start: 1000, end: 1000 + end, kills: 600, outcome: 'died' }], probe: { deaths: deaths.map((t) => ({ t: 1000 + t, killer: 'x', cause: { who: 'Death Lord', what: null, element: 'fire', rank: 'champion', oneShot: true } })), acts: [] } });
    const timeUp = depthRowOf(meta, record([120, 300], 600) as never);
    expect(timeUp).toMatchObject({ outcome: 'over', deaths: 2, firstDeath: 120, kpm: 60 });
    const dead = depthRowOf(meta, record([120, 300], 300) as never);
    expect(dead).toMatchObject({ outcome: 'died', deaths: 2, firstDeath: 120 });
    expect(dead.killers[0]).toEqual({ who: 'Death Lord', what: null, element: 'fire', rank: 'champion', oneShot: true });
  });
});

const out = process.env.DEPTH_HEROES_OUT;
test.skipIf(!out || !extracted)("the depth test's heroes, written", { timeout: 600_000 }, () => {
  const level = Number(process.env.DEPTH_LEVEL ?? 99);
  // depth.ts --variant: its change on every build (depthRows.ts VARIANTS).
  const name = process.env.DEPTH_VARIANT ?? '';
  if (name && !VARIANTS[name]) throw new Error(`no variant ${name}: one of ${Object.keys(VARIANTS).join(', ')}`);
  const variant = name ? VARIANTS[name] : undefined;
  // depth.ts --merc with --merc-gear endgame (HOR-8680): every hero's save hires him dressed in the Terror tiers' uniques
  // (classArena.ts mercEndgame), which ?merc= keeps (hire.ts debugHire); without it he comes bare.
  const merc = process.env.DEPTH_MERC ? readMercSpec(process.env.DEPTH_MERC) : null;
  if (process.env.DEPTH_MERC && !merc) throw new Error(`no hireling ${process.env.DEPTH_MERC}`);
  const r = ranks();
  mkdirSync(out!, { recursive: true });
  const kits: Record<string, Record<string, string>> = {};
  // What her gear and charms give of Magic Find, without Charsi's ranks (HOR-8158: luck.ts takes the ranks off).
  const gearMagicFind: Record<string, number> = {};
  for (const a of ARCHETYPES) {
    const { file, kit } = heroOf(a, level, belt(), r, variant);
    if (merc) {
      const picks = merc.picks ?? TEMPLATE[merc.type];
      const worn = process.env.DEPTH_MERC_GEAR === 'endgame' ? mercEndgame(merc.type, picks) : undefined;
      file.checkpoint.mercs = { ...file.checkpoint.mercs, [a.cls]: { active: merc.type, hired: { [merc.type]: { name: 0, picks: [...picks], ...(worn && { worn }) } } } };
    }
    writeFileSync(join(out!, `${a.cls}-${a.id}.json`), JSON.stringify(file));
    kits[`${a.cls}-${a.id}`] = Object.fromEntries(Object.entries(kit).map(([slot, item]) => [slot, `${item!.name} (${item!.base})`]));
    const save = withoutMagicFindRanks(file.checkpoint);
    gearMagicFind[`${a.cls}-${a.id}`] = heroMagicFind(save, a.cls);
  }
  writeFileSync(join(out!, 'heroes.json'), JSON.stringify({ level, ranks: r, ...(name && { variant: name, what: variant!.what }), ...(merc && { merc: process.env.DEPTH_MERC, mercGear: process.env.DEPTH_MERC_GEAR ?? 'bare' }), kits, gearMagicFind }, null, 1));
});
