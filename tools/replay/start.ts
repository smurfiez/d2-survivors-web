/**
 * The waypoint's start a replay takes for an online run's ticket (play.ts, HOR-7090; HOR-7457): kept apart from the
 * replay's page so a test reads it without the Worker's types.
 */
import { redraftStepOf, startRedraftLogged } from './redraft.ts';

/**
 * The Infernal Siege's start tier (siege/pace.ts SIEGE_PACE.infernalTier, HOR-8155), its ticket's tier: written here,
 * as the replay service loads this file in plain Node, where the game's modules (their fonts) don't load.
 * tests/replayStart.test.ts holds the two together.
 */
export const INFERNAL_TIER = 300;

/** What of a replay job (online/src/replayJob.ts ReplayJob) its start reads. */
export interface StartOf {
  kind: string;
  difficulty: string;
  tier: number | null;
  cls: string;
  acts: { n: number; header: unknown }[];
  batches: { act: number; count: number }[];
}

/** The waypoint's start the ticket stands for (Game.ts onlineAsk, the other way round). */
export function waypointStart(job: StartOf, save: Record<string, any>) {
  if (job.kind === 'run') return { kind: 'new', difficulty: job.difficulty };
  if (job.kind === 'continue') return { kind: 'continue' };
  if (job.kind === 'replay') return { kind: 'replay', tier: job.tier };
  // Tools of the Trade's run (HOR-8111): from Charsi's menu, the craft its save opened.
  if (job.kind === 'craft') return { kind: 'craft' };
  // The Siege's run (HOR-8155): its ticket's tier says which row, The Infernal Siege's its own start tier.
  if (job.kind === 'siege') return { kind: 'siege', infernal: job.tier === INFERNAL_TIER };
  // The offer the game took, as its act's header names it (HOR-7755): the act alone can't tell the Moo Moo Farm Wirt's
  // Leg makes of an offer (Act I, terror.ts farmOf) from an Act I offer, nor a key set's Uber level from an offer in its
  // uber's act, as the save holds the offers as they were before the waypoint turned them.
  const named = offerNamed(job);
  if (named !== null) return { kind: 'terror', offer: named };
  const offers: { tier: number; act: number }[] = save.terror?.[job.cls]?.offers ?? [];
  const act = playedIn(job);
  const offer = offers.findIndex((o) => o.tier === job.tier && (act === null || o.act === act));
  return { kind: 'terror', offer: Math.max(0, offer) };
}

/** The offer a Terror run's act headers name (Game.ts beginActLog's `online.offer`), or null in a log from before it. */
export function offerNamed(job: Pick<StartOf, 'acts'>): number | null {
  for (const act of job.acts) {
    const offer = (act.header as { online?: { offer?: unknown } } | null | undefined)?.online?.offer;
    if (Number.isInteger(offer) && (offer as number) >= 0) return offer as number;
  }
  return null;
}

/**
 * Whether a Terror run's offer is as a build before HOR-8160 named it: its act headers name an offer without `rows`
 * (Game.ts beginActLog), or none. That build turned the first offer into a key set's Pandemonium level (the next into an
 * organ set's Uber Tristram); since, a set's row is its own, past the three offers (cowLevel.ts UBER_ROW), and the
 * offer named is the row taken. cowLevel.ts legacyRow reads the old one as the row it was.
 */
export function legacyOffer(job: Pick<StartOf, 'acts'>): boolean {
  for (const act of job.acts) {
    const online = (act.header as { online?: { offer?: unknown; rows?: unknown } } | null | undefined)?.online;
    if (Number.isInteger(online?.offer) && (online!.offer as number) >= 0) return online!.rows !== true;
  }
  return true;
}

/**
 * The act a run's first tick played in, by its header (null where none did): a Terror tier's, its offer's. Not the
 * first act logged: an online tier run logs the Act I its start lays first, with no tick, then goes into its offer's act,
 * so the offer was found by Act I's, and every tier offered in Acts II to V replayed offer 0 and was refused at its
 * first checkpoint (HOR-7457).
 */
export function playedIn(job: Pick<StartOf, 'acts' | 'batches'>): number | null {
  const n = job.batches.find((b) => b.count > 0)?.act;
  const header = (job.acts.find((a) => a.n === n) ?? job.acts.at(-1))?.header as { act?: unknown } | null | undefined;
  return typeof header?.act === 'number' ? header.act : null;
}

/**
 * The header the replay's page is made from: the first act's that has one. An online CONTINUE's first act on the server
 * is the Act I its reset lays first, which it never logs (Game.ts beginActLog: its log begins in the act the saved
 * run's portal takes it into), with no tick: taken as "the run sent no header", every online CONTINUE was refused
 * (HOR-7457). An act that played ticks with no header still has none: null, and the run is refused.
 */
export function firstHeader(job: Pick<StartOf, 'acts' | 'batches'>): unknown {
  for (const act of [...job.acts].sort((a, b) => a.n - b.n)) {
    if (act.header) return act.header;
    if (job.batches.some((b) => b.act === act.n && b.count > 0)) return null;
  }
  return null;
}

/** The commit a page's build label names (vite.config.ts buildLabel: "<id> ·<commit>", a "+" for uncommitted changes), or null. */
export function commitOf(build: unknown): string | null {
  const m = typeof build === 'string' ? /·([0-9a-f]{7,40})\+?$/.exec(build.trim()) : null;
  return m ? m[1] : null;
}

/**
 * The commit a run's page played, as its first act header's build label names it (HOR-7841), or null. What `otherBuild`
 * reads, and what the server hands a staging run's replay by (online/src/replayer.ts servedBuild): the simulation kept
 * under that commit, so a run played before a beta update is replayed on its own build after it.
 */
export function playedCommit(job: Pick<StartOf, 'acts' | 'batches'>): string | null {
  return commitOf((firstHeader(job) as { build?: unknown } | null)?.build);
}

/**
 * Why a replay of simulation `sim` (its commit) can't judge `job`, or null where it can (HOR-7802): the run's first act
 * header names the build its page played, and a run is proven only on its own build's simulation, since a change to the
 * world's checksum or to what plays parts every run from an older page at its first checkpoint (12 Nov: staging's
 * replays moved to a newer simulation while players' pages still played the old one, and every honest Terror run of the
 * hour was refused). Only a `dev` run's (staging's, replayJob.ts SERVED_DEV): since HOR-7841 the server hands it the
 * simulation kept under its header's commit, so this answers only for a commit never put (a modified page's, or one put
 * before HOR-7841 kept them): held "being checked", never counted as done. A release's
 * run is replayed on its own release's simulation, put from the commit its pages were built from, so there a header
 * naming another is the page's own claim, judged as any run is, and never a way past a refusal. Unknown on either side
 * (a build label with no commit, a simulation with no stamp): judged as before.
 */
export function otherBuild(job: Pick<StartOf, 'acts' | 'batches'> & { build?: string }, sim: string | null): string | null {
  if (job.build !== undefined && !/^dev(\.[0-9a-f]{12})?$/.test(job.build)) return null;
  const played = playedCommit(job);
  if (!played || !sim) return null;
  if (played.startsWith(sim) || sim.startsWith(played)) return null;
  return `the run was played on build ${played}, and this replay plays ${sim}`;
}

/** The save actions an online run's account object kept with it (replays.ts run_actions): each a key, its action's JSON. */
export type KeptActions = readonly { key: string }[] | undefined;

/**
 * How a replay starts a run whose start save still owes Akara's re-draft (play.ts owesRedraft, HOR-8148): 'asLogged'
 * where the page re-drafted her at its start after its ticket, its steps the server's save actions kept with the run
 * (HOR-7599) as its first actions (redraft.ts startRedraftLogged): the replay plays them with their seeds as the server
 * applied them (redraft.ts, HOR-9367); 'asThePage' where a new run's page never did, and the run started her as she
 * stood, the picks still owed: death's PLAY AGAIN (Game.ts playAgain) starts a run with startRun, never the waypoint's
 * gate, and a re-draft needs the camp (redraftKept): a player's honest Sorceress died,
 * PLAY AGAIN was pressed on Hell with the kept hero owing 113 picks, and the run was said unplayable, where started as the
 * page started it, it agreed on both acts. A re-draft of hers later in such a run (Akara's or a Token's, mid-run) is
 * pressed as the page did, opened in the run (`redraftOpen`); one whose first step isn't an open (a hand held from before)
 * can't be. Else 'unplayable': a start other than a new run's (a CONTINUE, a Terror offer) whose re-draft isn't its
 * first actions (a page before HOR-7599 re-drafted where nothing is logged; PLAY AGAIN starts none of them), or an
 * action whose JSON can't be read. `cls` the run's hero: another hero's steps are none of hers. `held`: her re-draft the
 * server held as the ticket was taken (the job's `redraftHeld`).
 */
export function redraftStart(kind: string, actions: KeptActions, cls?: string, held?: unknown): 'unplayable' | 'asThePage' | 'asLogged' {
  let unreadable = false;
  let firstOfHers: { kind: string; body: Record<string, unknown> } | null = null;
  for (const a of actions ?? []) {
    const step = redraftStepOf(a.key);
    if (step === 'unreadable') unreadable = true;
    else if (step && (cls === undefined || step.cls === cls) && firstOfHers === null) firstOfHers = step;
  }
  if (unreadable) return 'unplayable';
  const first = actions?.length ? redraftStepOf(actions[0].key) : null;
  const hers = cls ?? (first && first !== 'unreadable' ? String(first.cls) : '');
  if (startRedraftLogged(actions, hers, kind, held)) return 'asLogged';
  // PLAY AGAIN's: none of hers, or her first opened on her saved run (onRun), as Akara's or a Token's mid-run. One opened on
  // her bank (onRun false) is a start's, behind another action: unplayable, never started as if she took none.
  return kind === 'new' && (firstOfHers === null || (firstOfHers.kind === 'redraftOpen' && firstOfHers.body.onRun === true)) ? 'asThePage' : 'unplayable';
}
