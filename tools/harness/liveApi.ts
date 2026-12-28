/**
 * The deepest live heroes off the public leaderboard API (HOR-7534), for live-heroes.ts --pick --deep N --api: the same
 * run records the database tools read (a board's run, `GET /runs/<id>`, is the record the service keeps, less the
 * hero's gold), so a machine without a backup's copy picks the wall test's heroes too. Reads only what any visitor's
 * page reads, at most one call every READ_GAP ms, under the service's 240 reads a minute.
 */

/**
 * The live site's leaderboard API. D2S_LIVE_API reads another: the online boards, where today's players' runs go, are
 * `https://api.d2survivors.example/v1/lb` (docs/reference/online.md, "The boards"), with the same paths and records.
 */
export const LIVE_API = process.env.D2S_LIVE_API || 'https://d2survivors.example/api/leaderboard';
/** Milliseconds between two reads: 200 a minute at most, under the service's GET_LIMIT of 240 (D2S_LIVE_GAP for gentler). */
export const READ_GAP = Number(process.env.D2S_LIVE_GAP) || 300;

/** A run as live-heroes.ts reads a backup's row: its board, class, kills a minute (kp), damage a second (dp), record. */
export interface ApiRun {
  board: string;
  class: string;
  kp: number;
  dp: number;
  rec: unknown;
}

interface BoardRow {
  id: string;
  player: string;
}

type Fetch = (url: string) => Promise<unknown>;

/** A run's kills a minute and damage a second, as the service's runs table keeps them (kp, dp), from its pace. */
export function paceOf(rec: { pace?: { kills?: number; seconds?: number; damage?: number; damageSeconds?: number } }) {
  const p = rec.pace ?? {};
  const kp = p.kills && p.seconds ? Math.round((p.kills * 60) / p.seconds) : 0;
  const dp = p.damage && p.damageSeconds ? Math.round(p.damage / p.damageSeconds) : 0;
  return { kp, dp };
}

/**
 * Each class's `deep` deepest runs, one a player, from its highest tier down (the statistics' highestTier), each
 * board's first 100 by time. Hidden (flagged) runs are never served, so every run is one that counts. With `below`,
 * from that tier down instead where the class reaches it: the heroes at a band of the board, not its top. With `only`,
 * those classes alone (a class's measure without reading every other class's boards).
 */
export async function deepRuns(deep: number, get: Fetch = paced(), below = Infinity, only: string[] = []): Promise<ApiRun[]> {
  const stats = (await get(`${LIVE_API}/stats`)) as { classes: { class: string; highestTier: number }[] };
  const runs: ApiRun[] = [];
  for (const { class: cls, highestTier } of stats.classes) {
    if (only.length && !only.includes(cls)) continue;
    const players = new Set<string>();
    for (let tier = Math.min(highestTier, below); tier > 0 && players.size < deep; tier--) {
      const board = `tier-${tier}`;
      const { rows } = (await get(`${LIVE_API}/boards/${board}?class=${cls}&limit=100`)) as { rows: BoardRow[] };
      for (const row of rows) {
        if (players.size >= deep || players.has(row.player)) continue;
        const rec = (await get(`${LIVE_API}/runs/${row.id}`)) as { pace?: object };
        players.add(row.player);
        runs.push({ board, class: cls, ...paceOf(rec), rec });
      }
    }
    console.error(`[live] ${cls}: ${players.size} heroes from T${highestTier} down`);
  }
  return runs;
}

/** fetch's JSON, one read every READ_GAP ms, with a plain client name (no address of the user's). */
export function paced(gap = READ_GAP): Fetch {
  let last = 0;
  return async (url) => {
    const wait = last + gap - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    // A busy server's refusal (429, 5xx) is tried again after a pause, twice, before the read fails.
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { headers: { 'User-Agent': 'd2s-balance-tool' } });
      if (r.ok) return r.json();
      if (attempt >= 2 || !(r.status === 429 || r.status >= 500)) throw new Error(`${url}: ${r.status}`);
      await new Promise((done) => setTimeout(done, 5000 * (attempt + 1)));
      last = Date.now();
    }
  };
}
