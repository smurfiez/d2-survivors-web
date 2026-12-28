// HOR-7092's built online screens, each moment of the design (docs/design/2026-11-08-online-screens.md) put up on a
// dev page through the game's own code: PLAY ONLINE's screen (onlineScreen.ts) driven by a scripted server and its own
// keys, the main menu's notes (betaNote.ts withNote), the camp's popups through Game.onlineSay, the HUD's banners, the
// Esc menu with online's lines and the camp's book on made-up online boards. Nothing in the game imports it: shots.ts
// loads it into a dev page by its URL and calls show(). Where a state needs what a dev page can't be (the desktop app's
// own build, Cloudflare's own box), it says so and draws the nearest: a stand-in for Cloudflare's box.
import { withNote } from '../../src/game/frontend/betaNote.ts';
import { onlineScreen, type OnlineMenu } from '../../src/game/frontend/onlineScreen.ts';
import { menuScreen, offlineScreen, type Context } from '../../src/game/frontend/screens.ts';
import type { Screen } from '../../src/game/frontend/surface.ts';
import { LeaderboardScreen } from '../../src/game/leaderboardScreen.ts';
import * as L from '../../src/game/online/lines.ts';
import { freshSave, loadSave, writeSave } from '../../src/game/meta.ts';
import { dropKept, keepCopy } from '../../src/game/online/keptCopy.ts';

const NAME = 'Dana';
const ADDRESS = 'dana@example.com';
const account = (extra: Record<string, unknown> = {}) => ({ id: 'a1', name: NAME, created: 1, state: 'active', claimed: true, ...extra });
const never = () => new Promise<never>(() => {});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server's answers, scripted per state: each call's answer, or one that never comes. */
function client(answers: Record<string, (...args: unknown[]) => unknown>) {
  const answer = (name: string, fallback: unknown) => async (...args: unknown[]) => (answers[name] ? answers[name](...args) : fallback);
  return {
    me: answer('me', { status: 401, body: { error: 'unauthorized' } }),
    requestCode: answer('requestCode', { status: 202, body: { sent: true } }),
    verify: answer('verify', { status: 200, body: { account: account(), created: false } }),
    setName: answer('setName', { status: 200, body: { account: account() } }),
    claim: answer('claim', { status: 200, body: { granted: [], refused: [] } }),
    place: answer('place', { status: 200, body: { in: true } }),
    signOut: answer('signOut', { status: 200, body: {} }),
    deleteAccount: answer('deleteAccount', { status: 200, body: { deleted: true } }),
    health: answer('health', { status: 200, body: {} }),
    // Online play's notice: a server before it by default (HOR-8637's shut states answer it).
    notice: answer('notice', { status: 404, body: {} }),
    // The account's standing (HOR-9453): a server before it by default; the standing states answer it.
    standing: answer('standing', { status: 404, body: {} }),
    appeal: answer('appeal', { status: 404, body: {} }),
    // The mode's online save (COPY TO OFFLINE, HOR-8632): Softcore's with gold and Charsi's ranks, Hardcore's empty.
    load: answer('load', { status: 200, body: { version: 1, hash: 'h', save: { ...freshSave(false, 1_763_000_000), gold: 182_440, ranks: { strength: 5, vitality: 4 } } } }),
  };
}

/** A key on the screen showing, as a player presses it. */
const key = (code: string) => dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Enter' ? 'Enter' : code }));
/** The page's field typed into and sent with Enter. */
async function type(value: string) {
  await sleep(80);
  const field = document.querySelector<HTMLInputElement>('.online-field');
  if (!field) throw new Error('no field');
  field.value = value;
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await sleep(150);
}
async function keys(...codes: string[]) {
  for (const code of codes) {
    key(code);
    await sleep(60);
  }
}

/** Cloudflare's box as a stand-in (its own widget needs its own page): dark, its size. */
function standInBox() {
  const box = document.createElement('div');
  box.className = 'online-turnstile';
  Object.assign(box.style, { width: '300px', height: '65px', background: '#222', border: '1px solid #555', color: '#ddd', font: '15px sans-serif', display: 'flex', alignItems: 'center', gap: '12px', padding: '0 16px', boxSizing: 'border-box' });
  box.innerHTML = '<span style="width:24px;height:24px;border:1px solid #999;display:inline-block"></span>Verify you are human<span style="margin-left:auto;color:#f38020;font:bold 11px sans-serif">CLOUDFLARE</span>';
  document.body.append(box);
  return box;
}

type Shown = { front: () => Promise<Screen | void> } | { camp: () => void } | { book: 'board' | 'you' | 'siege' };

function states(c: Context, game: any): Record<string, () => Shown> {
  /** PLAY ONLINE over the menu with `answers`, then `steps` played on it. */
  const play = (answers: Record<string, (...args: unknown[]) => unknown>, steps: () => Promise<void> = async () => {}, extra: Partial<OnlineMenu> = {}, signedIn: unknown = null): Shown => ({
    async front() {
      const menu = { client: client(answers) as never, lang: () => 'en' as const, enter: () => {}, claims: () => [], turnstile: async () => 'token', signInWith: async () => null, ...extra } as OnlineMenu;
      const screen = onlineScreen(c, menu, () => {}, signedIn as never);
      c.surface.show(screen);
      await sleep(400);
      await steps();
      await sleep(400);
    },
  });
  const note = (popup: L.Popup): Shown => ({ front: async () => c.surface.show(withNote(c, menuScreen(c), popup, () => {})) });
  const signedOut = { me: async () => ({ status: 401, body: { error: 'unauthorized' } }) };
  /** EMAIL hidden for now: its path opens at once where the build has no Google or Discord sign-in. */
  const emailOnly = { signInWith: undefined };
  const atCode = (answers: Record<string, (...args: unknown[]) => unknown>, then: () => Promise<void> = async () => {}) =>
    play({ ...signedOut, ...answers }, async () => (await type(ADDRESS), await then()), emailOnly);
  const signedInAs = { me: async () => ({ status: 200, body: { account: account(), methods: ['email', 'google'] } }) };
  /** A hidden and junk-loot account's standing (HOR-9453): hidden by the replays a week ago, junk loot since yesterday. */
  const MARKED = { hidden: true, hiddenSince: Date.now() - 7 * 86_400_000, hiddenWhy: 'replay', junk: true, junkSince: Date.now() - 86_400_000, junkWhy: 'moderator', appealed: null, nextAppeal: null };
  const marked = { ...signedInAs, standing: async () => ({ status: 200, body: { standing: MARKED } }) };
  /** YOUR STANDING, the first stone of ACCOUNT's screen where the account has one. */
  const toStanding = async () => (await toProfile(), await sleep(200), await keys('ArrowDown', 'Enter'));
  /** ACCOUNT, the stone under SOFTCORE and HARDCORE, above BACK (HOR-7547). */
  const toProfile = () => keys('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  /** DELETE ACCOUNT, the account screen's stone under SIGN OUT and COPY TO OFFLINE, above BACK. */
  const toDelete = async () => (await toProfile(), await sleep(200), await keys('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'));
  /** COPY TO OFFLINE (HOR-8632), the account screen's stone under SIGN OUT. */
  const toCopy = async () => (await toProfile(), await sleep(200), await keys('ArrowDown', 'ArrowDown', 'Enter'));
  const say = (note: L.Popup, ways: Record<string, unknown> = {}): Shown => ({ camp: () => game.onlineSay(note, ways) });
  const banner = (...lines: string[]): Shown => ({ camp: () => game.hud.bannerLines(lines, 'normal', { key: `shot-${Math.random()}`, ms: 600000 }) });
  const escMenu = (lines: { text: string; color: 'gold' | 'red' | 'grey' }[]): Shown => ({
    camp: () => game.frontend.gameMenu({ exit: () => {}, resume: () => {} }, null, lines),
  });
  const who = { text: L.onlineAs(NAME, 'softcore'), color: 'grey' as const };
  // Online play shut for good (HOR-8637), as GET /v1/notice says it, with an owner's line.
  const shutLine = { en: 'Online play has closed for good. Take your heroes to offline play.', ko: '온라인 플레이가 완전히 닫혔습니다. 영웅을 오프라인 플레이로 옮기세요.' };
  const shutNow = { notice: async () => ({ status: 200, body: { shut: true, update: null, line: shutLine, now: Date.now() } }) };
  const unreached = { me: async () => ({ status: null, body: {} }), notice: async () => ({ status: null, body: {} }) };
  /** The offline Softcore save holding progress, so a copy asks first. */
  const offlineProgress = () => {
    const mine = loadSave('sorceress');
    mine.gold = 1_240;
    writeSave(mine);
  };
  /** A Softcore online save kept on the device yesterday afternoon, none for Hardcore. */
  const keptYesterday = () => {
    dropKept();
    const at = new Date();
    at.setDate(at.getDate() - 1);
    at.setHours(17, 42, 0, 0);
    keepCopy('softcore', 'a1', { ...freshSave(false, 1_763_000_000), gold: 182_440, ranks: { strength: 5, vitality: 4 } }, at.getTime());
  };
  return {
    'menu-offline': () => ({ front: async () => c.surface.show(menuScreen({ ...c, online: { here: false } })) }),
    // PLAY OFFLINE's screen (HOR-7547): START, SAVES, BACK; with the reminder to export the save, and without.
    offline: () => ({ front: async () => c.surface.show(offlineScreen({ ...c, exportDue: () => false })) }),
    'offline-due': () => ({ front: async () => c.surface.show(offlineScreen({ ...c, exportDue: () => true })) }),
    // GAME OPTIONS without START OVER, and SAVES with it under Import (HOR-7547), then its first question.
    'options-game': () => ({ front: async () => c.nav.options('game') }),
    'saves-start-over': () => ({
      front: async () => {
        c.surface.show(offlineScreen({ ...c, exportDue: () => false }));
        c.nav.saves();
        await sleep(300);
        // SAVES' bottom, where START OVER is.
        document.querySelector('#save-transfer .transfer-view:not(.hidden)')?.scrollTo?.(0, 10000);
        document.querySelector('#save-transfer')?.scrollTo?.(0, 10000);
      },
    }),
    'start-over-ask': () => ({
      front: async () => {
        document.querySelector('#save-transfer')?.classList.add('hidden');
        game.frontend.askStartOver();
      },
    }),
    'menu-online': () => ({ front: async () => c.surface.show(menuScreen({ ...c, online: { here: true } })) }),
    connecting: () => play({ me: never }),
    'sign-in': () => play(signedOut),
    'sign-in-email': () => play(signedOut, async () => {}, emailOnly),
    'sign-in-cancelled': () => play(signedOut, async () => {}, { returned: () => Promise.resolve({ status: 401, body: { error: 'cancelled', provider: 'google' } }) } as never),
    turnstile: () =>
      play(signedOut, async () => {
        await type(ADDRESS);
      }, { ...emailOnly, turnstile: (ask) => (ask?.(standInBox()), never()) }),
    'browser-wait': () => play(signedOut, async () => keys('ArrowDown', 'ArrowDown', 'Enter'), { signInWith: () => never(), cancelSignIn: () => {} } as never),
    code: () => atCode({}),
    'code-new': () => atCode({}, async () => keys('ArrowDown', 'ArrowDown', 'Enter')),
    'code-wrong': () => atCode({ verify: async () => ({ status: 401, body: { error: 'wrong_code', triesLeft: 4 } }) }, () => type('128406')),
    'code-locked': () => atCode({ verify: async () => ({ status: 429, body: { error: 'locked' } }) }, () => type('128406')),
    // A 500 the game has no words for (HOR-7811): the server answered, so never "can't be reached".
    'code-error': () => atCode({ verify: async () => ({ status: 500, body: { error: 'internal' } }) }, () => type('128406')),
    name: () => play({ me: async () => ({ status: 200, body: { account: account({ name: null }) } }) }, async () => {
      await sleep(100);
      const field = document.querySelector<HTMLInputElement>('.online-field');
      if (field) field.value = NAME;
    }),
    'name-bad': () => play({ me: async () => ({ status: 200, body: { account: account({ name: null }) } }), setName: async () => ({ status: 400, body: { error: 'bad_name' } }) }, () => type('xX_Dana_Xx')),
    welcome: () =>
      play(
        {
          me: async () => ({ status: 200, body: { account: account({ claimed: false }) } }),
          claim: async () => ({ status: 200, body: { granted: [{ mode: 'softcore', wings: true, glow: ['sorceress', 'paladin'] }], refused: [{ mode: 'hardcore', why: 'edited' }] } }),
        },
        async () => {},
        { claims: () => [{ mode: 'softcore', born: 1, heroes: [], wings: true, glow: [], edited: false }] } as never,
      ),
    account: () => play(signedInAs),
    profile: () => play(signedInAs, toProfile),
    // A hidden and junk-loot account (HOR-9453): the modes' note, YOUR STANDING behind ACCOUNT, APPEAL's text, and sent.
    'standing-note': () => play(marked),
    standing: () => play(marked, toStanding),
    appeal: () =>
      play(marked, async () => {
        await toStanding();
        await sleep(200);
        await keys('ArrowDown', 'Enter');
        await sleep(100);
        const box = document.querySelector<HTMLTextAreaElement>('.online-appeal');
        if (box) box.value = 'I play on an old laptop and never used any program. My Barbarian died in Act II and I lost my run.';
      }),
    'appeal-sent': () =>
      play(
        { ...marked, appeal: async () => ({ status: 200, body: { standing: { ...MARKED, appealed: Date.now(), nextAppeal: Date.now() + 7 * 86_400_000 } } }) },
        async () => {
          await toStanding();
          await sleep(200);
          await keys('ArrowDown', 'Enter');
          await sleep(100);
          const box = document.querySelector<HTMLTextAreaElement>('.online-appeal');
          if (box) box.value = 'I never cheated.';
          (document.querySelector('.online-appeal') as HTMLElement | null)?.blur();
          await keys('ArrowDown', 'Enter');
        },
      ),
    queue: () => play({ ...signedInAs, place: async () => ({ status: 200, body: { in: false, place: 37, retryAfter: 600 } }) }, async () => keys('ArrowDown', 'Enter')),
    delete: () => play(signedInAs, toDelete),
    copy: () => play(signedInAs, toCopy),
    'copy-nothing': () =>
      play({ ...signedInAs, load: async () => ({ status: 200, body: { version: 1, hash: 'h', save: freshSave(true, 1) } }) }, async () => (await toCopy(), await sleep(200), await keys('ArrowDown', 'ArrowDown', 'Enter'))),
    // The offline Softcore save holding progress first, so SOFTCORE asks before it copies (and this state never copies).
    'copy-replace': () =>
      play(signedInAs, async () => {
        const mine = loadSave('sorceress');
        mine.gold = 1_240;
        writeSave(mine);
        await toCopy();
        await sleep(200);
        await keys('ArrowDown', 'Enter');
      }),
    'note-copied': () => note(L.copied('hardcore')),
    'note-copy-failed': () => note(L.COPY_FAILED),
    deleted: () => play(signedInAs, async () => (await toDelete(), await keys('ArrowDown', 'ArrowDown', 'Enter'))),
    unreachable: () => (dropKept(), play(unreached)),
    // HOR-8637: shut, signed out and in, COPY TO OFFLINE offered; and out of reach with a copy kept on the device.
    'closed-signed-out': () => play({ ...signedOut, ...shutNow }),
    'closed-signed-in': () => play({ ...signedInAs, ...shutNow }),
    // SOFTCORE, the shut panel's first stone, the offline save holding progress: the popup asks first (and never copies).
    'closed-copy-replace': () => play({ ...signedInAs, ...shutNow }, async () => (offlineProgress(), await keys('ArrowDown', 'Enter'))),
    // Shut for an update: online back soon, COPY TO OFFLINE beside TRY AGAIN.
    'closed-update': () => play({ ...signedInAs, notice: async () => ({ status: 200, body: { shut: true, update: { at: Date.now(), back: Date.now() + 1_800_000 }, line: null, now: Date.now() } }) }),
    'note-copied-closed': () => note(L.copiedClosed('softcore')),
    'unreachable-kept': () => (keptYesterday(), play(unreached)),
    kept: () => (keptYesterday(), play(unreached, () => keys('ArrowDown', 'Enter'))),
    'kept-hardcore': () => (keptYesterday(), play(unreached, async () => (await keys('ArrowDown', 'Enter'), await sleep(200), await keys('ArrowDown', 'ArrowDown', 'Enter')))),
    'kept-replace': () => (keptYesterday(), play(unreached, async () => (offlineProgress(), await keys('ArrowDown', 'Enter'), await sleep(200), await keys('ArrowDown', 'Enter')))),
    closed: () => play({ me: async () => ({ status: 503, body: { error: 'closed', line: { en: 'Back by 18:00 UTC: a new build is going up.', ko: 'UTC 18:00까지 돌아옵니다. 새 빌드를 올리는 중입니다.' } } }) }),
    'old-web': () => play({ me: async () => ({ status: 426, body: { error: 'build_old' } }) }),
    banned: () => play({ me: async () => ({ status: 403, body: { error: 'banned' } }) }),
    'note-unreachable': () => note(L.NOTE_UNREACHABLE),
    'note-signed-out': () => note(L.NOTE_SIGNED_OUT),
    'note-full': () => note(L.NOTE_FULL),
    'note-banned': () => note(L.NOTE_BANNED),
    'camp-starting': () => ({ front: async () => game.frontend.starting(L.STARTING) }),
    // The camp.
    'camp-unreachable': () => banner(L.CAMP_UNREACHABLE),
    'camp-start-refused': () => say(L.START_REFUSED),
    'camp-locked': () => say(L.LOCKED),
    'camp-locked-elsewhere': () => say(L.LOCKED_ELSEWHERE),
    'camp-locked-rest': () => say({ ...L.LOCKED_ELSEWHERE, lines: [L.LAY_TO_REST_OFFER] }, { cancel: 'OK', okLabel: 'LAY TO REST' }),
    'camp-rest-ask': () => say(L.LAY_TO_REST_ASK, { cancel: 'CANCEL', okLabel: 'LAY TO REST' }),
    'camp-locked-cleared': () => banner(L.TAIL_ALIVE),
    'camp-locked-died': () => say(L.TAIL_DIED),
    'camp-elsewhere': () => say(L.ELSEWHERE, { cancel: 'CANCEL', okLabel: 'START HERE' }),
    'camp-full': () => say(L.CAMP_FULL),
    'camp-closed': () => say(L.campClosed(L.ownerLine({ en: 'Back by 18:00 UTC: a new build is going up.', ko: 'UTC 18:00까지 돌아옵니다. 새 빌드를 올리는 중입니다.' }, document.documentElement.lang === 'ko' ? 'ko' : 'en'))),
    'camp-old': () => say(L.CAMP_OLD, { okLabel: 'RELOAD' }),
    'camp-reload-ended': () => say(L.reloadEnded(false)),
    'camp-reload-ended-hc': () => say(L.reloadEnded(true)),
    'camp-lost-ended': () => say(L.lostEnded(false)),
    'camp-lost-ended-hc': () => say(L.lostEnded(true)),
    'camp-server-ended': () => say(L.SERVER_ENDED),
    'camp-training': () => banner(L.TRAINING_ONLINE),
    'camp-menu': () => escMenu([who]),
    // The offline camp's Esc menu: no SAVES (HOR-7547), no lines.
    'camp-menu-offline': () => escMenu([]),
    'book-board': () => ({ book: 'board' }),
    'book-you': () => ({ book: 'you' }),
    // The Siege's tab (HOR-8155): a class's best runs, The Infernal Siege's in red.
    'book-siege': () => ({ book: 'siege' }),
    // A run.
    'run-lost': () => banner(L.connectionLost(42)),
    'run-lost-hc': () => banner(L.connectionLost(42), L.NEVER_KILLS),
    'run-back': () => banner(L.CONNECTION_BACK),
    'run-pause': () => escMenu([L.pauseLine(3 * 60_000) as never, who]),
    'run-pause-over': () => escMenu([L.pauseLine(0) as never, who]),
    'run-pause-warn': () => banner(L.pauseWarn(2)),
  };
}

/**
 * The online boards the book reads, made up: a tier's top rows, the player's own gold, and runs being checked (which
 * the book shows only as the player's own PENDING on the You tab since HOR-7811, read from the player's own runs).
 */
function fakeBook() {
  const me = 'me00000000000000';
  const classes = ['sorceress', 'barbarian', 'amazon', 'paladin', 'druid', 'necromancer', 'assassin'];
  const names = ['Kaelith', 'Grumbar', NAME, 'Ostrava', 'Vexa', 'Brannoc'];
  const row = (i: number, extra: object = {}) => ({
    rank: i + 1,
    id: `r${i}`,
    player: names[i % names.length] === NAME ? me : `p${i}`,
    name: names[i % names.length],
    class: classes[i % classes.length],
    level: 92 - (i % 6),
    time: 412 + i * 23,
    endedAt: new Date(Date.UTC(2026, 10, 7, 12, i)).toISOString(),
    flags: [],
    continued: false,
    glow: i % 5 === 0,
    ...extra,
  });
  const board = { board: 'tier-12', total: 6, rows: names.map((_, i) => row(i)), checking: [row(1, { id: 'c1', player: me, name: NAME, class: 'sorceress', time: 398, rank: 0, checking: true }), row(4, { id: 'c2', time: 431, rank: 0, checking: true })] };
  const tiers = { highest: 12, tiers: Array.from({ length: 12 }, (_, i) => ({ tier: i + 1, runs: 40 - i * 2, players: 30 - i * 2, best: { time: 380, name: 'Kaelith', class: 'sorceress' } })) };
  const own = {
    player: me,
    runs: [
      { ...row(1, { id: 'c1', player: me, name: NAME, class: 'sorceress', time: 398, rank: 0, checking: true }), board: 'tier-12' },
      { ...row(2, { id: 'c3', player: me, name: NAME, class: 'amazon', time: 515, rank: 0, checking: true }), board: 'tier-11' },
      { ...row(2), board: 'tier-12' },
    ],
  };
  const siegeNames = ['Kaelith', 'Grumbar', NAME, 'Ostrava', 'Vexa', 'Brannoc', 'Mirelle', 'Thorvald'];
  const siege = {
    board: 'siege',
    total: siegeNames.length,
    page: 1,
    pages: 1,
    rows: siegeNames.map((name, i) => ({
      rank: i + 1,
      id: `s${i}`,
      player: name === NAME ? me : `p${i}`,
      name,
      class: classes[i % classes.length],
      tier: [412, 298, 260, 187, 150, 96, 61, 23][i],
      kills: 41_200 - i * 3900,
      time: 2140 - i * 160,
      level: 94 - i,
      endedAt: new Date(Date.UTC(2026, 10, 18, 9, i * 7)).toISOString(),
      ...(i < 2 && { infernal: true }),
    })),
  };
  return {
    get: async (path: string) => (path.includes('/tiers') ? tiers : path.includes('/siege') ? siege : path.includes('/boards/') ? board : path.includes(`/players/${me}`) ? own : null),
    me: () => me,
    name: () => NAME,
    rename: async () => {},
  };
}

/** Shows state `id` over what's on the page now (the menu, the camp or a run); throws for an id it doesn't know. */
export async function show(id: string) {
  const game = (window as any).game;
  const c: Context = game.frontend.context;
  const make = states(c, game)[id];
  if (!make) throw new Error(`no state ${id}`);
  document.querySelectorAll('.online-field, .online-turnstile').forEach((el) => el.remove());
  game.hud?.clearNotices?.();
  const shown = make();
  await c.surface.ready([c.manifest.menu, ...(c.manifest.popup ? [c.manifest.popup] : []), ...c.manifest.buttons.wide, ...c.manifest.buttons.medium, c.manifest.loading.file, ...c.manifest.logo.layers.map((l) => l.file)]);
  if ('front' in shown) return void (await shown.front());
  if ('camp' in shown) {
    game.onlinePopupUp = false;
    game.onlineNotes = [];
    return void shown.camp();
  }
  game.leaderboard = new LeaderboardScreen(
    {
      save: () => game.save,
      writeSave: () => {},
      show: (draw: unknown, back: unknown, closed: unknown) => game.hud.showLeaderboard(game.camp?.art.manifest.ladder ?? null, draw, back, closed),
      inspect: () => {},
      closed: () => {},
      dev: true,
      heroClass: () => 'sorceress',
      standing: () => ({ of: null, cls: 'sorceress' }),
      online: fakeBook(),
    } as never,
    game.camp?.art.manifest.ladder ?? null,
  );
  game.state = 'town';
  game.leaderboard.open();
  if (shown.book === 'you' || shown.book === 'siege') {
    game.leaderboard.state = { ...game.leaderboard.state, tab: shown.book, cls: null };
    game.leaderboard.redraw();
    await game.leaderboard.load?.();
  }
}
