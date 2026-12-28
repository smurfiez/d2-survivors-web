/**
 * Akara's re-draft at a run's start, played in its replay as the server applied it (HOR-9367). Online the re-draft's
 * hands and cards are the account object's save actions (HOR-7599: redraftOpen, then each pick, reroll, skip, banish and
 * Done, saveActions.ts), each drawn from the seed the server gave it; one taken once the run's ticket is in (Game.ts
 * startAt: a saved run banked by the start, or picks a re-draft before the ticket left owed) is kept with the run, its
 * seed and stamp with it (account.ts act, run_actions). The replay's page, offline, would deal its own hands on the
 * level-up's cards over the camp and wait there for a click no log holds (Game.redraftKept): so, where the start re-drafts
 * her, its kept steps are applied to the replay's save in order with their seeds, through the run's own build's rules
 * (saveActions.ts commit, redraftSteps.ts), as the page's copy and the server applied them, and the run starts from the
 * hero they made. Its batches then claim that hero or are refused as any run's: a build they claim the logged steps
 * never made parts at the first checkpoint.
 *
 * Kept apart from the replay's page (play.ts) so a test plays it on the game's own modules.
 */

/** A kept save action (play.ts's job.actions, Game.replaySeeds): its body's JSON, the seed and stamp the server applied it with. */
export interface KeptAction {
  key: string;
  seed: number;
  stamp: number;
}

/** A re-draft's step's kind (saveActions.ts): the open and each step after it. */
export const REDRAFT_STEP = /^redraft/;

/** The re-draft step `key` is, its kind and hero; null for any other action, 'unreadable' where its JSON isn't. */
export function redraftStepOf(key: string): { kind: string; cls: unknown; body: Record<string, unknown> } | 'unreadable' | null {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(key) as Record<string, unknown>;
  } catch {
    return 'unreadable';
  }
  if (!body || typeof body !== 'object') return 'unreadable';
  const kind = String(body.kind ?? '');
  return REDRAFT_STEP.test(kind) ? { kind, cls: body.cls, body } : null;
}

/** The run's own build's rules a logged re-draft is played with: saveActions.ts commit and redraftSteps.ts redraftsAfter. */
export interface RedraftRules {
  commit: (save: any, action: Record<string, unknown>, env: Record<string, unknown>) => { ok: boolean; error?: string; done?: { redraft?: unknown; count?: number } };
  redraftsAfter: (open: Record<string, unknown>, cls: any, after: any) => Record<string, unknown>;
}

/**
 * Played, or why not: `dodge` where her logged steps are left open or another action stands among them, which no honest
 * page logs (its re-draft screen is its whole screen, and its run starts only once it closes; ReplayVerdict.redraftDodge).
 */
export type LoggedRedraft = { ok: true; steps: number; freed: number } | { ok: false; why: string; dodge?: boolean };

/**
 * `cls`'s re-draft played on `save` from the kept actions `seeds`, as the server applied it (account.ts act: each step
 * against the re-draft it holds open, ActionEnv.redrafts): her steps in order, from her redraftOpen till the re-draft
 * closes; those it took are spliced out of `seeds`, as the replay's act takes each it presses (Game.replayAct), so none
 * is pressed again. Her start's re-draft is the run's first actions, one after another: its screen is the page's whole
 * screen (any other action is refused `busy` while it's open), and nothing before it is a save action (bankSavedRun is
 * the page's own). Not played (`why`) where the log can't make it: the run's first action not her step, another action
 * among its steps (a later re-draft's, mid-run, is pressed as the page did: Game.replayAct), a first step that isn't her
 * re-draft opened with none held (its hand never logged), a step her rules refuse (the save isn't the one the server
 * applied it to), or steps that end with it still open. `held`: her re-draft the server held
 * open as the ticket was taken (one opened before it, its app closed on the cards), which answered her redraftOpen as
 * the server's did (saveActions.ts redraftOpen: `same`), its hand not dealt again. `save` is changed in place, as the page's
 * copy is (saveActions.ts commit); where it's not played, the replay plays nothing of the run.
 */
export function playLoggedRedraft(save: unknown, cls: string, seeds: KeptAction[], rules: RedraftRules, env: Record<string, unknown> = {}, held?: unknown): LoggedRedraft {
  // The re-draft the server held open as the ticket was taken (ReplayJob.redraftHeld): her redraftOpen answered with it.
  let open: Record<string, unknown> = held ? { [cls]: held } : {};
  const taken: number[] = [];
  let freed = 0;
  for (let i = 0; i < seeds.length; i++) {
    const step = redraftStepOf(seeds[i].key);
    if (step === null || step === 'unreadable' || step.cls !== cls) return taken.length ? { ok: false, why: `another action among its logged steps (its ${i + 1}th)`, dodge: true } : { ok: false, why: "the run's first action isn't her re-draft" };
    // One held from before the ticket is taken up where it stood (Game.ts redraftOnline: no redraftOpen sent).
    if (taken.length === 0 && step.kind !== 'redraftOpen' && !held) return { ok: false, why: `its first logged step is ${step.kind}, not her re-draft opened` };
    const result = rules.commit(save, { ...step.body, seed: seeds[i].seed, stamp: seeds[i].stamp }, { ...env, redrafts: open });
    if (!result.ok) return { ok: false, why: `its logged ${step.kind} was refused (${result.error ?? 'refused'})` };
    taken.push(i);
    const after = result.done?.redraft;
    if (after !== undefined) open = rules.redraftsAfter(open, cls, after);
    if (!open[cls]) {
      freed = result.done?.count ?? 0;
      seeds.splice(0, taken.length);
      return { ok: true, steps: taken.length, freed };
    }
  }
  return taken.length ? { ok: false, why: `its ${taken.length} logged steps end with her re-draft still open`, dodge: true } : { ok: false, why: 'none of its steps was logged' };
}

/**
 * Whether the run's kept actions `seeds` begin with `cls`'s re-draft at a start of `kind` (HOR-9367): her first action is
 * her step, an open or one taken up from the re-draft the server held as the ticket was taken (`held`; with none held,
 * a first step that isn't an open was never her start's). A start that owes one always re-drafts her first (Game.startAt),
 * but a new run's may be death's PLAY AGAIN (`startRun`, no re-draft at its start), whose first action may be Akara's
 * re-draft or a Token's mid-run, which opens her saved run (`onRun`): so a new run's counts only opened on her bank, as
 * its start opens one (`onRun` false), the logged open's or the held one's. Its replay presses the others as the page did.
 */
export function startRedraftLogged(seeds: readonly { key: string }[] | undefined, cls: string, kind: string, held?: unknown): boolean {
  const first = seeds?.length ? redraftStepOf(seeds[0].key) : null;
  if (first === null || first === 'unreadable' || first.cls !== cls) return false;
  const opened = first.kind === 'redraftOpen' ? first.body : held && typeof held === 'object' ? (held as { onRun?: unknown }) : null;
  if (!opened) return false;
  return kind !== 'new' || opened.onRun === false;
}

/** Whether `seeds` hold a step of `cls`'s re-draft. */
export function loggedRedraft(seeds: readonly { key: string }[] | undefined, cls: string): boolean {
  return (seeds ?? []).some((a) => {
    const step = redraftStepOf(a.key);
    return step !== null && step !== 'unreadable' && step.cls === cls;
  });
}

/**
 * The replay's page (`game`, the run's own build's Game) made to re-draft as the log says while its start runs: its
 * redraftKept, where the start asks for one (Game.startAt), plays the run's logged steps (playLoggedRedraft) and goes on
 * to the run as the page's did once its re-draft ended (Game.redraftEnded: the camp, then `then`). Where the hero has
 * nothing to re-draft or there's no camp it goes on at once, as redraftKept does; where none of her steps is logged, as
 * the build's own redraftKept does (with no cards to offer it ends at once). Where the log can't make it, `refused` is
 * told why (and whether it's a dodge) and the run never starts; so too where `held` is undefined (a ticket before the
 * server noted the hand it held). Installed wherever the run's actions begin with her start's re-draft
 * (startRedraftLogged), so the page's own start decides, after banking a saved run, whether it re-drafts her. `runCls` is the run's hero (the job's `cls`), which the page's `kit` isn't yet. Answers the call that puts the page's own redraftKept back.
 */
export function redraftAsLogged(game: any, rules: RedraftRules, refused: (why: string, dodge?: boolean) => void, held?: unknown, runCls?: string): () => void {
  const own = Object.prototype.hasOwnProperty.call(game, 'redraftKept');
  const was = game.redraftKept as (then?: () => void, onRun?: boolean, bound?: string) => unknown;
  game.redraftKept = function (then?: () => void, onRun = false, bound?: string) {
    // The run's hero, not the page's `kit`: a replay's page stands on its default hero (the Sorceress) when its start asks, so a
    // Warlock's logged re-draft was never read as hers and played none of it (HOR-9536: parted at the act's first tick).
    const cls = (runCls ?? game.kit?.id) as string;
    const seeds = (game.replaySeeds ?? []) as KeptAction[];
    if (!then || !loggedRedraft(seeds, cls)) return was.call(game, then, onRun, bound);
    game.hud?.hideNpcMenu?.();
    if (!game.redrafting(cls, onRun, bound) || !game.camp) return then();
    // A run ticketed before the server noted the hand it held (the job's `redraftHeld` absent): which hand answered her
    // can't be known, and one dealt here would refuse an honest run.
    if (held === undefined) return refused('its ticket came before the server noted the hand it held (HOR-9367)');
    const played = playLoggedRedraft(game.save, cls, seeds, rules, typeof game.actionEnv === 'function' ? game.actionEnv() : {}, held);
    if (!played.ok) return refused(played.why, played.dodge);
    game.state = game.camp ? 'camp' : game.state;
    return then();
  };
  return () => {
    if (own) game.redraftKept = was;
    else delete game.redraftKept;
  };
}
