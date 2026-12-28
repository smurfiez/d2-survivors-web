// The replay kits players' desktop apps fetch to replay runs of other builds than their own (the owner's 23 Nov: "i
// really need players to clear the queue"; the backlog was 35,000 jobs of 20261120.1 and 7,800 of 20261122.1, and an
// app took only its own build's). A build's kit is that build's own replay, the box's code for it, sealed (tools/replay/
// kit.ts; a build from before the kit with the player's hooks, kitHooks.ts), put in the RUNS bucket by a person
// (tools/replay/kitPack.ts put): `kits/<build>.json.gz`, the kit, and `kits/<build>.json`, its manifest with the kit's
// SHA-256, put last. Our code only: no Blizzard file is in a kit, and the app replays on the player's own extraction,
// whose game data hash must still be the job's.
//
// - **Which builds** (`kitsServed`): every manifest under kits/, read at most every KITS_CACHE_MS an isolate. An app that
//   says it fetches kits (`kits: true` on its lease ask, desktop/replays.ts) is leased jobs of its own build and of each
//   of these (playerReplays.ts lease), the kit's build, hash and size named with a job of another build than its own.
// - **The kit** (`serveKit`, GET /v1/replays/kit/<build>): to a signed-in app that may replay, the bytes as they were
//   put, with their SHA-256 (`x-d2s-kit-sha256`): the app checks the bytes against the lease's before it runs anything.
import type { Account } from './accounts.ts';
import type { Env } from './env.ts';

/** A build's id as a kit is kept under: a release's (20261120.1), or staging's "dev". */
export const KIT_BUILD = /^(\d{8}\.\d{1,4}|dev)$/;
/** Where a build's kit and its manifest are kept in the RUNS bucket. */
export const kitKey = (build: string) => `kits/${build}.json.gz`;
export const manifestKey = (build: string) => `kits/${build}.json`;
/** How long an isolate keeps the list of kits before it reads it again: a kit put shows within this. */
export const KITS_CACHE_MS = 5 * 60_000;
/** The most a kit may be (about 11 MB today). */
export const KIT_BYTES_MOST = 64 * 1024 * 1024;

/** A kit's manifest (kitPack.ts put writes it): its build, its bytes' SHA-256 and size, its commit. */
export interface KitManifest {
  build: string;
  sha256: string;
  bytes: number;
  commit: string;
  /** A build from before the kit, made with the player's hooks (kitHooks.ts). */
  hooked?: boolean;
  /** When it was put (ms). */
  at: number;
}

/** What a lease names of the kit for a job of another build than the app's: the app fetches it and checks it. */
export type LeaseKit = Pick<KitManifest, 'build' | 'sha256' | 'bytes'>;

/** A manifest as read, or null where it doesn't read as one. */
export function readManifest(text: string): KitManifest | null {
  try {
    const m = JSON.parse(text) as Partial<KitManifest>;
    if (typeof m.build !== 'string' || !KIT_BUILD.test(m.build)) return null;
    if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) return null;
    if (typeof m.bytes !== 'number' || !Number.isInteger(m.bytes) || m.bytes <= 0 || m.bytes > KIT_BYTES_MOST) return null;
    return { build: m.build, sha256: m.sha256, bytes: m.bytes, commit: typeof m.commit === 'string' ? m.commit : '', ...(m.hooked === true && { hooked: true }), at: typeof m.at === 'number' ? m.at : 0 };
  } catch {
    return null;
  }
}

let cached: { at: number; kits: Map<string, KitManifest> } | null = null;

/** The kits served now, by build (each manifest under kits/), read again past KITS_CACHE_MS or with `fresh`. */
export async function kitsServed(env: Env, now: number, fresh = false): Promise<Map<string, KitManifest>> {
  if (!fresh && cached && now - cached.at < KITS_CACHE_MS) return cached.kits;
  const kits = new Map<string, KitManifest>();
  if (env.RUNS) {
    const listed = await env.RUNS.list({ prefix: 'kits/' });
    for (const object of listed.objects) {
      if (!object.key.endsWith('.json') || object.size > 4096) continue;
      const read = await env.RUNS.get(object.key);
      const manifest = read && readManifest(await read.text());
      if (manifest && object.key === manifestKey(manifest.build)) kits.set(manifest.build, manifest);
    }
  }
  cached = { at: now, kits };
  return kits;
}

/** The tests' fresh start: no list kept. */
export function forgetKits() {
  cached = null;
}

/**
 * The builds an app's lease may hand it jobs of: its own, and where it fetches kits (`kits`) every build with a kit
 * served, each with what the lease names of it.
 */
export async function leaseBuilds(env: Env, own: string, kits: boolean, now: number): Promise<Map<string, LeaseKit | null>> {
  const builds = new Map<string, LeaseKit | null>([[own, null]]);
  if (!kits) return builds;
  for (const [build, m] of await kitsServed(env, now)) if (build !== own) builds.set(build, { build, sha256: m.sha256, bytes: m.bytes });
  return builds;
}

/** Build `build`'s kit as it was put, with its SHA-256; 404 where none is served. */
export async function serveKit(env: Env, build: string, now: number): Promise<Response> {
  const manifest = KIT_BUILD.test(build) ? (await kitsServed(env, now)).get(build) : undefined;
  const object = manifest && (await env.RUNS?.get(kitKey(build)));
  if (!manifest || !object) return new Response(JSON.stringify({ error: 'no_kit', message: 'No replay kit for that build.' }), { status: 404, headers: { 'content-type': 'application/json' } });
  return new Response(object.body, {
    status: 200,
    headers: { 'content-type': 'application/gzip', 'content-length': String(object.size), 'x-d2s-kit-sha256': manifest.sha256, 'cache-control': 'no-store' },
  });
}

/**
 * How long past its due a lease still lets its app fetch its build's kit (HOR-9409): an ~11 MB fetch on a slow line may
 * outlast a short lease, and a kit refused stops the app's other builds' jobs for an hour (desktop/replays.ts).
 */
export const KIT_LEASE_GRACE_MS = 10 * 60_000;

/** The longest a lease runs (playerReplays.ts LEASE_MOST_MS, held equal by a test; not imported, as that file imports this). */
export const KIT_LEASE_LONGEST_MS = 90 * 60_000;

/**
 * Whether `account`'s app may fetch build `build`'s kit (HOR-9409), past what the lease asks of any app (index.ts
 * replayRefusal and the dial's share): its replays not stopped (player_replayers, as the lease checks), and, but with
 * REPLAY_KIT_LEASE `off`, a lease of that build out to it, or lapsed within KIT_LEASE_GRACE_MS. A lease says its build
 * since migration 0048 (`player_leases.build`, written as it's handed out), so a made canary's stays its app's while the
 * job it was made from is judged and forgotten. One from before says none, and is matched by its job: a player job's
 * (player_jobs), an ordinary canary's (replay_canaries), or a made canary's (`<job>#made`, MADE: the job it was made
 * from, in replay_waiting or player_jobs).
 *
 * One D1 read, before any of the bucket's, and bounded by the account: its leases are read by player_leases_player
 * (player, state, leased), named (INDEXED BY) so no statistics move the plan, a lease's `leased` being at most
 * KIT_LEASE_LONGEST_MS before its `due`; never player_leases_due (state, due), which would read every player's recent
 * leases (HOR-9409's review). The index is migration 0026's; a query naming one that's gone fails, which the tests hold.
 */
export async function kitAllowed(env: Env, account: Pick<Account, 'id'>, build: string, now: number): Promise<boolean> {
  const needLease = env.REPLAY_KIT_LEASE?.trim().toLowerCase() !== 'off';
  const since = now - KIT_LEASE_GRACE_MS;
  const row = await env.DB.prepare(
    `SELECT (SELECT stopped FROM player_replayers WHERE account = ?1) AS stopped,
       CASE WHEN ?5 = 0 THEN 1 ELSE EXISTS (
         SELECT 1 FROM player_leases l INDEXED BY player_leases_player
         WHERE l.player = ?1 AND l.state IN ('out', 'lapsed') AND l.leased >= ?4 AND +l.due >= ?3 AND (
           l.build = ?2
           OR (l.build IS NULL AND (
             EXISTS (SELECT 1 FROM player_jobs j WHERE j.job = (CASE WHEN l.job LIKE '%#made' THEN substr(l.job, 1, length(l.job) - 5) ELSE l.job END) AND j.build = ?2)
             OR EXISTS (SELECT 1 FROM replay_canaries c WHERE c.job = l.job AND c.build = ?2)
             OR EXISTS (SELECT 1 FROM replay_waiting w WHERE l.job LIKE '%#made' AND w.job = substr(l.job, 1, length(l.job) - 5) AND w.build = ?2))))
       ) END AS leased`,
  )
    .bind(account.id, build, since, since - KIT_LEASE_LONGEST_MS, needLease ? 1 : 0)
    .first<{ stopped: number | null; leased: number }>();
  return !row?.stopped && row?.leased === 1;
}
