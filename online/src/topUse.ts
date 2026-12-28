// What each class's top 20 players use (HOR-8750), for the website's leaderboard: GET /v1/lb/top. Players read the
// boards for build ideas, and a fan site counted each skill and item of each class's top 20; this is our own count, with
// each line's runs to open.
//
// - **Who counts:** each player's best clear with the class in a mode (her deepest tier, then her fastest there, as the
//   boards and the tier picker order runs), the class's top TOP_MOST by it. Ranked runs alone, as the public boards
//   rank them: proven, not hidden, of an active account (boards.ts RANKED). No viewer is asked: a hidden player reads the
//   same answer as anyone (shadow hiding: nothing in it shows she's hidden; her own runs simply aren't in it).
// - **Never on a read** (24 Nov: one heavy read reset live's D1): the five-minute cron computes each mode again at most
//   every TOP_EVERY_MS and keeps it in D1 (`top_summary`); a read is that one row. A hide or a ban leaves the summary
//   at the next refresh, minutes later.
// - **Light to compute:** each class's ranked runs walked from its deepest and fastest down (`board_runs_top`, migration
//   0046), each player's first row there her best, till the class has its TOP_MOST players: a few pages of the index a
//   class, never the whole board (13 Dec, live, 630 online: the pass over every ranked run of Softcore it replaces read
//   2.1M rows and held shard 0's one thread 1.3-1.9 s each five minutes). Then each top run's id read by its row (≤ 140
//   a mode), and the records (6-10 KB each) of the runs new to the top since the last refresh alone. A run already in
//   it keeps what it was counted with: a record never changes once stored.
import type { TopClass, TopItem, TopLine, TopResponse, TopRun, TopSkill } from '../../src/leaderboard/api.ts';
import type { RunRecord } from '../../src/leaderboard/record.ts';
import { CLASSES, SKILL_MOD_NAMES, type LbClass } from '../../src/leaderboard/rules.ts';
import { MODES, type Env, type Mode } from './env.ts';
import { type Bases, unpackJson } from './packed.ts';
import { d1Bases } from './recordStore.ts';

/** The players a class's summary takes. */
export const TOP_MOST = 20;
/** How often a mode's summary is computed again (by the five-minute cron). */
export const TOP_EVERY_MS = 5 * 60_000;
/** The records read a statement, for the runs new to the top. */
const RECORDS_A_READ = 20;

/** What a run is counted with: its skills and passives with a level ([id, name, evolution]) and its named gear. */
interface Picks {
  skills: [id: string, name: string, mod: string | null][];
  passives: [id: string, name: string, mod: string | null][];
  items: [name: string, rarity: TopItem['r']][];
}

/** The ranked rows a page of a class's walk reads (`topRuns`). */
export const TOP_PAGE = 500;

/**
 * A page of a class's ranked runs (?1 the mode, ?2 the class) below tier ?3, the deepest first, then the faster, the
 * lower level, the earlier: the order the boards and the tier picker rank a player's runs in, read from
 * `board_runs_top` (migration 0046) alone, ?4 rows at most.
 */
const TOP_WALK = `SELECT b.rowid AS rid, b.account, b.tier, b.time, b.level FROM board_runs b INDEXED BY board_runs_top
   WHERE b.mode = ?1 AND b.class = ?2 AND b.proof = 'proven' AND b.hidden = 0 AND b.tier < ?3
   ORDER BY b.tier DESC, b.time, b.level, b.ended LIMIT ?4`;

/** A whole tier (?3) of a class's ranked runs, in the walk's order: the tier a full page ended in. */
const TOP_TIER = `SELECT b.rowid AS rid, b.account, b.tier, b.time, b.level FROM board_runs b INDEXED BY board_runs_top
   WHERE b.mode = ?1 AND b.class = ?2 AND b.proof = 'proven' AND b.hidden = 0 AND b.tier = ?3
   ORDER BY b.time, b.level, b.ended`;

type Ranked = { rid: number; account: string; tier: number; time: number; level: number };

/**
 * Each class's top `most` in `mode`, best first: each player's best clear with the class (her deepest tier, then her
 * fastest there, the lower level, the earlier), ranked runs of active accounts alone, as the public boards rank them.
 * A class's ranked runs are walked in that order a page at a time, each player's first row her best, till `most` players
 * or the board's end; a page (`page` rows) that ends inside a tier is followed by that tier whole, so no player's best
 * is split. Then each top run's id, player and name read by its row.
 */
export async function topRuns(env: Env, mode: Mode, most: number, page = TOP_PAGE): Promise<(TopRun & { class: LbClass })[]> {
  const active = new Set((await env.DB.prepare("SELECT id FROM accounts WHERE state = 'active'").all<{ id: string }>()).results.map((r) => r.id));
  const picked: (Ranked & { class: LbClass })[] = [];
  for (const cls of CLASSES) {
    const seen = new Set<string>();
    let found = 0;
    const take = (rows: Ranked[]) => {
      for (const r of rows) {
        if (found >= most) return;
        if (seen.has(r.account) || !active.has(r.account)) continue;
        seen.add(r.account);
        picked.push({ ...r, class: cls });
        found++;
      }
    };
    for (let below = Number.MAX_SAFE_INTEGER; found < most; ) {
      const { results: rows } = await env.DB.prepare(TOP_WALK).bind(mode, cls, below, page).all<Ranked>();
      if (rows.length < page) {
        take(rows);
        break;
      }
      const last = rows[rows.length - 1].tier;
      take(rows.filter((r) => r.tier > last));
      if (found >= most) break;
      take((await env.DB.prepare(TOP_TIER).bind(mode, cls, last).all<Ranked>()).results);
      below = last;
    }
  }
  const { results: named } = await env.DB.prepare('SELECT b.rowid AS rid, b.id, b.player, a.name FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.rowid IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(picked.map((r) => r.rid)))
    .all<{ rid: number; id: string; player: string; name: string | null }>();
  const byRid = new Map(named.map((r) => [r.rid, r]));
  return picked.flatMap((r) => {
    const n = byRid.get(r.rid);
    return n ? [{ class: r.class, tier: r.tier, time: r.time, level: r.level, id: n.id, player: n.player, name: n.name }] : [];
  });
}

/** The five-minute cron's: each mode's summary computed again where it's TOP_EVERY_MS old (a minute's slack for the cron's own drift). */
export async function refreshTop(env: Env, now: number): Promise<void> {
  for (const mode of MODES) {
    const kept = await env.DB.prepare('SELECT top, computed FROM top_summary WHERE mode = ?1').bind(mode).first<{ top: string; computed: number }>();
    if (kept && now - kept.computed < TOP_EVERY_MS - 60_000) continue;
    const began = Date.now();
    const top = await computeTop(env, mode, kept ? (JSON.parse(kept.top) as TopResponse['classes']) : {});
    await env.DB.prepare('UPDATE top_summary SET top = ?2, computed = ?3 WHERE mode = ?1').bind(mode, JSON.stringify(top), now).run();
    console.log(JSON.stringify({ top: mode, ms: Date.now() - began, runs: Object.values(top).reduce((n, c) => n + (c?.runs.length ?? 0), 0) }));
  }
}

/** A mode's summary computed from the boards, the runs already in `before` counted as they were. */
export async function computeTop(env: Env, mode: Mode, before: TopResponse['classes']): Promise<TopResponse['classes']> {
  const results = await topRuns(env, mode, TOP_MOST);
  const known = picksOf(before);
  const fresh = results.map((r) => r.id).filter((id) => !known.has(id));
  for (let i = 0; i < fresh.length; i += RECORDS_A_READ) {
    const ids = fresh.slice(i, i + RECORDS_A_READ);
    const { results: records } = await env.DB.prepare('SELECT id, account, record FROM board_runs WHERE id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids)).all<{ id: string; account: string; record: string }>();
    // Each kept against its base, or JSON (HOR-9281, recordStore.ts): the bases read in one statement.
    const bases = await d1Bases(env, records);
    for (const r of records) known.set(r.id, picksFromRecord(r.record, bases(r.account)));
  }
  const classes: TopResponse['classes'] = {};
  for (const cls of CLASSES) {
    const runs = results.filter((r) => r.class === cls).map(({ id, player, name, tier, time, level }) => ({ id, player, name, tier, time, level }));
    if (runs.length) classes[cls] = summarize(runs, runs.map((r) => known.get(r.id) ?? NO_PICKS));
  }
  return classes;
}

const NO_PICKS: Picks = { skills: [], passives: [], items: [] };

/** A stored record's picks; none from one that doesn't read (a record is the server's own, so never expected). */
export function picksFromRecord(text: string, bases?: Bases): Picks {
  let json: string;
  try {
    json = unpackJson(text, bases);
  } catch (error) {
    // A record kept against a base that doesn't read (HOR-9281: its base missing or another): never quietly a hero with
    // no picks.
    console.error(`[top] a board record doesn't read: ${error instanceof Error ? error.message : String(error)}`);
    return NO_PICKS;
  }
  try {
    const hero = (JSON.parse(json) as RunRecord).hero;
    const named = new Set(['u', 's', 'w']);
    return {
      skills: hero.skills.filter((s) => s.level > 0).map((s) => [s.id, s.name, s.mod ?? null]),
      passives: hero.passives.filter((s) => s.level > 0).map((s) => [s.id, s.name, s.mod ?? null]),
      items: hero.gear.filter((g) => named.has(g.item.r)).map((g) => [g.item.n, g.item.r as TopItem['r']]),
    };
  } catch {
    return NO_PICKS;
  }
}

/** The picks of every run in a kept summary, read back from its lines: a run's are the lines that hold it. */
function picksOf(classes: TopResponse['classes']): Map<string, Picks> {
  const picks = new Map<string, Picks>();
  for (const c of Object.values(classes)) {
    if (!c) continue;
    const of = c.runs.map((r) => {
      const p: Picks = { skills: [], passives: [], items: [] };
      picks.set(r.id, p);
      return p;
    });
    const back = (lines: TopSkill[], into: (p: Picks) => Picks['skills']) => {
      for (const line of lines) {
        for (const i of line.runs) {
          const mod = line.mods.find((m) => m.runs.includes(i))?.id ?? null;
          if (of[i]) into(of[i]).push([line.id, line.name, mod]);
        }
      }
    };
    back(c.skills, (p) => p.skills);
    back(c.passives, (p) => p.passives);
    for (const line of c.items) for (const i of line.runs) of[i]?.items.push([line.id, line.r]);
  }
  return picks;
}

/** The most used first; on a tie, by name. */
const byUse = <T extends TopLine>(lines: T[]) => lines.sort((a, b) => b.runs.length - a.runs.length || a.name.localeCompare(b.name));

/** A class's summary: its runs, best first, and the lines that count them. */
export function summarize(runs: TopRun[], picks: Picks[]): TopClass {
  const lines = (pick: (p: Picks) => Picks['skills']): TopSkill[] => {
    const found = new Map<string, TopSkill>();
    for (const [i, p] of picks.entries()) {
      // A skill once a run, whatever a record holds.
      for (const [id, name, mod] of new Map(pick(p).map((s) => [s[0], s])).values()) {
        const line = found.get(id) ?? { id, name, runs: [], mods: [] };
        line.runs.push(i);
        if (mod) {
          let m = line.mods.find((x) => x.id === mod);
          if (!m) line.mods.push((m = { id: mod, name: SKILL_MOD_NAMES[id]?.[mod] ?? mod, runs: [] }));
          m.runs.push(i);
        }
        found.set(id, line);
      }
    }
    return byUse([...found.values()].map((l) => ({ ...l, mods: byUse(l.mods) })));
  };
  const items = new Map<string, TopItem>();
  for (const [i, p] of picks.entries()) {
    // Two of one ring worn: once.
    for (const [name, r] of new Map(p.items.map((x) => [x[0], x])).values()) {
      const line = items.get(name) ?? { id: name, name, r, runs: [] };
      line.runs.push(i);
      items.set(name, line);
    }
  }
  return { runs, skills: lines((p) => p.skills), passives: lines((p) => p.passives), items: byUse([...items.values()]) };
}

/** GET /top: a mode's kept summary, the same for every reader; none yet before the cron first computes it. */
export async function topAnswer(env: Env, mode: Mode): Promise<TopResponse> {
  const kept = await env.DB.prepare('SELECT top, computed FROM top_summary WHERE mode = ?1').bind(mode).first<{ top: string; computed: number }>();
  return {
    mode,
    computed: kept?.computed ? new Date(kept.computed).toISOString() : null,
    most: TOP_MOST,
    classes: kept?.computed ? (JSON.parse(kept.top) as TopResponse['classes']) : {},
  };
}
