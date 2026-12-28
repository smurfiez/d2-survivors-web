// The job a player's desktop app is handed and the verdict it sends back (HOR-8447): playerReplays.ts's pure pieces,
// with nothing of the Worker's, so tools/replay/kitParity.ts plays the very job an app gets. The hidden tick and the
// blind batch a lease holds back, the job without its account, a verdict read strictly, and two verdicts compared.
import type { JobBatch, ReplayJob, ReplayVerdict } from './replayJob.ts';

/** An account's place in the dial's share: the same every time, so a share raised keeps the accounts already in. */
export function shareOf(account: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < account.length; i++) h = Math.imul(h ^ account.charCodeAt(i), 0x01000193) >>> 0;
  return h / 0x1_0000_0000;
}

/** A batch's last tick in the run: where its checksum was taken. */
export const endOf = (b: JobBatch) => b.from + b.count;

/**
 * The hidden tick for a job: a run's tick inside a batch (never its last, so no batch sent a checksum for it), in the
 * last quarter of the job's batches that carry one, so an app must play nearly all of it. Null where none is.
 */
export function pickHidden(job: Pick<ReplayJob, 'batches'>, rng: () => number): number | null {
  const sent = job.batches.filter((b) => b.sum !== null && b.count > 1);
  const late = sent.slice(Math.floor(sent.length * 0.75));
  const total = late.reduce((n, b) => n + b.count - 1, 0);
  if (!total) return null;
  let at = Math.floor(rng() * total);
  for (const b of late) {
    if (at < b.count - 1) return b.from + 1 + at;
    at -= b.count - 1;
  }
  return null;
}

/** How many batches' checksums each job holds back, where that many fit. */
export const BLINDS = 3;

/**
 * The batches whose checksums a job holds back: each one that played ticks and carries a checksum, with a batch after it
 * in its act that carries one too (the run's last checksum of an act is the one a replay can't go past unchecked); up to
 * `most`, at random, in order. The same for both of a job's leases (HOR-8447's review: two leases holding back different
 * batches each carried the other's, and two colluders read them off each other's jobs). Their indexes, or none.
 * Never an act's last batch that played ticks, though batches of none follow it (HOR-9344): a run's end held for moves
 * (run.ts, HOR-7693) sends the batch it waited behind with the end's checksum, the world after the act's tail (an
 * `exitPortal`, run.ts takeEnd), which the replay meets once the tail is played, never at the batch's last tick, where
 * an app names a held-back checksum (play.ts `sumsAt`): both apps named the world before the tail, against the run.
 */
export function pickBlinds(job: Pick<ReplayJob, 'batches'>, rng: () => number, most = BLINDS): number[] {
  const fits: number[] = [];
  job.batches.forEach((b, i) => {
    const next = job.batches[i + 1];
    // A Hardcore tail's batch (no checksum) plays after the run's end: none of the act's play.
    const playsAfter = job.batches.slice(i + 1).some((a) => a.act === b.act && a.count > 0 && a.sum !== null);
    if (b.sum !== null && b.count > 0 && next && next.act === b.act && next.sum !== null && playsAfter) fits.push(i);
  });
  const picked: number[] = [];
  while (picked.length < most && fits.length) picked.push(...fits.splice(Math.floor(rng() * fits.length), 1));
  return picked.sort((x, y) => x - y);
}

/** Each held-back batch's last tick and the checksum the run sent there: what a verdict must name. */
export const blindSums = (job: Pick<ReplayJob, 'batches'>, blinds: readonly number[]): [number, number][] => blinds.map((i) => [endOf(job.batches[i]), (job.batches[i].sum ?? 0) >>> 0]);

/**
 * The job as an app gets it: the lease's id in place of the job's, the run's and its account's (in its acts' headers
 * too), the held-back batches' checksums gone with their checks, and the ticks to name (the hidden one and each
 * held-back batch's last), so every job, a canary's too, looks the same.
 */
export function forPlayer(job: ReplayJob, lease: string, hidden: number, blinds: readonly number[]): ReplayJob {
  const held = new Set(blinds);
  const batches = job.batches.map((b, i): JobBatch => (held.has(i) ? { n: b.n, act: b.act, from: b.from, count: b.count, turns: b.turns, sum: null, blind: true } : b));
  const acts = job.acts.map((a) => {
    const online = (a.header as { online?: { run?: unknown } } | null)?.online;
    return online && typeof online === 'object' ? { ...a, header: { ...a.header, online: { ...online, run: lease } } } : a;
  });
  const sumsAt = [hidden, ...blinds.map((i) => endOf(job.batches[i]))].sort((x, y) => x - y);
  // Nothing of how the server treats its account (HOR-9052's `strict`) goes to the app.
  const { strict: _strict, ...rest } = job as ReplayJob & { strict?: true };
  return { ...rest, id: lease, account: '', run: lease, acts, batches, sumsAt };
}

/** A verdict as an app sends it, read strictly (it comes from a machine we don't control); null where it doesn't read. */
export function readVerdict(raw: unknown): ReplayVerdict | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  const nums = (x: unknown, most = 1000) => Array.isArray(x) && x.length <= most && x.every(num);
  const strs = (x: unknown, most: number, len = 200) => Array.isArray(x) && x.length <= most && x.every((s) => typeof s === 'string' && s.length <= len);
  const record = (x: unknown, most: number, each: (y: unknown) => boolean) =>
    !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length <= most && Object.entries(x as Record<string, unknown>).every(([k, y]) => k.length <= 64 && each(y));
  const parted = v.parted;
  const partedOk = parted === null || (!!parted && typeof parted === 'object' && num((parted as Record<string, unknown>).act) && num((parted as Record<string, unknown>).tick) && typeof (parted as Record<string, unknown>).why === 'string');
  if (!partedOk || !nums(v.agreed, 200) || !(v.died === null || num(v.died)) || !num(v.gold) || !num(v.xp) || !num(v.ticks)) return null;
  if (!record(v.items, 20_000, (y) => strs(y, 64, 128))) return null;
  if (v.error !== undefined && (typeof v.error !== 'string' || v.error.length > 2000)) return null;
  if (v.unplayable !== undefined && typeof v.unplayable !== 'string') return null;
  // What the app's replay always writes (play.ts, this build): a player's verdict without it is none, since the judge
  // reads a missing field as a build from before it and skips its check (HOR-8447's review).
  if (!record(v.reach, 500, num) || !strs(v.marks, 2000) || !nums(v.lastBosses) || !nums(v.codexes)) return null;
  if (v.end !== undefined && (typeof v.end !== 'string' || v.end.length > 40)) return null;
  if (v.endTick !== undefined && !num(v.endTick)) return null;
  if (v.life !== undefined && !num(v.life)) return null;
  if (v.sums !== undefined && !record(v.sums, 16, num)) return null;
  return v as unknown as ReplayVerdict;
}

/** What the two apps' verdicts must say alike: everything the account object judges, none of the timings. */
const ALIKE = ['parted', 'agreed', 'died', 'items', 'gold', 'xp', 'reach', 'marks', 'lastBosses', 'codexes', 'end', 'endTick', 'ticks', 'life', 'unplayable', 'error'] as const;

/** A value in one spelling, its keys sorted: two verdicts compared. */
function sorted(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sorted);
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted((x as Record<string, unknown>)[k])]));
  return x;
}

/** The fields where two verdicts differ (ALIKE's). */
export function verdictsApart(a: ReplayVerdict, b: ReplayVerdict): string[] {
  return ALIKE.filter((k) => JSON.stringify(sorted((a as unknown as Record<string, unknown>)[k] ?? null)) !== JSON.stringify(sorted((b as unknown as Record<string, unknown>)[k] ?? null)));
}

/** Whether a verdict says every act it played agreed: what proving takes, before the account object judges it. */
export const saysProven = (v: ReplayVerdict) => !v.error && !v.unplayable && v.parted === null && v.agreed.length > 0;
