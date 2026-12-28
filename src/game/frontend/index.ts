// D2's front end over the game, on the user's own extracted art (public/d2/frontend.json): the title, the main
// menu, the campfire hero select, options, the download page and the loading screen. Without frontend.json (or D2's
// fonts) load() says what's missing and the game keeps its DOM class select.
import { addAudio, loadSounds, playMusic } from '../audio.ts';
import type { Kit } from '../classes/index.ts';
import type { ClassName } from '../classes/kit.ts';
import type { Difficulty } from '../difficulty.ts';
import type { UiArt } from '../ui.ts';
import { heroSelectFiles, heroSelectScreen, type CampfireReturn, type SavedRunView, type TerrorView } from './heroSelect.ts';
import type { FrontendManifest } from './manifest.ts';
import type { GameOverView } from '../hud.ts';
import { withFreshStart, withNote, withStartOver, type Note } from './betaNote.ts';
import { desktopQuit, QUIT_NOTE } from './exit.ts';
import { KOFI_ASK, kofiAskDue, openKofi } from './kofiAsk.ts';
import { IN_APP } from '../ownFiles/moved.ts';
import { endingScreen, gameMenuScreen, loadingScreen, menuScreen, offlineScreen, optionsScreen, titleScreen, type Context, type MenuLine } from './screens.ts';
import { lootFilterScreen } from './lootFilterScreen.ts';
import { Surface, WIDTH, type Screen } from './surface.ts';
import { d2Url } from '../d2url.ts';
import { loadManifest, menusMissing } from '../menuFiles.ts';
import { describe } from '../diagnostics.ts';
import { newsScreen } from './newsScreen.ts';
import { loadNews, openNews } from './whatsNew.ts';
import { leaveOnPurpose } from '../leaveGuard.ts';
import { onlineScreen, type LiveCopyHooks, type OnlineMenu } from './onlineScreen.ts';
import type { OnlineAccount } from '../online/api.ts';
import type { SaveMode } from '../saveMode.ts';
import { withWarlockRows } from '../classes/warlockInstalled.ts';

export interface FrontendActions {
  /** Starts a run with the picked class on the picked difficulty; the game loads it under loading(). */
  play(kit: Kit, difficulty: Difficulty): void;
  /** The difficulties a class may pick: Normal, then those it has opened by killing Baal. */
  difficulties(cls: ClassName): Difficulty[];
  /**
   * The level of the hero who beat the difficulty below, which the class starts `difficulty` as (HOR-465); null with
   * none (a fresh start).
   */
  snapshotLevel(cls: ClassName, difficulty: Difficulty): number | null;
  /** A hero's saved run (HOR-314), which the campfire offers to CONTINUE; null with none. */
  saved(cls: ClassName): SavedRunView | null;
  /** The class's Terror tiers (HOR-558) as the campfire shows them; null while they aren't open. */
  terror(cls: ClassName): TerrorView | null;
  /** The class's D2 title under its name (HOR-687), or null. */
  title(cls: ClassName): string | null;
  /** Whether Akara's menu offers the class's hero Start over (HOR-2601): kept past her first Baal, above level 1. */
  startsOver(cls: ClassName): boolean;
  /** The campfire's TERROR, offer `offer` taken: the tier run starts; the game loads it under loading(). */
  startTerror(kit: Kit, offer: number): void;
  /** CONTINUE: the hero's saved run starts over at the act it was in; the game loads it under loading(). */
  resume(kit: Kit): void;
  /**
   * Opens a hero's trade window from the campfire: its paper doll, the shared bag, Charsi's gear for the class and her
   * upgrades, the account's (HOR-129; the main menu's CHARSI'S WARES had them until HOR-497). `back` brings the
   * campfire up again with that hero lit.
   */
  gear(cls: ClassName, back: () => void): void;
  /** Opens SAVES (export and import, HOR-718) over the main menu. */
  saves(): void;
  /** Whether the player is due a reminder to export the save (keepSave.ts, HOR-1255, HOR-2929). */
  exportDue(): boolean;
  /** The LOOT FILTER (HOR-1641, lootFilter.ts): the save's filter, and a new one kept on it. */
  lootFilter: NonNullable<Context['lootFilter']>;
  /**
   * The fresh start's offer (HOR-1053, betaNote.ts): whether it's due as the main menu shows (a save from before it with
   * progress, on a page no tool drives); that it's turned down (NO, CANCEL), which the save keeps; and the start over
   * itself (START OVER), which wipes the save and reloads the page: SAVES' START OVER's too (HOR-1220, HOR-7547).
   */
  freshStart: { due(): boolean; no(): void; yes(): void };
  /**
   * What the main menu has to tell of the save as it shows (HOR-591, saveTrouble.ts): one that couldn't be read and
   * was kept aside, or a saved run that failed to start; taken once told. Null with nothing.
   */
  saveNote(): Note | null;
  /** Opens REPORT (HOR-510) over the screen showing, the game canvas captured first. */
  report(): void;
  /**
   * PLAY ONLINE (HOR-7088), where this build has a server: its screens' calls, the account when this page already plays
   * online, and PLAY OFFLINE's way back from it. Absent: the menu has PLAY alone, as before.
   */
  /** `returning`: this page came back from Google or Discord (HOR-7092), so the menu opens PLAY ONLINE on its own. */
  online?: {
    menu(): OnlineMenu;
    account: OnlineAccount | null;
    mode: SaveMode | null;
    offline(): void;
    returning?(): boolean;
    /**
     * COPY MY LIVE SAVE (HOR-8709), the beta's alone: its screens' calls on live's server (live's session held in memory
     * from the beta's sign-in, so no second one while it's held), the hand-over to the beta's, and whether the copy
     * reloads this page (an online page of that mode: `copied` true). `liveReturning`: this page came back from its
     * Google or Discord sign-in, so it opens on its own.
     */
    liveCopy?(): { menu: OnlineMenu; give: LiveCopyHooks['give']; copied(mode: SaveMode): boolean };
    liveReturning?(): boolean;
  };
  /**
   * PLAY's way between runs (HOR-1129): true when the game takes the hero into the Rogue Encampment (camp.ts), and the
   * front end hides for it; false, or absent, opens the campfire.
   */
  camp?(): boolean;
}

export class Frontend {
  private surface: Surface;
  private manifest: FrontendManifest;
  private context: Context;
  private actions: FrontendActions;

  /**
   * Loads public/d2/frontend.json; without it or D2's fonts (ui.json), why not (menuFiles.ts, HOR-2524), and the plain
   * class select stands in.
   */
  static async load(ui: UiArt | null, actions: FrontendActions): Promise<Frontend | { missing: string }> {
    const missing = menusMissing(ui);
    if (missing || !ui) return { missing: missing ?? 'no ui.json' };
    // D2R's Warlock at the campfire where he's installed (HOR-4429): his hero row laid over the classic file.
    const manifest = withWarlockRows('frontend', await loadManifest<FrontendManifest>(d2Url('frontend.json'), 'frontend.json'));
    if (!manifest) return { missing: 'no frontend.json' };
    // A front end that throws as it starts (a frontend.json of another shape) is the plain select's too, said why.
    try {
      return new Frontend(ui, manifest, actions);
    } catch (error) {
      return { missing: `the front end failed to start: ${describe(error)}` };
    }
  }

  private constructor(ui: UiArt, manifest: FrontendManifest, actions: FrontendActions) {
    this.surface = new Surface(ui);
    this.manifest = manifest;
    this.actions = actions;
    // Registered only: the title music streams once it plays, the heroes' lines load as the campfire opens.
    addAudio(manifest.audio);
    // D2's popup panel, for the HTML that stands on its dark face: the stash's Uniques tab (HOR-846, style.css).
    if (manifest.popup) document.documentElement.style.setProperty('--d2-popup', `url("${new URL(d2Url(manifest.popup), location.href).href}")`);
    const quit = desktopQuit();
    this.context = {
      surface: this.surface,
      manifest,
      exportDue: () => actions.exportDue(),
      lootFilter: actions.lootFilter,
      ...(actions.online && { online: { here: !!actions.online.account } }),
      nav: {
        title: () => void this.title(),
        menu: () => this.menu(),
        // PLAY ONLINE's screens (HOR-7088), over the menu; on an online page they open on the account, PLAY OFFLINE
        // going back to offline play.
        online: () => {
          const online = actions.online;
          if (!online) return;
          const menu = online.menu();
          // The mode this online page plays goes straight into its camp; the other reloads into its own.
          const enter = (mode: SaveMode) => (online.account && online.mode === mode ? this.context.nav.heroSelect() : menu.enter(mode));
          // The beta's COPY MY LIVE SAVE (HOR-8709) from the account's panel.
          const liveCopy = online.liveCopy && (() => this.liveCopy());
          this.surface.show(onlineScreen(this.context, { ...menu, enter, ...(liveCopy && { liveCopy }) }, () => this.menu(), online.account));
        },
        // The main menu's PLAY ONLINE (HOR-8775): in the desktop app, now and then D2's popup first, the developer's ask
        // for Ko-fi; DISMISS (Enter's and Esc's) and KO-FI both go on to PLAY ONLINE's screens.
        playOnline: () => {
          if (!actions.online || !kofiAskDue(IN_APP)) return this.context.nav.online();
          const go = () => this.context.nav.online();
          const kofi = () => {
            openKofi();
            go();
          };
          this.surface.show(withNote(this.context, menuScreen(this.context), KOFI_ASK, kofi, { label: 'DISMISS', press: go }, undefined, 'KO-FI'));
        },
        // PLAY OFFLINE's screen (HOR-7547): START, SAVES and BACK on the way to the camp; an online page goes back to
        // offline play first.
        offline: () => (actions.online?.account ? actions.online.offline() : this.surface.show(offlineScreen(this.context))),
        heroSelect: () => {
          if (!actions.camp?.()) void this.heroSelect(actions);
        },
        gear: (cls, standing) => {
          this.hide();
          actions.gear(cls, () => void this.heroSelect(actions, { lit: cls, standing }));
        },
        options: (page) => this.surface.show(optionsScreen(this.context, undefined, undefined, page)),
        // START OVER (HOR-1220; SAVES' since HOR-7547): the offer's own START OVER, the one wipe (meta.ts startOver, then a
        // reload).
        startOver: () => actions.freshStart.yes(),
        news: () => {
          const news = this.context.news;
          if (!news) return;
          // Seen once it's opened: the stone goes out, and next visit's lit only for builds after this one.
          openNews(news);
          void this.surface.ready([manifest.credits]).then(() => this.surface.show(newsScreen(this.context, news)));
        },
        // The website's setup screen (setup.html, HOR-491), where the player's own files are brought in again.
        ownFiles: () => leaveOnPurpose(() => location.assign(new URL('setup.html', document.baseURI))),
        saves: actions.saves,
        report: actions.report,
        // The desktop app's EXIT (HOR-7714), asked first (HOR-2313); the website has none (HOR-7616).
        ...(quit && {
          exit: () => {
            const menu = menuScreen(this.context);
            const leave = () => void quit().catch(() => this.surface.show(menuScreen(this.context)));
            this.surface.show(withNote(this.context, menu, QUIT_NOTE, leave, { label: 'CANCEL', press: () => this.surface.show(menuScreen(this.context)) }, undefined, 'EXIT'));
          },
        }),
      },
    };
    // NEWS (HOR-378): changelog.json fetched behind the title; the main menu's stone shows once it's here.
    void loadNews().then((news) => {
      if (news) this.context.news = news;
    });
  }

  /**
   * COPY MY LIVE SAVE's screens (HOR-8709): PLAY ONLINE's on live's server. Their way out, and the copy done, go back to
   * PLAY ONLINE's on the beta's (or the page reloads into the camp whose save was replaced). Live's session stays held,
   * for the next copy, till the beta signs out.
   */
  private liveCopy() {
    const live = this.actions.online?.liveCopy?.();
    if (!live) return;
    const out = () => this.context.nav.online();
    const copied = (mode: SaveMode) => {
      if (!live.copied(mode)) this.context.nav.online();
    };
    this.surface.show(onlineScreen(this.context, live.menu, out, null, { give: live.give, copied }));
  }

  get open() {
    return this.surface.open;
  }

  /** LoD's title screen with its music; any key or click goes on to the main menu. */
  async title() {
    await this.surface.ready(this.titleFiles());
    playMusic('title');
    this.surface.show(titleScreen(this.context));
    // tools/perf/report.ts times the page by its d2s: marks: the title, menu and campfire up, a run's and act's first frame.
    performance.mark('d2s:title');
    // The menu's art next, while the title waits for a key; nothing else until the menu is up.
    void this.surface.ready(this.menuFiles());
  }

  /**
   * The main menu, where Charsi's screen and a finished run come back to. The first time it shows to a player whose save
   * is from before HOR-1053 and holds progress, the fresh start's offer is over it until NO or START OVER: after the
   * title, or after the run a ?class= link went into.
   */
  /**
   * SAVES' START OVER (HOR-7547): D2's two questions over PLAY OFFLINE's screen, where SAVES opened (betaNote.ts
   * withStartOver, each mode's own words); NO or CANCEL leaves that screen, START OVER wipes the save and reloads.
   */
  askStartOver() {
    const under = offlineScreen(this.context);
    this.surface.show(withStartOver(this.context, under, { no: () => {}, yes: () => this.context.nav.startOver() }, (screen) => this.surface.show(screen)));
  }

  menu() {
    playMusic('title');
    const menu = menuScreen(this.context);
    const { freshStart } = this.actions;
    // What the save has to tell first (HOR-591), each note over the next; the offer waits for the next time.
    const note = this.actions.saveNote();
    if (note) this.surface.show(this.notes(menu, note));
    else this.surface.show(freshStart.due() ? withFreshStart(this.context, menu, freshStart, (screen) => this.surface.show(screen)) : menu);
    performance.mark('d2s:menu');
    // Back from Google or Discord (HOR-7092): PLAY ONLINE over the menu, where the sign-in ends.
    if (this.actions.online?.liveReturning?.()) this.liveCopy();
    else if (this.actions.online?.returning?.()) this.context.nav.online();
    // Once the menu is drawn and the page is idle, the campfire's scene, so PLAY opens without a wait.
    void this.surface.ready(this.menuFiles()).then(() => whenIdle(() => void this.surface.ready(this.campfireFiles())));
  }

  /**
   * D2's loading screen while `work` (the class's art) loads; resolves once the door has opened. The caller hides
   * the front end and starts the run.
   */
  loading(work: Promise<unknown>) {
    return new Promise<void>((resolve) => {
      void this.surface.ready([this.manifest.loading.file]).then(() => this.surface.show(loadingScreen(this.context, work, resolve)));
    });
  }

  hide() {
    this.surface.hide();
  }

  /** The campfire itself, past PLAY's camp: the camp's waypoint opens it (HOR-1129, until HOR-1131's panel), `cls` in the light. */
  campfire(cls: ClassName) {
    void this.heroSelect(this.actions, { lit: cls, standing: true });
  }

  /** The campfire with `cls` standing in the light and its TERROR panel up (HOR-558): after a tier, its new offers. */
  terror(cls: ClassName) {
    void this.heroSelect(this.actions, { lit: cls, standing: true, terror: true });
  }

  /**
   * D2's Esc menu over the paused run (HOR-97); its Options come back to it. `saved`: what Save and Exit keeps (HOR-529);
   * `lines`, more under it (online's, HOR-7092: the pause a ranked run has left, who's online).
   */
  gameMenu(actions: { exit: () => void; resume: () => void }, saved: string | null = null, lines: MenuLine[] = []) {
    const open = () => {
      const options = () => this.surface.show(optionsScreen(this.context, { back: open }), true);
      const lootFilter = () => this.surface.show(lootFilterScreen(this.context, open, true), true);
      this.surface.show(gameMenuScreen(this.context, { ...actions, options, lootFilter }, saved, lines), true);
    };
    open();
  }

  /**
   * D2's popup over the camp or the run (online play's, HOR-7092): what happened, with OK, or a choice of two wide
   * stones, `cancel` first and Enter's and Esc's. Either way closes it first.
   */
  popup(note: Note, ok: () => void, cancel?: { label: string; press: () => void }, okLabel?: string) {
    const under: Screen = { draw: () => {} };
    const close = (then: () => void) => () => {
      this.hide();
      then();
    };
    void this.surface.ready([...(this.manifest.popup ? [this.manifest.popup] : []), ...this.manifest.buttons.wide, ...this.manifest.buttons.medium]).then(() =>
      this.surface.show(withNote(this.context, under, note, close(ok), cancel && { label: cancel.label, press: close(cancel.press) }, undefined, okLabel), true),
    );
  }

  /** D2's loading screen while an online run's ticket is asked for, its gold line saying so (HOR-7092). */
  starting(line: string) {
    void this.surface.ready([this.manifest.loading.file]).then(() => this.surface.show(withLine(this.context, loadingScreen(this.context, new Promise(() => {}), () => {}, 1e9), line)));
  }

  /**
   * SAVE AND EXIT GAME's popup over the Esc menu (HOR-591): `note` (the save can't be written, Act I isn't saved, or
   * what it keeps: HOR-2313 asks every time) before anything is left. `leave` (EXIT ANYWAY, or SAVE AND EXIT) goes on out
   * (`exit`); RETURN TO GAME, on its wide stone, goes back into the run, as Enter and Esc do.
   */
  exitNote(note: Note, actions: { exit: () => void; resume: () => void }, leave = 'EXIT ANYWAY') {
    // The Esc menu under it, drawn only: the popup takes the pointer and the keys until one of its two is pressed.
    const menu = gameMenuScreen(this.context, { ...actions, options: () => {} });
    // Two stones of one kind, each named for what it does (the user: an OK beside RETURN TO GAME read as confusing).
    this.surface.show(withNote(this.context, menu, note, actions.exit, { label: 'RETURN TO GAME', press: actions.resume }, undefined, leave), true);
  }

  /** `under` with `note` over it, then each further note the save has, one at a time. */
  private notes(under: Screen, note: Note): Screen {
    return withNote(this.context, under, note, () => {
      const next = this.actions.saveNote();
      if (next) this.surface.show(this.notes(under, next));
    });
  }

  /** The death or victory screen over the run (HOR-88); each action closes it first. */
  ending(view: GameOverView, actions: { restart: () => void; town: () => void; menu: () => void }) {
    const go = (action: () => void) => () => {
      this.hide();
      action();
    };
    // The main menu replaces this screen itself. Baal's ways on (HOR-375) each close it first too.
    const ways = view.ways?.map((way) => ({ ...way, run: go(way.run) }));
    const screen = endingScreen(this.context, { ...view, ...(ways && { ways }) }, { restart: go(actions.restart), town: go(actions.town), menu: actions.menu });
    // The first kept hero's notice (HOR-532) over Baal's screen, until its OK.
    this.surface.show(view.note ? withNote(this.context, screen, view.note, () => {}) : screen, true, true);
  }

  /** The campfire; `back` is the hero to light again, coming back from its trade window. */
  private async heroSelect(actions: FrontendActions, back?: CampfireReturn) {
    // Each hero's select and deselect sounds, only once the campfire is opened.
    loadSounds((key) => key.startsWith('select.') || key.startsWith('deselect.'));
    // Charsi's music played over the trade window.
    if (back) playMusic('title');
    await this.surface.ready(this.campfireFiles());
    const campfire = {
      start: (kit: Kit, difficulty: Difficulty) => actions.play(kit, difficulty),
      difficulties: actions.difficulties,
      snapshotLevel: actions.snapshotLevel,
      saved: actions.saved,
      resume: actions.resume,
      terror: actions.terror,
      title: actions.title,
      startsOver: actions.startsOver,
      startTerror: (kit: Kit, offer: number) => actions.startTerror(kit, offer),
    };
    this.surface.show(heroSelectScreen(this.context, campfire, back));
    performance.mark('d2s:campfire');
  }

  private titleFiles() {
    return [this.manifest.title, ...this.manifest.logo.layers.map((layer) => layer.file)];
  }

  /** The campfire scene with its heroes' idle and lit loops, and the difficulty popup's panel. */
  private campfireFiles() {
    return [...heroSelectFiles(this.context), ...(this.manifest.popup ? [this.manifest.popup] : [])];
  }

  /** The menu's backdrop and buttons, the options screen's few small widgets, and the popup's panel the note is on. */
  private menuFiles() {
    const { menu, buttons, options, popup } = this.manifest;
    return [menu, ...buttons.wide, ...buttons.medium, options.bar, options.skull, options.pentagram.file, ...(popup ? [popup] : [])];
  }
}

/** `under` with a gold line under the middle of the screen: the ticket's wait under the loading screen's door. */
function withLine(c: Context, under: Screen, line: string): Screen {
  const { surface } = c;
  return {
    draw(g, t) {
      under.draw(g, t);
      const v = surface.view;
      const text = surface.text(line, { font: 'font16', color: surface.color('gold'), maxWidth: v.portrait ? v.width - 24 : 600 });
      const y = v.portrait ? v.bottom - 80 : 446;
      g.drawImage(text, Math.round((v.portrait ? v.x + v.width / 2 : WIDTH / 2) - text.width / 2), y);
    },
  };
}

/** Runs `work` once the browser is idle (soon after, where requestIdleCallback is missing, as in Safari). */
function whenIdle(work: () => void) {
  if ('requestIdleCallback' in window) requestIdleCallback(work, { timeout: 2000 });
  else setTimeout(work, 500);
}
