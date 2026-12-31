// PLAY ONLINE's screens (HOR-7088; the design, sections 1, 2 and 10; their look and words HOR-7092's design pass,
// docs/design/2026-11-08-online-screens.md, approved by the owner on 8 Nov; the owner's play-test of 9 Nov, HOR-7547):
// sign-in as three choices, SIGN IN WITH EMAIL, GOOGLE or DISCORD, the address and its code only behind EMAIL (the
// website goes to Google or Discord and comes back, the desktop app waits while the system browser does), a name the
// first time, then the account's own: SOFTCORE and HARDCORE into the online camp, and ACCOUNT. ACCOUNT is the
// account's own screen: its name, how it signs in (GET /v1/me's methods), SIGN OUT, COPY TO OFFLINE (HOR-8632: the
// online save into this device's offline play, each mode to its own, copyOffline.ts) and DELETE ACCOUNT. COPY TO OFFLINE
// is offered where online play is shut or gone too (HOR-8637): shut for good (the owner's shut, no update under way),
// the shut panel is the copy itself, SOFTCORE and HARDCORE its stones (signing in first where needed); shut for an
// update, COPY TO OFFLINE beside TRY AGAIN; and on CAN'T CONNECT from the save kept on this device (keptCopy.ts), dated.
// On the beta (HOR-8709, `live`) the sign-in is live's account, said plainly: its email code, Google or Discord against
// live's server, then the beta server checks that session with live and signs in to the beta account keyed on it; the
// first time (a beta account that holds nothing) each mode's live save is copied over before the account's panel opens,
// a copy that fails said in its popup. The account's panel has COPY MY LIVE SAVE too: the same screens opened again on
// live's server (`copyLive`, online/liveCopy.ts), straight to the copy's modes while live's session is held (else its
// sign-in once, saying it's live's), each read from live read-only and handed to the beta server, asked first in D2's
// popup where the beta save holds progress (what each holds), CANCEL first.
// Each step's
// stones follow the menus' rules (docs/reference/menus-and-controls.md, the owner, 10 Nov): one column of wide stones,
// the main action first, the way back last and set lower, as the main menu's OPTIONS; Enter takes the first, Esc the last.
//
// Drawn in D2's own look, as the main menu's other screens are: the menu's town darkened, the logo burning above, D2's
// popup panel drawn out to the words (betaNote.ts drawPanel), its title in font30, its lines in font16 in D2's colours
// (lines.ts), and D2's wide stones in a column under it. The one field a step asks for (the address, the code, the
// name) is a page input over the panel's face, dark with a bronze edge, as the leaderboard's name field is. Turnstile,
// which the server asks of a code's request, shows only if Cloudflare wants the player to tick it: its box then stands
// under the panel, above the stones, where the eye already is. What happened (the account's first opening, a delete
// asked and done) is D2's popup over the panel (betaNote.ts withNote).
//
// Each why has its own panel: the server unreached (CAN'T CONNECT), shut (ONLINE PLAY IS CLOSED, with the owner's line
// when he set one; asked of GET /v1/notice beside the account as the screen opens, so it shows signed out too), an old build (A NEW BUILD IS OUT: the website reloads, the desktop app restarts once its updater has
// the build), a banned account (ACCOUNT CLOSED). "Connecting to the server..." shows only once a call has taken 0.3 s,
// so a fast answer never flashes it.
//
// SOFTCORE and HARDCORE ask the server for a place online first (the cap on players online at once, HOR-7092,
// online/src/gate.ts): past it, D2's "waiting in line" panel says the place and asks again as the server says, going in
// once a place frees.
//
// At the account's first sign-in the device's offline saves are read and Tyrael's wings and the golden glow they
// earned are carried over (claim.ts), said once in the account's first popup.
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { cleanName, nameProblem } from '../../leaderboard/name.ts';
import { isChinese, language, serverLanguage, tr } from '../lang/index.ts';
import { className } from '../leaderboardView.ts';
import { IN_APP } from '../ownFiles/moved.ts';
import { APPEAL_MOST, type Answer, type OnlineAccount, type OnlineClient, type OnlineStanding, type SignInMethod, type SignInProvider } from '../online/api.ts';
import { BUILD_ID } from '../build.ts';
import type { SaveClaim } from '../online/claim.ts';
import type { LiveCopied } from '../online/liveCopy.ts';
import {
  ACCOUNT,
  BANNED,
  BETA_SIGN_IN,
  BETA_WELCOME,
  copiedFirst,
  copyFailedFirst,
  betaNow,
  copiedToBeta,
  LIVE_COPY,
  LIVE_COPY_REFUSED,
  liveNow,
  nothingLive,
  replaceBeta,
  BROWSER_HINT,
  browserWait,
  carriedGlow,
  carriedWings,
  CLOSED,
  CLOSED_COPY,
  CLOSED_GOOD,
  CODE,
  COPY,
  COPY_FAILED,
  COPY_UNREAD,
  DELETE,
  DELETED,
  DELETE_UNHEARD,
  INVITE,
  KEPT_LINE, KEPT_OVER, CLOSING,
  keptAsOf,
  MODE_NAME,
  NAME,
  NAME_REFUSED,
  noneKept,
  nothingOnline,
  notCarriedEdited,
  notCarriedTaken,
  offlineNow,
  OLD,
  onlineCopy,
  ownerLine,
  placeInLine,
  PROFILE,
  providerCancelled,
  providerFailed,
  QUEUE,
  REFUSED,
  REFUSED_OTHER,
  replaceOffline,
  SIGN_IN,
  STANDING,
  appealedOn,
  standingSince,
  UNREACHABLE,
  WELCOME,
  wrongCode,
  type Line,
  type Popup,
} from '../online/lines.ts';
import { copyRefusal, stageCopy } from '../online/copyOffline.ts';
import { keepCopy, keptCopy, keptWhen, type KeptCopy } from '../online/keptCopy.ts';
import { copiesOver } from '../online/closing.ts';
import { shut } from '../online/page.ts';
import { hasProgress, offlineHeld, saveSummary, type Save } from '../meta.ts';
import type { SaveMode } from '../saveMode.ts';
import { drawPanel, withNote } from './betaNote.ts';
import { dim, drawLogo, portraitLogo, type Context } from './screens.ts';
import { BACK_GAP, Button, buttonKeys, HEIGHT, WIDTH, type Screen } from './surface.ts';
import { updates } from './updates.ts';

/** What the screens need of the game. */
export interface OnlineMenu {
  client: OnlineClient;
  /** The language the code's email is written in. */
  lang(): 'en' | 'ko';
  /** Into `mode`'s online camp (online/page.ts enterOnline). */
  enter(mode: SaveMode): void;
  /** This device's offline saves' claims (online/claim.ts deviceClaims). */
  claims(): SaveClaim[];
  /**
   * Signed out or deleted while this page plays online: back to offline play (online/page.ts leaveOnline), `why` said
   * by the main menu there.
   */
  left?(why?: 'deleted'): void;
  /**
   * A Turnstile token for a code's request; '' where the desktop app's main process gets its own. `ask` hears of
   * Cloudflare's box when it wants a tick (the screen stands it under the panel), and null once it's answered.
   */
  turnstile(ask?: (box: HTMLElement | null) => void): Promise<string | null>;
  /**
   * SIGN IN WITH GOOGLE or DISCORD (HOR-7092): the desktop app's answers once the system browser is done, as a
   * handoff's; the website's page goes to the provider and never answers. Absent where the build can't.
   */
  signInWith?(provider: SignInProvider): Promise<Answer<{ account?: OnlineAccount; created?: boolean }> | null>;
  /** The desktop app's CANCEL while the browser signs in. */
  cancelSignIn?(): void;
  /**
   * The website's page that came back from a provider: its handoff's answer, once, its body naming the provider where
   * it didn't sign in; else null.
   */
  returned?(): Promise<Answer<{ account?: OnlineAccount; created?: boolean; provider?: SignInProvider }>> | null;
  /** COPY MY LIVE SAVE (HOR-8709): the beta's, opening its screens on live's server. Absent off the beta. */
  liveCopy?(): void;
  /**
   * The beta's one sign-in (HOR-8709), absent off the beta: the sign-in is live's (`auth`, live's client, asked for the
   * email code; `signInWith`, `turnstile` and `returned` are live's too), and the live account it ends with is traded
   * for the beta's (`enter`). The first time, `copy` copies the live saves over. `signOut` drops live's session as the
   * beta signs out or deletes its account.
   */
  live?: {
    auth: OnlineClient;
    enter(): Promise<Answer<{ account?: OnlineAccount; created?: boolean; fresh?: boolean }>>;
    copy(): Promise<LiveCopied>;
    signOut(): Promise<unknown>;
  };
}

/**
 * COPY MY LIVE SAVE's screens (HOR-8709): PLAY ONLINE's opened on live's server, whose client only reads. What they
 * need of the beta: the hand-over of a live save to the beta server, and what follows once it's copied.
 */
export interface LiveCopyHooks {
  /** `save`, the live save of `mode`, made the beta account's save there: the beta server's answer. */
  give(mode: SaveMode, save: Record<string, unknown>, replace: boolean): Promise<Answer<{ copied?: boolean; held?: { gold: number; upgrades: number; gear: number } }>>;
  /** Copied, its popup closed: back to the beta (an online page of that mode loads its save again). */
  copied(mode: SaveMode): void;
}

/**
 * The screen's steps. `signIn` is the three ways in (HOR-7547), `address` the email path behind its first, `account`
 * the modes, `profile` the account's own screen behind ACCOUNT, `copy` COPY TO OFFLINE's modes behind it (or behind the
 * shut panel), and `kept` its modes from the copies kept on this device, behind CAN'T CONNECT (HOR-8637). `standing`
 * a hidden or junk-loot account's own, behind ACCOUNT, and `appeal` its free text (HOR-9453).
 */
type Step = 'checking' | 'unreachable' | 'closed' | 'old' | 'banned' | 'signIn' | 'address' | 'browser' | 'code' | 'invite' | 'name' | 'account' | 'profile' | 'standing' | 'appeal' | 'copy' | 'kept' | 'queue' | 'live';

/** Each provider's name, as it signs itself. */
const PROVIDER_NAME: Record<SignInProvider, string> = { google: 'Google', discord: 'Discord', passkey: 'Passkey' };

/**
 * Hidden for now (the owner's ask): the sign-in screen offers Google and Discord alone, while EMAIL and PASSKEY keep
 * their paths in the code. Flip a flag back on to restore its stone.
 */
const SHOW_EMAIL_SIGN_IN = false;
const SHOW_PASSKEY_SIGN_IN = false;

/** The panel's width, its room inside, and its top in landscape (under the logo). */
const PANEL_WIDTH = 480;
const PAD = 24;
const PANEL_TOP = 236;
const FIELD = { width: 300, height: 26 };
/** APPEAL's text box (HOR-9453): a few lines high, the panel's room wide. */
const APPEAL_BOX_HEIGHT = 120;
/** The appeal box's own class, beside the field's (frontend.css). */
const APPEAL_CLASS = 'online-appeal';
/** Cloudflare's box, as its widget draws it: the room the panel's column leaves for it. */
const TURNSTILE = { width: 300, height: 65 };
/** Frames the page may draw, visible, without this screen before its field goes: about half a second. */
const MISSED_FRAMES = 30;
/** How long a call runs before "Connecting to the server..." shows (s). */
const CONNECTING_AFTER = 0.3;

/** "Sorceress and Paladin" in English; Korean lists them as D2R does, with commas, and Chinese with its 、. */
function classList(classes: readonly string[]) {
  const names = classes.map((cls) => tr(className(cls as never)));
  if (isChinese()) return names.join('、');
  if (language() === 'ko' || names.length < 2) return names.join(', ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * PLAY ONLINE's screen over the main menu: `back` gives the menu back. `account`, when this page already plays online,
 * opens on the account's own panel. `copyLive`: COPY MY LIVE SAVE's screens instead (HOR-8709), `menu` live's: signed in,
 * the copy's modes, never the account's.
 */
export function onlineScreen(c: Context, menu: OnlineMenu, back: () => void, account: OnlineAccount | null = null, copyLive: LiveCopyHooks | null = null): Screen {
  const { surface, manifest } = c;
  let step: Step = account ? 'account' : 'checking';
  /** Online play over and the server gone (HOR-9749): only the copies kept on this device are left. */
  const over = !copyLive && copiesOver();
  /** The red or gold line under the field (a refusal, news); on a panel without a field, under its words. */
  let line: Line | null = null;
  let busy = false;
  let address = '';
  /** The attempts the server answered this address's codes with (HOR-7484), sent back with the code. */
  let attempts: string[] = [];
  let me: OnlineAccount | null = account;
  /** How the account signs in, once GET /v1/me has said (HOR-7547); null until then, or from a server before it. */
  let methods: SignInMethod[] | null = null;
  /**
   * Where a player signed out starts: the three ways in, or, where the build can't sign in with Google or Discord, the
   * address at once.
   */
  const ways: Step = menu.signInWith ? 'signIn' : 'address';
  /** Where the sign-in's code is asked and checked: live's server on the beta (HOR-8709), else this one. */
  const auth = menu.live?.auth ?? menu.client;
  /** The draw's clock (s), and when the step began asking: "Connecting..." waits 0.3 s. */
  let now = 0;
  let checkingAt = 0;
  /** Back from Google or Discord on the website: the wait says "Signing in...". */
  let signingIn = false;
  /** The provider the desktop app's browser signs in with. */
  let provider: SignInProvider = 'google';
  /** The owner's line on a shut server (decision 3). */
  let owner: Line[] = [];
  /** Where COPY TO OFFLINE's BACK goes: ACCOUNT's screen, or the shut panel that offered it (HOR-8637). */
  let copyFrom: Step = 'profile';
  /**
   * Online play shut for good (HOR-8637): the owner's shut with no update under way. The shut panel is then the copy
   * itself; shut for an update (or live's tables missing) it says online is back soon, COPY TO OFFLINE beside TRY AGAIN.
   */
  let closedForGood = false;
  /**
   * The shut panel's copy pressed signed out (HOR-8637): the sign-in goes on to it (a mode copied at once, or 'pick',
   * COPY TO OFFLINE's modes), and its BACK back to the shut panel.
   */
  let copyAfter: SaveMode | 'pick' | null = null;
  /** Each mode's online save kept on this device (keptCopy.ts), read as CAN'T CONNECT shows. */
  let kept: Record<SaveMode, KeptCopy | null> = { softcore: null, hardcore: null };
  /**
   * CAN'T CONNECT after the server did answer, with an error (HOR-8677): this device's session may be what fails (a
   * delete cut short, HOR-8635), so SIGN OUT is offered under it. Silence (a real outage) offers none.
   */
  let answered = false;
  /** Cloudflare's box, while it wants a tick. */
  let turnstileBox: HTMLElement | null = null;
  /**
   * The account's standing (HOR-9453), asked once as the modes' panel first shows: null until the server says, or from
   * a server before it. Hidden or junk loot, the modes' panel notes it and ACCOUNT offers YOUR STANDING.
   */
  let standing: OnlineStanding | null = null;
  let standingAsked = false;
  const marked = () => !!standing && (standing.hidden || standing.junk);
  /** Whether the account may send an appeal now: one a week (the server's own rule, said by its nextAppeal). */
  const mayAppeal = () => !!standing && (standing.nextAppeal === null || standing.nextAppeal <= Date.now());
  /** A popup over the panel: the account's first opening, a delete asked or done. */
  let overlay: Screen | null = null;
  /** The queue (HOR-7092): the player's place, and the next check's timer. */
  let place = 0;
  let waitTimer: ReturnType<typeof setTimeout> | null = null;
  const stopWaiting = () => {
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = null;
  };

  // The one field, over the panel, made once. Every frame the screen draws puts it back on the page if it's gone and
  // places it again (a resize, a rotation, a tab hidden and shown, another screen over this one and back): it's the
  // draw that keeps it, never a timer. It goes for good as the screen is left, or once the page has drawn a run of
  // frames with this screen no longer among them (another screen in its place). A hidden tab draws no frames, so it
  // never counts toward that (HOR-7088: Safari, back from the mail with the code, found the field gone).
  const field = document.createElement('input');
  field.className = 'online-field';
  field.autocomplete = 'off';
  field.spellcheck = false;
  /** APPEAL's text box (HOR-9453): free text, made the first time APPEAL opens, then kept and dropped with the field. */
  let appealBox: HTMLTextAreaElement | null = null;
  const appealField = () => {
    if (appealBox) return appealBox;
    const box = document.createElement('textarea');
    box.className = [field.className, APPEAL_CLASS].join(' ');
    box.maxLength = APPEAL_MOST;
    box.spellcheck = true;
    // Enter is a new line there; Esc goes back.
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (overlay) return;
      if (e.key === 'Escape') stones[step].at(-1)!.press();
    });
    return (appealBox = box);
  };
  /** The screen was left: the field stays off the page. */
  let gone = false;
  /** Frames the page drew, visible, since this screen last drew. */
  let missed = 0;
  let watching = false;
  /** The field had the keys as the tab was hidden: it takes them back as the tab shows again. */
  let hadFocus = false;
  const watch = () => {
    if (gone) return;
    if (globalThis.document?.visibilityState !== 'hidden') missed++;
    if (missed > MISSED_FRAMES) {
      field.remove();
      appealBox?.remove();
      watching = false;
      return;
    }
    requestAnimationFrame(watch);
  };
  /** The field on the page while this screen is drawn, and its watch running. */
  const keep = () => {
    missed = 0;
    if (gone) return;
    if (!field.isConnected) document.body.append(field);
    if (appealBox && !appealBox.isConnected) document.body.append(appealBox);
    if (!watching) {
      watching = true;
      requestAnimationFrame(watch);
    }
  };
  const visibility = () => {
    if (gone) return document.removeEventListener('visibilitychange', visibility);
    if (document.visibilityState === 'hidden') hadFocus = document.activeElement === field;
    else if (hadFocus && fieldStep()) setTimeout(() => field.focus(), 0);
  };
  document.addEventListener?.('visibilitychange', visibility);
  const leave = (then: () => void) => {
    gone = true;
    stopWaiting();
    field.remove();
    appealBox?.remove();
    document.removeEventListener?.('visibilitychange', visibility);
    then();
  };

  const stone = (label: string, action: () => void) => new Button('wide', manifest.buttons.wide, 0, 0, label, () => !busy && action());
  const say = (text: string, color: Line['color'] = 'red') => (line = { text, color });
  /** A refusal said: its own panel for the server shut, a build too old or the account banned; else a red line. */
  const refused = (answer: Answer) => {
    const error = answer.body.error ?? '';
    if (answer.status === null) return say(UNREACHABLE.line);
    if (answer.status === 426) return go('old');
    if (answer.status === 503 && shut(error)) {
      owner = ownerLine(answer.body.line, serverLanguage());
      closedForGood = error === 'closed' && !answer.body.update;
      return go('closed');
    }
    if (error === 'banned') return go('banned');
    // The beta's code wanted (HOR-7814): its field, whatever call the server refused.
    if (error === 'invite_needed') return ((line = null), go('invite'));
    if (error === 'wrong_code') return say(answer.body.triesLeft ? wrongCode(answer.body.triesLeft) : REFUSED.last_try);
    say(REFUSED[error] ?? REFUSED_OTHER);
  };
  /** Runs a call with the stones resting. */
  const call = async <T>(run: () => Promise<T>): Promise<T> => {
    busy = true;
    try {
      return await run();
    } finally {
      busy = false;
    }
  };

  /** The standing asked of the server, once a screen (HOR-9453); a server before it (404) or out of reach says nothing. */
  const askStanding = async () => {
    if (standingAsked) return;
    standingAsked = true;
    const answer = await menu.client.standing();
    if (gone) return;
    if (answer.status === 200 && answer.body.standing) standing = answer.body.standing;
    // Out of reach or failing: asked again the next time the panel shows. A server before it (404) isn't.
    else if (answer.status === null || answer.status >= 500) standingAsked = false;
  };
  const go = (next: Step) => {
    step = next;
    if (next === 'account' && !copyLive) void askStanding();
    if (next === 'appeal') setTimeout(() => appealField().focus(), 0);
    if (next === 'checking') checkingAt = now;
    field.value = '';
    field.type = next === 'address' ? 'email' : 'text';
    field.inputMode = next === 'code' ? 'numeric' : next === 'address' ? 'email' : 'text';
    field.maxLength = next === 'code' ? 7 : next === 'name' ? 15 : next === 'invite' ? 16 : 254;
    // A beta code is capitals and digits (HOR-7814): a phone's keyboard starts in capitals.
    field.autocapitalize = next === 'invite' ? 'characters' : 'off';
    field.placeholder = tr(next === 'address' ? SIGN_IN.field : next === 'code' ? CODE.field : next === 'name' ? NAME.field : next === 'invite' ? INVITE.field : '');
    if (next === 'address') field.value = address;
    if (fieldStep()) setTimeout(() => field.focus(), 0);
  };
  const fieldStep = () => step === 'address' || step === 'code' || step === 'invite' || step === 'name';

  /** A popup over the panel until its way is taken; `close` runs as it goes. */
  const popup = (note: Popup, ok: () => void, cancel?: { label: string; press: () => void }, okLabel?: string) => {
    const base: Screen = { draw: (g, t) => drawPanelScreen(g, t) };
    const close = (then: () => void) => () => {
      overlay = null;
      then();
    };
    overlay = withNote(c, base, note, close(ok), cancel && { label: cancel.label, press: close(cancel.press) }, undefined, okLabel);
  };

  /**
   * The account, signed in: its name asked the first time, then its wings and glow carried over once, and the account's
   * first popup where it's new or something was carried over (or wasn't, and why).
   */
  const signedIn = async (account: OnlineAccount, created = false) => {
    me = account;
    // COPY MY LIVE SAVE (HOR-8709): signed in to live, its modes at once. Nothing else of live's is asked or written.
    if (copyLive) {
      line = null;
      return go('live');
    }
    // Signed in from the shut panel's COPY TO OFFLINE (HOR-8637): on to its modes. Nothing else is open while shut.
    if (copyAfter) {
      const after = copyAfter;
      copyAfter = null;
      copyFrom = 'closed';
      line = null;
      if (after === 'pick') return go('copy');
      go('closed');
      return copyMode(after);
    }
    // The beta's code first, where the server wants one (HOR-7814): once it's taken, this goes on as below.
    if (account.inviteNeeded) {
      fresh ||= created;
      return go('invite');
    }
    if (!account.name) {
      fresh ||= created;
      return go('name');
    }
    // A name a moderator reset (HOR-7092): the generic one in the field, and why, until the player picks one.
    if (account.nameReset) {
      go('name');
      field.value = account.name;
      return;
    }
    const carried = await carryOver();
    go('account');
    // The beta's first entry (HOR-8709): what the beta is, and what of live's was copied.
    if (welcome) popup({ title: BETA_WELCOME.title, text: BETA_WELCOME.line, lines: [...welcome, ...carried] }, () => {});
    else if (fresh || created || carried.length) popup({ title: WELCOME.title, text: WELCOME.line, lines: carried }, () => {});
    fresh = false;
    welcome = null;
  };
  /** A new account that picks its name first: its first popup waits for the name. */
  let fresh = false;
  /** The beta's first entry (HOR-8709): its popup's lines, what the copy did, waiting for the account's panel. */
  let welcome: Line[] | null = null;
  /**
   * A sign-in done (the code, Google or Discord, or back from either): on the beta (HOR-8709) it's live's, so the beta
   * server checks it with live and signs in to the beta account keyed on it; the first time, the live saves are copied
   * over before the account's panel opens. A refusal goes back to the sign-in, said under it.
   */
  const arrived = async (account: OnlineAccount, created = false) => {
    if (!menu.live || copyLive) return signedIn(account, created);
    const live = menu.live;
    // Back from the desktop app's browser: the sign-in's panel, the wait said under it.
    if (step === 'browser') go(ways);
    line = { text: BETA_SIGN_IN.entering, color: 'grey' };
    const entered = await live.enter();
    if (gone) return;
    if (entered.status !== 200 || !entered.body.account) {
      go(ways);
      return refused(entered);
    }
    if (entered.body.fresh) {
      line = { text: BETA_SIGN_IN.copying, color: 'grey' };
      welcome = copiedLines(await live.copy());
      if (gone) return;
    }
    line = null;
    return signedIn(entered.body.account, !!entered.body.created);
  };
  /** What the first entry's copy did, as its popup says it: each mode copied in gold, each that failed in red. */
  const copiedLines = (done: LiveCopied): Line[] => {
    const out: Line[] = [
      ...done.copied.map((mode, i): Line => ({ text: copiedFirst(mode), color: 'gold', gap: i ? 4 : 12 })),
      ...done.failed.map((f, i): Line => ({ text: copyFailedFirst(f.mode), color: 'red', gap: i || done.copied.length ? 4 : 12 })),
    ];
    return out.length ? out : [{ text: BETA_WELCOME.nothing, color: 'grey', gap: 12 }];
  };
  const carryOver = async (): Promise<Line[]> => {
    if (!me || me.claimed) return [];
    const saves = menu.claims();
    if (!saves.length) return [];
    const answer = await menu.client.claim(saves);
    if (answer.status !== 200) return [];
    me = { ...me, claimed: answer.body.granted.length > 0 };
    const gold: Line[] = [];
    for (const granted of answer.body.granted) {
      const mode = MODE_NAME[granted.mode as SaveMode] ?? granted.mode;
      if (granted.wings) gold.push({ text: carriedWings(mode), color: 'gold', gap: 4 });
      if (granted.glow.length) gold.push({ text: carriedGlow(mode, classList(granted.glow)), color: 'gold', gap: 4 });
    }
    const grey: Line[] = [];
    for (const refusal of answer.body.refused) {
      const mode = MODE_NAME[refusal.mode as SaveMode] ?? refusal.mode;
      if (refusal.why === 'edited') grey.push({ text: notCarriedEdited(mode), color: 'grey', gap: 6 });
      if (refusal.why === 'taken') grey.push({ text: notCarriedTaken(mode), color: 'grey', gap: 6 });
    }
    if (gold.length) gold[0] = { ...gold[0], gap: 4 };
    if (grey.length) grey[0] = { ...grey[0], gap: 14 };
    return [...(gold.length ? [{ text: WELCOME.over, gap: 14 } as Line, ...gold] : []), ...grey];
  };

  /**
   * Online play shut, as GET /v1/notice says (HOR-8637): the shut panel at once, `account` signed in or null, so COPY TO
   * OFFLINE is offered before anything else. False where it's open, or the notice wasn't read (a server before it).
   */
  const shutPanel = async (noticed: Promise<Answer<{ shut?: boolean; line?: unknown; update?: unknown }> | null>, account: OnlineAccount | null) => {
    const answer = await noticed;
    if (answer?.status !== 200 || answer.body.shut !== true) return false;
    me = account;
    owner = ownerLine(answer.body.line, serverLanguage());
    closedForGood = !answer.body.update;
    go('closed');
    return true;
  };
  const check = async () => {
    line = null;
    // Online play over and the server gone (HOR-9749): nothing asked, the copies kept on this device at once.
    if (over) {
      kept = { softcore: keptCopy('softcore'), hardcore: keptCopy('hardcore') };
      return go('kept');
    }
    go('checking');
    // Back from Google or Discord: the handoff's answer first, and why where it didn't sign in.
    const returned = menu.returned?.();
    // Online play's notice, asked beside the account: shut, the shut panel shows signed in or not.
    // Not live's for COPY MY LIVE SAVE (HOR-8709): its read is answered while live is shut too.
    const noticed = !copyLive && typeof menu.client.notice === 'function' ? menu.client.notice().catch(() => null) : Promise.resolve(null);
    signingIn = !!returned;
    const back = returned ? await call(() => returned) : null;
    signingIn = false;
    if (back?.status === 200 && back.body.account) return (await shutPanel(noticed, back.body.account)) || call(() => arrived(back.body.account!, !!back.body.created));
    const answer = await call(() => menu.client.me());
    if (answer.status === 200 && answer.body.account) return (await shutPanel(noticed, answer.body.account)) || signedIn(answer.body.account);
    if (answer.status === 401) {
      if (!back && (await shutPanel(noticed, null))) return;
      go(ways);
      if (back) providerRefused(back.body.provider ?? 'google', back);
      return;
    }
    if (answer.status === 403 || answer.status === 426 || (answer.status === 503 && shut(answer.body.error))) return refused({ ...answer, body: { ...answer.body, error: answer.status === 403 && answer.body.error !== 'invite_needed' ? 'banned' : answer.body.error } });
    // Out of reach: the copies kept on this device offered under it (HOR-8637); they're this build's server's, never live's.
    kept = copyLive ? { softcore: null, hardcore: null } : { softcore: keptCopy('softcore'), hardcore: keptCopy('hardcore') };
    answered = answer.status !== null;
    go('unreachable');
  };

  /** Google or Discord didn't sign in: why, naming it. */
  const providerRefused = (which: SignInProvider, answer: Answer) => {
    const error = answer.body.error;
    if (error === 'banned') return go('banned');
    if (answer.status === null) return say(UNREACHABLE.line);
    say(error === 'cancelled' ? providerCancelled(PROVIDER_NAME[which]) : providerFailed(PROVIDER_NAME[which]));
  };

  /** A code to `to`: Turnstile first (its box under the panel if Cloudflare wants a tick), then the request. */
  const requestCode = async (to: string) => {
    return call(async () => {
      const token = await menu.turnstile((box) => {
        turnstileBox = box;
        if (box) say(SIGN_IN.turnstile, 'gold');
        else if (line?.text === SIGN_IN.turnstile) line = null;
      });
      turnstileBox = null;
      if (token === null) return { status: 403, body: { error: 'turnstile_failed' } } as Answer;
      const answer = await auth.requestCode(to, token, menu.lang());
      // Each code's attempt, sent back with the code (HOR-7484): the newest few, as the server keeps them.
      const attempt = answer.body.attempt;
      if (answer.status === 202 && typeof attempt === 'string') attempts = [...attempts, attempt].slice(-5);
      return answer;
    });
  };

  const sendCode = async () => {
    const typed = field.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) return say(REFUSED.bad_address);
    if (typed !== address) attempts = [];
    address = typed;
    line = { text: SIGN_IN.wait, color: 'grey' };
    const answer = await requestCode(typed);
    if (answer.status !== 202) return refused(answer);
    line = null;
    go('code');
  };
  /** NEW CODE: another to the same address, at once; the panel stays, and says so. */
  const newCode = async () => {
    line = { text: SIGN_IN.wait, color: 'grey' };
    const typed = field.value;
    const answer = await requestCode(address);
    field.value = typed;
    if (answer.status !== 202) return refused(answer);
    field.value = '';
    say(CODE.sent, 'gold');
  };
  const signIn = async () => {
    const code = field.value.replace(/[\s-]/g, '');
    if (!/^\d{6}$/.test(code)) return say(REFUSED.bad_code);
    line = { text: SIGN_IN.wait, color: 'grey' };
    const answer = await call(() => auth.verify(address, code, attempts));
    // The field keeps what was typed, for a refusal to be read against it.
    if (answer.status !== 200 || !answer.body.account) return refused(answer);
    line = null;
    await call(() => arrived(answer.body.account, !!answer.body.created));
  };
  /** SIGN IN WITH GOOGLE or DISCORD: the website's page goes; the desktop app waits for the system browser. */
  const withProvider = async (which: SignInProvider) => {
    if (!menu.signInWith) return;
    line = null;
    provider = which;
    if (menu.cancelSignIn) go('browser');
    const answer = await call(() => menu.signInWith!(which));
    if (!answer) return;
    if (answer.status !== 200 || !answer.body.account) {
      go(ways);
      return providerRefused(which, answer);
    }
    await call(() => arrived(answer.body.account!, !!answer.body.created));
  };
  /** OK on BETA CODE (HOR-7814): the code redeemed, then on into online play as a sign-in goes. */
  const redeem = async () => {
    const typed = field.value.trim();
    if (!typed) return say(REFUSED.invite_wrong);
    line = { text: SIGN_IN.wait, color: 'grey' };
    const answer = await call(() => menu.client.redeemInvite(typed));
    if (answer.status !== 200 || !answer.body.account) {
      // The field keeps what was typed, for a refusal to be read against it.
      refused(answer);
      if (step === 'invite') field.value = typed;
      return;
    }
    line = null;
    await call(() => signedIn(answer.body.account));
  };
  const name = async () => {
    const typed = cleanName(field.value);
    if (!typed) return say(NAME_REFUSED[nameProblem(field.value) ?? 'blocked']);
    const answer = await call(() => menu.client.setName(typed));
    if (answer.status !== 200 || !answer.body.account) {
      const kept = field.value;
      refused(answer);
      if (step === 'name') field.value = kept;
      return;
    }
    line = null;
    await call(() => signedIn(answer.body.account));
  };
  /**
   * SOFTCORE or HARDCORE: a place online first, then into the camp. Past the cap, the queue: asked again after the
   * seconds the server says, until a place frees. A server with no cap (404) lets the player in.
   */
  const enterMode = async (mode: SaveMode) => {
    stopWaiting();
    const answer = await call(() => menu.client.place());
    if (gone) return;
    if ((answer.status === 200 && answer.body.in) || answer.status === 404) return leave(() => menu.enter(mode));
    const again = (seconds: number) => (waitTimer = setTimeout(() => void enterMode(mode), seconds * 1000));
    if (answer.status === 200 && answer.body.place) {
      place = answer.body.place;
      line = null;
      step = 'queue';
      again(answer.body.retryAfter ?? 60);
      return;
    }
    // Waiting, the server's trouble doesn't lose the place: said under it, and asked again a minute on.
    const waiting = step === 'queue';
    refused(answer);
    if (waiting && step === 'queue') again(60);
  };
  /**
   * SIGN OUT signs this device out whatever the server answers (HOR-8677): the app and a bearer page drop their token
   * on any sign-out (desktop/online.ts, api.ts), so a session the server can't end, or won't answer for, never keeps a
   * player in. A sign-in after it replaces the website's cookie.
   */
  const signOut = async () => {
    await call(() => menu.client.signOut());
    // Live's session too, on the beta (HOR-8709): held for COPY MY LIVE SAVE, it goes as the beta signs out.
    await menu.live?.signOut().catch(() => {});
    me = null;
    methods = null;
    if (menu.left) return leave(() => menu.left!());
    line = null;
    go(ways);
  };
  const remove = async () => {
    const answer = await call(() => menu.client.deleteAccount());
    // No answer (HOR-9522): the delete may be done (the server finishes it whatever the call), so not "can't reach".
    if (answer.status === null) {
      await menu.live?.signOut().catch(() => {});
      me = null;
      methods = null;
      line = null;
      go(ways);
      return popup(DELETE_UNHEARD, () => {});
    }
    if (answer.status !== 200) return refused(answer);
    await menu.live?.signOut().catch(() => {});
    me = null;
    methods = null;
    if (menu.left) return leave(() => menu.left!('deleted'));
    line = null;
    go(ways);
    popup(DELETED, () => {});
  };
  /**
   * ACCOUNT (HOR-7547): the account's own screen, at once, its ways in asked of the server meanwhile and shown once
   * it says; a server that doesn't (one before HOR-7547, or out of reach) leaves them unsaid.
   */
  const openProfile = async () => {
    line = null;
    go('profile');
    const answer = await menu.client.me();
    if (gone || step !== 'profile' || answer.status !== 200 || !answer.body.account) return;
    me = answer.body.account;
    methods = answer.body.methods ?? null;
  };
  /**
   * APPEAL's SEND (HOR-9453): the text to the server, which keeps it with its facts and files it. Sent, YOUR STANDING
   * again with the appeal dated; within its week, said so.
   */
  const sendAppeal = async () => {
    line = null;
    const text = appealField().value.trim();
    if (!text) return say(STANDING.empty);
    const answer = await call(() => menu.client.appeal(text, BUILD_ID));
    if (gone || step !== 'appeal') return;
    if (answer.status === 200 && answer.body.standing) {
      standing = answer.body.standing;
      appealField().value = '';
      go('standing');
      return say(STANDING.sent, 'gold');
    }
    // The week's second: the server's word, so APPEAL goes from the column.
    if (answer.status === 429 && answer.body.error === 'rate_limited' && standing) {
      standing = { ...standing, nextAppeal: Date.now() + (answer.body.retryAfter ?? 7 * 86_400) * 1000 };
      go('standing');
      return say(STANDING.weekly);
    }
    // Lifted since the panel showed: nothing left to appeal, so the standing is asked again.
    if (answer.status === 403 && answer.body.error === 'no_standing') {
      standing = null;
      standingAsked = false;
      return go('account');
    }
    refused(answer);
    // Its text kept, and the keys given back to it.
    setTimeout(() => appealField().focus(), 0);
  };
  /**
   * COPY TO OFFLINE's SOFTCORE or HARDCORE (HOR-8632): the mode's online save asked of the server, then copied over this
   * device's offline save in that mode, asked first in D2's popup where that one holds progress (what it holds, what the
   * copy brings), CANCEL first. Nothing online to copy, or Hardcore refused here, is said under the panel.
   */
  const copyMode = async (mode: SaveMode) => {
    line = null;
    const refusal = copyRefusal(mode);
    if (refusal) return say(refusal);
    // COPY TO OFFLINE's read (HOR-8637): read-only, answered while online play is shut too.
    // Asked from COPY TO OFFLINE's modes, or the shut panel's own: left meanwhile, nothing more.
    const from = step;
    const answer = await call(() => menu.client.load(mode, true));
    if (gone || step !== from) return;
    if (answer.status === 200 && answer.body.save) {
      if (me) keepCopy(mode, me.id, answer.body.save);
      return offer(mode, answer.body.save, null);
    }
    // The server out of reach, or shut to the read (one before HOR-8637): this account's copy kept here, dated.
    const away = answer.status === null || (answer.status === 503 && shut(answer.body.error));
    const own = away && me ? keptCopy(mode, me.id) : null;
    if (own) return offer(mode, own.save, own.at);
    if (answer.status === 503 && shut(answer.body.error)) return say(COPY_UNREAD);
    // An account the beta never let in has played nothing online.
    if (answer.status === 403 && answer.body.error === 'invite_needed') return say(nothingOnline(mode));
    refused(answer);
  };
  /** COPY TO OFFLINE from CAN'T CONNECT (HOR-8637): `mode`'s copy kept on this device, or why there's none. */
  const copyKept = (mode: SaveMode) => {
    line = null;
    const refusal = copyRefusal(mode);
    if (refusal) return say(refusal);
    const own = kept[mode];
    if (!own) return say(noneKept(mode));
    offer(mode, own.save, own.at);
  };
  /**
   * `save`, `mode`'s online save (the server's, or kept on this device as of `at`), copied over this device's offline
   * save in that mode: asked first where that one holds progress. Nothing in it is said under the panel.
   */
  const offer = (mode: SaveMode, save: Record<string, unknown>, at: number | null) => {
    let online: ReturnType<typeof saveSummary> | null = null;
    try {
      online = hasProgress(save as unknown as Save) ? saveSummary(save as unknown as Save) : null;
    } catch {
      online = null;
    }
    if (!online) return say(nothingOnline(mode));
    const brought = online;
    // Online closed for good: the next page's popup says the online save stays readable a while (HOR-8637).
    const closed = at === null && closedForGood && copyFrom === 'closed';
    const copy = () => {
      if (!stageCopy(mode, save, undefined, closed)) say(COPY_FAILED.text);
    };
    const held = offlineHeld(mode);
    if (!held) return copy();
    popup(
      {
        ...replaceOffline(mode),
        lines: [
          // A copy kept on the device says when it's from.
          ...(at === null ? [] : [{ text: keptAsOf(mode, keptWhen(at)), color: 'grey' as const, gap: 10 }]),
          { text: offlineNow(held.gold, held.upgrades, held.gear), color: 'gold', gap: 10 },
          { text: onlineCopy(brought.gold, brought.upgrades, brought.gear), color: 'gold', gap: 4 },
          { text: "This can't be undone.", color: 'red', gap: 10 },
        ],
      },
      copy,
      { label: 'CANCEL', press: () => {} },
      COPY.confirm,
    );
  };
  /**
   * COPY MY LIVE SAVE's SOFTCORE or HARDCORE (HOR-8709): the mode's live save read read-only (COPY TO OFFLINE's read),
   * then handed to the beta server. Where the beta save holds progress, D2's popup says what each holds, CANCEL first,
   * and COPY hands it over again to replace it. Nothing in the live save, or the beta's refusal, is said under the panel.
   */
  const liveMode = async (mode: SaveMode) => {
    if (!copyLive) return;
    const hooks = copyLive;
    line = null;
    const answer = await call(() => menu.client.load(mode, true));
    if (gone || step !== 'live') return;
    if (answer.status !== 200 || !answer.body.save) return refused(answer);
    const save = answer.body.save;
    let brought: ReturnType<typeof saveSummary> | null = null;
    try {
      brought = hasProgress(save as unknown as Save) ? saveSummary(save as unknown as Save) : null;
    } catch {
      brought = null;
    }
    if (!brought) return say(nothingLive(mode));
    const given = brought;
    const give = async (replace: boolean) => {
      line = { text: SIGN_IN.wait, color: 'grey' };
      const handed = await call(() => hooks.give(mode, save, replace));
      if (gone) return;
      line = null;
      if (handed.status === 200) return popup(copiedToBeta(mode), () => leave(() => hooks.copied(mode)));
      const held = handed.body.held;
      if (handed.status === 409 && handed.body.error === 'beta_held' && held && !replace) {
        return popup(
          {
            ...replaceBeta(mode),
            lines: [
              { text: betaNow(held.gold, held.upgrades, held.gear), color: 'gold', gap: 10 },
              { text: liveNow(given.gold, given.upgrades, given.gear), color: 'gold', gap: 4 },
              { text: "This can't be undone.", color: 'red', gap: 10 },
            ],
          },
          () => void give(true),
          { label: 'CANCEL', press: () => {} },
          COPY.confirm,
        );
      }
      const why = LIVE_COPY_REFUSED[handed.body.error ?? ''];
      if (why) return say(why);
      refused(handed);
    };
    await give(false);
  };
  /** DELETE ACCOUNT: asked in D2's popup, CANCEL first, Enter and Esc taking it. */
  const askDelete = () => {
    line = null;
    popup(DELETE, () => void remove(), { label: 'CANCEL', press: () => {} }, 'DELETE');
  };

  // Each step's stones, in their column: the way back last (the menus' rules).
  const oldStones = () =>
    IN_APP
      ? [...(updates.ready ? [Object.assign(stone('RESTART TO UPDATE', () => updates.restart()), { lit: true })] : []), stone('BACK', () => leave(back))]
      : [stone('RELOAD', () => location.reload()), stone('BACK', () => leave(back))];
  // COPY TO OFFLINE where online play is shut or gone (HOR-8637). Shut: its modes, signed in first where needed. Out of
  // reach: the copies kept on this device, its stone shown only where one is.
  const copyClosed = () => {
    line = null;
    copyFrom = 'closed';
    if (me) return go('copy');
    copyAfter = 'pick';
    go(ways);
  };
  /** Shut for good, the panel's SOFTCORE or HARDCORE: copied, signed in first where needed. */
  const closedMode = (mode: SaveMode) => {
    line = null;
    copyFrom = 'closed';
    if (me) return void copyMode(mode);
    copyAfter = mode;
    go(ways);
  };
  /** The sign-in's way back: to the shut panel where its copy asked for it, else out. */
  const signInBack = () => (copyAfter ? ((copyAfter = null), (line = null), go('closed')) : leave(back));
  const closedSoon = [stone(COPY.stone, copyClosed), stone('TRY AGAIN', () => void check()), stone('BACK', () => leave(back))];
  const closedGood = [stone('SOFTCORE', () => closedMode('softcore')), stone('HARDCORE', () => closedMode('hardcore')), stone('BACK', () => leave(back))];
  const tryAgain = stone('TRY AGAIN', () => void check());
  const out = stone('BACK', () => leave(back));
  const keptStone = stone(COPY.stone, () => ((line = null), go('kept')));
  const signOutStone = stone('SIGN OUT', () => void signOut());
  const unreachableKept = [keptStone, tryAgain, out];
  const unreachableOnly = [tryAgain, out];
  const answeredKept = [keptStone, tryAgain, signOutStone, out];
  const answeredOnly = [tryAgain, signOutStone, out];
  // ACCOUNT's stones (HOR-7547), YOUR STANDING first where the account has one (HOR-9453); YOUR STANDING's, APPEAL
  // first while the account may send one.
  const profileStones = [
    stone('SIGN OUT', () => void signOut()),
    stone(COPY.stone, () => ((line = null), (copyFrom = 'profile'), go('copy'))),
    stone('DELETE ACCOUNT', askDelete),
    stone('BACK', () => ((line = null), go('account'))),
  ];
  const profileMarked = [stone(STANDING.title, () => ((line = null), go('standing'))), ...profileStones];
  const standingBack = stone('BACK', () => ((line = null), go('profile')));
  const standingOnly = [standingBack];
  const standingAppeal = [stone(STANDING.appeal, () => ((line = null), go('appeal'))), standingBack];
  const stones: Record<Step, Button[]> = {
    // D2's CANCEL on its "Connecting..." panel: it takes a press while the call rests.
    checking: [new Button('wide', manifest.buttons.wide, 0, 0, 'CANCEL', () => leave(back))],
    get unreachable() {
      if (answered) return kept.softcore || kept.hardcore ? answeredKept : answeredOnly;
      return kept.softcore || kept.hardcore ? unreachableKept : unreachableOnly;
    },
    get closed() {
      return closedForGood ? closedGood : closedSoon;
    },
    old: oldStones(),
    banned: [stone('SIGN OUT', () => void signOut()), stone('BACK', () => leave(back))],
    // The ways in (HOR-7547): EMAIL and PASSKEY hidden for now, leaving Google and Discord.
    signIn: [
      ...(SHOW_EMAIL_SIGN_IN ? [stone(SIGN_IN.email, () => ((line = null), go('address')))] : []),
      stone('SIGN IN WITH GOOGLE', () => void withProvider('google')),
      stone('SIGN IN WITH DISCORD', () => void withProvider('discord')),
      ...(SHOW_PASSKEY_SIGN_IN ? [stone('SIGN IN WITH PASSKEY', () => void withProvider('passkey'))] : []),
      stone('BACK', signInBack),
    ],
    // BACK is the way to the three, or out where the address is the only way in.
    address: [stone('SEND CODE', () => void sendCode()), stone('BACK', () => (ways === 'address' ? signInBack() : ((line = null), go('signIn'))))],
    // The browser's wait: its CANCEL alone takes a press while the call rests.
    browser: [new Button('wide', manifest.buttons.wide, 0, 0, 'CANCEL', () => menu.cancelSignIn?.())],
    // BACK is the way to another address.
    code: [stone('SIGN IN', () => void signIn()), stone('NEW CODE', () => void newCode()), stone('BACK', () => ((line = null), go('address')))],
    invite: [stone('OK', () => void redeem()), stone('SIGN OUT', () => void signOut())],
    name: [stone('OK', () => void name()), stone('SIGN OUT', () => void signOut())],
    account: [
      stone('SOFTCORE', () => void enterMode('softcore')),
      stone('HARDCORE', () => void enterMode('hardcore')),
      // The beta's (HOR-8709): COPY MY LIVE SAVE, its screens on live's server.
      ...(menu.liveCopy ? [stone(LIVE_COPY.stone, () => leave(() => menu.liveCopy!()))] : []),
      stone(PROFILE.title, () => void openProfile()),
      stone('BACK', () => leave(back)),
    ],
    // The account's own screen (HOR-7547): DELETE ACCOUNT the last action, which asks first; BACK to the modes.
    get profile() {
      return marked() ? profileMarked : profileStones;
    },
    get standing() {
      return mayAppeal() ? standingAppeal : standingOnly;
    },
    appeal: [stone(STANDING.send, () => void sendAppeal()), stone('BACK', () => ((line = null), go('standing')))],
    // COPY TO OFFLINE (HOR-8632): the mode to copy; BACK to the account's screen, or the shut panel (HOR-8637).
    copy: [stone('SOFTCORE', () => void copyMode('softcore')), stone('HARDCORE', () => void copyMode('hardcore')), stone('BACK', () => ((line = null), go(copyFrom)))],
    // From the copies kept on this device (HOR-8637); BACK to CAN'T CONNECT.
    kept: [stone('SOFTCORE', () => copyKept('softcore')), stone('HARDCORE', () => copyKept('hardcore')), stone('BACK', () => (over ? leave(back) : ((line = null), go('unreachable'))))],
    queue: [stone('CANCEL', () => (stopWaiting(), (line = null), (step = 'account')))],
    // COPY MY LIVE SAVE (HOR-8709): the mode to copy from live; BACK out to the beta.
    live: [stone('SOFTCORE', () => void liveMode('softcore')), stone('HARDCORE', () => void liveMode('hardcore')), stone('BACK', () => leave(back))],
  };
  const live = () => stones[step];
  // Enter takes a step's first stone, Esc its last.
  field.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (overlay) return;
    if (e.key === 'Enter') stones[step][0].press();
    if (e.key === 'Escape') stones[step].at(-1)!.press();
  });

  // This fork's online play never closes, so the stock December 31 notice row is never shown on the account's panel.
  const closingLines = (): Line[] => [];
  /** The panel's title and lines for the step. */
  const words = (): { title: string; parts: Line[] } => {
    switch (step) {
      case 'checking':
        return { title: SIGN_IN.title, parts: [{ text: signingIn ? SIGN_IN.signingIn : SIGN_IN.connecting }] };
      case 'unreachable':
        return { title: UNREACHABLE.title, parts: [{ text: UNREACHABLE.line }, { text: UNREACHABLE.grey, color: 'grey', gap: 10 }] };
      case 'closed':
        // For good: the copy itself, the owner's line under it, then where each mode goes.
        return closedForGood
          ? { title: CLOSED.title, parts: [{ text: CLOSED_GOOD }, ...owner, { text: COPY.grey, color: 'grey', gap: 10 }, { text: CLOSING.until, color: 'grey', gap: 4 }] }
          : { title: CLOSED.title, parts: [{ text: CLOSED.line }, ...owner, { text: CLOSED_COPY, color: 'grey', gap: 10 }] };
      case 'old':
        return { title: OLD.title, parts: [{ text: IN_APP ? OLD.app : OLD.web }] };
      case 'banned':
        return { title: BANNED.title, parts: [{ text: BANNED.line }, { text: BANNED.grey, color: 'grey', gap: 10 }] };
      case 'signIn':
        // Live's for COPY MY LIVE SAVE (HOR-8709): what the sign-in is for. The beta's own is live's account too.
        if (copyLive) return { title: LIVE_COPY.title, parts: [{ text: LIVE_COPY.signIn }] };
        if (menu.live) return { title: SIGN_IN.title, parts: [{ text: BETA_SIGN_IN.line }, { text: BETA_SIGN_IN.grey, color: 'grey', gap: 10 }] };
        return { title: SIGN_IN.title, parts: [{ text: SIGN_IN.line }] };
      case 'address':
        if (copyLive) return { title: LIVE_COPY.title, parts: [{ text: LIVE_COPY.signIn }, { text: SIGN_IN.hint, color: 'grey', gap: 10 }] };
        if (menu.live) {
          return ways === 'address'
            ? { title: SIGN_IN.title, parts: [{ text: BETA_SIGN_IN.line }, { text: BETA_SIGN_IN.grey, color: 'grey', gap: 10 }, { text: SIGN_IN.hint, color: 'grey', gap: 6 }] }
            : { title: SIGN_IN.email, parts: [{ text: BETA_SIGN_IN.line }, { text: SIGN_IN.hint, color: 'grey', gap: 10 }] };
        }
        // Behind EMAIL, the email path's own title; where it's the only way in, PLAY ONLINE's, with what online is.
        return ways === 'address'
          ? { title: SIGN_IN.title, parts: [{ text: SIGN_IN.line }, { text: SIGN_IN.hint, color: 'grey', gap: 10 }] }
          : { title: SIGN_IN.email, parts: [{ text: SIGN_IN.hint }] };
      case 'browser':
        return { title: SIGN_IN.title, parts: [{ text: browserWait(PROVIDER_NAME[provider]) }, { text: BROWSER_HINT, color: 'grey', gap: 10 }] };
      case 'code':
        // The address it went to, in gold: what came, and never translated.
        return { title: CODE.title, parts: [{ text: CODE.went }, { text: address, color: 'gold', gap: 4 }, { text: CODE.lasts, gap: 10 }] };
      case 'invite':
        return { title: INVITE.title, parts: [{ text: INVITE.line }] };
      case 'name':
        // A moderator's reset says why first, the rule under it (HOR-7092).
        return { title: NAME.title, parts: me?.nameReset ? [{ text: NAME.reset }, { text: NAME.line, color: 'grey', gap: 10 }] : [{ text: NAME.line }] };
      case 'account':
        // A hidden or junk-loot account told so, and where to read more (HOR-9453).
        return { title: me?.name ?? SIGN_IN.title, parts: [{ text: ACCOUNT.line }, ...closingLines(), ...(marked() ? [{ text: STANDING.note, color: 'red' as const, gap: 10 }] : [])] };
      case 'standing': {
        // What holds and since when, why in plain words, then the appeal: asked for, or dated where one was sent.
        const st = standing;
        const since = (at: number | null): Line[] => (at === null ? [] : [{ text: standingSince(keptWhen(at)), color: 'grey', gap: 4 }]);
        return {
          title: STANDING.title,
          parts: [
            ...(st?.hidden ? [{ text: STANDING.hidden }, ...since(st.hiddenSince)] : []),
            ...(st?.junk ? [{ text: STANDING.junk, gap: st.hidden ? 12 : 0 }, ...since(st.junkSince)] : []),
            ...(st?.hiddenWhy ? [{ text: STANDING.why[st.hiddenWhy], gap: 12 }] : st?.junkWhy ? [{ text: STANDING.why[st.junkWhy], gap: 12 }] : []),
            st?.appealed !== null && st?.appealed !== undefined
              ? { text: appealedOn(keptWhen(st.appealed)), color: 'gold', gap: 12 }
              : { text: STANDING.ask, color: 'grey', gap: 12 },
          ],
        };
      }
      case 'appeal':
        return { title: STANDING.appealTitle, parts: [{ text: STANDING.appealLine }] };
      case 'profile':
        // Its name in gold, what's the player's own; its ways in once the server has said, Google and Discord as they
        // sign themselves.
        return {
          title: PROFILE.title,
          parts: [
            { text: PROFILE.name },
            { text: me?.name ?? '', color: 'gold', gap: 4 },
            ...(methods?.length
              ? [
                  { text: PROFILE.methods, gap: 12 },
                  { text: methods.map((m) => tr(m === 'email' ? PROFILE.email : PROVIDER_NAME[m])).join(', '), color: 'gold' as const, gap: 4 },
                ]
              : []),
          ],
        };
      case 'copy':
        return { title: COPY.title, parts: [{ text: COPY.line }, { text: COPY.grey, color: 'grey', gap: 10 }] };
      case 'kept':
        // Each mode's copy dated in gold, what's the player's own; a mode with none in grey.
        return {
          title: COPY.title,
          parts: [
            { text: over ? KEPT_OVER : KEPT_LINE },
            ...(['softcore', 'hardcore'] as const).map((mode, i): Line => {
              const own = kept[mode];
              return own ? { text: keptAsOf(mode, keptWhen(own.at)), color: 'gold', gap: i ? 4 : 10 } : { text: noneKept(mode), color: 'grey', gap: i ? 4 : 10 };
            }),
            { text: COPY.grey, color: 'grey', gap: 10 },
          ],
        };
      case 'live':
        // The live account's name in gold, what's the player's own.
        return { title: LIVE_COPY.title, parts: [{ text: LIVE_COPY.line }, { text: me?.name ?? '', color: 'gold', gap: 10 }, { text: LIVE_COPY.grey, color: 'grey', gap: 10 }] };
      case 'queue':
        return {
          title: QUEUE.title,
          parts: [
            { text: QUEUE.full },
            { text: placeInLine(place), color: 'gold', font: 'font30', gap: 10 },
            { text: QUEUE.next, gap: 10 },
          ],
        };
    }
  };

  /** The panel for the step, its stones under it: the screen itself, and what a popup stands over. */
  const drawPanelScreen = (g: CanvasRenderingContext2D, t: number) => {
    const v = surface.view;
    surface.picture(g, manifest.menu);
    dim(v, g, 0.6);
    // A call answered within 0.3 s shows nothing of the wait: the logo and the town alone.
    if (step === 'checking' && now - checkingAt < CONNECTING_AFTER) {
      field.style.display = 'none';
      if (appealBox) appealBox.style.display = 'none';
      if (v.portrait) {
        const logo = portraitLogo(c, v, v.top + 6, Math.round((v.bottom - v.top) / 3));
        if (logo) drawLogo(c, g, t, logo);
      } else drawLogo(c, g, t);
      return;
    }
    const cx = v.portrait ? v.x + v.width / 2 : WIDTH / 2;
    const width = Math.round(Math.min(PANEL_WIDTH, v.width - 8));
    const inner = width - 2 * PAD;
    const { title, parts } = words();
    const titleImage = surface.text(title, { font: 'font30' });
    const titleScale = Math.min(1, inner / titleImage.width);
    const images = parts.map((p) => ({ p, image: surface.text(p.text, { font: p.font ?? 'font16', color: surface.color(p.color ?? 'white'), maxWidth: inner }) }));
    const lineImage = line ? surface.text(line.text, { font: 'font16', color: surface.color(line.color ?? 'red'), maxWidth: inner }) : null;
    const withField = fieldStep() && !overlay;
    let height = 18 + titleImage.height * titleScale + 12;
    images.forEach(({ p, image }, i) => (height += (i ? (p.gap ?? 6) : 0) + image.height));
    if (fieldStep()) height += 14 + FIELD.height;
    if (step === 'appeal') height += 14 + APPEAL_BOX_HEIGHT;
    if (lineImage) height += 10 + lineImage.height;
    height = Math.round(height + 20);
    const column = stones[step];
    // The way back set lower than the rest, as PLAY OFFLINE's BACK and the main menu's OPTIONS.
    const backGap = column.length > 1 ? BACK_GAP : 0;
    const box = turnstileBox && !overlay ? TURNSTILE.height + 12 : 0;
    const columnHeight = column.length * 40 - 5 + backGap;
    const room = v.portrait ? v.bottom - v.top : HEIGHT;
    const top = Math.round(v.portrait ? Math.max(v.top + 8, v.top + (room - height - box - 16 - columnHeight) / 2) : Math.min(PANEL_TOP, HEIGHT - 12 - columnHeight - 16 - box - height));
    if (v.portrait) {
      const logo = portraitLogo(c, v, v.top + 6, top - 12 - (v.top + 6));
      if (logo) drawLogo(c, g, t, logo);
    } else drawLogo(c, g, t);
    const left = Math.round(cx - width / 2);
    drawPanel(g, surface, manifest.popup, left, top, width, height);
    let y = top + 18;
    const titleWidth = titleImage.width * titleScale;
    g.drawImage(titleImage, Math.round(cx - titleWidth / 2), y, titleWidth, titleImage.height * titleScale);
    y += Math.round(titleImage.height * titleScale) + 12;
    images.forEach(({ p, image }, i) => {
      if (i) y += p.gap ?? 6;
      g.drawImage(image, Math.round(cx - image.width / 2), y);
      y += image.height;
    });
    if (fieldStep()) {
      y += 14;
      if (withField) {
        const fieldWidth = Math.min(FIELD.width, inner);
        surface.place(field, Math.round(cx - fieldWidth / 2), y, fieldWidth, FIELD.height);
        field.style.display = '';
        field.disabled = busy;
      }
      y += FIELD.height;
    }
    if (!withField) field.style.display = 'none';
    if (step === 'appeal') {
      y += 14;
      if (!overlay) {
        const box = appealField();
        surface.place(box, left + PAD, y, inner, APPEAL_BOX_HEIGHT);
        // place sizes a font to one line's height: a few lines' box takes about a seventh of its height. On touch the
        // field stays 16 px or more so the page never zooms in on focus.
        box.style.fontSize = `${Math.max(TOUCH ? 16 : 12, Math.round(parseFloat(box.style.height) * 0.13))}px`;
        box.style.display = '';
        box.disabled = busy;
      }
      y += APPEAL_BOX_HEIGHT;
    }
    if (appealBox && (step !== 'appeal' || overlay)) appealBox.style.display = 'none';
    if (lineImage) {
      y += 10;
      g.drawImage(lineImage, Math.round(cx - lineImage.width / 2), y);
    }
    let sy = top + height + 16;
    // Cloudflare's box, when it wants a tick: under the panel, above the stones.
    if (box && turnstileBox) {
      surface.place(turnstileBox, Math.round(cx - TURNSTILE.width / 2), sy - 4, TURNSTILE.width, TURNSTILE.height);
      Object.assign(turnstileBox.style, { bottom: 'auto', transform: 'none', fontSize: '' });
      sy += box;
    }
    // The stones in a column under the panel, as the main menu's.
    for (const [i, b] of column.entries()) {
      if (i && i === column.length - 1) sy += backGap;
      b.x = Math.round(cx - b.width / 2);
      b.y = sy;
      // The browser's wait is a call resting the stones, but its CANCEL is what ends it.
      b.disabled = busy && step !== 'browser' && step !== 'checking';
      b.draw(g, surface);
      sy += 40;
    }
  };

  const draw = (g: CanvasRenderingContext2D, t: number) => {
    now = t;
    keep();
    if (overlay) {
      overlay.draw(g, t);
      field.style.display = 'none';
      if (appealBox) appealBox.style.display = 'none';
    } else drawPanelScreen(g, t);
  };

  if (!account) void check();
  else go('account');
  keep();

  return {
    draw,
    pointerMove: (x, y, t) => (overlay ? overlay.pointerMove?.(x, y, t) : live().forEach((b) => b.move(x, y))),
    pointerDown: (x, y, t) =>
      overlay
        ? overlay.pointerDown?.(x, y, t)
        : live().forEach((b) => {
            b.focused = false;
            b.down(x, y);
          }),
    pointerUp: (x, y, t) => (overlay ? overlay.pointerUp?.(x, y, t) : live().forEach((b) => b.up(x, y))),
    key(e, t) {
      if (overlay) return overlay.key?.(e, t) ?? false;
      if (e.code === 'Escape') {
        play('click');
        stones[step].at(-1)!.press();
        return true;
      }
      return buttonKeys(e, live());
    },
  };
}
