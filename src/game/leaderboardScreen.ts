// The camp's leaderboard, opened at its book (HOR-2716): the window's state, what it has loaded from the API, and what
// its clicks do. The boards and tiers load as a tab needs them (the online boards' reads, host.online), each kept for the panel's
// stay; a run's row opens its hero on the character screen (leaderboardInspect.ts), whose close comes back here as it
// was. Each stay opens on the hero's own class (HOR-3520), the one picked holding across the tabs, each class's board
// loaded as it's shown. Terror opens on the class's highest tier with a run, and a class picked jumps to its own
// (HOR-8311): a Necromancer's deepest clears, never the Barbarian's empty tier 200 past them. The You tab names the account, and lists its clears not proven yet, PENDING (HOR-7811: the
// boards show proven clears alone), from its own player's runs (GET /players/<own id>). It opens on the camp's mode
// (HOR-3541): in Hardcore's camp Hardcore's boards, and its ladder, the living alone a click away in the window's head.
// The Find tab (HOR-4132) searches the camp's mode's players by name and opens one's runs, each kept for the stay.
// It's an online page's alone (HOR-7091, HOR-7493): it reads the online boards (host.online), the same paths and answers
// as the old leaderboard's, its rows gold by the account's public id. Offline play has no leaderboard and no book.
import { classTopTier, type BoardResponse, type FindResponse, type LadderResponse, type PlayerResponse, type StoredRun, type TiersResponse } from '../leaderboard/api.ts';
import { findKey, nameProblem } from '../leaderboard/name.ts';
import type { LbClass } from '../leaderboard/rules.ts';
import type { D2Hud } from './d2hud.ts';
import { drawLeaderboard, type LadderArt } from './leaderboardPanel.ts';
import { boardOf, boardPath, findPath, ladderOf, ladderPath, playerPath, stripOf, tiersPath, type LbData, type LbRow, type LbSettings, type LbState, type LbTab } from './leaderboardView.ts';
import type { Save } from './meta.ts';
import { isPortrait } from './portrait.ts';


/** What the screen needs of the game. */
export interface LeaderboardHost {
  save: () => Save;
  writeSave: () => void;
  /** Opens the window (Hud.showLeaderboard). */
  show: (draw: (hud: D2Hud, panel: HTMLElement, close: () => void) => void, back: () => boolean, closed: () => void) => { redraw: () => void; open: () => boolean; close: () => void } | null;
  /** The run's hero on the character screen; `back` reopens the board. */
  inspect: (run: StoredRun, back: () => void) => void;
  /** The window shut: the camp again. */
  closed: () => void;
  /** The hero's class: the boards open on hers (HOR-3520), the row of classes giving All and the others. */
  heroClass?: () => LbClass | null;
  /** The online boards (HOR-7091) and the account's name: an online page's, the book's alone (HOR-7493). */
  online: OnlineBook;
}

/** The online boards as the book reads them (Game.ts onlineBook). */
export interface OnlineBook {
  /** A GET of the online boards (`path` the old leaderboard's), or null for no answer. */
  get<T>(path: string): Promise<T | null>;
  /** The account's public id, its rows gold. */
  me(): Promise<string | null>;
  /** The account's name, and a new one asked for (D2's rule, the server's to check). */
  name(): string | null;
  rename(name: string): Promise<void>;
}

const NAME_WRONG = { length: '2 to 15 characters', letters: 'Letters, numbers, and - or _ inside only', blocked: "That name can't be used" } as const;

export class LeaderboardScreen {
  private state: LbState = { tab: 'terror', page: 0, tier: null, strip: null, cls: null, naming: false };
  private data: LbData = { boards: new Map(), tiers: null, offline: false, me: null, ladder: new Map(), finds: new Map(), players: new Map() };
  private handle: { redraw: () => void; open: () => boolean; close: () => void } | null = null;
  /** The window shut for a run's hero: the camp isn't given back. */
  private inspecting = false;
  private host: LeaderboardHost;
  private art: LadderArt | null;

  constructor(host: LeaderboardHost, art: LadderArt | null) {
    this.host = host;
    this.art = art;
  }

  /** Opens it as it was last left (a fresh stay, `fresh`, loads its boards again on the hero's class); false without the art. */
  open(fresh = true): boolean {
    const art = this.art;
    if (!art) return false;
    // The camp's mode: Hardcore's boards and its ladder in its camp (HOR-3541). A book last left in the other mode's
    // (never, as the switch reloads the game, but cheap to hold) opens on its first board.
    const hc = this.host.save().mode === 'hc';
    const switched = !!this.state.hc !== hc;
    if (switched) this.state = { tab: 'terror', page: 0, tier: null, strip: null, cls: null, naming: false, hc, living: false };
    if (fresh || switched) {
      this.data.boards.clear();
      this.data.tiers = null;
      // A fresh stay's tier is the hero's class's highest (HOR-8311), found as the tiers load.
      this.state = { ...this.state, cls: this.host.heroClass?.() ?? null, page: 0, tier: null, strip: null };
      this.data.ladder?.clear();
      this.data.finds?.clear();
      this.data.players?.clear();
      this.pending = null;
    }
    this.data.offline = false;
    this.state.naming = false;
    this.state.finding = false;
    this.handle = this.host.show(
      (hud, panel) => drawLeaderboard(hud, panel, art, isPortrait(), this.state, this.data, this.settings(), this.actions(), (name) => this.whyNot(name)),
      () => this.back(),
      () => {
        this.handle = null;
        if (!this.inspecting) this.host.closed();
      },
    );
    if (!this.handle) return false;
    void this.findMe();
    void this.load();
    return true;
  }

  /** A name being typed back to its row; false when there's nowhere to go back. */
  private back() {
    if (this.state.naming || this.state.finding) {
      this.state.naming = false;
      this.state.finding = false;
      this.redraw();
      return true;
    }
    // A found player's runs back to the players found (HOR-4132).
    if (this.state.tab === 'find' && this.state.found) {
      this.state = { ...this.state, found: null, page: 0 };
      this.redraw();
      return true;
    }
    return false;
  }

  private redraw() {
    if (this.handle?.open()) this.handle.redraw();
  }

  /** The account's own runs on the camp's mode's boards (HOR-7811), for the You tab's PENDING; null till loaded. */
  private pending: PlayerResponse['runs'] | null = null;

  private settings(): LbSettings {
    return { name: this.host.online.name(), ...(this.pending && { pending: this.pending }) };
  }

  private whyNot(name: string) {
    const problem = nameProblem(name);
    return problem ? NAME_WRONG[problem] : null;
  }

  /** Her account's public id (the board's rows that are hers go gold). */
  private async findMe() {
    this.data.me = await this.host.online.me();
    this.redraw();
    if (this.state.tab === 'you') void this.loadPending();
  }

  /** A GET of the online boards (HOR-7091). */
  private get<T>(path: string): Promise<T | null> {
    return this.host.online.get<T>(path);
  }

  /**
   * What the open tab needs: the tiers for Terror (its tier, the class's highest with runs, HOR-8311), then its board;
   * Hardcore's ladder by its filter (HOR-3541).
   */
  private async load() {
    if (this.state.tab === 'you') return this.loadPending();
    if (this.state.tab === 'ladder') return this.loadLadder();
    if (this.state.tab === 'find') return this.loadFind();
    if (this.state.tab === 'terror' && !this.data.tiers) {
      const tiers = await this.get<TiersResponse>(tiersPath(this.state.hc));
      if (!tiers) return this.failed();
      this.data.tiers = tiers;
      this.state.tier ??= classTopTier(tiers, this.state.cls) || null;
      this.redraw();
    }
    const key = boardOf(this.state);
    if (!key || this.data.boards.has(key)) return this.redraw();
    const board = await this.get<BoardResponse>(boardPath(key));
    if (!board) return this.failed();
    this.data.offline = false;
    this.data.boards.set(key, board);
    this.redraw();
  }

  /**
   * The You tab's (HOR-7811): the account's own runs, whose `checking` ones it lists as PENDING, kept for the stay. None
   * before the account has a public id (no run sent yet); a failed read leaves the tab its name alone.
   */
  private async loadPending() {
    const me = this.data.me;
    if (!me || this.pending) return this.redraw();
    const own = await this.get<PlayerResponse>(playerPath(me, this.state.hc));
    if (!own) return;
    this.pending = own.runs;
    this.redraw();
  }

  /** The Hardcore ladder, all of it or the living alone (HOR-3541), kept for the stay. */
  private async loadLadder() {
    const which = ladderOf(this.state);
    const ladders = (this.data.ladder ??= new Map());
    if (ladders.has(which)) return this.redraw();
    const ladder = await this.get<LadderResponse>(ladderPath(this.state));
    if (!ladder) return this.failed();
    this.data.offline = false;
    ladders.set(which, ladder);
    this.redraw();
  }

  /** The Find tab's (HOR-4132): the players found by the name searched, or the runs of the one opened, kept for the stay. */
  private async loadFind() {
    const { found, search, hc } = this.state;
    if (found) {
      const players = (this.data.players ??= new Map());
      if (players.has(found)) return this.redraw();
      const player = await this.get<PlayerResponse>(playerPath(found, hc));
      if (!player) return this.failed();
      this.data.offline = false;
      players.set(found, player);
      return this.redraw();
    }
    if (!search) return this.redraw();
    const finds = (this.data.finds ??= new Map());
    if (finds.has(search)) return this.redraw();
    const answer = await this.get<FindResponse>(findPath(search, hc));
    if (!answer) return this.failed();
    this.data.offline = false;
    finds.set(search, answer);
    this.redraw();
  }

  private failed() {
    this.data.offline = true;
    this.redraw();
  }

  private actions() {
    return {
      tab: (tab: LbTab) => {
        this.state = { ...this.state, tab, page: 0, strip: null, naming: false, finding: false };
        this.redraw();
        void this.load();
      },
      page: (by: number) => {
        this.state.page = Math.max(0, this.state.page + by);
        this.redraw();
      },
      tier: (tier: number) => {
        this.state = { ...this.state, tier, page: 0 };
        this.redraw();
        void this.load();
      },
      // A class picked shows its own highest tier (HOR-8311); before the tiers load, load() finds it.
      cls: (cls: LbClass | null) => {
        const tier = this.data.tiers ? classTopTier(this.data.tiers, cls) || null : null;
        this.state = { ...this.state, cls, page: 0, tier, strip: null };
        this.redraw();
        void this.load();
      },
      strip: (by: number) => {
        this.state.strip = Math.max(0, (this.state.strip ?? stripOf(this.state.tier ?? 1)) + by);
        this.redraw();
      },
      row: (row: LbRow) => this.take(row),
      // The ladder's filter (HOR-3541): the living alone, or the living and the dead.
      living: () => {
        this.state = { ...this.state, living: !this.state.living, page: 0 };
        this.redraw();
        void this.load();
      },
      // The Find tab's name (HOR-4132): searched, its players shown.
      searched: (text: string | null) => {
        this.state.finding = false;
        const key = text === null ? null : findKey(text);
        if (key) this.state = { ...this.state, search: key, found: null, page: 0 };
        this.redraw();
        if (key) void this.load();
      },
      named: (name: string | null) => {
        this.state.naming = false;
        // The name is the account's (HOR-7091), never the save's.
        if (name !== null) {
          void this.host.online.rename(name).then(() => this.redraw());
          return this.redraw();
        }
        this.redraw();
      },
    };
  }

  /** A row's click. */
  private take(row: LbRow) {
    const act = row.act;
    if (act.kind === 'run') return void this.inspect(act.id);
    if (act.kind === 'name') {
      this.state.naming = true;
      return this.redraw();
    }
    if (act.kind === 'find') {
      this.state.finding = true;
      return this.redraw();
    }
    if (act.kind === 'player' || act.kind === 'unfind') {
      this.state = { ...this.state, found: act.kind === 'player' ? act.id : null, page: 0 };
      this.redraw();
      return void this.load();
    }
    if (act.kind === 'retry') {
      this.data.offline = false;
      this.redraw();
      return void this.load();
    }
  }

  /** A run's hero, from GET /runs/<id>, on the character screen; its close comes back to the board as it was. */
  private async inspect(id: string) {
    const run = await this.get<StoredRun>(`/runs/${id}`);
    if (!run) return this.failed();
    if (!this.handle?.open()) return;
    this.inspecting = true;
    this.handle.close();
    this.inspecting = false;
    this.host.inspect(run, () => this.open(false));
  }
}
