/**
 * An online run played headlessly (HOR-7090): the balance harness's game in Node (tools/harness/headless/boot.ts) on an
 * online page, as a player's opens (src/game/online/page.ts openOnlinePage), its run started from the camp's waypoint
 * and played by the harness's bot, the game's own OnlineRun sending its batches to a server. For the replay service's
 * check (check.ts, against the local server) and for staging (--base https://api-staging.d2survivors.example, played in
 * real time, since the server checks the run's game time against its own clock).
 *
 * It can cheat as a modded game would, from a third of the way in (or `cheatFrom`): the hero's damage ×1.5 (`damage`),
 * her speed ×1.1 (`speed`), no damage taken (`god`), an item made up in her stash (`forge`), five essences she never picked
 * up added to a stack she holds (`stack`), or the game's clock run at
 * four times real time (`clock`); a Key of Terror she never picked up written into her save (`keys`, HOR-7598).
 *
 *   node tools/replay/onlinePlay.ts --base https://api-staging.d2survivors.example --token-file <file> [--class sorceress]
 *     [--seconds 90] [--mode softcore] [--afk] [--tamper damage|speed|god|forge|stack|clock|keys] [--json]
 * The token file holds a bearer session (it's made there with the smoke key on the first run: staging's smoke address
 * has a daily limit on codes, so one session is kept and used again).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as realSetTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import { playJob, startRecord, type Job, type Settings } from '../harness/job.ts';
import { boot, loader, waitForCamp, type Loader } from '../harness/headless/boot.ts';
import { clock, pace } from '../harness/headless/env.ts';
import { call as net, json } from './net.ts';
import { traceLine, writeTrace } from './trace.ts';

export type Cheat = 'damage' | 'speed' | 'god' | 'forge' | 'stack' | 'clock' | 'keys' | Reach;
/**
 * What a save editor raises in the copy a run's batches claim (HOR-7090), held there every tick: her bank (the run's
 * own capture, as an act boss's fall banks her) a level past her (`level`) or at 99 (`ladder`, Hardcore's ladder reads
 * it), or with five stat points more (`stats`); the Terror ladder open at tier 500 (`terror`); Hell opened (`unlocked`).
 */
export type Reach = 'level' | 'ladder' | 'stats' | 'terror' | 'unlocked' | 'best';
export const REACHES: readonly Reach[] = ['level', 'ladder', 'stats', 'terror', 'unlocked', 'best'];

export interface Server {
  base: string;
  /** The bearer session. */
  token: string;
  /** Headers every call carries beside the build and the session (the local server's clock). */
  headers?: () => Record<string, string>;
  /**
   * The beta app's way to send its sim pack (HOR-8709, api.ts Transport.sendPack: its main process's, check.ts betapack):
   * the game then sends it where a start is refused `no_simulation`, and asks again.
   */
  sendPack?: (data: string) => Promise<{ status: number | null; body: Record<string, unknown> }>;
}

export interface PlayOptions {
  cls?: string;
  mode?: 'softcore' | 'hardcore';
  /** World seconds the bot plays before the run ends (Save and Exit), unless she dies first. */
  seconds?: number;
  /** She stands still from the start (the harness's AFK bot), so she dies in time. */
  afk?: boolean;
  tamper?: Cheat;
  /** World seconds into the act the cheat begins: a third of `seconds` unless said. */
  cheatFrom?: number;
  /**
   * God mode: once the cheat first puts life back, she plays this many world seconds more, then the run ends in the next
   * tick it puts life back: the game paused there (Esc, as a player's), and Save and Exit. `seconds` is only a limit. So
   * a batch's checkpoint comes after what the cheat did, and the run's last one holds life an honest hero hasn't got:
   * where only her life told the two apart, an honest hero who heals (a Paladin's Prayer) was whole again by the next
   * checkpoint, both worlds the same, and the run was rightly proven (HOR-7090).
   */
  cheatFor?: number;
  /**
   * The page counts for Cain's quests (quests.ts cleanPage) as a live page does: true unless said. False plays the
   * harness's dev page as it is, a page that wouldn't count offline (a play parameter in its address, a browser under
   * automation): an online run counts all the same, as its replay does (HOR-8181).
   */
  counts?: boolean;
  /** Wears what she finds (the harness's --equip), as every case does unless told not to. */
  equip?: boolean;
  /** Real time (a real server); otherwise the page's clock jumps, and `server.headers` must carry it. */
  paced?: boolean;
  /** Stop sending after this many world seconds, as a cut connection does (the run ends by the server's silence). */
  cutAt?: number;
  /**
   * The run's own clock for its batches and silence (OnlineRun's), as a player's page has it: by default the page's
   * clock here, so a batch goes every 30 s of play however fast the page runs; `wall` keeps Node's (a real server).
   */
  runClock?: 'page' | 'wall';
  /**
   * The act's smith mid-run (HOR-7090): walking up to her opens her window as a player's page does, and there she
   * gambles the cheapest base she can pay for, wears what she got, leaves, and plays on a few seconds.
   */
  smith?: boolean;
  /**
   * Walking up to what opens a trade window mid-run opens it as a player's page does (the harness's bot turns that off),
   * with no smith's visit of its own: The Siege's stash chest (HOR-8700), opened by `inRun`'s act, its window as the HUD
   * was handed it in `inRun`'s `town`.
   */
  trade?: boolean;
  /**
   * The bot never takes a portal at an endgame level's end (driver.ts endPortal): `inRun`'s act takes one itself. Its
   * watch looks every quarter second of real time, and the bot's own ticks ran its 3 s at the portals out first, so the
   * act came after she'd gone on (HOR-8700: `siegedoor` and `siegestash` acted in the next act).
   */
  holdDoors?: boolean;
  /** At the smith (`smith`), her fallen hireling resurrected first, through the window's own (logged) Resurrect (HOR-7725). */
  resurrect?: boolean;
  /**
   * Past Baal, CONTINUE TO NIGHTMARE (and on) this many times, as the harness's `continueRun` (HOR-7457's soak): the
   * run goes on in the next difficulty's Act I under the same ticket.
   */
  onward?: number;
  /**
   * A bad line (HOR-7457's soak): this share of the page's calls never answered, half of them lost on the way and half
   * on the way back, after the server applied them, as a flaky line drops (seeded, the same each run).
   */
  drop?: number;
  /**
   * The line down from and to these seconds of the page's clock since the run's ticket: every call unanswered, then back
   * (a reconnect). The page's clock, as the run's batches, retries and silence are timed: in world seconds, the world
   * standing still inside the window (a slow load on a busy Mac: the page clock runs on, the world doesn't) kept the line
   * down past the run's silence, and an honest run ended `silence` for an outage far longer than the case meant.
   */
  outage?: [number, number];
  /** Left by SAVE AND EXIT into the camp, as a page that plays several runs leaves each (else the run is finished as quit). */
  saveAndExit?: boolean;
  /**
   * The page closed this many world seconds into the run (a closed tab, HOR-7457): hidden, then gone (visibilitychange,
   * pagehide), its run's last batch sent as it goes (OnlineRun.leave) and her gold banked as a hidden page banks it; the
   * page plays nothing more. The next page opens on what the server kept.
   */
  closeAt?: number;
  /**
   * The page hidden this many world seconds into the run for so many seconds of its clock, then shown again and the run
   * resumed from the pause the hide put it in (a backgrounded tab, HOR-7457): [at, seconds].
   */
  hideFor?: [number, number];
  /**
   * The waypoint's start (Game.ts WaypointStart): a new run on Normal unless said, or a Terror tier's offer, CONTINUE, the
   * Training Ground (no ticket: it plays as offline, and is left by Larzuk's way back to the camp), a Hell start, The
   * Siege (HOR-8155: the bot takes its first red portal at each act boss's fall, driver.ts endPortal).
   */
  start?: { kind: 'new'; difficulty: 'normal' | 'nightmare' | 'hell' } | { kind: 'terror'; offer: number } | { kind: 'replay'; tier: number } | { kind: 'continue' } | { kind: 'training' } | { kind: 'siege'; infernal: boolean };
  /**
   * Played till the act's boss falls, then left at once by SAVE AND EXIT, his loot still on the floor (HOR-7457): what his
   * portal would have done (the floor's gold, gems and chests the run's) is done as she leaves.
   */
  bossThenExit?: boolean;
  /**
   * At the smith (`smith`), an item of her bag sold through the window's own (logged) Sell before she leaves it (HOR-7816:
   * a sale mid-run with the camp's Forge page left up went on Charsi's anvil on the page alone).
   */
  sell?: boolean;
  /**
   * After the smith (`smith`), into the act's red portal as a player clicks it (the logged `portal` call and a walk to
   * it), so a Terror tier ends won on its victory screen rather than by SAVE AND EXIT (the blue team's board timings).
   */
  thenPortal?: boolean;
  /**
   * A Terror tier won in a page of several runs: a red "Terror N+1" portal's way (Game.ts nextTier, HOR-8286: the next
   * tier at once, by the waypoint's first plain offer, as the first of those portals, HOR-9240), not the camp; the next run is the one it starts, its own `start`
   * left alone. The bot took the blue portal, its way held (driver.ts endPortal): the run ends the same through either.
   */
  afterWin?: 'next';
  /** Called once the server answered the run's last batch with its end (OnlineRun.finished), on Node's clock. */
  onEnded?: (run: string, ended: NonNullable<Played['ended']>, at: number) => void;
  /**
   * Left by SAVE AND EXIT while a batch is in flight (HOR-7630): the end's batch waits behind it, as a busy machine's does
   * when the last timer's batch is slow to be answered. With `D2S_NET_JITTER` its answer comes late.
   */
  leaveInFlight?: boolean;
  /**
   * An item of her start save's bag dropped and picked up again (HOR-7600): this many world seconds into the act the bot
   * stops, and the item with this id is picked up off her bag, dropped at her feet and the screen shut (the character
   * screen's own logged buttons); she walks away from it till a batch past the drop is confirmed (one whose save lacks
   * it), then back onto it, which puts it into her bag's first free cell, as a player's walk picks it up again.
   */
  regrab?: { at: number; id: string };
  /**
   * Akara's re-draft before the run (HOR-7600), her save owing one: its cards over the camp, each hand's first taken
   * (the screen's own buttons) till she's drafted and the run goes on.
   */
  redraft?: boolean;
  /** What she does in the camp before the run, through the game's own screens' calls (the Forge): what it said. */
  inCamp?: (game: any, sleep: (ms: number) => Promise<void>) => Promise<string>;
  /**
   * What she does in the run (HOR-7676): `at` world seconds into the act (or once `when` holds, HOR-7684) the bot stops, in play with no level-up owed,
   * and `act` does it through the game's own logged calls (`gear`: the character screen's and his panel's buttons as
   * the HUD was last handed them); what it said. The run then goes to its end as any other.
   */
  /**
   * Baal felled and his screen up (HOR-7725): its way out pressed as a player presses it, through the logged command
   * (`afterBaal`): END THE RUN, Charsi's wares (`town`), or her wares, a rank of them bought, back to his screen and END
   * THE RUN (`wares`, HOR-7988). What it did, in Played `afterBaal`.
   */
  afterBaal?: 'end' | 'town' | 'wares';
  /**
   * The run's level-up hands (HOR-7725): these buttons pressed in turn as the run's hands come, each where she has one
   * left (a reroll, a banish of the first card, a skip), before the bot takes its card. What each did, in Played `cards`.
   */
  cards?: ('reroll' | 'banish' | 'skip')[];
  /** Something done once `at` world seconds into the act, in play, while the bot plays on (HOR-7689): what it said. */
  midRun?: { at: number; act: (game: any) => string };
  /**
   * What happens around the run (HOR-7716: an online update's warning, its shut, the Worker's restart, the open), each
   * once, in order, at `at` seconds of the page's clock since the run's ticket (as `outage` is timed), while the bot plays
   * on: what each said, in Played `during`.
   */
  during?: { at: number; act: (game: any) => Promise<string> }[];
  inRun?: {
    at: number;
    when?: (game: any) => boolean;
    act: (game: any, page: { sleep(ms: number): Promise<void> }, gear: () => Record<string, (...a: unknown[]) => unknown> | null, mercGear: () => Record<string, (...a: unknown[]) => unknown> | null, town: () => unknown[] | null) => Promise<string>;
  };
}

/**
 * A hide or a show as a browser fires it: at the document, bubbling to the window (HOR-7503), where the online page
 * listens (online/page.ts). Without it the soaks never ran the page's own hidden batch, the browser's way.
 */
const VISIBILITY: EventInit = { bubbles: true };

export interface Played {
  run: string | null;
  ended: { reason: string; ranked: boolean; locked?: boolean; replay?: string } | null;
  seconds: number;
  /** The page's clock in ticks, its boot and the camp included: not the run's (`played`). */
  ticks: number;
  /**
   * The run's ticks as the game ended it (a death, a win, Save and Exit: its last batch's), and the server's once that
   * batch was answered: the same where it arrived whole. Undefined where the game didn't end it (the server did).
   */
  played?: number;
  confirmed?: number;
  /**
   * What the cheat did, if one played, and how much it changed (god mode: the life it put back; damage: the blows a
   * monster lived through, each leaving it with less life than an honest one would).
   */
  cheated: string | null;
  effect: number;
  /** The act's world seconds the cheat first changed something at (god mode), if it did. */
  changedAt?: number;
  /** God mode with `cheatFor`: the life it put back in the tick the run ended at, if it ended so. */
  endedOn?: number;
  /** The tail the device kept (Hardcore), if the run ended without its last batch. */
  tail: string | null;
  /** She died in the game (its run's end said so), whether or not the server heard it. */
  died: boolean;
  /** The item she gambled at the smith's (`smith`), as her save holds it, or why she didn't. */
  gambled?: { id: string; name: string } | string;
  /**
   * Each time the server's save was loaded over the page's copy during the run, and why (sync.ts `replace`, `reload`):
   * a step the server refused, a copy behind it (`stale`), or one that came out differently (`differs`). An honest
   * player's are none but what a lost answer explains.
   */
  resets: string[];
  /** The calls the line lost (`drop`, `outage`). */
  lost: number;
  /** What she bought from the smith's store (`smith`), if she could. */
  bought?: string;
  /** What `resurrect` did at the smith. */
  resurrected?: string;
  /** What `sell` sold at the smith. */
  sold?: string;
  /** What `thenPortal` did. */
  portal?: string;
  /** The difficulty she stood in as the run ended (`onward`: past Baal into the next). */
  reached?: string;
  /** The gold her bank gained from the run's start to her leaving it (SAVE AND EXIT, or her death): what it banked. */
  banked: number;
  /** What `inCamp` said it did. */
  camp?: string;
  /** What `inRun` said it did. */
  inRun?: string;
  /** What `midRun` said it did. */
  midRun?: string;
  /** What `afterBaal` did, or why it couldn't. */
  afterBaal?: string;
  /** What `cards` pressed, each `<button>` or `<button>: none left`. */
  cards?: string[];
  /** What each of `during` said, in order. */
  during?: string[];
  /** What lay on the floor as she left by SAVE AND EXIT (`bossThenExit`): the pickups the leaving swept, and whether his boss was down. */
  floor?: { pickups: number; bossDown: boolean };
  /** The item dropped and picked up again (`regrab`): the cells it left and came back to, and the run's ticks of each; or why not. */
  /** The re-draft's cards picked over the camp before the run (`redraft`). */
  redrafted?: number;
  regrabbed?: { id: string; from: { x: number; y: number }; to: { x: number; y: number }; dropped: number; back: number; confirmedPast: number; took: { id: string; name: string; at: { x: number; y: number } } | null } | string;
}

/**
 * What the line does to the page's calls (PlayOptions `drop`, `outage`), set for the run under way: `lose` says whether
 * a call goes unanswered, before the server hears it or after it answered.
 */
const line = { drop: 0, outage: null as [number, number] | null, seed: 1, lost: 0, since: null as number | null };
function lose(): 'before' | 'after' | null {
  // Seconds of the page's clock since the run's ticket (OnlineRun.begin, below), as the run times its batches and silence.
  const at = line.since === null ? -1 : (clock() - line.since) / 1000;
  if (line.outage && at >= line.outage[0] && at < line.outage[1]) return 'before';
  if (line.drop <= 0) return null;
  // Its own generator: the page's Math.random is the game's.
  line.seed = (Math.imul(line.seed, 1664525) + 1013904223) >>> 0;
  const r = line.seed / 2 ** 32;
  return r < line.drop / 2 ? 'before' : r < line.drop ? 'after' : null;
}

/** The transport the game's OnlineClient calls through (src/game/online/api.ts Transport). */
function transport(server: Server, build: string) {
  return {
    ...(server.sendPack && { sendPack: server.sendPack }),
    async call(method: string, path: string, body?: unknown) {
      const lost = lose();
      if (lost) line.lost++;
      if (lost === 'before') return { status: null, body: {} };
      try {
        const answer = await net(`${server.base}${path}`, {
          method,
          headers: { 'x-d2s-build': build, authorization: `Bearer ${server.token}`, ...(body !== undefined && { 'content-type': 'application/json' }), ...server.headers?.() },
          ...(body !== undefined && { body: JSON.stringify(body) }),
        });
        if (lost === 'after') return { status: null, body: {} };
        return { status: answer.status, body: json(answer) };
      } catch {
        return { status: null, body: {} };
      }
    },
  };
}

/**
 * A bearer session for staging's smoke address (its code answered with the smoke key, never emailed), or another the
 * smoke key is answered for (`address`: the load test's, the update's honest clear's, updateClear.ts), named `name`.
 */
export async function smokeSession(base: string, smokeKey: string, build = 'dev', headers: Record<string, string> = {}, address = 'smoke@d2survivors.example', name = 'Smoke'): Promise<string> {
  const h = { 'x-d2s-build': build, 'content-type': 'application/json', 'x-d2s-smoke': smokeKey, ...headers };
  const asked = await net(`${base}/v1/auth/email/code`, { method: 'POST', headers: h, body: JSON.stringify({ address, turnstile: 'smoke' }) });
  const code = json(asked).code as string | undefined;
  if (!code) throw new Error(`no code for the smoke address (${asked.status}: ${asked.text.slice(0, 200)})`);
  // With the attempt its request was answered (HOR-7484): a code is checked only against its own.
  const attempt = json(asked).attempt as string | undefined;
  const verified = await net(`${base}/v1/auth/email/verify`, { method: 'POST', headers: h, body: JSON.stringify({ address, code, attempt, name, session: 'bearer' }) });
  const token = json(verified).session?.token as string | undefined;
  if (!token) throw new Error(`no session (${verified.status}: ${verified.text.slice(0, 200)})`);
  return token;
}

/** Plays one online run (the module's header). */
export async function playOnline(l: Loader, server: Server, options: PlayOptions = {}): Promise<Played> {
  return (await playOnlineRuns(l, server, [options]))[0];
}

/**
 * Online runs one after another in one page (HOR-7090), as a player plays them without the page ever loading again: the
 * same hero again, or another from the camp's hero swap or a new one. Each run of a page that plays more than one is
 * left as a player leaves it, by SAVE AND EXIT into the camp (or the menu after a death), and the next starts from the
 * camp's waypoint. A page has one mode, the first run's.
 */
export async function playOnlineRuns(l: Loader, server: Server, list: PlayOptions[]): Promise<Played[]> {
  const mode = list[0]?.mode ?? 'softcore';
  if (list.some((o) => (o.mode ?? 'softcore') !== mode)) throw new Error("a page's runs are all of its mode");
  const series = list.length > 1;
  const BUILD_ID: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
  let opened = false;
  const booted = await boot(l, {
    // A player's page: no query, the camp after the mode's reload (PLAY ONLINE's SOFTCORE or HARDCORE).
    query: '',
    seed: null,
    storage: { 'd2s:camp-after-reload': mode, 'd2s:online': mode },
    before: async (load) => {
      const { OnlineClient } = await load('/src/game/online/api.ts');
      const { openOnlinePage } = await load('/src/game/online/page.ts');
      opened = !!(await openOnlinePage(mode, new OnlineClient(transport(server, BUILD_ID))));
    },
  });
  if (!opened) throw new Error('the online page never opened (the server, or the session)');

  /** The run under way's options, and what's kept of it as it plays (each run its own). */
  let o: Required<Pick<PlayOptions, 'cls' | 'seconds' | 'afk' | 'paced' | 'smith'>> & PlayOptions = { cls: 'sorceress', seconds: 90, afk: false, paced: false, smith: false };
  const fresh = () => ({
    // The run's id and end, kept as they come: the game drops its OnlineRun as the run ends (Game.ts onlineEnded).
    runId: null as string | null,
    ended: null as Played['ended'],
    theRun: null as { ticks: number } | null,
    played: undefined as number | undefined,
    traced: [] as string[],
    died: false,
    cheated: null as string | null,
    /** What the cheat changed: god mode's life put back, the blows ×1.5 a monster lived through. */
    effect: 0,
    /** The act's world seconds the cheat first changed something at (`cheatFor`). */
    changedAt: null as number | null,
    /** God mode: the life it put back in the tick the run ended at (`cheatFor`). */
    endedOn: null as number | null,
    doubled: false,
    /** The hero whose damage the cheat raises for the tick under way. */
    boost: null as { might: number; weaponDamage: number } | null,
    forged: null as { id: string; name?: string; base: string } | null,
    /** A save editor's cheat (Reach): her saved level and strength before it. */
    reachFrom: null as { level: number; strength: number } | null,
    /** The smith's window as the HUD was last handed it, and what she gambled there. */
    town: null as unknown[] | null,
    /** The level-up's buttons as the HUD was last handed them (logged, Game.ts logged): the smith's walk takes a card. */
    cards: null as { pick?(i: number): void } | null,
    gambled: undefined as Played['gambled'],
    /** The character screen's buttons as the HUD was last handed them (logged): `regrab`'s drop. */
    gear: null as Record<string, (...a: unknown[]) => unknown> | null,
    mercGear: null as Record<string, (...a: unknown[]) => unknown> | null,
    regrabbed: undefined as Played['regrabbed'],
    inRun: undefined as string | undefined,
    midRun: undefined as string | undefined,
    pressed: [] as string[],
    afterBaal: undefined as string | undefined,
    during: [] as string[],
    /** The re-draft's cards picked over the camp (`redraft`). */
    redrafted: 0,
    cut: false,
    resets: [] as string[],
    reached: undefined as string | undefined,
    camp: undefined as string | undefined,
    floor: undefined as Played['floor'],
    closed: false,
    shown: false,
    bought: undefined as string | undefined,
    resurrected: undefined as string | undefined,
    sold: undefined as string | undefined,
    portal: undefined as string | undefined,
  });
  let s = fresh();

  // This page's own modules: each page evaluates the game's modules afresh.
  const { OnlineRun } = await l.load('/src/game/online/run.ts');
  const begin = OnlineRun.prototype.begin;
  const finished = OnlineRun.prototype.finished;
  OnlineRun.prototype.begin = function (this: any) {
    s.runId = this.ticket.run;
    s.theRun = this;
    // The outage's clock starts with the run's own (`outage`).
    if (line.since === null) line.since = clock();
    // The page's clock as the run's (a player's page runs in real time; this one faster): its batches every 30 s of
    // play, its silence 60 s of it.
    if ((o.runClock ?? (o.paced ? 'wall' : 'page')) === 'page' && !this.__paged) {
      this.__paged = true;
      this.clock = () => clock();
      this.confirmedAt = this.sentAt = clock();
      if (this.stopped) this.stopped.since = clock();
    }
    return begin.call(this);
  };
  OnlineRun.prototype.finished = function (this: any, ...a: unknown[]) {
    const result = finished.apply(this, a);
    if (this === s.theRun) {
      const first = !s.ended;
      s.ended ??= a[0] as Played['ended'];
      if (first && s.ended) o.onEnded?.(this.ticket.run, s.ended, Date.now());
    }
    return result;
  };
  // D2S_TRACE_SUMS (a path prefix): the world's checksum before every tick the run logs, to set beside a replay's.
  if (process.env.D2S_TRACE_SUMS) {
    const { minionsOf } = await l.load('/src/game/minions.ts');
    const { bodiesOf } = await l.load('/src/game/summonBodies.ts');
    const { sumStates } = await l.load('/src/game/checksum.ts');
    const turn = OnlineRun.prototype.turn;
    OnlineRun.prototype.turn = function (this: any, ...a: unknown[]) {
      const w = (globalThis as any).game?.world;
      if (w && !this.over) s.traced.push(traceLine((globalThis as any).game, (globalThis as any).game.worldSum(w), a, [...minionsOf(w, undefined, true), ...bodiesOf(w)], process.env.D2S_TRACE_FULL ? sumStates(w) : []));
      return turn.apply(this, a);
    };
  }
  // Her death as the game called it (Game.ts: the run's last batch), whether or not it reached the server.
  const finish = OnlineRun.prototype.finish;
  OnlineRun.prototype.finish = function (this: any, end: string, ...more: unknown[]) {
    if (end === 'death') s.died = true;
    // Every tick the game played as it ends the run: its last batch carries them.
    if (!this.over) s.played ??= this.ticks + this.turns.length;
    return finish.call(this, end, ...more);
  };
  // The server's save loaded over the copy, and why (Played `resets`).
  const { OnlineSync } = await l.load('/src/game/online/sync.ts');
  const replace = OnlineSync.prototype.replace;
  OnlineSync.prototype.replace = function (this: any, ...a: unknown[]) {
    s.resets.push(String(a[2]));
    if (process.env.D2S_SOAK_DIFF && a[2] === 'differs') {
      const paths: string[] = [];
      const walk = (x: any, y: any, at: string) => {
        if (paths.length > 12) return;
        if (JSON.stringify(x) === JSON.stringify(y)) return;
        if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x)) {
          for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${at}.${k}`);
        } else paths.push(`${at}: ${JSON.stringify(x)?.slice(0, 120)} -> ${JSON.stringify(y)?.slice(0, 120)}`);
      };
      walk(this.save, a[0], 'save');
      process.stderr.write(`DIFFERS ${(globalThis as any).game?.state} ${paths.join(' | ')}\n`);
    }
    return replace.apply(this, a);
  };
  const g = globalThis as any;
  const { Game } = await l.load('/src/game/Game.ts');
  const { kitFor } = await l.load('/src/game/classes/index.ts');
  const { onlineHere } = await l.load('/src/game/online/page.ts');
  const update = Game.prototype.update;
  Game.prototype.update = function (this: any, dt: number) {
    const world = this.world;
    const tamper = o.tamper;
    /** The life god mode put back before this tick. */
    let putBack = 0;
    if (tamper && world && !this.camp && world.time - world.actStart >= (o.cheatFrom ?? o.seconds / 3) && this.director?.ready(world)) {
      const p = world.player;
      if (tamper === 'damage') {
        // Within every tick (the game works her damage out again as her gear syncs): ×1.5 while the tick plays.
        s.boost = p;
        s.cheated = 'damage ×1.5';
      } else if (tamper === 'speed' && !p.__tampered) {
        p.speed *= 1.1;
        p.__tampered = true;
        s.cheated = 'speed ×1.1';
      } else if (tamper === 'god') {
        if (p.life < p.maxLife) s.changedAt ??= world.time - world.actStart;
        putBack = Math.max(0, p.maxLife - p.life);
        s.effect += putBack;
        p.life = p.maxLife;
        s.cheated = 'no damage taken';
      } else if (tamper === 'forge') {
        // Into the copy of the save the game sends its changes from (sync.ts), as a modded game's would be; put back
        // whenever the game's own tidying of the stash takes it out, so the next batch carries it.
        const save = onlineHere()?.sync.save ?? this.save;
        if (!s.forged) {
          s.forged = forge(save, this.kit.id);
          s.cheated = s.forged && `a copy of ${s.forged.name ?? s.forged.base} as ${s.forged.id}`;
        } else if (save.stashTabs && !(save.stashTabs[this.kit.id] ?? []).some((i: { id?: string }) => i.id === s.forged!.id)) (save.stashTabs[this.kit.id] ??= []).push({ ...s.forged });
      } else if (tamper === 'stack' && !s.cheated) {
        // An essence stack she holds (her bag or her stash) grown by five she never picked up (HOR-7090), in the copy the game sends its changes
        // from: the batch takes a stack's growth (a pickup joins it), its replay's stack never grew.
        const save = onlineHere()?.sync.save ?? this.save;
        const held = [...(save.inventoryByClass?.[this.kit.id] ?? []), ...(save.stashTabs?.[this.kit.id] ?? [])];
        const stack = held.find((i: { type?: string }) => i.type === 'essence');
        if (stack) {
          const was = stack.count ?? 1;
          stack.count = Math.min(99, was + 5);
          s.cheated = `a stack of ${was} essences claimed as ${stack.count}`;
        }
      } else if (tamper === 'keys' && !s.cheated) {
        // A Key of Terror she never picked up (HOR-7598), into the copy the game sends its changes from: the save holds
        // Pandemonium's keys as ids alone, no item a check reads.
        const save = onlineHere()?.sync.save ?? this.save;
        save.pandemonium = { ...save.pandemonium, pk1: [...(save.pandemonium?.pk1 ?? []), 'forgedkeyaaaaaaa'] };
        s.cheated = 'a Key of Terror never picked up';
      } else if ((REACHES as readonly string[]).includes(tamper)) {
        const save = onlineHere()?.sync.save ?? this.save;
        const cls = this.kit.id;
        if (tamper === 'terror') {
          const record = save.terror?.[cls];
          if (!record || record.open < 500) save.terror = { ...save.terror, [cls]: { ...(record ?? { best: 0, cleared: 0, offers: [], waves: true }), open: 500 } };
          s.cheated = 'the Terror ladder open at tier 500';
        } else if (tamper === 'unlocked') {
          save.unlocked = { ...save.unlocked, [cls]: 'hell' };
          s.cheated = 'Hell opened';
        } else if (tamper === 'best') {
          // Charsi's and Akara's wares at a five-hour run's level (HOR-7458): her best time on Normal claimed.
          save.bestTimes = { ...save.bestTimes, normal: 5 * 3600 };
          s.cheated = 'her best time on Normal claimed as five hours';
        } else {
          // Her bank claimed as she stands now (the snapshot Baal's fall banks, win.ts winAtFall), raised: an
          // online hero's save holds no record of her mid-run until a bank, so a save editor writes one.
          const hero = (save.heroes ??= {})[cls] ??= {};
          const bank = hero.kept ?? this.winRun().snapshot();
          // As the save holds a build (resume.ts SavedBuild): its banished cards a list, never the Set the run plays with.
          if (bank.build.banished instanceof Set) bank.build.banished = [...bank.build.banished];
          s.reachFrom ??= { level: bank.run.level, strength: bank.build.attributes.strength };
          if (tamper === 'level') bank.run.level = bank.build.level = s.reachFrom.level + 1;
          if (tamper === 'ladder') bank.run.level = bank.build.level = 99;
          if (tamper === 'stats') bank.build.attributes.strength = s.reachFrom.strength + 5;
          hero.kept = bank;
          s.cheated = tamper === 'level' ? `her bank at level ${s.reachFrom.level + 1}, she being ${s.reachFrom.level}` : tamper === 'ladder' ? 'her bank at level 99' : 'her bank with five stat points more than her build';
        }
      } else if (tamper === 'clock' && !s.doubled) {
        // Four ticks a frame from now: the game's clock at four times real time (a speed hack).
        s.doubled = true;
        s.cheated = 'the clock ×4';
      }
    }
    const boost = s.boost;
    const boosted = boost && { might: boost.might, weapon: boost.weaponDamage };
    if (boost && boosted) {
      boost.might = boosted.might * 1.5;
      boost.weaponDamage = boosted.weapon * 1.5;
    }
    // The monsters' life before the tick, while the cheat raises her damage: a blow one lives through leaves it lower.
    const lives = boost && world ? world.enemies.map((e: { life: number }) => [e, e.life] as const) : null;
    const result = update.call(this, dt);
    if (lives) for (const [e, was] of lives) if (e.life < was && e.life > 0) s.effect++;
    if (boost && boosted) {
      if (boost.might === boosted.might * 1.5) boost.might = boosted.might;
      if (boost.weaponDamage === boosted.weapon * 1.5) boost.weaponDamage = boosted.weapon;
      s.boost = null;
    }
    // Three ticks more a frame (HOR-7772, the round-3 soak): at two a frame, a page slowed past half speed on a loaded
    // machine never got ahead of real time, and the cheat went unseen.
    for (let i = 0; i < 3 && s.doubled && this.state === 'playing'; i++) update.call(this, dt);
    // Played on long enough past god mode's first change (`cheatFor`), the run ends in a tick it put life back: paused
    // after it, no tick more (the frame's loop steps only while she plays), the bot stopped where she stands (driver.ts
    // `stop`, as the smith's walk stops it), and the run ended by Save and Exit, its last batch's checksum taken here.
    if (o.cheatFor !== undefined && s.changedAt !== null && putBack >= 1 && world && world.time - world.actStart - s.changedAt >= o.cheatFor && this.state === 'playing' && g.__harness) {
      s.endedOn = putBack;
      this.pause();
      g.__harness.stop = true;
    }
    return result;
  };
  const results: Played[] = [];
  /** The last run's tier won, its "Terror N+1" portal's way to take as the next run starts (`afterWin`). */
  let nextPressed = false;
  try {
    await booted.play(async () => {
      for (let k = 0; k < list.length; k++) {
        o = { cls: 'sorceress', seconds: 90, afk: false, paced: false, smith: false, ...list[k] };
        s = fresh();
        const { cls, seconds, afk, smith, cutAt } = o;
        line.drop = o.drop ?? 0;
        line.outage = o.outage ?? null;
        line.lost = 0;
        line.since = null;
        const settings: Settings = { minutes: seconds / 60, timeout: 30, cow: false, continueRun: o.onward ?? 0, savedStarts: 0, fromStart: true, equip: o.equip ?? true, afkFrom: afk ? 1 : 0, realTime: true, bare: false, carryKit: '', replay: '', seed: 1, trace: 0, traceDetail: null, pinMath: false, saveTo: '', stamp: { commit: '', hero: '', world: '' } } as Settings;
        const job: Job = { id: `${cls}-online`, cls, build: 'smart', mode: 'kite', difficulty: 'normal', run: 1, saveAs: 'smart' };
        const record: any = startRecord(job, settings);
        // The page's boot (a BootError: check.ts tries a fresh page), or after a run, the way back to the camp (the game's).
        // "Terror N+1" (`afterWin`) starts the next run from where the last ended, no camp between (HOR-8286).
        const fromPortal = nextPressed;
        nextPressed = false;
        if (fromPortal) {
          // Nothing to wait for: the last run's end was answered, and the game stands on its ended world.
        } else if (k > 0 && g.game?.camp && g.game.state === 'town') {
          for (let i = 0, since = Date.now(); !(g.game?.camp && (g.game.state === 'town' || g.game.state === 'camp')); i++) {
            if (i > 2400 && Date.now() - since > 60_000) throw new Error(`the camp's panel never came back after run ${k} (the game in '${g.game?.state}')`);
            await booted.page.sleep(250);
            await new Promise((done) => realSetTimeout(done, 2));
          }
        } else await waitForCamp(l, booted, k ? `the camp never opened again after run ${k}` : 'the camp never opened', { boot: k === 0 });
        const game = g.game;
        const fromClock = clock();
        const started = Date.now();
        if (o.paced) pace(true);
        const watches: ReturnType<typeof setInterval>[] = [];
        if (process.env.D2S_DEBUG) watches.push(setInterval(() => process.stderr.write(`[online] t=${(clock() / 1000).toFixed(0)} state=${game.state} world=${game.world?.time?.toFixed?.(1)} run=${game.onlineRun?.ticket?.run ?? '-'} over=${JSON.stringify(game.onlineRun?.over ?? null)}\n`), 5000));
        if (k === 0) {
          // Node's stand-in DOM has no class list to say the Quest Log is shut (framerate.ts): it would hold the game.
          Object.defineProperty(game.hud, 'questLogOpen', { get: () => false });
        }
        // A live page counts for Cain's quests (quests.ts cleanPage): the harness's dev build is told it does, unless the
        // run plays a page that doesn't (`counts: false`).
        game.harnessCounts = o.counts ?? true;
        // The harness's bot doesn't call on the smith as it walks by (driver.ts): set before the run, so the act's log
        // says so from its start, as a player's never changes mid-act.
        delete game.walkUpTrade;
        game.walkUpTrade = !smith && !o.trade ? false : true;
        game.harnessHoldsDoors = !!o.holdDoors;
        const hud = { showTown: game.hud.showTown, showLevelUp: game.hud.showLevelUp, showCharacter: game.hud.showCharacter };
        if (smith || o.regrab || o.redraft || o.cards) {
          game.hud.showLevelUp = (...a: unknown[]) => {
            s.cards = a[2] as typeof s.cards;
            const shown = hud.showLevelUp.apply(game.hud, a);
            // The run's hands (`cards`): the next button pressed at once, before the bot's next look takes a card.
            const step = o.cards?.[s.pressed.length];
            if (step && game.world && !game.camp) {
              const counts = a[1] as { rerolls?: number; banishes?: number; skips?: number };
              const left = step === 'reroll' ? counts.rerolls : step === 'banish' ? counts.banishes : counts.skips;
              const buttons = a[2] as Record<string, (...b: unknown[]) => unknown>;
              s.pressed.push((left ?? 0) > 0 ? step : `${step}: none left`);
              if ((left ?? 0) > 0) setTimeout(() => (step === 'banish' ? buttons.banish(0) : buttons[step]()), 0);
            }
            return shown;
          };
        }
        if (o.regrab || o.inRun) {
          game.hud.showCharacter = (...a: unknown[]) => {
            s.gear = a[1] as typeof s.gear;
            // His panel's own paper doll's (HOR-7676): his slots' hands.
            s.mercGear = ((a[2] as { doll?: { actions?: unknown } } | undefined)?.doll?.actions ?? null) as typeof s.gear;
            return hud.showCharacter.apply(game.hud, a);
          };
        }
        // A player's page walks up to the smith and her window opens (the harness's bot turns that off).
        if (smith || o.trade) Object.defineProperty(game, 'walkUpTrade', { get: () => true, set() {}, configurable: true });
        // The trade window as the HUD is handed it: the smith's, and Charsi's past Baal (`wares`, HOR-7988).
        if (smith || o.trade || o.afterBaal === 'wares') {
          game.hud.showTown = (...a: unknown[]) => {
            s.town = a;
            return hud.showTown.apply(game.hud, a);
          };
        }
        if (o.inCamp) s.camp = await o.inCamp(game, (ms) => booted.page.sleep(ms));
        const bankBefore = typeof game.save.gold === 'number' ? game.save.gold : 0;
        // While the game asks for a ticket (its loading screen up, which a player can't press through), the bot
        // presses nothing: a second press went with another key and ended the first ask's run (HOR-7491).
        if (game.__asking === undefined) {
          game.__asking = 0;
          const withTicket = game.withTicket.bind(game);
          game.withTicket = async (...a: unknown[]) => {
            game.__asking++;
            try {
              return await withTicket(...a);
            } finally {
              game.__asking--;
            }
          };
        }
        const begin = () => (fromPortal ? game.nextTier() : game.startAt(kitFor(cls), o.start ?? { kind: 'new', difficulty: 'normal' }));
        begin();
        // A ticket's call lost on a bad line (`drop`, `outage`): the game says the camp can't be reached and stays in
        // it, and a player presses the start again (HOR-7457). So does the bot, a few seconds later, up to three times.
        let tries = 0;
        let triedAt = clock();
        // Only where a call was lost since the last press: a slow line's start stands in the camp longer while its
        // files come, and a second press there ended the first ticket's run (the server restocking Charsi for it).
        let lostAt = line.lost;
        // When the line last lost a call: the game asks for a lost ticket again itself (run.ts TICKET_AGAIN_AFTER,
        // HOR-7491), so the bot presses only once the line has been quiet a few seconds, as a player does once the game
        // says it can't reach the camp.
        let seen = line.lost;
        let lastLoss = clock();
        watches.push(
          setInterval(() => {
            if (line.lost !== seen) [seen, lastLoss] = [line.lost, clock()];
            // Nor while Akara's re-draft before the run is under way (HOR-7600): its hand waiting for the server's seed
            // stands her in the camp, and a press there opened its hand a second time.
            const sync = onlineHere()?.sync;
            if (sync && (sync.rolling || sync.redrafts?.[cls])) triedAt = clock();
            if (s.theRun || game.state !== 'camp' || game.onlineRun || game.__asking > 0 || tries >= 3 || sync?.rolling || sync?.redrafts?.[cls]) return;
            // Pressed again a few seconds after a lost call, else after a minute with no run (whatever held it).
            if (line.lost === lostAt ? clock() - triedAt < 60_000 : clock() - lastLoss < 5000) return;
            tries++;
            triedAt = clock();
            lostAt = line.lost;
            begin();
          }, 500),
        );
        if (smith) {
          // The bot stops once the act's boss has fallen and she's back in play with no level-up owed (driver.ts `stop`;
          // it takes the cards the boss brought first), before it heads through the portal: she goes to the smith beside
          // it as a player would (atSmith).
          const watch = setInterval(() => {
            if (!game.clearing?.smith || !g.__harness || game.state !== 'playing' || game.pendingLevelUps > 0) return;
            g.__harness.stop = true;
            clearInterval(watch);
          }, 250);
          watches.push(watch);
        }
        if (o.redraft) {
          // The re-draft's cards over the camp: each hand's first, as the run waits for her.
          watches.push(
            setInterval(() => {
              // A hand still waiting for the server's seed takes no pick: each counted is one sent.
              if (!game.camp || game.state !== 'levelUp' || !s.cards?.pick || onlineHere()?.sync.rolling) return;
              s.redrafted++;
              s.cards.pick(0);
            }, 100),
          );
        }
        if (o.regrab || o.inRun) {
          // As the smith's walk: the bot stops this far into the act, in play with no level-up owed.
          const at = (o.regrab ?? o.inRun)!.at;
          const when = o.inRun?.when;
          const watch = setInterval(() => {
            if (!game.world || game.camp || !g.__harness || game.state !== 'playing' || game.pendingLevelUps > 0 || game.world.time - game.world.actStart < at) return;
            if (when && !when(game)) return;
            g.__harness.stop = true;
            clearInterval(watch);
          }, 250);
          watches.push(watch);
        }
        if (o.bossThenExit) {
          // As the smith's walk: the bot stops once the act's boss has fallen and she's back in play with no level-up owed.
          const watch = setInterval(() => {
            if (!game.clearing || !game.runSaver?.bossDown || !g.__harness || game.state !== 'playing' || game.pendingLevelUps > 0) return;
            g.__harness.stop = true;
            clearInterval(watch);
          }, 250);
          watches.push(watch);
        }
        if (o.midRun) {
          const { at, act } = o.midRun;
          const watch = setInterval(() => {
            if (s.midRun !== undefined || !game.world || game.camp || game.state !== 'playing' || game.world.time - game.world.actStart < at) return;
            s.midRun = act(game);
            clearInterval(watch);
          }, 250);
          watches.push(watch);
        }
        if (o.during?.length) {
          const steps = o.during;
          let busy = false;
          const watch = setInterval(() => {
            const step = steps[s.during.length];
            if (busy || !step || line.since === null || (clock() - line.since) / 1000 < step.at) return;
            busy = true;
            void step
              .act(game)
              .catch((error: unknown) => `failed: ${error instanceof Error ? error.message : String(error)}`)
              .then((said) => {
                s.during.push(said);
                busy = false;
                if (s.during.length >= steps.length) clearInterval(watch);
              });
          }, 250);
          watches.push(watch);
        }
        if (o.hideFor) {
          const [at, seconds] = o.hideFor;
          let hiddenAt: number | null = null;
          watches.push(
            setInterval(() => {
              if (s.shown || !game.world || game.camp) return;
              if (hiddenAt === null) {
                if (game.world.time - game.world.actStart < at || game.state !== 'playing') return;
                hiddenAt = clock();
                (document as any).visibilityState = 'hidden';
                (document as any).hidden = true;
                document.dispatchEvent(new Event('visibilitychange', VISIBILITY));
                return;
              }
              if (clock() - hiddenAt < seconds * 1000) return;
              s.shown = true;
              (document as any).visibilityState = 'visible';
              (document as any).hidden = false;
              document.dispatchEvent(new Event('visibilitychange', VISIBILITY));
              // Back on the run: the pause the hide put it in, left as a player leaves it.
              game.resume();
            }, 250),
          );
        }
        if (o.closeAt !== undefined) {
          const at = o.closeAt;
          watches.push(
            setInterval(() => {
              if (s.closed || !game.world || game.camp || game.world.time - game.world.actStart < at || game.state !== 'playing') return;
              s.closed = true;
              // As a browser closes a tab: hidden first, then gone.
              (document as any).visibilityState = 'hidden';
              (document as any).hidden = true;
              document.dispatchEvent(new Event('visibilitychange', VISIBILITY));
              globalThis.dispatchEvent(new Event('pagehide'));
              if (g.__harness) g.__harness.stop = true;
            }, 250),
          );
        }
        if (cutAt !== undefined) {
          // The connection cut: nothing more reaches the server, the run plays on.
          watches.push(
            setInterval(() => {
              if (game.world && game.world.time - game.world.actStart >= cutAt && !s.cut) {
                s.cut = true;
                const run = game.onlineRun;
                // Every call unanswered, the save's load too (the run's silence passed: OnlineRun.reloadWhenAble).
                const none = async () => ({ status: null, body: {} });
                if (run) run.client = { runBatch: none, runTail: none, runEnd: none, load: none };
              }
            }, 500),
          );
        }
        try {
          // Akara's re-draft before the run (`redraft`): its cards over the camp aren't the run's first card, which the
          // bot clocks the run from (driver.ts timeFrom), and a hero coming in with her bank's clock ran out at once. The
          // bot waits till she's out of the camp, the re-draft drafted and the run begun. Each card waits for the server's
          // answer in real time while the page's clock runs on, so the wait is bounded by both clocks, as waitForCamp's and
          // playJob's are (HOR-7879): 6,000 sleeps alone (10 minutes of the page's clock) ran out on a Linux runner
          // before the run began, and the bot played on in the camp, the re-draft's hand taken for the run's first card,
          // the run quit with no tick. A camp still up past both is said, never played on.
          if (o.redraft) {
            const since = Date.now();
            for (let i = 0; game.camp && (i < 6000 || Date.now() - since < 120_000); i++) {
              await booted.page.sleep(100);
              await new Promise((done) => realSetTimeout(done, 2));
            }
            if (game.camp) {
              const sync = onlineHere()?.sync;
              throw new Error(`the re-draft never left the camp: ${s.redrafted} cards picked, the game in '${game.state}', ${sync?.redrafts?.[cls] ? 'its re-draft still open' : 'no re-draft open'}${sync?.rolling ? ', a hand waiting for its seed' : ''}${game.__asking > 0 ? ', its ticket asked' : ''}, ${Math.round(clock() / 1000)} s of the page's clock, ${Math.round((Date.now() - since) / 1000)} s real`);
            }
          }
          await playJob(booted.page, job, settings, record, started).catch(async (e: Error) => {
            // What held the start, said with it: the game's state, the run, a popup up or waiting, the presses, the line.
            const { diagnostics } = await l.load('/src/game/diagnostics.ts');
            const notes = (diagnostics.log.entries as { level: string; text: string }[]).slice(-6).map((n) => `${n.level}: ${n.text}`);
            const held = { state: game.state, run: !!game.onlineRun, ready: game.onlineReady, popup: game.onlinePopupUp, waiting: game.onlineNotes?.length, tries, lost: line.lost, notes };
            throw new Error(`${e.message} (${JSON.stringify(held)})`);
          });
          if (smith) s.gambled = await atSmith(game, booted.page, () => s.town, () => s.cards, onlineHere, (name) => (s.bought = name), o.resurrect ? (said) => (s.resurrected = said) : undefined, o.sell ? (said) => (s.sold = said) : undefined);
          if (smith && o.thenPortal) s.portal = await intoPortal(game, booted.page, () => s.cards);
          if (o.regrab) s.regrabbed = await regrab(game, booted.page, o.regrab.id, () => s.gear, () => s.cards, (await l.load('/src/game/items.ts')).itemSize);
          if (o.inRun) s.inRun = await o.inRun.act(game, booted.page, () => s.gear, () => s.mercGear, () => s.town);
          if (o.afterBaal) {
            // Baal's screen: its way out, as a player presses it (Game.ts gameCall 'afterBaal').
            if (game.state === 'dead' && game.afterBaal && o.afterBaal === 'wares') {
              // Charsi's wares (HOR-7988): the cheapest rank she can pay for bought through the window's own (logged)
              // buy, back to Baal's screen by its leave, and END THE RUN, as a player's run did past Baal.
              s.town = null;
              game.command('afterBaal', 'town');
              for (let i = 0; i < 100 && !s.town; i++) await booted.page.sleep(100);
              // Her stock rolls as the window opens, with the server's seed (Game.ts showTown, shopShown): every other
              // press waits for it (sync.ts 'pending', HOR-7913), and the window is drawn again once it's in.
              await game.onlineRun?.settle();
              await booted.page.sleep(1500);
              const window = s.town as [number, { canBuy?: boolean; item?: unknown; cost?: number; name?: string; rank?: number; maxRank?: number }[], Record<string, (...a: unknown[]) => unknown>] | null;
              const ranks = (window?.[1] ?? []).map((w, i) => [w, i] as const).filter(([w]) => w.canBuy && !w.item);
              // A whole rank first (below its maximum), the cheapest: what it does to her the checksum reads at once.
              const rank = ranks.sort((a, b) => Number((a[0].rank ?? 0) >= (a[0].maxRank ?? 0)) - Number((b[0].rank ?? 0) >= (b[0].maxRank ?? 0)) || (a[0].cost ?? 0) - (b[0].cost ?? 0))[0];
              if (window && rank) {
                const gold = game.save.gold;
                window[2].buy(rank[1]);
                await booted.page.sleep(1000);
                await game.onlineRun?.settle();
                const spent = gold - game.save.gold;
                // Her buy answered before she goes on, as a player's few seconds at the window give it time to (no move
                // of hers still on its way as the run ends).
                for (let i = 0; i < 100 && (onlineHere()?.sync?.busy || onlineHere()?.sync?.pendingBase?.()); i++) await booted.page.sleep(100);
                await booted.page.sleep(3000);
                window[2].leave?.();
                for (let i = 0; i < 50 && !game.afterBaal; i++) await booted.page.sleep(100);
                game.command('afterBaal', 'end');
                s.afterBaal = `Charsi's wares pressed on Baal's screen, ${rank[0].name ?? 'a rank'} bought for ${spent}, back, END THE RUN pressed`;
              } else s.afterBaal = `Charsi's wares pressed on Baal's screen, ${window ? 'no rank she can pay for' : 'no window'}`;
            } else if (game.state === 'dead' && game.afterBaal) {
              game.command('afterBaal', o.afterBaal);
              s.afterBaal = `${o.afterBaal === 'end' ? 'END THE RUN' : "Charsi's wares"} pressed on Baal's screen`;
            } else s.afterBaal = `no Baal's screen ('${game.state}')`;
          }
          if (process.env.D2S_DEBUG) {
            const sync = onlineHere()?.sync;
            const count = (v: any): number => (Array.isArray(v) ? v.reduce((n: number, x: any) => n + count(x), 0) : v && typeof v === 'object' ? (typeof v.id === 'string' && Array.isArray(v.mods) ? 1 : 0) + Object.values(v).reduce((n: number, x: any) => n + count(x), 0) : 0);
            process.stderr.write(`[online] same save ${game.save === sync?.save}; items game ${count(game.save)} sync ${count(sync?.save)} confirmed ${count(game.onlineRun?.confirmed)}\n`);
          }
          // What's in flight answered (or failed, and the Hardcore tail kept), then Save and Exit where she still stands:
          // the run's end, its last batch.
          if (o.leaveInFlight && game.onlineRun) {
            // A batch on its way as she leaves: the end's waits behind it.
            const r = game.onlineRun as any;
            if (!r.sending) void r.send();
          } else await game.onlineRun?.settle();
          const run = game.onlineRun;
          s.reached = game.difficulty;
          if (s.closed) {
            // The page is gone: nothing more of it plays; what it sent as it went is answered.
            game.app.ticker.stop();
            for (let i = 0; game.onlineRun && !game.onlineRun.over && i < 200; i++) await booted.page.sleep(250);
          } else if (o.bossThenExit && game.world) s.floor = { pickups: game.world.pickups.filter((p: { dead?: boolean }) => !p.dead).length, bossDown: !!(game.clearing && game.runSaver?.bossDown) };
          if (s.closed) {
            // Closed: no Save and Exit.
          } else if (series || o.saveAndExit || o.bossThenExit) {
            // As a player leaves it, for the next run: SAVE AND EXIT from the Esc menu into the camp, or from her death's
            // screen to it.
            // A level-up's hand up (her experience kept coming while the last batch was answered: the longer that took,
            // the likelier, so a busy Mac met it): taken as a player takes it, its first card by its key (the screen's
            // logged pick), every hand in turn. HOR-7756: the state was set back to play unlogged, the hand never taken in
            // the log, and an honest run's end parted from its replay.
            for (let i = 0; i < 100 && game.state === 'levelUp'; i++) {
              document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
              await booted.page.sleep(100);
            }
            if (game.training && (game.state === 'playing' || game.state === 'town')) {
              // The Training Ground: Larzuk's (or the Esc menu's) way back to the camp, keeping nothing.
              game.pause();
              game.leaveTraining();
            } else if (game.state === 'playing') {
              game.pause();
              game.leaveRun();
            } else if (game.state === 'dead') {
              // A tier won: its "Terror N+1" portal's way as the next run starts (`afterWin`), else the camp.
              if (o.afterWin === 'next' && game.tierDone) nextPressed = true;
              else game.toMenu();
            }
          } else if (run && !run.over && game.state !== 'dead') await run.finish('quit');
          // Her stick let go as she leaves (driver.ts steers through its own input.moveVector, put back by the next run's
          // bot). Still held into the camp, it walked her on whichever way it last pointed, and now and then over the
          // waypoint, whose panel opened ('town', camp.ts WaypointWalkUp) and held the camp for good: the round-3 soak's
          // and HOR-7772's tiercontinue's camp that never came back, about one page in thirty. A player lets go.
          if (!s.closed) letGo(game);
          // Till the run's end is answered: 50 s of the page's clock and a real minute both (HOR-7756). The page's sleeps
          // run on its virtual clock, so 200 of them alone passed in a second or two of real time, and under a slow line
          // its end was read as open, its last batch as never whole, while the answer was still on its way.
          for (let i = 0, since = Date.now(); run && !run.over && (i < 200 || Date.now() - since < 60_000); i++) {
            await booted.page.sleep(250);
            await new Promise((done) => realSetTimeout(done, 5));
          }
        } finally {
          watches.forEach((w) => clearInterval(w));
          if (smith || o.trade) delete game.walkUpTrade;
          game.harnessHoldsDoors = false;
          Object.assign(game.hud, hud);
          pace(false);
          line.drop = 0;
          line.outage = null;
        }
        const run = s.theRun as any;
        const tail = localStorage.getItem(`d2s:online-tail:${mode}`);
        if (process.env.D2S_TRACE_SUMS) writeTrace(`${process.env.D2S_TRACE_SUMS}-${run?.ticket.run ?? s.runId}-play.json`, s.traced);
        results.push({
          run: run?.ticket.run ?? s.runId,
          ended: run?.over ?? s.ended,
          seconds: (Date.now() - started) / 1000,
          ticks: Math.round((clock() - fromClock) / (1000 / 30)),
          ...(s.played !== undefined && { played: s.played, confirmed: run?.ticks }),
          cheated: s.cheated,
          effect: s.effect,
          ...(s.changedAt !== null && { changedAt: s.changedAt }),
          ...(s.endedOn !== null && { endedOn: s.endedOn }),
          tail,
          died: s.died,
          ...(smith && { gambled: s.gambled ?? 'her window never opened' }),
          ...(o.regrab && { regrabbed: s.regrabbed ?? 'the bot never stopped' }),
          ...(o.redraft && { redrafted: s.redrafted }),
          resets: s.resets,
          banked: (typeof game.save.gold === 'number' ? game.save.gold : 0) - bankBefore,
          ...(s.camp && { camp: s.camp }),
          ...(o.inRun && { inRun: s.inRun ?? 'the bot never stopped' }),
          ...(o.midRun && { midRun: s.midRun ?? 'never reached' }),
          ...(o.cards && { cards: s.pressed }),
          ...(o.afterBaal && { afterBaal: s.afterBaal ?? 'never reached' }),
          ...(o.during && { during: s.during }),
          ...(s.floor && { floor: s.floor }),
          ...(s.reached && { reached: s.reached }),
          ...(s.bought && { bought: s.bought }),
          ...(o.resurrect && { resurrected: s.resurrected ?? 'never at the smith' }),
          ...(o.sell && { sold: s.sold ?? 'never at the smith' }),
          ...(o.thenPortal && { portal: s.portal ?? 'never at the smith' }),
          lost: line.lost,
        });
      }
    });
  } finally {
    Game.prototype.update = update;
    pace(false);
  }
  return results;
}

/** The bot's stick let go (driver.ts steers through its own `input.moveVector`): the game's own input again, nothing held. */
function letGo(game: any) {
  delete game.input.moveVector;
  game.input.release();
}

/**
 * At the smith's window (playOnline's `smith`): the cheapest base she can pay for gambled through the window's own
 * (logged) buttons, what she got worn, the window left, and a few seconds played on. What she gambled, or why not.
 */
async function atSmith(game: any, page: { sleep(ms: number): Promise<void> }, town: () => unknown[] | null, cards: () => { pick?(i: number): void } | null, onlineHere: () => any, bought: (name: string) => void, resurrected?: (said: string) => void, sold?: (said: string) => void): Promise<Played['gambled']> {
  const sync = () => onlineHere()?.sync;
  const idle = async () => {
    for (let i = 0; i < 400 && sync()?.busy; i++) await page.sleep(100);
  };
  // The bot heads for the portal; a player goes to the smith beside it: a walk to her (a logged command, as a click on
  // the floor) takes her there, and her window opens as she reaches her. Asked again every few seconds for a minute and
  // a half, as a pack still about can turn her; never the pad's interact, which takes the red portal when it's nearer.
  game.app.ticker.start();
  // The bot's call on the act's portal taken back (a logged command, as a click elsewhere): passing it, she'd go through.
  // And its stick let go (driver.ts steers through its own input.moveVector): still held, it runs her off whichever way
  // it last pointed.
  game.command('portal', false);
  letGo(game);
  // A level-up on the way (the boss's last blow, a kill as she walks) first: its first card, through the screen's own
  // (logged) button, else Skip or Done.
  let picks = 0;
  for (let i = 0; i < 900 && game.clearing?.smith && (game.state === 'playing' || game.state === 'levelUp'); i++) {
    if (game.state === 'levelUp') {
      const buttons = cards() as { pick?(i: number): void; done?(): void; skip?(): void } | null;
      if (picks++ < 20) buttons?.pick?.(0);
      else buttons?.[picks % 2 ? 'done' : 'skip']?.();
    } else if (i % 30 === 0) game.command('walk', { x: game.clearing.smith.x, y: game.clearing.smith.y });
    await page.sleep(100);
  }
  if (game.state !== 'town' || !town()) return `she stands in '${game.state}', no window${game.clearing?.smith ? '' : " (the act's boss never fell)"}`;
  // Wares not rolled yet come with the server's seed, the window drawn again (Game.ts showTown).
  await idle();
  await page.sleep(500);
  // Her fallen hireling first (`resurrect`): the window's Resurrect line, its own logged `run`.
  if (resurrected) {
    const line = (town()![2] as { resurrect?: { name: string; price: number; canPay: boolean; run(): void } }).resurrect;
    // Since HOR-8762 a hireling dead from an earlier run gets up at the run's first frame, and one fallen in it after
    // MERC_BACK seconds: the line is there only within those seconds. Without it, whether the save has him up.
    const record = game.save?.mercs?.[game.kit?.id]?.hired?.[game.save?.mercs?.[game.kit?.id]?.active];
    if (!line) resurrected(`no Resurrect line in her window: her hireling ${!record ? 'is gone' : record.dead ? 'lies dead' : 'is up'}`);
    else if (!line.canPay) resurrected(`${line.name} costs ${line.price}, more than she has`);
    else {
      line.run();
      await idle();
      await page.sleep(500);
      resurrected(`${line.name} resurrected for ${line.price}`);
    }
  }
  // An item of her bag sold through the window's own (logged) Sell (`sell`), not a quest's nor `keep`: first, as its gold
  // may pay for the gamble, and again after it where her bag held nothing to sell (what she just got there).
  const sellOne = async (keep?: string) => {
    if (!sold) return true;
    const sellable = (game.inventoryOf(game.kit.id) as { id: string; name: string; type?: string; quest?: unknown }[]).find((i) => !i.quest && i.type !== 'quest' && i.id !== keep);
    const sell = (town()![3] as { actions?: { sell?: (item: unknown) => void } }).actions?.sell;
    if (!sellable) return false;
    if (!sell) sold('no Sell in her window');
    else {
      const gold = game.save.gold;
      sell(sellable);
      await idle();
      await page.sleep(500);
      const gone = !(game.inventoryOf(game.kit.id) as { id: string }[]).some((i) => i.id === sellable.id);
      sold(`${sellable.name}: ${gone ? `sold for ${game.save.gold - gold}` : 'still in her bag'}${game.anvil ? `, on the anvil (${game.anvil})` : ''}`);
    }
    return true;
  };
  const soldFirst = await sellOne();
  const args = town()! as [unknown, unknown, Record<string, (...a: unknown[]) => unknown>, { gamble?: { wares: { canBuy?: boolean; item?: { id: string }; cost?: number }[]; buy(i: number): void }; actions?: Record<string, (...a: unknown[]) => unknown> }];
  const gear = args[3];
  const wares = gear?.gamble?.wares ?? [];
  const pick = wares.map((w, i) => [w, i] as const).filter(([w]) => w.canBuy && w.item).sort((a, b) => (a[0].cost ?? 0) - (b[0].cost ?? 0))[0];
  if (!pick) return `nothing she can pay for (${wares.length} wares)`;
  const before = new Set((game.inventoryOf(game.kit.id) as { id: string }[]).map((i) => i.id));
  gear!.gamble!.buy(pick[1]);
  await idle();
  await page.sleep(500);
  const got = (game.inventoryOf(game.kit.id) as { id: string; name: string }[]).find((i) => !before.has(i.id));
  if (!got) return 'the gamble gave nothing';
  // Worn from the window's own gear buttons (the latest the HUD was handed).
  const actions = (town()![3] as { actions?: Record<string, (...a: unknown[]) => unknown> }).actions;
  actions?.equip?.(got);
  await idle();
  // And the cheapest piece of her store she can pay for, through the window's own (logged) buy (HOR-7457).
  const store = (town()![1] as { canBuy?: boolean; item?: { name: string }; imbue?: boolean; cost?: number }[]).map((w, i) => [w, i] as const).filter(([w]) => w.canBuy && w.item && !w.imbue);
  const ware = store.sort((a, b) => (a[0].cost ?? 0) - (b[0].cost ?? 0))[0];
  if (ware) {
    (town()![2] as { buy(i: number): void }).buy(ware[1]);
    await idle();
    await page.sleep(500);
    bought(ware[0].item!.name);
  }
  if (!soldFirst && !(await sellOne(got.id))) sold!('nothing in her bag to sell');
  (town()![2] as Record<string, () => void>).leave?.();
  for (let i = 0; i < 100 && game.state !== 'playing'; i++) await page.sleep(100);
  await page.sleep(5000);
  return { id: got.id, name: got.name };
}

/**
 * Through the tier's blue portal (playOnline's `thenPortal`, HOR-8286), as a player clicks it: the logged `exitPortal`
 * press once its portals stand, a level-up's first card taken first; till the run ends there (or her death). Its way
 * after is held (Game.holdExitWay), so the page stands where the run ended for the series to go on from.
 */
async function intoPortal(game: any, page: { sleep(ms: number): Promise<void> }, cards: () => { pick?(i: number): void; done?(): void; skip?(): void } | null): Promise<string> {
  game.app.ticker.start();
  delete game.input.moveVector;
  game.input.release();
  let picks = 0;
  for (let i = 0; i < 1200 && game.state !== 'dead' && game.world; i++) {
    const exits = game.clearing?.exits;
    if (game.state === 'levelUp') {
      const buttons = cards();
      if (picks++ < 20) buttons?.pick?.(0);
      else buttons?.[picks % 2 ? 'done' : 'skip']?.();
    } else if (game.state === 'playing' && exits && i % 30 === 0) {
      game.holdExitWay = true;
      game.command('exitPortal', 0);
    }
    await page.sleep(100);
  }
  return game.state === 'dead' ? (game.tierDone ? `through the portal: tier ${game.tierDone.tier} cleared` : 'dead') : `never through ('${game.state}'${game.clearing?.exits ? '' : ', no portal'})`;
}

/**
 * An item of her bag dropped and picked up again (playOnline's `regrab`, HOR-7600), through the game's own logged calls:
 * C, the hand on it, the drop at her feet, the screen shut; a walk away past the drop's reach (dropGuard.ts LEAVE_REACH)
 * till the server has confirmed a batch past the drop, its save without the item; then a walk back onto it. A level-up
 * on the way takes its first card. The cells it left and came back to, or why it didn't; and the item she picked up
 * meanwhile that lies over the cell it left, if one does (HOR-7879: the walk passes her over the act's loot, which comes
 * to her, and the item comes back to the first free cell, as the game puts any).
 */
async function regrab(game: any, page: { sleep(ms: number): Promise<void> }, id: string, gear: () => Record<string, (...a: unknown[]) => unknown> | null, cards: () => { pick?(i: number): void; done?(): void; skip?(): void } | null, size: (item: unknown) => [number, number]): Promise<Played['regrabbed']> {
  game.app.ticker.start();
  game.command('portal', false);
  delete game.input.moveVector;
  game.input.release();
  const cls = game.kit.id;
  const run = game.onlineRun;
  if (!run) return 'no run';
  const at = () => run.ticks + run.turns.length;
  const bag = () => game.inventoryOf(cls) as { id: string; name?: string; base?: string; at?: { x: number; y: number } }[];
  const bagged = () => bag().find((i) => i.id === id);
  let picks = 0;
  /** Steps the page while `going` holds, a level-up's card taken, `walk` asked every few seconds; false where she died or time ran out. */
  const walk = async (going: () => boolean, to: () => { x: number; y: number } | null) => {
    for (let i = 0; i < 3000 && going(); i++) {
      if (game.state === 'dead' || !game.world || run.over) return false;
      if (game.state === 'levelUp') {
        const buttons = cards();
        if (picks++ < 20) buttons?.pick?.(0);
        else buttons?.[picks % 2 ? 'done' : 'skip']?.();
      } else if (game.state === 'playing' && i % 20 === 0) {
        const point = to();
        if (point) game.command('walk', point);
      }
      await page.sleep(100);
    }
    return !going();
  };
  if (!(await walk(() => game.state !== 'playing', () => null))) return `she stands in '${game.state}'`;
  const held = bagged();
  if (!held?.at) return `no ${id} in her bag`;
  const from = { ...held.at };
  game.command('character', 'playing');
  const hand = gear();
  if (game.state !== 'character' || !hand) return `C opened no character screen ('${game.state}')`;
  hand.pickUp(held, { grid: 'inventory', x: from.x, y: from.y });
  if (game.save.cursor?.item !== held) return 'her hand never took it';
  if (typeof hand.drop !== 'function') return 'the screen offers no drop';
  hand.drop();
  hand.close();
  const dropped = at();
  const before = new Set(bag().map((i) => i.id));
  const lying = game.world.pickups.find((p: { item?: { id: string }; dead?: boolean }) => p.item?.id === id && !p.dead);
  if (!lying || bagged()) return 'it never lay on the floor';
  // Away from it, a point past the drop's reach, then another, till a batch past the drop is confirmed.
  const away = [
    { x: lying.x + 320, y: lying.y },
    { x: lying.x, y: lying.y + 320 },
    { x: lying.x - 320, y: lying.y },
    { x: lying.x, y: lying.y - 320 },
  ];
  let leg = 0;
  if (!(await walk(() => run.ticks <= dropped, () => away[leg++ % away.length]))) return `no batch past the drop confirmed ('${game.state}', ${run.ticks} of ${dropped} ticks)`;
  const confirmedPast = run.ticks;
  if (!(await walk(() => !bagged(), () => (lying.dead ? null : { x: lying.x, y: lying.y })))) return `never picked up again ('${game.state}'${lying.dead ? ', gone from the floor' : ''})`;
  const back = at();
  // What she picked up since the drop that lies over the cell it left, as it came back: the game put it in the first free cell.
  const over = bag().find((i) => {
    if (i.id === id || before.has(i.id) || !i.at) return false;
    const [w, h] = size(i);
    return from.x >= i.at.x && from.x < i.at.x + w && from.y >= i.at.y && from.y < i.at.y + h;
  });
  const took = over?.at ? { id: over.id, name: over.name ?? over.base ?? '?', at: { ...over.at } } : null;
  await page.sleep(2000);
  return { id, from, to: { ...bagged()!.at! }, dropped, back, confirmedPast, took };
}

/** A made-up item in the hero's stash: a copy of one the save holds (her gear, Charsi's wares), under a new id (a modded game's). */
function forge(save: any, cls: string): { id: string; name?: string; base: string } | null {
  const find = (v: any): any => {
    if (Array.isArray(v)) {
      for (const x of v) {
        const f = find(x);
        if (f) return f;
      }
      return null;
    }
    if (v && typeof v === 'object') {
      if (typeof v.id === 'string' && typeof v.base === 'string' && Array.isArray(v.mods) && v.type !== 'potion') return v;
      for (const x of Object.values(v)) {
        const f = find(x);
        if (f) return f;
      }
    }
    return null;
  };
  // None held yet (a fresh hero): a plain one, made up whole.
  const held = find(save.equippedByClass?.[cls]) ?? find(save.inventoryByClass?.[cls]) ?? find(save.stockByClass?.[cls]) ?? { base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 1, mods: [] };
  if (!save.stashTabs) return null;
  const copy = { ...JSON.parse(JSON.stringify(held)), id: `forged${Date.now().toString(36)}` };
  (save.stashTabs[cls] ??= []).push(copy);
  return copy;
}

// ——— The command line ———

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const base = opt('base', 'https://api-staging.d2survivors.example');
  const tokenFile = opt('token-file', '');
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const l = await loader(root);
  const BUILD_ID: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
  let token = tokenFile && existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '';
  if (!token) {
    const key = process.env.SMOKE_KEY;
    if (!key) throw new Error('No session: give --token-file with one, or SMOKE_KEY to make one.');
    token = await smokeSession(base, key, BUILD_ID);
    if (tokenFile) writeFileSync(tokenFile, token, { mode: 0o600 });
  }
  const played = await playOnline(l, { base, token }, {
    cls: opt('class', 'sorceress'),
    mode: opt('mode', 'softcore') as 'softcore' | 'hardcore',
    seconds: Number(opt('seconds', '90')),
    afk: args.includes('--afk'),
    paced: !args.includes('--fast'),
    ...(opt('tamper', '') && { tamper: opt('tamper', '') as Cheat }),
  });
  if (args.includes('--json')) process.stdout.write(`${JSON.stringify(played)}\n`);
  else console.log(`run ${played.run}: ${played.ended ? `${played.ended.reason}${played.ended.ranked ? ', ranked' : ''}${played.ended.replay ? `, replay ${played.ended.replay}` : ''}` : 'not ended'} after ${played.seconds.toFixed(0)} s${played.cheated ? `; cheated: ${played.cheated}` : ''}`);
  process.exit(0);
}
