// The state of the game's balance (HOR-2954, npm run balance:state): every source's numbers by class and skill, the
// classes ranked against the median, and buff proposals sized to bring what trails to about the median. Pure: state.ts
// reads the sources and writes the files; the tests run this as it is. No nerfs (docs/working.md#the-game, the user's
// rule of 24 Oct): a leader is a fact in the data, never a proposal. Its reader is an agent (the owner, HOR-2954), so
// the JSON is the report and the Markdown a compact view of it, keyed by the game's ids.

/** Bumped when a field changes meaning or goes; a new field doesn't bump it. */
export const SCHEMA = 1;

export const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
export type ClassId = (typeof CLASSES)[number];

/** The thresholds every number below is judged by, written into the report once. */
export const RULES = {
  /** The leaderboard boards read for reach, in the order a hero climbs them. */
  boards: ['normal', 'nightmare', 'hell', 'tier-1', 'tier-5', 'tier-10', 'tier-20'],
  /** A board's class count under this is marked low-n, and a class index resting on one is low confidence. */
  minPlayers: 30,
  /** A class trails under this live index (the class median is 1). */
  trails: 0.8,
  /** A class leads over this live index: reported as a fact, no proposal. */
  leads: 1.25,
  /** The ladder's stages a skill's standing is read over (geometric mean), the ones where classes stop climbing. */
  stages: ['nightmare', 'hell', 'terror1'],
  /** A held skill: its share of its class's Hell clears at least this (of all its runs when it has under minPlayers Hell clears). */
  held: 0.25,
  /** An unplayed skill: its share under this. */
  unplayed: 0.15,
  /** A held skill of a trailing class gets a damage proposal under this ladder standing against the global median. */
  classSkillUnder: 0.9,
  /** Any damage skill gets a proposal under this standing against its class's median (the ladder's band, 0.5-2×). */
  skillUnder: 0.5,
  /** A proposal's smallest multiplier; below it, none. */
  minStep: 1.1,
  /** The largest multiplier a patch takes: a class's skill, a lone skill. A bigger gap is split over patches. */
  maxClassStep: 1.5,
  maxSkillStep: 2,
  /** A gap past this many times is a mechanic to check, not a number to scale: the proposal says so. */
  rework: 3,
  /** Multipliers are rounded to this. */
  round: 0.05,
  /** A class's bot careers die this many times the median class's or more: a survival proposal. */
  deathsOver: 1.5,
} as const;

// ---- the sources' shapes, as state.ts reads them ----

/** The leaderboard's GET /stats (src/leaderboard/api.ts StatsResponse), the fields read here. */
export interface LiveStats {
  generatedAt: string;
  totals: { runs: number; players: number; flagged: number };
  classes: { class: string; runs: number; players: number; highestTier: number; medianTime: Partial<Record<'normal' | 'nightmare' | 'hell', number>>; medianLevel: number }[];
  skills?: Partial<Record<string, { id: string; name: string; runs: number; share: number }[]>>;
  passives?: Partial<Record<string, { id: string; name: string; runs: number; share: number }[]>>;
  items?: { byClass?: Partial<Record<string, { id: string; name: string; runs: number; share: number }[]>> };
  mercs?: Partial<Record<string, { types: { id: string; name: string; runs: number; share: number }[]; none: number }>>;
  daily?: { day: string; runs: number; classes: Partial<Record<string, { runs: number; highestTier: number }>> }[];
}

/** A push baseline (the balance gate's, retired in HOR-2673: tools/harness/reports/baseline/push-<build>.json), the fields read here. */
export interface PushInput {
  file: string;
  build: string;
  commit: string;
  made: string;
  classes: Record<string, { tiers: number[]; kills: number[]; god?: boolean }>;
}

/** A matrix.ts career run (`--career`), the fields read here. */
export interface CareerRun {
  cls: string;
  build: string;
  attempts: { difficulty: string; outcome: string; seconds: number }[];
}

export interface CareerInput {
  dir: string;
  commit: string | null;
  finished: string | null;
  runs: CareerRun[];
}

/** tools/balance/ladder.ts Row and SkillRow, the fields read here. */
export interface ArchetypeRow {
  archetype: string;
  cls: string;
  stage: string;
  kills: number;
  boss: number;
  killsX: number;
  bossX: number;
}
export interface SkillLadderRow {
  cls: string;
  skill: string;
  stage: string;
  horde: number;
  boss: number;
}

export interface LadderInput {
  dir: string;
  /** The newest file's time, and the commit the checkout was at when this ran (the files don't say which they played). */
  date: string;
  archetypes: ArchetypeRow[];
  skills: SkillLadderRow[];
}

export interface LinearIssue {
  id: string;
  title: string;
  status: string;
  statusType: string;
  createdAt: string;
  labels: string[];
}

export interface LinearInput {
  source: string;
  fetchedAt: string;
  issues: LinearIssue[];
}

/** A skill as its class's kit defines it (state.ts scanKits), and where its damage is worked out. */
export interface KitSkill {
  id: string;
  cls: ClassId;
  name: string;
  file: string;
  line: number;
  damage: boolean;
  evolved: boolean;
  /** A base: it evolves into another skill (kit.ts SkillDef.evolution). */
  evolves: boolean;
  /** The function its damage line calls for a hit (`teethHit`), with its line, and the constants that function or the line reads. */
  helper: { name: string; line: number } | null;
  constants: { name: string; line: number; value: string }[];
}

/** src/game/life.ts CHARSTATS, the survival lever. */
export interface LifeRow {
  cls: ClassId;
  lifePerLevel: number;
  lifePerVitality: number;
  line: number;
}

export interface Inputs {
  now: string;
  commit: string;
  build: string | null;
  live: { api: string; overall: LiveStats | null; boards: Record<string, LiveStats | null>; error: string | null };
  push: PushInput | null;
  career: CareerInput | null;
  ladder: LadderInput | null;
  linear: LinearInput | null;
  linearError: string | null;
  kits: KitSkill[];
  life: LifeRow[];
  /** Files with an analytics client, and files that send it events (not page views). */
  analytics: { clients: string[]; events: string[] };
}

// ---- the report's shape ----

export type Trust = 'real-players' | 'bot' | 'player-reports' | 'none';
export type Confidence = 'high' | 'medium' | 'low';

export interface SourceMeta {
  id: 'leaderboard' | 'analytics' | 'push' | 'career' | 'ladder' | 'linear';
  status: 'ok' | 'down' | 'empty' | 'absent';
  trust: Trust;
  /** Its sample: runs, players, tickets. */
  n: Record<string, number>;
  period: { from: string | null; to: string | null };
  /** Where it was read and what to know before trusting it. */
  where: string;
  notes: string[];
}

export interface ClassState {
  id: ClassId;
  rank: number;
  /** Live index (real players): geometric mean of the three ratios, the class median 1. Null without the leaderboard. */
  liveIndex: number | null;
  /** Bot index: push kills, careers' Hell Baal kills, the ladder's best archetype, each over the class median. */
  botIndex: number | null;
  standing: 'trails' | 'par' | 'leads' | 'unknown';
  live: {
    runs: number;
    players: number;
    playersByBoard: Record<string, number>;
    lowN: string[];
    reachHell: number | null;
    reachTier10: number | null;
    medianTime: Partial<Record<'normal' | 'nightmare' | 'hell', number>>;
    medianLevel: number | null;
    highestTier: number | null;
    ratios: { reachHell: number | null; reachTier10: number | null; hellSpeed: number | null };
    uniques: { id: string; share: number }[];
    mercs: { id: string; share: number }[];
    noMerc: number | null;
  } | null;
  bot: {
    push: { tiers: number[]; killsPerMinute: number | null; god: boolean; ratio: number | null } | null;
    career: { runs: number; hellBaal: number; deathsPerRun: number; deaths: Record<string, number>; hellMinutes: number | null; ratio: number | null } | null;
    ladder: { best: string | null; mixed: Record<string, number>; ratio: number | null; skillMedian: number | null } | null;
  };
  tickets: string[];
}

export interface SkillState {
  id: string;
  cls: ClassId;
  name: string;
  damage: boolean;
  /** A base that evolves into another skill: never a skill-damage proposal (an endgame stage measures it before its evolution). */
  evolves: boolean;
  /** Its share of the class's live runs (overall /stats), null when it isn't in the class's list. */
  share: number | null;
  /** Its share of the class's Hell clears (/stats?board=hell), where the trailing classes stop. */
  hellShare: number | null;
  /** Per stage: horde and boss damage a second alone at max level. */
  ladder: Record<string, { horde: number; boss: number }>;
  /** Geometric mean over RULES.stages of its horde and boss damage against the stage's median skill (global), and its class's median skill (class). */
  global: number | null;
  inClass: number | null;
  rankInClass: number | null;
  tickets: string[];
}

export interface Lever {
  /** `path:symbol`, the function or row an agent edits. */
  ref: string;
  file: string;
  line: number;
  /** What the lever reads today: the constants its damage comes from, or the CHARSTATS row. */
  current: { name: string; line: number; value: string }[];
}

export interface Proposal {
  id: string;
  kind: 'class-damage' | 'class-survival' | 'skill-damage' | 'class-unexplained';
  target: { type: 'class' | 'skill'; id: string; cls: ClassId };
  lever: Lever | null;
  /** The multiplier on the lever's result (damage), or the values proposed (survival). */
  change: { multiplier: number | null; to: Record<string, number> | null; capped: boolean; note: string | null };
  gap: { metric: string; value: number; median: number; after: number | null };
  evidence: { source: SourceMeta['id']; metric: string; value: number | string; n?: number }[];
  confidence: Confidence;
  harness: { required: boolean; command: string };
}

export interface StateReport {
  schema: number;
  generatedAt: string;
  date: string;
  build: string | null;
  commit: string;
  rules: typeof RULES;
  sources: SourceMeta[];
  classes: ClassState[];
  skills: SkillState[];
  proposals: Proposal[];
  leaders: { cls: ClassId; liveIndex: number; note: string }[];
  tickets: { id: string; title: string; status: string; open: boolean; classes: ClassId[]; skills: string[]; asks: 'buff' | 'nerf' | 'other' }[];
  analytics: { clients: string[]; events: string[]; suggestedEvents: string[] };
}

// ---- small maths ----

export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Of positive values only; null with none. */
export function geomean(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x) && x > 0);
  if (!v.length) return null;
  return Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);
}

/** A share with one success and one failure added (Laplace), so 0 of 5 and 0 of 500 differ and a log never breaks. */
export const smoothed = (k: number, n: number) => (k + 1) / (n + 2);

/** `x` rounded to RULES.round. */
export const step = (x: number) => Math.round(x / RULES.round) * RULES.round;

const r3 = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 1000);

/** Each class's value over the classes' median (null where it has none). */
function ratios(values: Partial<Record<ClassId, number | null>>): Partial<Record<ClassId, number | null>> {
  const m = median(Object.values(values).filter((x): x is number => x != null));
  const out: Partial<Record<ClassId, number | null>> = {};
  for (const c of CLASSES) out[c] = values[c] != null && m ? values[c]! / m : null;
  return out;
}

// ---- tickets ----

const CLASS_WORDS: Record<ClassId, string[]> = {
  amazon: ['amazon', 'zon', 'bowazon', 'javazon', '아마존', 'amazona'],
  assassin: ['assassin', 'sin', 'trapsin', '어쌔신', '암살자', 'assassina'],
  barbarian: ['barbarian', 'barb', '바바리안', '야만용사', 'bárbaro'],
  druid: ['druid', '드루이드', 'druida'],
  necromancer: ['necromancer', 'necro', 'necromante', 'minionmancer', 'summoner', '네크로맨서', '강령술사', '네크'],
  paladin: ['paladin', 'pala', 'hammerdin', 'auradin', 'zealot', '팔라딘', '성기사', 'paladino'],
  sorceress: ['sorceress', 'sorc', 'sorc', '소서리스', '원소술사', 'feiticeira'],
};
/** Skill names that are also the game's words for something else. */
const SKILL_STOP = ['Terror'];
const BUFF_WORDS = /\b(weak|useless|no damage|does nothing|do nothing|nothing|sucks?|too low|low|buff|incompetent|weakest|bad|lacking|quarter|die|dies|one-?shots?)\b|약|안되|낮/i;
const NERF_WORDS = /\b(overpowered|op|too strong|too easy|nerf|over 2×|kills [\d.]+× the median|isn'?t balanced|i dont have to do anything)\b/i;

/** The classes and skills a ticket names, and which way it asks. */
export function classifyTicket(title: string, kits: KitSkill[]): { classes: ClassId[]; skills: string[]; asks: 'buff' | 'nerf' | 'other' } {
  const t = title.toLowerCase();
  const word = (w: string) => (/^[a-z]+$/.test(w) ? new RegExp(`\\b${w}s?\\b`).test(t) : t.includes(w));
  const classes = CLASSES.filter((c) => CLASS_WORDS[c].some(word));
  // Longest names first, each match taken out of the title, so Blade Fury isn't Fury too. A one-word name counts only
  // as written, capitalised (Lightning, not "959-lightning"); a few are the game's words too (Terror's tiers).
  let rest = title;
  const skills: string[] = [];
  for (const k of [...kits].filter((x) => !SKILL_STOP.includes(x.name)).sort((a, b) => b.name.length - a.name.length)) {
    const esc = k.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\w])${esc}(?![\\w])`, k.name.includes(' ') ? 'i' : '');
    if (re.test(rest)) {
      skills.push(k.id);
      rest = rest.replace(re, ' ');
    }
  }
  for (const id of skills) {
    const cls = kits.find((k) => k.id === id)!.cls;
    if (!classes.includes(cls)) classes.push(cls);
  }
  const asks = NERF_WORDS.test(title) ? 'nerf' : BUFF_WORDS.test(title) ? 'buff' : 'other';
  return { classes, skills: [...new Set(skills)], asks };
}

// ---- the analysis ----

const ANALYTICS_EVENTS = [
  'run_start {class, difficulty|tier, level, continued, build_id}',
  'run_end {class, difficulty|tier, act, outcome: death|clear|quit, seconds, level, kills, killer_kind}',
  'skill_pick {class, skill_id, level, offered[]} and skill_skip',
  'class_pick {class, new|swap|start_over}',
  'death {class, difficulty|tier, act, killer_kind, life_max, resistances}',
];

/** The report from the sources. */
export function analyze(inp: Inputs): StateReport {
  const date = inp.now.slice(0, 10);
  const sources: SourceMeta[] = [];

  // Tickets first: classes and skills link them.
  const tickets = (inp.linear?.issues ?? [])
    .map((i) => ({ i, c: classifyTicket(i.title, inp.kits) }))
    .filter(({ i, c }) => c.classes.length || c.skills.length || /^\[Balance\]/.test(i.title))
    .map(({ i, c }) => ({ id: i.id, title: i.title, status: i.status, open: !['completed', 'canceled', 'duplicate'].includes(i.statusType), ...c }));

  // ---- live ----
  const live = inp.live;
  const lbBoards = RULES.boards.filter((b) => live.boards[b]);
  const playersAt = (cls: ClassId, board: string) => live.boards[board]?.classes.find((c) => c.class === cls)?.players ?? 0;
  const overallOf = (cls: ClassId) => live.overall?.classes.find((c) => c.class === cls) ?? null;
  const haveLive = !!live.overall && !!live.boards.normal && !!live.boards.hell;
  const reachHell: Partial<Record<ClassId, number | null>> = {};
  const reachT10: Partial<Record<ClassId, number | null>> = {};
  const hellSpeed: Partial<Record<ClassId, number | null>> = {};
  for (const c of CLASSES) {
    reachHell[c] = haveLive ? smoothed(playersAt(c, 'hell'), playersAt(c, 'normal')) : null;
    reachT10[c] = haveLive && live.boards['tier-10'] ? smoothed(playersAt(c, 'tier-10'), playersAt(c, 'hell')) : null;
    const t = overallOf(c)?.medianTime.hell;
    hellSpeed[c] = t ? 1 / t : null;
  }
  const [rHell, rT10, rSpeed] = [ratios(reachHell), ratios(reachT10), ratios(hellSpeed)];
  const liveIndex: Partial<Record<ClassId, number | null>> = {};
  for (const c of CLASSES) liveIndex[c] = haveLive ? geomean([rHell[c] ?? null, rT10[c] ?? null, rSpeed[c] ?? null]) : null;
  sources.push({
    id: 'leaderboard',
    status: live.overall ? (live.overall.totals.runs ? 'ok' : 'empty') : 'down',
    trust: 'real-players',
    n: live.overall ? { runs: live.overall.totals.runs, players: live.overall.totals.players, ...Object.fromEntries(lbBoards.map((b) => [`players:${b}`, live.boards[b]!.totals.players])) } : {},
    period: { from: live.overall?.daily?.[0]?.day ?? null, to: live.overall?.daily?.at(-1)?.day ?? (live.overall?.generatedAt.slice(0, 10) ?? null) },
    where: `${live.api}/stats, /stats?board=<${RULES.boards.join('|')}>`,
    notes: [
      ...(live.error ? [`error: ${live.error}`] : []),
      'flagged runs excluded by the service (HOR-2866)',
      'a run is a clear; deaths send nothing, so reach is clears by board, not survival',
      'selection: heroes kept progress from before the board opened (build 20261024.1), so a board counts who cleared it since, not who could',
      'selection: which class a player picks, and how far they play it, is the player\'s',
    ],
  });

  // ---- analytics ----
  sources.push({
    id: 'analytics',
    status: inp.analytics.events.length ? 'ok' : inp.analytics.clients.length ? 'empty' : 'absent',
    trust: inp.analytics.events.length ? 'real-players' : 'none',
    n: {},
    period: { from: null, to: null },
    where: `src/ and play/index.html searched for an analytics client: ${inp.analytics.clients.join(', ') || 'none'}`,
    notes: inp.analytics.events.length
      ? [`events sent from ${inp.analytics.events.join(', ')}: read them in the analytics tool; this command doesn't`]
      : [
          inp.analytics.clients.length ? 'page views only, no events: no runs, deaths or class picks' : 'no analytics client',
          'suggestedEvents lists what would fill the gaps; sending events changes what the privacy page says (privacy/index.html), the owner\'s call',
        ],
  });

  // ---- push ----
  const push = inp.push;
  const pushKills: Partial<Record<ClassId, number | null>> = {};
  for (const c of CLASSES) {
    const p = push?.classes[c];
    pushKills[c] = p && !p.god ? median(p.kills) : null;
  }
  const rPush = ratios(pushKills);
  sources.push({
    id: 'push',
    status: push ? 'ok' : 'down',
    trust: 'bot',
    n: push ? { runs: Object.values(push.classes).reduce((s, p) => s + p.tiers.length, 0) } : {},
    period: { from: push?.made.slice(0, 10) ?? null, to: push?.made.slice(0, 10) ?? null },
    where: push ? `${push.file} (build ${push.build}, commit ${push.commit})` : 'tools/harness/reports/baseline/push-*.json: none',
    notes: push ? ['the gate\'s Terror push: 4 runs a class, Node harness bot', ...Object.entries(push.classes).filter(([, p]) => p.god).map(([c]) => `${c}: god-mode career hero (no kiting career killed Hell's Baal), not judged`)] : [],
  });

  // ---- career ----
  const career = inp.career;
  const careerOf = (cls: ClassId) => {
    const runs = career?.runs.filter((r) => r.cls === cls && r.build === 'smart') ?? [];
    if (!runs.length) return null;
    const deaths: Record<string, number> = {};
    let hellBaal = 0;
    const hellSeconds: number[] = [];
    for (const r of runs)
      for (const a of r.attempts) {
        if (a.outcome === 'died') deaths[a.difficulty] = (deaths[a.difficulty] ?? 0) + 1;
        if (a.difficulty === 'hell' && a.outcome === 'won') (hellBaal++, hellSeconds.push(a.seconds));
      }
    const total = Object.values(deaths).reduce((s, d) => s + d, 0);
    return { runs: runs.length, hellBaal, deaths, deathsPerRun: total / runs.length, hellMinutes: hellSeconds.length ? median(hellSeconds)! / 60 : null };
  };
  const careers = Object.fromEntries(CLASSES.map((c) => [c, careerOf(c)])) as Record<ClassId, ReturnType<typeof careerOf>>;
  const rCareer = ratios(Object.fromEntries(CLASSES.map((c) => [c, careers[c] ? smoothed(careers[c]!.hellBaal, careers[c]!.runs) : null])));
  const medianDeaths = median(CLASSES.flatMap((c) => (careers[c] ? [careers[c]!.deathsPerRun] : [])));
  sources.push({
    id: 'career',
    status: career ? (career.runs.length ? 'ok' : 'empty') : 'down',
    trust: 'bot',
    n: career ? { runs: career.runs.length } : {},
    period: { from: career?.finished?.slice(0, 10) ?? null, to: career?.finished?.slice(0, 10) ?? null },
    where: career ? `${career.dir}${career.commit ? ` (commit ${career.commit})` : ''}` : 'no matrix.ts --career folder under tools/harness/reports',
    notes: ['the smart build of each class, Normal Act I to Hell\'s Baal, dying and going again (matrix.ts --career); deaths are the bot\'s, which kites and never drinks by choice'],
  });

  // ---- ladder ----
  const ladder = inp.ladder;
  const stages: string[] = RULES.stages.filter((s) => ladder?.skills.some((r) => r.stage === s) || ladder?.archetypes.some((r) => r.stage === s));
  const archMixed: Partial<Record<ClassId, { best: string; mixed: Record<string, number>; value: number } | null>> = {};
  for (const c of CLASSES) {
    const rows = ladder?.archetypes.filter((r) => r.cls === c && stages.includes(r.stage)) ?? [];
    const ids = [...new Set(rows.map((r) => r.archetype))];
    let best: { best: string; mixed: Record<string, number>; value: number } | null = null;
    for (const id of ids) {
      const mixed: Record<string, number> = {};
      for (const r of rows.filter((x) => x.archetype === id)) mixed[r.stage] = r3(geomean([r.killsX, r.bossX]) ?? 0)!;
      const value = geomean(Object.values(mixed));
      if (value != null && (!best || value > best.value)) best = { best: id, mixed, value };
    }
    archMixed[c] = best;
  }
  const rLadder = ratios(Object.fromEntries(CLASSES.map((c) => [c, archMixed[c]?.value ?? null])));

  // Skills on the ladder: each stage's horde and boss against the stage's median skill, and its class's.
  const skillRows = ladder?.skills.filter((r) => stages.includes(r.stage)) ?? [];
  const stageMed: Record<string, { horde: number; boss: number }> = {};
  const classMed: Record<string, { horde: number; boss: number }> = {};
  for (const s of stages) {
    const at = skillRows.filter((r) => r.stage === s && (r.horde > 0 || r.boss > 0));
    stageMed[s] = { horde: median(at.map((r) => r.horde).filter((x) => x > 0)) ?? 0, boss: median(at.map((r) => r.boss).filter((x) => x > 0)) ?? 0 };
    for (const c of CLASSES) {
      const cr = at.filter((r) => r.cls === c);
      classMed[`${c}:${s}`] = { horde: median(cr.map((r) => r.horde).filter((x) => x > 0)) ?? 0, boss: median(cr.map((r) => r.boss).filter((x) => x > 0)) ?? 0 };
    }
  }
  const standing = (rows: SkillLadderRow[], against: (s: string) => { horde: number; boss: number }) =>
    geomean(
      rows.map((r) => {
        const m = against(r.stage);
        return geomean([r.horde > 0 && m.horde ? r.horde / m.horde : null, r.boss > 0 && m.boss ? r.boss / m.boss : null]);
      }),
    );
  sources.push({
    id: 'ladder',
    status: ladder ? (ladder.skills.length || ladder.archetypes.length ? 'ok' : 'empty') : 'down',
    trust: 'bot',
    n: ladder ? { archetypeRows: ladder.archetypes.length, skillRows: ladder.skills.length } : {},
    period: { from: ladder?.date.slice(0, 10) ?? null, to: ladder?.date.slice(0, 10) ?? null },
    where: ladder ? `${ladder.dir} (npm run balance:ladder; the checkout's code, not the live build)` : 'tools/harness/reports/ladder: none; run npm run balance:ladder and npm run balance:ladder -- skills',
    notes: ['an arena: each build or skill alone against a horde and a boss for seconds; damage, not survival', `stages read: ${stages.join(', ') || 'none'}`],
  });

  // ---- linear ----
  sources.push({
    id: 'linear',
    status: inp.linear ? (tickets.length ? 'ok' : 'empty') : 'down',
    trust: 'player-reports',
    n: { tickets: tickets.length, open: tickets.filter((t) => t.open).length },
    period: { from: inp.linear?.issues.map((i) => i.createdAt).sort()[0]?.slice(0, 10) ?? null, to: inp.linear?.fetchedAt.slice(0, 10) ?? null },
    where: inp.linear?.source ?? 'none',
    notes: [...(inp.linearError ? [`error: ${inp.linearError}`] : []), 'player reports: often a misdiagnosis (docs/working.md#deciding, two checks on every report); counted, never sized from'],
  });

  // ---- classes ----
  const skillShare = (cls: ClassId, id: string) => live.overall?.skills?.[cls]?.find((s) => s.id === id)?.share ?? null;
  const skills: SkillState[] = [];
  for (const k of inp.kits) {
    const rows = skillRows.filter((r) => r.cls === k.cls && r.skill === k.id);
    const global = rows.length ? standing(rows, (s) => stageMed[s]) : null;
    const inClass = rows.length ? standing(rows, (s) => classMed[`${k.cls}:${s}`]) : null;
    skills.push({
      id: k.id,
      cls: k.cls,
      name: k.name,
      damage: k.damage && global != null,
      evolves: k.evolves,
      share: r3(skillShare(k.cls, k.id)),
      hellShare: r3(live.boards.hell?.skills?.[k.cls]?.find((s) => s.id === k.id)?.share ?? null),
      ladder: Object.fromEntries(rows.map((r) => [r.stage, { horde: Math.round(r.horde), boss: Math.round(r.boss) }])),
      global: r3(global),
      inClass: r3(inClass),
      rankInClass: null,
      tickets: tickets.filter((t) => t.skills.includes(k.id)).map((t) => t.id),
    });
  }
  for (const c of CLASSES) {
    const ranked = skills.filter((s) => s.cls === c && s.global != null).sort((a, b) => b.global! - a.global!);
    ranked.forEach((s, i) => (s.rankInClass = i + 1));
  }

  const classes: ClassState[] = CLASSES.map((c) => {
    const o = overallOf(c);
    const playersByBoard = Object.fromEntries(lbBoards.map((b) => [b, playersAt(c, b)]));
    const careerC = careers[c];
    const pushC = push?.classes[c];
    const arch = archMixed[c];
    const botIndex = geomean([rPush[c] ?? null, rCareer[c] ?? null, rLadder[c] ?? null]);
    const li = liveIndex[c] ?? null;
    return {
      id: c,
      rank: 0,
      liveIndex: r3(li),
      botIndex: r3(botIndex),
      standing: li == null ? 'unknown' : li < RULES.trails ? 'trails' : li > RULES.leads ? 'leads' : 'par',
      live: o
        ? {
            runs: o.runs,
            players: o.players,
            playersByBoard,
            lowN: Object.entries(playersByBoard).filter(([, n]) => n < RULES.minPlayers).map(([b]) => b),
            reachHell: r3(reachHell[c] ?? null),
            reachTier10: r3(reachT10[c] ?? null),
            medianTime: o.medianTime,
            medianLevel: o.medianLevel,
            highestTier: o.highestTier,
            ratios: { reachHell: r3(rHell[c] ?? null), reachTier10: r3(rT10[c] ?? null), hellSpeed: r3(rSpeed[c] ?? null) },
            uniques: (live.overall?.items?.byClass?.[c] ?? []).slice(0, 5).map((u) => ({ id: u.id, share: r3(u.share)! })),
            mercs: (live.overall?.mercs?.[c]?.types ?? []).map((m) => ({ id: m.id, share: r3(m.share)! })),
            noMerc: live.overall?.mercs?.[c] && o.runs ? r3(live.overall.mercs[c]!.none / o.runs) : null,
          }
        : null,
      bot: {
        push: pushC ? { tiers: pushC.tiers, killsPerMinute: r3(median(pushC.kills)), god: !!pushC.god, ratio: r3(rPush[c] ?? null) } : null,
        career: careerC ? { ...careerC, deathsPerRun: r3(careerC.deathsPerRun)!, hellMinutes: r3(careerC.hellMinutes), ratio: r3(rCareer[c] ?? null) } : null,
        ladder: arch ? { best: arch.best, mixed: arch.mixed, ratio: r3(rLadder[c] ?? null), skillMedian: r3(median(skills.filter((s) => s.cls === c && s.global != null).map((s) => s.global!))) } : null,
      },
      tickets: tickets.filter((t) => t.classes.includes(c)).map((t) => t.id),
    };
  });
  [...classes].sort((a, b) => (a.liveIndex ?? a.botIndex ?? 1) - (b.liveIndex ?? b.botIndex ?? 1)).forEach((cs, i) => (cs.rank = i + 1));

  // ---- proposals ----
  const proposals: Proposal[] = [];
  const kitOf = (id: string, cls: ClassId) => inp.kits.find((k) => k.id === id && k.cls === cls)!;
  const damageLever = (k: KitSkill): Lever => ({
    ref: `${k.file}:${k.helper?.name ?? `${k.id}.damage`}`,
    file: k.file,
    line: k.helper?.line ?? k.line,
    current: k.constants,
  });
  const ladderCommand = `npm run balance:ladder -- skills --stages ${RULES.stages.join(',')} && npm run balance:state`;
  const careerCommand = (c: ClassId) =>
    `mkdir /tmp/d2s/d2s-heavy.lock && node tools/harness/matrix.ts --classes ${c} --builds smart --difficulties normal --career --minutes 240 --career-deaths 3 --timeout 100 --runs 4 --modes kite --equip --seed 1 --pin-math --workers 2 --max-load 12 --out tools/harness/reports/${date}-${c}-career; rmdir /tmp/d2s/d2s-heavy.lock`;
  const reworkNote = (raw: number) => (raw > RULES.rework ? `gap ${raw.toFixed(1)}×: check the skill works before scaling it` : null);
  const liveN = (c: ClassId) => Math.min(playersAt(c, 'normal'), playersAt(c, 'hell'));

  for (const cs of classes.filter((x) => x.standing === 'trails').sort((a, b) => a.liveIndex! - b.liveIndex!)) {
    const c = cs.id;
    const liveEvidence = [
      { source: 'leaderboard' as const, metric: 'liveIndex', value: cs.liveIndex!, n: cs.live?.players },
      { source: 'leaderboard' as const, metric: 'reachHell (players hell/normal)', value: cs.live?.reachHell ?? 'n/a', n: playersAt(c, 'normal') },
      { source: 'leaderboard' as const, metric: 'reachTier10 (players tier-10/hell)', value: cs.live?.reachTier10 ?? 'n/a', n: playersAt(c, 'hell') },
    ];
    const botAgrees = cs.botIndex != null && cs.botIndex < 1;
    const enoughN = liveN(c) >= RULES.minPlayers;
    const conf: Confidence = enoughN && botAgrees ? 'high' : enoughN || botAgrees ? 'medium' : 'low';
    let made = 0;
    // Damage: its held skills that stand under the global median on the ladder.
    const hellRuns = live.boards.hell?.classes.find((x) => x.class === c)?.runs ?? 0;
    const heldShare = (s: SkillState) => (hellRuns >= RULES.minPlayers ? s.hellShare : s.share) ?? 0;
    const held = skills
      .filter((s) => s.cls === c && s.damage && heldShare(s) >= RULES.held && s.global != null && s.global < RULES.classSkillUnder)
      .sort((a, b) => heldShare(b) - heldShare(a))
      .slice(0, 3);
    for (const s of held) {
      const raw = 1 / s.global!;
      const m = step(Math.min(raw, RULES.maxClassStep));
      if (m < RULES.minStep) continue;
      made++;
      proposals.push({
        id: '',
        kind: 'class-damage',
        target: { type: 'skill', id: s.id, cls: c },
        lever: damageLever(kitOf(s.id, c)),
        change: { multiplier: r3(m), to: null, capped: raw > RULES.maxClassStep, note: reworkNote(raw) },
        gap: { metric: 'ladder.global (skill vs the stage median skill)', value: s.global!, median: 1, after: r3(s.global! * m) },
        evidence: [...liveEvidence, { source: 'ladder', metric: `${s.id}.global`, value: s.global! }, { source: 'leaderboard', metric: hellRuns >= RULES.minPlayers ? `${s.id}.hellShare` : `${s.id}.share`, value: heldShare(s), n: hellRuns >= RULES.minPlayers ? hellRuns : cs.live?.runs }],
        confidence: conf,
        harness: { required: true, command: ladderCommand },
      });
    }
    // Survival: its careers die well past the median class's.
    const life = inp.life.find((l) => l.cls === c);
    if (cs.bot.career && medianDeaths && cs.bot.career.deathsPerRun >= RULES.deathsOver * medianDeaths && life) {
      const to = { lifePerLevel: median(inp.life.map((l) => l.lifePerLevel))!, lifePerVitality: median(inp.life.map((l) => l.lifePerVitality))! };
      if (to.lifePerLevel > life.lifePerLevel || to.lifePerVitality > life.lifePerVitality) {
        made++;
        proposals.push({
          id: '',
          kind: 'class-survival',
          target: { type: 'class', id: c, cls: c },
          lever: { ref: `src/game/life.ts:CHARSTATS.${c}`, file: 'src/game/life.ts', line: life.line, current: [{ name: 'lifePerLevel', line: life.line, value: String(life.lifePerLevel) }, { name: 'lifePerVitality', line: life.line, value: String(life.lifePerVitality) }] },
          change: { multiplier: null, to: { lifePerLevel: Math.max(to.lifePerLevel, life.lifePerLevel), lifePerVitality: Math.max(to.lifePerVitality, life.lifePerVitality) }, capped: false, note: 'departs from D2 charstats.txt' },
          gap: { metric: 'career deaths a run vs the median class', value: cs.bot.career.deathsPerRun, median: r3(medianDeaths)!, after: null },
          evidence: [...liveEvidence, { source: 'career', metric: 'deathsPerRun', value: cs.bot.career.deathsPerRun, n: cs.bot.career.runs }, { source: 'career', metric: 'hellBaal', value: `${cs.bot.career.hellBaal}/${cs.bot.career.runs}` }],
          confidence: enoughN ? 'medium' : 'low',
          harness: { required: true, command: careerCommand(c) },
        });
      }
    }
    if (!made)
      proposals.push({
        id: '',
        kind: 'class-unexplained',
        target: { type: 'class', id: c, cls: c },
        lever: null,
        change: { multiplier: null, to: null, capped: false, note: 'no lever found: damage stands at the median on the ladder and the careers die no more than the median class' },
        gap: { metric: 'liveIndex', value: cs.liveIndex!, median: 1, after: null },
        evidence: [...liveEvidence, { source: 'ladder', metric: 'best archetype ratio', value: cs.bot.ladder?.ratio ?? 'n/a' }, { source: 'career', metric: 'deathsPerRun', value: cs.bot.career?.deathsPerRun ?? 'n/a' }],
        confidence: 'low',
        harness: { required: true, command: careerCommand(c) },
      });
  }

  // Lone skills: under half their class's median on the ladder, raised to the lower of the class's and the global median.
  for (const s of skills.filter((x) => x.damage && !x.evolves && x.inClass != null && x.inClass < RULES.skillUnder)) {
    if (proposals.some((p) => p.target.type === 'skill' && p.target.id === s.id && p.target.cls === s.cls)) continue;
    const raw = Math.min(1 / s.inClass!, 1 / s.global!);
    const m = step(Math.min(raw, RULES.maxSkillStep));
    if (m < RULES.minStep) continue;
    const unplayed = s.share != null && s.share < RULES.unplayed;
    proposals.push({
      id: '',
      kind: 'skill-damage',
      target: { type: 'skill', id: s.id, cls: s.cls },
      lever: damageLever(kitOf(s.id, s.cls)),
      change: { multiplier: r3(m), to: null, capped: raw > RULES.maxSkillStep, note: reworkNote(raw) },
      gap: { metric: 'ladder.inClass (skill vs its class median skill)', value: s.inClass!, median: 1, after: r3(Math.min(s.inClass! * m, 1)) },
      evidence: [
        { source: 'ladder', metric: `${s.id}.inClass`, value: s.inClass! },
        { source: 'ladder', metric: `${s.id}.global`, value: s.global! },
        { source: 'leaderboard', metric: `${s.id}.share`, value: s.share ?? 'not in the class list' },
        ...(s.tickets.length ? [{ source: 'linear' as const, metric: 'tickets', value: s.tickets.join(' ') }] : []),
      ],
      confidence: unplayed ? 'medium' : 'low',
      harness: { required: m > 1.25, command: ladderCommand },
    });
  }
  const order = { 'class-damage': 0, 'class-survival': 1, 'class-unexplained': 2, 'skill-damage': 3 };
  const confOrder = { high: 0, medium: 1, low: 2 };
  const liveOf = (c: ClassId) => classes.find((x) => x.id === c)!.liveIndex ?? 1;
  proposals.sort((a, b) => order[a.kind] - order[b.kind] || (a.kind.startsWith('class') ? liveOf(a.target.cls) - liveOf(b.target.cls) : 0) || confOrder[a.confidence] - confOrder[b.confidence] || (b.change.multiplier ?? 0) - (a.change.multiplier ?? 0));
  proposals.forEach((p, i) => (p.id = `P${i + 1}`));

  return {
    schema: SCHEMA,
    generatedAt: inp.now,
    date,
    build: inp.build,
    commit: inp.commit,
    rules: RULES,
    sources,
    classes,
    skills,
    proposals,
    leaders: classes.filter((c) => c.standing === 'leads').map((c) => ({ cls: c.id, liveIndex: c.liveIndex!, note: 'fact only: no cut (docs/working.md#the-game, no nerfs)' })),
    tickets: tickets.map(({ id, title, status, open, classes: cl, skills: sk, asks }) => ({ id, title, status, open, classes: cl, skills: sk, asks })),
    analytics: { ...inp.analytics, suggestedEvents: inp.analytics.events.length ? [] : ANALYTICS_EVENTS },
  };
}

// ---- the Markdown ----

const f = (x: number | null | undefined, d = 2) => (x == null ? '-' : x.toFixed(d));
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The report as compact Markdown: front matter, the rules, then tables keyed by ids. `json`: the JSON's path from the doc. */
export function renderMarkdown(r: StateReport, opts: { json: string; title: string; preface?: string[] }): string {
  const out: string[] = [];
  out.push('---', `date: ${r.date}`, `generated: ${r.generatedAt}`, `build: ${r.build ?? 'unknown'}`, `commit: ${r.commit}`, `schema: ${r.schema}`, `json: ${opts.json}`, 'sources:');
  for (const s of r.sources) out.push(`  - {id: ${s.id}, status: ${s.status}, trust: ${s.trust}, n: {${Object.entries(s.n).map(([k, v]) => `${k}: ${v}`).join(', ')}}, period: ${s.period.from ?? '-'}..${s.period.to ?? '-'}}`);
  out.push('---', '', `# ${opts.title}`, '');
  if (opts.preface) out.push(...opts.preface, '');

  out.push('## Rules', '');
  out.push(
    `- liveIndex = geomean(reachHell, reachTier10, hellSpeed), each over the class median. reachHell = smoothed(players hell / players normal); reachTier10 = smoothed(players tier-10 / players hell); hellSpeed = 1 / median Hell time. smoothed(k, n) = (k+1)/(n+2).`,
    `- botIndex = geomean(push kills/min, smoothed careers' Hell Baal kills, ladder best archetype geomean(killsX, bossX) over ${RULES.stages.join(', ')}), each over the class median; a god-mode push is left out.`,
    `- standing: trails < ${RULES.trails}, leads > ${RULES.leads} liveIndex. A board with < ${RULES.minPlayers} players of a class is low-n.`,
    `- skill global / inClass = geomean over ${RULES.stages.join(', ')} of geomean(horde, boss) against the stage's median skill / the class's median skill (skill ladder, max level, alone).`,
    `- class-damage: a trailing class's held skills (hellShare >= ${RULES.held}; share when it has < ${RULES.minPlayers} Hell clears) with global < ${RULES.classSkillUnder}, up to 3: multiplier = 1 / global, capped ${RULES.maxClassStep}.`,
    `- class-survival: a trailing class whose careers die >= ${RULES.deathsOver}x the median class: CHARSTATS lifePerLevel and lifePerVitality to the classes' median.`,
    `- class-unexplained: a trailing class with neither: no lever, a harness run named.`,
    `- skill-damage: any damage skill that isn't a base (one that evolves) with inClass < ${RULES.skillUnder}: multiplier = min(1 / inClass, 1 / global), capped ${RULES.maxSkillStep}, to the lower of its class's and the global median, never the top.`,
    `- multipliers round to ${RULES.round}; under ${RULES.minStep}, none. Every multiplier scales the lever's damage result. A gap past ${RULES.rework}× carries a note: a mechanic to check before scaling.`,
    `- confidence: high = live n >= ${RULES.minPlayers} and botIndex < 1; medium = one of them (a skill: unplayed, share < ${RULES.unplayed}); low = neither.`,
    '- No nerfs: a leader is listed under Leaders, with no proposal.',
    '',
  );

  out.push('## Classes', '', '| rank | class | standing | liveIndex | botIndex | players n/nm/h/t1/t10 | reachHell | reachT10 | hell median s | median level | top tier | push kpm | career deaths/run | career Hell Baal | ladder best | tickets |', '|--:|---|---|--:|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|---|---|');
  for (const c of [...r.classes].sort((a, b) => a.rank - b.rank)) {
    const p = c.live?.playersByBoard ?? {};
    out.push(
      `| ${c.rank} | ${c.id} | ${c.standing} | ${f(c.liveIndex)} | ${f(c.botIndex)} | ${['normal', 'nightmare', 'hell', 'tier-1', 'tier-10'].map((b) => p[b] ?? '-').join('/')}${c.live?.lowN.length ? ` (low-n: ${c.live.lowN.join(',')})` : ''} | ${f(c.live?.reachHell, 3)} | ${f(c.live?.reachTier10, 3)} | ${f(c.live?.medianTime.hell, 0)} | ${c.live?.medianLevel ?? '-'} | ${c.live?.highestTier ?? '-'} | ${c.bot.push ? `${f(c.bot.push.killsPerMinute, 0)}${c.bot.push.god ? ' god' : ''}` : '-'} | ${f(c.bot.career?.deathsPerRun)} | ${c.bot.career ? `${c.bot.career.hellBaal}/${c.bot.career.runs}` : '-'} | ${c.bot.ladder ? `${c.bot.ladder.best} ${f(c.bot.ladder.ratio)}` : '-'} | ${c.tickets.join(' ') || '-'} |`,
    );
  }
  out.push('');

  out.push('## Leaders', '');
  if (r.leaders.length) for (const l of r.leaders) out.push(`- ${l.cls}: liveIndex ${f(l.liveIndex)}. ${l.note}.`);
  else out.push('- none');
  out.push('');

  out.push('## Proposals', '', '| id | kind | target | lever | current | change | gap → after | evidence | confidence | harness |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const p of r.proposals) {
    const change = `${p.change.multiplier != null ? `×${p.change.multiplier.toFixed(2)}${p.change.capped ? ' (capped)' : ''}` : p.change.to ? Object.entries(p.change.to).map(([k, v]) => `${k}=${v}`).join(' ') : '-'}${p.change.note ? `; ${p.change.note}` : ''}`;
    out.push(
      `| ${p.id} | ${p.kind} | ${p.target.cls}${p.target.type === 'skill' ? `:${p.target.id}` : ''} | ${p.lever ? `${p.lever.ref} (line ${p.lever.line})` : '-'} | ${cell(p.lever?.current.map((c) => `${c.name}=${c.value}`).join('; ') || '-')} | ${change} | ${p.gap.metric}: ${f(p.gap.value)} → ${f(p.gap.after)} (median ${f(p.gap.median)}) | ${cell(p.evidence.map((e) => `${e.source}.${e.metric}=${typeof e.value === 'number' ? f(e.value, 3) : e.value}${e.n != null ? ` n=${e.n}` : ''}`).join('; '))} | ${p.confidence} | ${p.harness.required ? `\`${p.harness.command}\`` : 'no'} |`,
    );
  }
  if (!r.proposals.length) out.push('| - | none | | | | | | | | |');
  out.push('');

  out.push('## Sources', '', '| id | status | trust | n | period | where | notes |', '|---|---|---|---|---|---|---|');
  for (const s of r.sources)
    out.push(`| ${s.id} | ${s.status} | ${s.trust} | ${Object.entries(s.n).map(([k, v]) => `${k}=${v}`).join(' ') || '-'} | ${s.period.from ?? '-'}..${s.period.to ?? '-'} | ${cell(s.where)} | ${cell(s.notes.join('; '))} |`);
  out.push('');

  out.push('## Skills by class', '', 'Damage skills on the ladder, by global standing. share: of the class\'s live runs; hellShare: of its Hell clears; base: it evolves into another skill.', '');
  for (const c of [...r.classes].sort((a, b) => a.rank - b.rank)) {
    const ss = r.skills.filter((s) => s.cls === c.id && s.global != null).sort((a, b) => b.global! - a.global!);
    out.push(`### ${c.id}`, '', '| rank | skill | base | global | inClass | share | hellShare | tickets |', '|--:|---|---|--:|--:|--:|--:|---|');
    for (const s of ss) out.push(`| ${s.rankInClass} | ${s.id} | ${s.evolves ? 'yes' : ''} | ${f(s.global)} | ${f(s.inClass)} | ${f(s.share)} | ${f(s.hellShare)} | ${s.tickets.join(' ') || '-'} |`);
    const off = r.skills.filter((s) => s.cls === c.id && s.global == null).map((s) => s.id);
    if (off.length) out.push('', `No ladder damage (utility, or needs another skill): ${off.join(', ')}.`);
    out.push('');
  }

  out.push('## Tickets', '', '| id | open | asks | classes | skills | title |', '|---|---|---|---|---|---|');
  for (const t of r.tickets) out.push(`| ${t.id} | ${t.open ? 'yes' : 'no'} | ${t.asks} | ${t.classes.join(' ') || '-'} | ${t.skills.join(' ') || '-'} | ${cell(t.title)} |`);
  if (!r.tickets.length) out.push('| - | | | | | none |');
  out.push('');

  out.push('## Analytics', '');
  out.push(`- clients: ${r.analytics.clients.join(', ') || 'none'}; events sent: ${r.analytics.events.join(', ') || 'none'}.`);
  if (r.analytics.suggestedEvents.length) out.push('- events that would fill the gaps (a note, not built):', ...r.analytics.suggestedEvents.map((e) => `  - \`${e}\``));
  out.push('');
  return out.join('\n');
}

// ---- the kits, read from their source ----

/** Each class's skills from its kit: name, whether it deals damage, and its damage line's function and constants. */
export function scanKit(cls: ClassId, text: string, file: string): KitSkill[] {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^ {2}skills: \{/.test(l));
  const end = lines.findIndex((l, i) => i > start && /^ {2}passives: \{/.test(l));
  if (start < 0) return [];
  const defs = new Map<string, number>();
  lines.forEach((l, i) => {
    const m = /^(?:export )?(?:const|let|function) ([A-Za-z_$][\w$]*)\b/.exec(l);
    if (m && !defs.has(m[1])) defs.set(m[1], i);
  });
  const constant = (name: string) => {
    const at = defs.get(name);
    if (at == null) return null;
    const value = lines[at].replace(/^(?:export )?(?:const|let) [\w$]+(?:: [^=]+)? = /, '').replace(/;\s*(\/\/.*)?$/, '').trim();
    return { name, line: at + 1, value: value.length > 80 ? `${value.slice(0, 77)}...` : value };
  };
  const out: KitSkill[] = [];
  const stop = end < 0 ? lines.length : end;
  for (let i = start + 1; i < stop; i++) {
    const m = /^ {4}([a-zA-Z]\w*): \{$/.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    while (j < stop && !/^ {4}\}/.test(lines[j])) j++;
    const body = lines.slice(i, j);
    const name = /^ {6}name: '((?:[^'\\]|\\.)*)'/.exec(body.find((l) => /^ {6}name: /.test(l)) ?? '')?.[1]?.replace(/\\'/g, "'") ?? m[1];
    const at = body.findIndex((l) => /^ {6}damage[:(]/.test(l));
    const dmgText = at >= 0 ? body.slice(at, at + 6).join(' ') : '';
    const damage = at >= 0 && !/^ {6}damage: 0,/.test(body[at]);
    const called = [...dmgText.matchAll(/\b([a-z][\w$]*)\(/g)].map((x) => x[1]).filter((n) => defs.has(n));
    const helper = called[0] ? { name: called[0], line: defs.get(called[0])! + 1 } : null;
    const read = new Set<string>();
    const consts = (t: string) => [...t.matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].forEach((x) => read.add(x[1]));
    consts(dmgText);
    if (helper) {
      // The helper's own lines: up to the next top-level line (a definition, a comment, a blank).
      let e = helper.line;
      while (e < lines.length && e < helper.line + 12 && !/^(?:export |const |let |function |\/\/|\/\*\*|\}|$)/.test(lines[e])) e++;
      consts(lines.slice(helper.line - 1, e + (/^\}/.test(lines[e] ?? '') ? 1 : 0)).join(' '));
    }
    out.push({
      id: m[1],
      cls,
      name,
      file,
      line: i + 1,
      damage,
      evolved: body.some((l) => /^ {6}evolved: true/.test(l)),
      evolves: body.some((l) => /^ {6}evolution: \{/.test(l)),
      helper,
      constants: [...read].map(constant).filter((c): c is NonNullable<typeof c> => !!c).slice(0, 6),
    });
    i = j;
  }
  return out;
}

export function scanLife(text: string): LifeRow[] {
  const lines = text.split('\n');
  return CLASSES.flatMap((cls) => {
    const at = lines.findIndex((l) => new RegExp(`^ {2}${cls}: \\{ vit: \\d+`).test(l));
    const m = at >= 0 ? /lifePerLevel: (\d+), lifePerVitality: (\d+)/.exec(lines[at]) : null;
    return m ? [{ cls, lifePerLevel: +m[1], lifePerVitality: +m[2], line: at + 1 }] : [];
  });
}
