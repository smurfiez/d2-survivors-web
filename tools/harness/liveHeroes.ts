/**
 * The live heroes' test (HOR-4942, live-heroes.ts): real heroes off the leaderboard, played on one code and another.
 * Pure, so tests/liveHeroesRun.test.ts makes their saves and tests/liveHeroes.test.ts holds them.
 *
 * A Terror run's record keeps its hero whole while it stands in a board's first 100 (the old service's
 * `records`): her level, skills and passives at their levels with their modifiers, her tree picks, where her
 * attributes came from, her worn gear and her Charms window, each item packed (src/leaderboard/pack.ts). That's the
 * build a player holds, gear and all, which the depth test's one kit isn't. Each is put on her class's fixed Terror
 * hero (tools/harness/heroes/, the balance check's) as depthRows.ts depthHero puts a ladder build, with Charsi's
 * attribute ranks hers and his other wares the fixed hero's (the record keeps her find ranks alone). Her mercenary is
 * the record's (HOR-5266): his type, picks and worn gear and Charsi's wares for him, never his name; with none recorded
 * she has none. Cain's record is every quest's reward used (HOR-5266): a hero this deep has had all four tiers' quests on
 * offer, and the record doesn't keep which she took. Nothing that names a player is kept: no name, save id or run id.
 */
import type { CheckpointFile, SourceStamp } from './checkpoints.ts';

/** The tier bands it reads (HOR-4942's target: T10, 30 and 60), each its boards' range. */
export const LIVE_BANDS: { id: string; from: number; to: number }[] = [
  { id: 't10', from: 5, to: 15 },
  { id: 't30', from: 25, to: 35 },
  { id: 't60', from: 50, to: 70 },
];

/** A record as the tool keeps it: the hero, her tier, what she did live, her damage's sources. Nothing of the player. */
export interface LiveHero {
  /** cls-band-n, by the tool. */
  id: string;
  cls: string;
  band: string;
  tier: number;
  /** Live: her kills a minute and damage a second (the runs table's kp, dp), and her damage's top sources. */
  kp: number;
  dp: number;
  sources: [string, number][];
  archetype: string;
  hero: {
    level: number;
    skills: { id: string; level: number; mod?: string }[];
    passives: { id: string; level: number; mod?: string }[];
    trees: [number, number, number];
    attributes: Record<string, number>;
    points: { cards: Record<string, number>; spent: Record<string, number>; charsi: Record<string, number> };
    gear: { slot: string; item: unknown }[];
    charms?: { at: [number, number]; item: unknown }[];
    /** Her mercenary as the record has him (HOR-5266): his type, his picks' ids, his packed gear, Charsi's ranks for him. */
    merc?: LiveMerc;
  };
}

/** A record's mercenary as the tool keeps him: no name. Ranks past Charsi's maximum count as the record has them, in fractions. */
export interface LiveMerc {
  type: string;
  picks: string[];
  gear: { slot: string; item: unknown }[];
  ranks: { life: number; resist: number; defense: number };
}

/**
 * The gear kits (HOR-7534, live-heroes.ts --kits): what her gear gives, read by taking it off. `own` as she wore it;
 * `noforge` her items without Charsi's Forge (tempers, the Hellforge's doubling and an upgraded base: the record's `f`);
 * `nogear` nothing worn, her charms kept; `bare` nothing worn and no charms. Her points, Charsi's ranks, Cain's gifts and
 * her mercenary (his gear too) stay in every kit.
 */
export const GEAR_KITS = ['own', 'noforge', 'nogear', 'bare'] as const;
export type GearKit = (typeof GEAR_KITS)[number];

/** `hero` in `kit` (GEAR_KITS), a copy. */
export function kitHero(hero: LiveHero['hero'], kit: GearKit): LiveHero['hero'] {
  if (kit === 'own') return structuredClone(hero);
  if (kit === 'noforge') {
    const unforged = (item: unknown) => {
      if (!item || typeof item !== 'object') return item;
      const { f: _f, ...rest } = item as Record<string, unknown>;
      return rest;
    };
    return { ...structuredClone(hero), gear: hero.gear.map((g) => ({ ...g, item: unforged(structuredClone(g.item)) })) };
  }
  return { ...structuredClone(hero), gear: [], ...(kit === 'bare' ? { charms: [] } : {}) };
}

/** The record's merc as a LiveMerc, or none: none hired, or a record from before mercenaries. */
export function mercOf(m: any): LiveMerc | undefined {
  if (!m?.type || !Array.isArray(m.picks) || !Array.isArray(m.gear)) return undefined;
  return { type: m.type, picks: m.picks.map((p: any) => p.id), gear: m.gear, ranks: { life: m.ranks?.life ?? 0, resist: m.ranks?.resist ?? 0, defense: m.ranks?.defense ?? 0 } };
}

/**
 * Charsi's whole ranks and the ranks past the maximum that make up a record's fractional `rank` of a ware with `max`
 * whole ranks (meta.ts extraWorth: the kth past it is worth 0.2/√k of one), as the save keeps them (ranks, extraRanks).
 */
export function splitRank(rank: number, max: number): { whole: number; extra: number } {
  if (rank <= max) return { whole: Math.max(0, Math.round(rank)), extra: 0 };
  let extra = 0;
  for (let worth = 0; worth < rank - max - 1e-6 && extra < 999; ) worth += 0.2 / Math.sqrt(++extra);
  return { whole: max, extra };
}

/** Sources every build of a class may hold, never its archetype's mark (a Necromancer's Corpse Explosion, gear's procs). */
const SHARED = /^(corpseExplosion|curses|staticField|crushing blow|open wounds|attack|merc|gear .*|item_.*)$/;

/** The archetype a source marks, by class: its main skill. */
const MARKS: Record<string, [RegExp, string][]> = {
  amazon: [[/^(lightningFury|chargedStrike|plagueJavelin|poisonJavelin|lightningStrike|javelin)/, 'javazon']],
  assassin: [
    [/^(lightningSentry|deathSentry|death trap|wakeOf|chargedBoltSentry|fireBlast|shockWeb)/, 'trapsin'],
    [/^(bladeFury|bladeSentinel|bladeShield)/, 'bladefury'],
  ],
  barbarian: [
    [/^(whirlwind)/, 'whirlwind'],
    [/^(frenzy|doubleSwing|berserk|concentrate|bash|stun)/, 'frenzy'],
  ],
  druid: [
    [/^(tornado|hurricane|twister|cyclone|arcticBlast)/, 'wind'],
    [/^(armageddon|moltenBoulder|fissure|volcano|firestorm)/, 'fire'],
    [/^(spiritWolf|direWolf|grizzly|ravens|vines|summon)/, 'druidSummoner'],
  ],
  necromancer: [
    [/^(poisonNova|poisonExplosion|poisonDagger)/, 'poison'],
    [/^(skeleton|mage|golem|clayGolem|bloodGolem|ironGolem|fireGolem|revive|summon guard)/, 'summon'],
  ],
  paladin: [
    [/^(blessedHammer|hammerOfZakarum)/, 'hammerdin'],
    [/^(vengeance)/, 'avenger'],
    [/^(smite|holyShield)/, 'smiter'],
    [/^(holyFire|holyShock|holyFreeze|conviction|sanctuary|fistOfHeavens|holyBolt)/, 'auradin'],
  ],
  sorceress: [
    [/^(meteor|fireBall|fireWall|hydra|inferno|fireBolt|enchant)/, 'meteor'],
    [/^(blizzard|frozenOrb|iceBlast|glacialSpike|frostNova|iceBolt)/, 'blizzard'],
  ],
};
/** A class's archetype when no source marks another: its most played. */
const FALLBACK: Record<string, string> = { amazon: 'bowazon', assassin: 'martial', barbarian: 'throw', druid: 'fury', necromancer: 'bone', paladin: 'zealot', sorceress: 'lightning' };

/** The ladder's archetype a live hero plays, by her damage's largest source that marks one (the bot plays her by it). */
export function archetypeOf(cls: string, sources: [string, number][]): string {
  for (const [key] of [...sources].sort((a, b) => b[1] - a[1])) {
    if (SHARED.test(key)) continue;
    for (const [mark, id] of MARKS[cls] ?? []) if (mark.test(key)) return id;
    return FALLBACK[cls] ?? key;
  }
  return FALLBACK[cls] ?? '';
}

/** `n` of `xs` spread evenly by rank (the 1st, then every len/n-th): a band's heroes from slow to fast, not its top. */
export function spread<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  return Array.from({ length: n }, (_, i) => xs[Math.floor(((i + 0.5) * xs.length) / n)]);
}

/**
 * `h` on `base` (her class's fixed Terror hero's save), her items already read into the game's (`gear`, `charms`). Her
 * kept hero is what readKept (src/game/resume.ts) reads: a history that gives her levels, her attribute cards and
 * single points, her passive picks and her tree picks, as depthHero builds one.
 */
export function liveHero(
  base: CheckpointFile,
  h: LiveHero,
  items: { gear: Record<string, unknown>; charms: unknown[]; merc?: Record<string, unknown> },
  o: { xp: number; belt: unknown; stamp: SourceStamp; cain?: Record<string, string>; mercMax?: number },
): CheckpointFile {
  const save = structuredClone(base.checkpoint);
  const cls = h.cls;
  const kept = save.heroes[cls].kept;
  const { hero } = h;
  const step = (n: number, s: string) => Array.from({ length: Math.max(0, Math.floor(n)) }, () => s);
  // A single point is spent only once banked (resume.ts readHistory): five a bank, the bank's rest unspent.
  const spent = Object.values(hero.points.spent).reduce((n, v) => n + Math.max(0, Math.floor(v)), 0);
  const banks = Math.ceil(spent / 5);
  // Charsi's starting points in whole ranks (readBuild: five a rank); a part rank's part is left off.
  const charsi = Object.fromEntries(Object.entries(hero.points.charsi).map(([a, p]) => [a, 5 * Math.floor(p / 5)]));
  const attributes = Object.fromEntries(
    Object.keys(hero.attributes).map((a) => [a, (charsi[a] ?? 0) + 5 * Math.floor(hero.points.cards[a] ?? 0) + Math.floor(hero.points.spent[a] ?? 0)]),
  );
  const history = [
    ...step(hero.level - 1, 'level'),
    ...Object.entries(hero.points.cards).flatMap(([a, n]) => step(n, `attribute:${a}`)),
    ...step(banks, 'bank'),
    ...Object.entries(hero.points.spent).flatMap(([a, n]) => step(n, `point:${a}`)),
    ...hero.passives.flatMap((p) => step(p.level, `passive:${p.id}`)),
    ...hero.trees.flatMap((n, i) => step(n, `tree:${i + 1}`)),
  ];
  kept.run = { ...kept.run, xp: o.xp, level: hero.level, pendingLevelUps: 0, pendingChests: [] };
  kept.build = {
    level: hero.level,
    skills: hero.skills.map((s) => ({ id: s.id, level: s.level, cooldown: 0 })),
    passives: Object.fromEntries(hero.passives.map((p) => [p.id, p.level])),
    banished: [],
    attributes,
    trees: [...hero.trees],
    rerolls: kept.build.rerolls,
    skips: kept.build.skips,
    banishes: kept.build.banishes,
    history,
    slots: 10,
    ...(banks * 5 > spent && { unspent: banks * 5 - spent }),
  };
  kept.hero = { revives: 0 };
  kept.world = { kills: 0, belt: o.belt };
  save.equippedByClass[cls] = items.gear;
  save.inventoryByClass[cls] = [];
  save.charmsByClass = { ...save.charmsByClass, [cls]: items.charms };
  // Charsi's attribute ranks are hers (five points a rank); his other wares the fixed hero's.
  save.ranks = { ...save.ranks, ...Object.fromEntries(Object.entries(charsi).map(([a, p]) => [a, p / 5])) };
  const on = Object.fromEntries([...hero.skills, ...hero.passives].flatMap((s) => (s.mod ? [[s.id, s.mod]] : [])));
  save.skillMods = { ...save.skillMods, [cls]: { points: Object.keys(on).length, on } };
  if (save.mercs) delete save.mercs[cls];
  // Her mercenary, the record's (HOR-5266): his gear read into the game's, Charsi's wares for him hers.
  if (hero.merc && items.merc) {
    save.mercs = { ...save.mercs, [cls]: { active: hero.merc.type, hired: { [hero.merc.type]: { name: 0, picks: [...hero.merc.picks], worn: items.merc } } } };
    const max = o.mercMax ?? 5;
    const ranks = { mercLife: hero.merc.ranks.life, mercResist: hero.merc.ranks.resist, mercDefense: hero.merc.ranks.defense };
    for (const [id, rank] of Object.entries(ranks)) {
      const { whole, extra } = splitRank(rank, max);
      save.ranks = { ...save.ranks, [id]: whole };
      save.extraRanks = { ...save.extraRanks, [id]: extra };
    }
  }
  // Cain's record: every quest's reward used, as a hero past Hell has had them all on offer (HOR-5266).
  if (o.cain) save.cain = { freed: cls, quests: { [cls]: { ...o.cain } } };
  return { meta: { ...base.meta, build: h.archetype, difficulty: 'live', ...o.stamp, savedAt: new Date().toISOString(), from: `${cls}-terror.json` }, checkpoint: save };
}

/** One run as againstBase reads it (a depthRows.ts DepthRow's, with her save's id). */
export interface BaseRun {
  id: string;
  seed: number;
  kpm: number;
  kills: number;
  deaths: number;
  outcome: string;
}

/** A class on one label against the base label's (HOR-6469, live-heroes.ts --report --base). */
export interface BaseClass {
  cls: string;
  /** Her heroes (each tier or step its own) played on both, on a seed in common. */
  heroes: number;
  /** Each hero's kills a minute on the label over the base's (her seeds both played): their geometric mean, and its 95% range. */
  ratio: number | null;
  range: [number, number] | null;
  /** The ratio by band or step, in `made`'s order of them. */
  bands: { band: string; ratio: number | null }[];
  /** Deaths a 1,000 kills, and the runs cleared of those played, each side. */
  deaths: { base: number | null; label: number | null };
  cleared: { base: [number, number]; label: [number, number] };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Each class on `label`'s runs against `base`'s, hero by hero, as docs/working.md reads a class against livecode: each
 * hero's kills a minute (her seeds' mean, those played on both: her acts, her monsters) over the same hero's on the
 * base, and the class's the geometric mean of its heroes', so it's its own heroes' and never another hero's luck, nor
 * the winners a median picks. Its range is that mean's 95% interval over the heroes (log ratios, ±1.96 standard
 * errors), from 3 heroes: a class whose range holds ×1.00 hasn't moved, as far as these runs can tell.
 */
export function againstBase(made: { id: string; cls: string; band: string }[], base: BaseRun[], label: BaseRun[]): BaseClass[] {
  const bands = [...new Set(made.map((h) => h.band))];
  const per1k = (rs: BaseRun[]) => {
    const kills = rs.reduce((n, r) => n + r.kills, 0);
    return kills ? (rs.reduce((n, r) => n + r.deaths, 0) / kills) * 1000 : null;
  };
  const logs = (heroes: { id: string }[]) =>
    heroes.flatMap((h) => {
      const [b, l] = [base.filter((r) => r.id === h.id), label.filter((r) => r.id === h.id)];
      const seeds = new Set(b.filter((r) => l.some((x) => x.seed === r.seed)).map((r) => r.seed));
      if (!seeds.size) return [];
      const [kb, kl] = [mean(b.filter((r) => seeds.has(r.seed)).map((r) => r.kpm)), mean(l.filter((r) => seeds.has(r.seed)).map((r) => r.kpm))];
      return kb > 0 && kl > 0 ? [Math.log(kl / kb)] : [];
    });
  return [...new Set(made.map((h) => h.cls))].sort().map((cls) => {
    const hs = made.filter((h) => h.cls === cls);
    const xs = logs(hs);
    const m = xs.length ? mean(xs) : null;
    const se = xs.length > 2 ? Math.sqrt(xs.reduce((n, x) => n + (x - m!) ** 2, 0) / (xs.length - 1) / xs.length) : null;
    const ids = new Set(hs.map((h) => h.id));
    const [b, l] = [base.filter((r) => ids.has(r.id)), label.filter((r) => ids.has(r.id))];
    return {
      cls,
      heroes: xs.length,
      ratio: m === null ? null : Math.exp(m),
      range: m === null || se === null ? null : [Math.exp(m - 1.96 * se), Math.exp(m + 1.96 * se)],
      bands: bands.filter((band) => hs.some((h) => h.band === band)).map((band) => {
        const ys = logs(hs.filter((h) => h.band === band));
        return { band, ratio: ys.length ? Math.exp(mean(ys)) : null };
      }),
      deaths: { base: per1k(b), label: per1k(l) },
      cleared: { base: [b.filter((r) => r.outcome === 'cleared').length, b.length], label: [l.filter((r) => r.outcome === 'cleared').length, l.length] },
    };
  });
}

/** One --god run's damage: a second of it past the warm-up, by what dealt it; the act boss's seconds; how full the field stood. */
export interface DpsRun {
  horde: number;
  kills: number;
  sources: Record<string, number>;
  boss: number | null;
  alive: number;
}

/**
 * A --god run read for its damage: the run's minutes past the first (summons, Frenzy, Fanaticism and charges warming up)
 * and before the last (the act boss, cut short), damage counted to each monster's life left (balanceProbe.ts, no
 * overkill); `alive` the monsters standing on average. A tier's waves top the field up to their cap (80, rising to 150,
 * stage.ts waveField) as she kills, so a field near it means she was the bottleneck; one well under it, the waves' pace.
 */
export function dpsRun(record: any): DpsRun | null {
  const minutes = ((record.perMinute ?? []) as any[]).filter((m) => m && Number.isFinite(m.dealt));
  const trimmed = minutes.length > 3;
  const body = trimmed ? minutes.slice(1, -1) : minutes;
  if (!body.length) return null;
  // A minute's kills are the run's so far (driver.ts, curves.ts): the counted minutes made the last one's less those
  // before the first (HOR-9239: summed, they read 2-3 times the kills). Its damage is that minute's own.
  const killed = (body[body.length - 1].kills ?? 0) - (trimmed ? (minutes[0].kills ?? 0) : 0);
  const sum = (k: string) => body.reduce((n, m) => n + (m[k] ?? 0), 0);
  const seconds = body.length * 60;
  const sources: Record<string, number> = {};
  for (const a of (record.probe?.acts ?? []) as any[]) if (a) for (const [k, v] of Object.entries(a.dealt ?? {}) as [string, { damage: number }][]) sources[k] = (sources[k] ?? 0) + v.damage;
  const boss = ((record.probe?.acts ?? []) as any[]).find((a) => a?.boss?.killed)?.boss;
  return { horde: sum('dealt') / seconds, kills: killed / seconds, sources, boss: boss ? boss.killed - boss.at : null, alive: sum('enemies') / body.length };
}
