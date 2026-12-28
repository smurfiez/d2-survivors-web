/**
 * The hero damage diff (HOR-6469, hero-damage.ts): a saved hero rebuilt as the game builds the camp's hero, and what
 * her character screen says each of her skills deals, read on one checkout's code and on another's, side by side.
 *
 * The rebuild is Game.ts's own steps for the hero standing in the camp (makePlayer, then layCamp's restore and
 * refreshGear): Charsi's ranks, Cain's gifts, the class's skill options and rested gear skills, her gear as it works at
 * level 1, its auras; her kept build onto a new run's, every level and pick replayed (resume.ts replayHero), her level,
 * the class's upkeep (kit.setUp), her gear and charms as they work at her level, its auras and her passives. Her
 * skills' damage is the character screen's (skillDamage.ts buildDamage): a hit, its rate and its damage a second, crits
 * at their chance, on a monster that resists nothing; and what her gear casts on its own, as its strip hover reads it
 * (skillDamage.ts shownGearDamage, HOR-9242), as `gear <id>`. No mercenary's aura, no Terror tier, no monster.
 *
 * The game's modules are handed in (`Modules`): hero-damage.ts loads them from a checkout through Vite (any commit's,
 * so the read is that code's), and tests/heroDamage.test.ts imports this checkout's. What an older checkout doesn't
 * have (a helper added since) is left out of its read, never made up.
 */

/** One skill as her character screen reads it. */
export interface SkillRead {
  id: string;
  name: string;
  element: string;
  /** Learned plus gear's +skills. */
  level: number;
  min: number;
  max: number;
  hits: number;
  /** Hits a second, every hit landing. */
  rate: number;
  /** Seconds between casts at her speed, or null where the hits keep their own time. */
  recharge: number | null;
  crit: number;
  /** Damage a second, crits at their chance, on a monster that resists nothing; null where monsters set the pace. */
  perSecond: number | null;
  /** Of a physical skill's hit, the physical part (the rest her weapon's elements); null for another element's. */
  physical: number | null;
}

/** Her speed as the read found it: what the code has of it, null for what it doesn't. */
export interface Speed {
  /** Increased Attack Speed and Faster Cast Rate, all of it and gear's alone; the weapon's speed (WSM). */
  ias: number | null;
  fcr: number | null;
  gearFcr: number | null;
  weaponSpeed: number | null;
  /** A spell's and a weapon attack's recharge share at her speed (1 is the skill's own recharge). */
  castShare: number | null;
  attackShare: number | null;
}

/**
 * Her offense and life as her gear and build leave them (HOR-7534): what a gear kit (live-heroes.ts --kits) changes
 * beside her skills' damage. Chances 0-1; masteries and might as multipliers; -% to enemy resistance in points.
 */
export interface Totals {
  life: number;
  allSkills: number;
  treeSkills: number[];
  elementSkills: Record<string, number>;
  mastery: Record<string, number>;
  pierce: Record<string, number>;
  might: number;
  weaponDamage: number;
  crushingBlow: number | null;
  deadly: number | null;
  crit: number | null;
  openWounds: number | null;
  lifeLeech: number | null;
  resist: Record<string, number>;
}

export interface HeroRead {
  /** The save's id (live-heroes.ts: cls-deepN, cls-archetype), her steps and tiers' saves read once. */
  id: string;
  cls: string;
  archetype: string;
  level: number;
  speed: Speed;
  skills: SkillRead[];
  /** Her offense and life (HOR-7534); none in a read of code from before it. */
  totals?: Totals;
}

/** The game's functions a read uses, by name: from a checkout's modules (hero-damage.ts) or imported (its test). */
export type Modules = Record<string, any>;

/**
 * Each module a read loads and what it takes of it; skills.ts first, as the game loads it. An optional one may be
 * missing, the module or its names, in the code a read is of (what came with HOR-6337, for an older commit's read):
 * readHero reads around it.
 */
export const GAME_MODULES: { path: string; names: string[]; optional?: true }[] = [
  { path: '/src/game/skills.ts', names: [] },
  { path: '/src/game/classes/index.ts', names: ['kitFor'] },
  { path: '/src/game/player.ts', names: ['newPlayer'] },
  { path: '/src/game/meta.ts', names: ['applyPowerUps', 'applyRunPowerUps', 'campSelf', 'charmsOf', 'loadSave'] },
  { path: '/src/game/saveMode.ts', names: ['saveKeys'] },
  { path: '/src/game/cainRewards.ts', names: ['applyGifts'] },
  { path: '/src/game/quests.ts', names: ['cainGifts'] },
  { path: '/src/game/skillModSave.ts', names: ['skillModsOf'] },
  { path: '/src/game/gearRest.ts', names: ['gearRested'], optional: true },
  { path: '/src/game/items.ts', names: ['activeGear', 'applyGear', 'gearTotals', 'workingCharms'] },
  { path: '/src/game/gearSkills.ts', names: ['wearGearAuras', 'gearCasts'] },
  { path: '/src/game/upgrades.ts', names: ['syncPassives', 'newBuild'] },
  { path: '/src/game/resume.ts', names: ['applyBuild', 'replayHero'] },
  { path: '/src/game/skillDamage.ts', names: ['buildDamage', 'shownGearDamage'] },
  { path: '/src/game/combat.ts', names: ['blowElements'], optional: true },
  { path: '/src/game/fcr.ts', names: ['castShare'] },
  { path: '/src/game/strikes.ts', names: ['strikeStats'], optional: true },
  { path: '/src/game/weaponRecipe.ts', names: ['attackShare'], optional: true },
  { path: '/src/game/bestiary.ts', names: ['useMonsterData', 'useDifficulty'] },
  { path: '/src/game/itemStats.ts', names: ['useItemStats'] },
];

/** The extracted tables a read needs (public/d2), as tests/classArena.ts loadD2 hands them over. */
export function useTables(m: Modules, read: (file: string) => unknown) {
  m.useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  m.useItemStats(read('itemstats.json'));
  m.useDifficulty('hell', true);
}

const num = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? n : null);

/** `cls`'s hero in `save` (a Save as the game reads it), rebuilt as the camp stands her, and her skills' damage. */
export function readHero(m: Modules, save: any, cls: string, id: string, archetype = ''): HeroRead {
  const kit = m.kitFor(cls);
  const self = m.campSelf(save, cls);
  if (!self) throw new Error(`${id}: the save has no ${cls} past level 1`);
  const equipped = save.equippedByClass?.[cls] ?? {};
  const charms = m.workingCharms ? m.workingCharms(m.charmsOf(save, cls)) : m.charmsOf(save, cls);
  // Game.makePlayer.
  const p = m.newPlayer(cls, {});
  m.applyPowerUps(save, p);
  m.applyGifts(p, m.cainGifts(save, cls), 1);
  p.skillMods = m.skillModsOf(save, cls);
  if (m.gearRested) p.restedGear = m.gearRested(save, cls);
  const first = m.activeGear(equipped, p.level, cls);
  m.applyGear(p, m.gearTotals(first, charms), 1);
  m.wearGearAuras(p);
  m.syncPassives(p, {});
  // Game.layCamp: her build and every level and pick replayed, her level, the class's upkeep.
  const build = m.newBuild(kit, 'normal');
  m.applyRunPowerUps(save, build);
  m.applyBuild(build, self.build);
  m.replayHero(p, self.build.history, m.gearTotals(first, charms));
  build.level = p.level = self.run.level;
  kit.setUp?.({ player: p });
  // Game.refreshGear: her gear as it works at her level, its auras, the passives its +skills raise.
  const now = m.activeGear(equipped, p.level, cls);
  m.applyGear(p, m.gearTotals(first, charms), -1);
  m.applyGear(p, m.gearTotals(now, charms), 1);
  m.wearGearAuras(p);
  m.syncPassives(p, build.passives);
  p.life = p.maxLife;
  const read = (d: any, id = d.id, name = d.name): SkillRead => {
    const elements = d.element === 'physical' ? (m.blowElements?.({ player: p, source: d.id }) ?? p.weaponElements ?? {}) : null;
    const elemental = elements ? Object.values(elements as Record<string, number>).reduce((a, v) => a + (num(v) ?? 0), 0) : 0;
    return {
      id,
      name,
      element: d.element,
      level: d.level,
      min: d.min,
      max: d.max,
      hits: d.hits,
      rate: d.rate,
      recharge: num(d.recharge),
      crit: d.crit,
      perSecond: num(d.perSecond),
      physical: elements ? Math.max(0, 1 - elemental) : null,
    };
  };
  const skills: SkillRead[] = (m.buildDamage(p, build) as any[]).map((d) => read(d));
  // And what her gear casts on its own, as its strip hover reads it (skillDamage.ts shownGearDamage, HOR-9242): her own
  // class's "+N to <skill>" she hasn't learned, other classes' oskills, charges. Named by the gear's damage source
  // (gearHooks.ts gearSource, "gear <id>"), as the live picks name it. A world of her and her build alone: gearCasts
  // reads her gear and what she holds. A code without them reads her learned skills alone.
  if (m.gearCasts && m.shownGearDamage) {
    for (const view of m.gearCasts({ player: p, held: build.skills, heldPassives: build.passives, time: 0 }) as any[]) {
      const d = m.shownGearDamage(p, view, build);
      if (d) skills.push(read(d, `gear ${view.id}`, `${d.name} (gear)`));
    }
  }
  const speed: Speed = {
    ias: num(p.ias),
    fcr: num(p.fcr),
    gearFcr: num(p.gearFcr),
    weaponSpeed: num(p.weaponSpeed),
    castShare: num(m.castShare?.(p)),
    attackShare: num(m.attackShare?.(p)),
  };
  const strikes = m.strikeStats?.(p);
  const totals: Totals = {
    life: p.maxLife,
    allSkills: p.allSkills,
    treeSkills: [...p.treeSkills],
    elementSkills: { ...p.elementSkills },
    mastery: { ...p.mastery },
    pierce: { ...(p.pierce ?? {}) },
    might: p.might,
    weaponDamage: p.weaponDamage,
    crushingBlow: num(strikes?.crushingBlow),
    deadly: num(strikes?.deadly),
    crit: num(strikes?.crit),
    openWounds: num(strikes?.openWounds),
    lifeLeech: num(strikes?.lifeLeech),
    resist: { ...(p.resist ?? {}) },
  };
  return { id, cls, archetype, level: p.level, speed, skills, totals };
}

/** A save's id without its tier or step (`-x1.15`, `-t100`, `-solo`): the same hero, read once. */
export const heroKey = (id: string) => id.replace(/-(x[\d.]+|t\d+)(-solo)?$/, '').replace(/-solo$/, '');

export interface SkillDiff {
  id: string;
  name: string;
  a: SkillRead | null;
  b: SkillRead | null;
  /** b's damage a second over a's, where both have one. */
  ratio: number | null;
  /** Its share of her damage: live (the picks' sources), else of her damage a second on a. */
  weight: number;
}

export interface HeroDiff {
  id: string;
  cls: string;
  archetype: string;
  level: number;
  speed: { a: Speed | null; b: Speed | null };
  skills: SkillDiff[];
  /** Her damage on b over a: each skill's ratio by its weight. Null where no skill she deals with has both. */
  ratio: number | null;
  /** What weighs it: her live damage's sources, or her damage a second on a where they name none of her skills. */
  weighedBy: 'live' | 'a';
  /** The share of her live damage the read's skills cover (the rest her items' and gear's own skills, crushing blow). */
  covered: number | null;
  error?: string;
}

export interface ClassDiff {
  cls: string;
  heroes: number;
  median: number | null;
  min: number | null;
  max: number | null;
}

/** The middle of `xs`, or null for none. */
export function middle(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Each hero on a and b, skill by skill, and her damage's ratio: each skill's b over a weighed by its share of her
 * damage. `live` is each hero's damage sources as the leaderboard's record has them (picks.json, by heroKey).
 */
export function compareHeroes(a: (HeroRead | { id: string; error: string })[], b: (HeroRead | { id: string; error: string })[], live: Map<string, [string, number][]> = new Map()): HeroDiff[] {
  const ids = [...new Set([...a, ...b].map((h) => h.id))];
  return ids.map((id) => {
    const ha = a.find((h) => h.id === id);
    const hb = b.find((h) => h.id === id);
    const ra = ha && 'skills' in ha ? ha : null;
    const rb = hb && 'skills' in hb ? hb : null;
    const one = (ra ?? rb)!;
    const error = [ha && 'error' in ha ? `a: ${ha.error}` : '', hb && 'error' in hb ? `b: ${hb.error}` : ''].filter(Boolean).join('; ');
    if (!one) return { id, cls: id.split('-')[0], archetype: '', level: 0, speed: { a: null, b: null }, skills: [], ratio: null, weighedBy: 'a', covered: null, error };
    const skillIds = [...new Set([...(ra?.skills ?? []), ...(rb?.skills ?? [])].map((s) => s.id))];
    const sources = live.get(heroKey(id)) ?? [];
    const liveTotal = sources.reduce((n, [, v]) => n + v, 0);
    const liveShare = (skill: string) => (liveTotal ? sources.filter(([k]) => k === skill).reduce((n, [, v]) => n + v, 0) / liveTotal : 0);
    const covered = liveTotal ? skillIds.reduce((n, s) => n + liveShare(s), 0) : null;
    const weighedBy: HeroDiff['weighedBy'] = covered ? 'live' : 'a';
    const aTotal = (ra?.skills ?? []).reduce((n, s) => n + (s.perSecond ?? 0), 0);
    const skills: SkillDiff[] = skillIds.map((sid) => {
      const sa = ra?.skills.find((s) => s.id === sid) ?? null;
      const sb = rb?.skills.find((s) => s.id === sid) ?? null;
      const ratio = sa?.perSecond && sb?.perSecond !== null && sb?.perSecond !== undefined ? sb.perSecond / sa.perSecond : null;
      const weight = weighedBy === 'live' ? liveShare(sid) : aTotal ? (sa?.perSecond ?? 0) / aTotal : 0;
      return { id: sid, name: (sa ?? sb)!.name, a: sa, b: sb, ratio, weight };
    });
    skills.sort((x, y) => y.weight - x.weight || (y.a?.perSecond ?? 0) - (x.a?.perSecond ?? 0));
    const counted = skills.filter((s) => s.ratio !== null && s.weight > 0);
    const w = counted.reduce((n, s) => n + s.weight, 0);
    const ratio = ra && rb && w ? counted.reduce((n, s) => n + s.weight * s.ratio!, 0) / w : null;
    return { id, cls: one.cls, archetype: one.archetype, level: one.level, speed: { a: ra?.speed ?? null, b: rb?.speed ?? null }, skills, ratio, weighedBy, covered, ...(error && { error }) };
  });
}

/** Each class's heroes' ratios: their middle and range. */
export function byClass(heroes: HeroDiff[]): ClassDiff[] {
  return [...new Set(heroes.map((h) => h.cls))].sort().map((cls) => {
    const rs = heroes.filter((h) => h.cls === cls && h.ratio !== null).map((h) => h.ratio!);
    return { cls, heroes: heroes.filter((h) => h.cls === cls).length, median: middle(rs), min: rs.length ? Math.min(...rs) : null, max: rs.length ? Math.max(...rs) : null };
  });
}

/** 1234 → "1.2k", 2.5e6 → "2.5M": short enough for a table. */
export function short(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}k`;
  return abs >= 100 ? n.toFixed(0) : n.toFixed(abs >= 10 ? 1 : 2);
}

const times = (r: number | null) => (r === null ? '–' : `×${r.toFixed(2)}`);
const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);
const hit = (s: SkillRead | null) => (s ? (Math.round(s.min) === Math.round(s.max) ? short(s.min) : `${short(s.min)}-${short(s.max)}`) : '–');
const pair = (a: number | null | undefined, b: number | null | undefined, f: (n: number) => string) => {
  const [x, y] = [a ?? null, b ?? null];
  if (x === null && y === null) return '–';
  return x === y ? f(x!) : `${x === null ? '–' : f(x)}→${y === null ? '–' : f(y)}`;
};

/** Her speed, a over b where they differ: "IAS 40 · FCR 50 (gear 20) · weapon 10 · cast ×0.62 · attack –→×0.71". */
export function speedLine(a: Speed | null, b: Speed | null) {
  const of = (k: keyof Speed) => [a?.[k] ?? null, b?.[k] ?? null] as const;
  const whole = (n: number) => String(Math.round(n));
  const share = (n: number) => `×${n.toFixed(2)}`;
  return [
    `IAS ${pair(...of('ias'), whole)}`,
    `FCR ${pair(...of('fcr'), whole)} (gear ${pair(...of('gearFcr'), whole)})`,
    `weapon speed ${pair(...of('weaponSpeed'), whole)}`,
    `spell recharge ${pair(...of('castShare'), share)}`,
    `attack recharge ${pair(...of('attackShare'), share)}`,
  ].join(' · ');
}

/** The diff as markdown: by class, then each hero's skills. `labels` names a and b (their commits). */
export function diffMarkdown(heroes: HeroDiff[], labels: { a: string; b: string }, note = ''): string {
  const classes = byClass(heroes);
  const lines = [
    `# Hero damage: ${labels.a} → ${labels.b}`,
    '',
    `Written by \`node tools/harness/hero-damage.ts\` (HOR-6469): ${heroes.length} saved heroes, each rebuilt as the game builds the camp's hero (Charsi's ranks, Cain's gifts, skill options, gear, charms and gear auras, her build replayed) on each code, and each skill's damage as her character screen reads it: a hit, its rate, its damage a second with crits at their chance, on a monster that resists nothing. No mercenary's aura, no Terror tier. "Her damage" weighs each skill's ratio by its share of her damage live (the picks' sources), or of her damage a second on ${labels.a} where they name none of her skills.${note ? ` ${note}` : ''}`,
    '',
    '## By class',
    '',
    '| Class | Heroes | Her damage × (middle) | Range |',
    '| -- | --: | --: | -- |',
    ...classes.map((c) => `| ${c.cls} | ${c.heroes} | ${times(c.median)} | ${c.min === null ? '–' : `${times(c.min)} to ${times(c.max)}`} |`),
    '',
    '## Heroes',
    '',
  ];
  for (const h of heroes) {
    lines.push(`### ${h.id}${h.archetype ? ` (${h.archetype})` : ''}, level ${h.level}: her damage ${times(h.ratio)}`, '');
    if (h.error) lines.push(`Not read: ${h.error}.`, '');
    if (!h.skills.length) continue;
    lines.push(`${speedLine(h.speed.a, h.speed.b)}. Weighed by ${h.weighedBy === 'live' ? `her live damage (the read's skills are ${pct(h.covered)} of it)` : `her damage a second on ${labels.a}`}.`, '');
    lines.push(`| Skill | Share | Level | Hit ${labels.a} | Hit ${labels.b} | Recharge | Rate | /s ${labels.a} | /s ${labels.b} | × | Physical |`, '| -- | --: | -- | --: | --: | -- | -- | --: | --: | --: | -- |');
    for (const s of h.skills) {
      const f2 = (n: number) => n.toFixed(2);
      lines.push(
        `| ${s.name} | ${pct(s.weight)} | ${pair(s.a?.level, s.b?.level, String)} | ${hit(s.a)} | ${hit(s.b)} | ${pair(s.a?.recharge, s.b?.recharge, f2)} | ${pair(s.a?.rate, s.b?.rate, f2)} | ${short(s.a?.perSecond)} | ${short(s.b?.perSecond)} | ${times(s.ratio)} | ${pair(s.a?.physical, s.b?.physical, (n) => pct(n))} |`,
      );
    }
    lines.push('');
  }
  return lines.join('\n') + '\n';
}

/** One side alone (no --against): each hero's skills as her character screen reads them. */
export function readMarkdown(heroes: (HeroRead | { id: string; error: string })[], label: string, note = ''): string {
  const lines = [`# Hero damage on ${label}`, '', `Written by \`node tools/harness/hero-damage.ts\` (HOR-6469): each saved hero rebuilt as the game builds the camp's hero, and each skill's damage as her character screen reads it.`, '', ...(note ? [note, ''] : [])];
  for (const h of heroes) {
    if (!('skills' in h)) {
      lines.push(`### ${h.id}`, '', `Not read: ${h.error}.`, '');
      continue;
    }
    lines.push(`### ${h.id}${h.archetype ? ` (${h.archetype})` : ''}, level ${h.level}`, '', `${speedLine(h.speed, h.speed)}.`, '', '| Skill | Level | Hit | Recharge | Rate | /s | Physical |', '| -- | --: | --: | --: | --: | --: | --: |');
    for (const s of [...h.skills].sort((x, y) => (y.perSecond ?? 0) - (x.perSecond ?? 0))) lines.push(`| ${s.name} | ${s.level} | ${hit(s)} | ${s.recharge?.toFixed(2) ?? '–'} | ${s.rate.toFixed(2)} | ${short(s.perSecond)} | ${pct(s.physical)} |`);
    lines.push('');
  }
  return lines.join('\n') + '\n';
}
