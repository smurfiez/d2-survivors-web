// What online play says to the player (HOR-7092, docs/design/2026-11-08-online-screens.md, the owner's approval of
// 8 Nov): PLAY ONLINE's panels, the main menu's notes, and the camp's and the run's popups and banners, each moment's
// words as the design wrote them. Korean is ko.json's, as every line of the game's. D2's text colours mean what they
// mean in D2: white what's said, gold what's yours or what came, grey what's quiet, red what went wrong. Three dots,
// never an ellipsis: D2's bitmap fonts have none. Popups for what happened, banners for what's happening.
//
// The words never say which check ended a run (the online design, section 7): every answer is the same whether a check
// passed or failed. A run that stops ranking says why, the moment it does (unrankedLine, HOR-9459: the owner's 17 Dec,
// each rule in plain words, as a player who fell behind real time for three days had no way to know). The one exception is a hidden
// or junk-loot account's own standing (HOR-9453, the owner's 15 Dec), told in one of three plain kinds (STANDING), never
// the check, frame or number that found it.
import { wholeNumber } from '../numberText.ts';
import type { TextColor } from '../ui.ts';
import type { SaveMode } from '../saveMode.ts';
import type { World } from '../types.ts';
import type { UnrankedCause } from './unranked.ts';
import { closingNow } from './closing.ts';

/** A line of a panel or popup: white font16 unless it says otherwise, `gap` the room above it. */
export interface Line {
  text: string;
  color?: TextColor;
  font?: 'font16' | 'font30';
  gap?: number;
}

/** A popup's words (frontend/betaNote.ts withNote): its title, its first line, and lines of their own colours under it. */
export interface Popup {
  title: string;
  text: string;
  lines?: Line[];
}

/** The mode's name as the game writes it. */
export const MODE_NAME: Record<SaveMode, string> = { softcore: 'Softcore', hardcore: 'Hardcore' };

/** Who's online, and in which mode: the main menu's gold line and the Esc menu's grey one (moments 2 and 26). */
export const onlineAs = (name: string, mode: SaveMode) => `Online: ${name}, ${MODE_NAME[mode]}`;

// ——— PLAY ONLINE (moments 5-25) ———

export const SIGN_IN = {
  title: 'PLAY ONLINE',
  connecting: 'Connecting to the server...',
  /** Back from Google or Discord on the website. */
  signingIn: 'Signing in...',
  line: 'Online heroes are kept on the server, and only they rank on the boards.',
  hint: 'A code comes to this address. No password.',
  field: 'Email address',
  /** Cloudflare wants a tick: its box stands under the panel. */
  turnstile: "One more step: tick Cloudflare's box below.",
  wait: 'Please wait...',
  /** The email path's title (HOR-7547): the stone that opened it. */
  email: 'SIGN IN WITH EMAIL',
} as const;

/** The desktop shell's wait while the system browser signs in (moment 8). */
export const browserWait = (provider: string) => `Your browser opened to sign in with ${provider}. Finish there, and the game goes on by itself.`;
export const BROWSER_HINT = 'Closed it by mistake? CANCEL, then sign in again.';

/** Google or Discord refused or left on the website (moment 7), naming the provider. */
export const providerCancelled = (provider: string) => `Sign-in with ${provider} was cancelled.`;
export const providerFailed = (provider: string) => `Sign-in with ${provider} didn't finish. Try again.`;

export const CODE = {
  title: 'ENTER THE CODE',
  went: 'A 6-digit code went to',
  lasts: 'It works for 10 minutes. Not there? Look in spam, or send a new one.',
  field: 'Six digits',
  sent: 'A new code is on its way.',
} as const;

/** A wrong code with tries left (moment 12). */
export const wrongCode = (left: number) => `Wrong code. ${left} tries left.`;

export const NAME = {
  title: 'CHOOSE A NAME',
  line: 'Other players see it on the boards. 2 to 15 characters: letters, numbers, and - or _ inside.',
  field: 'Name',
  /** A moderator reset the name (HOR-7092, the terms' rule on names): the generic one stands in the field. */
  reset: 'A moderator reset your name: a name may not insult, show hate or pretend to be someone else. Keep this one or choose another.',
} as const;

/**
 * A name refused on the player's own screen, before it's sent (HOR-8907): which rule it breaks (name.ts nameProblem), so
 * a space or bad character isn't read as a wall. A blocked one keeps the plain line, not naming the list.
 */
export const NAME_REFUSED = {
  length: "That name can't be used: it's 2 to 15 characters.",
  letters: "That name can't be used: letters, numbers, and - or _ inside only.",
  blocked: "That name can't be used.",
} as const;

/**
 * The beta's invite code (HOR-7814): on the staging server, a new account's first online sign-in asks for the code the
 * owner gave it, once. Plain words (HOR-7811): what to do, nothing of how it's checked.
 */
export const INVITE = {
  title: 'BETA CODE',
  line: 'Online beta is invite-only. Enter your code.',
  field: 'Beta code',
} as const;

/** What the server's refusals say on PLAY ONLINE, by its error code. */
export const REFUSED: Record<string, string> = {
  bad_address: "That isn't an email address.",
  turnstile_failed: "The check that you're not a script didn't pass. Try again.",
  rate_limited: 'Too many tries. Wait a while, then try again.',
  locked: 'Too many wrong codes. Wait an hour, then send a new one.',
  no_code: 'That code ran out. Send a new one.',
  bad_code: 'The code is six digits.',
  last_try: 'Wrong code, and that was the last try. Send a new one.',
  bad_name: "That name can't be used.",
  name_taken: 'That name is taken.',
  email_busy: "The email couldn't be sent just now. Try again in a minute.",
  email_failed: "The email couldn't be sent just now. Try again in a minute.",
  address_refused: "Email can't be sent to that address. Try another.",
  invite_wrong: "That code isn't right. Check it and try again.",
  invite_used: 'That code was already used. Ask for a new one.',
  invite_revoked: 'That code no longer works. Ask for a new one.',
  // The beta's one sign-in (HOR-8709): live's session refused by live, or live out of reach of the beta server.
  live_refused: "Live didn't accept this sign-in. Sign in again.",
  live_unreachable: "Live's server didn't answer. Try again in a minute.",
};

/** The account's first opening (moment 16): what online is, and what carried over from this device. */
export const WELCOME = {
  title: 'ONLINE HEROES',
  line: 'Online heroes start from nothing. Your offline heroes stay on this device, as they are.',
  over: 'Carried over from this device:',
} as const;
export const carriedWings = (mode: string) => `Tyrael's Wings, for ${mode}`;
export const carriedGlow = (mode: string, classes: string) => `The golden glow, for the ${mode} ${classes}`;
export const notCarriedEdited = (mode: string) => `Nothing from the ${mode} save: the game marks it edited.`;
export const notCarriedTaken = (mode: string) => `Nothing from the ${mode} save: another account claimed it.`;

export const ACCOUNT = {
  line: 'Pick a mode. Each has its own online heroes.',
} as const;

/**
 * The account's own screen (HOR-7547, the owner's play-test of 9 Nov): its name, how it signs in, SIGN OUT and DELETE
 * ACCOUNT. `email` is the email way in's name in its list; Google and Discord are named as they sign themselves.
 */
export const PROFILE = {
  title: 'ACCOUNT',
  name: 'Your name',
  methods: 'You sign in with',
  email: 'Email',
} as const;

export const QUEUE = {
  title: 'WAITING IN LINE',
  full: 'The server is full.',
  next: 'You go in on your own as soon as a place frees. Keep this screen open.',
} as const;
export const placeInLine = (place: number) => `Place in line: ${place}`;

export const DELETE: Popup = {
  title: 'DELETE YOUR ACCOUNT?',
  text: "Your online heroes, their gear, the stash and your runs on the boards, Softcore's and Hardcore's, are deleted for good.",
  lines: [{ text: "This can't be undone.", color: 'red' }],
};

/**
 * COPY TO OFFLINE (HOR-8632, the owner, 25 Nov): ACCOUNT's panel for it, the mode picked by its stones; then D2's popup
 * where this device's offline save in that mode holds progress, what it holds and what the copy brings.
 */
export const COPY = {
  stone: 'COPY TO OFFLINE',
  title: 'COPY TO OFFLINE',
  line: 'Copies your online heroes, their gear and the stash into offline play on this device. Online, nothing changes.',
  grey: 'Softcore goes to offline Softcore, Hardcore to offline Hardcore.',
  confirm: 'COPY',
} as const;
/** A save's gold, Charsi's upgrades and items (meta.ts saveSummary), said in the popup. */
export const offlineNow = (gold: number, upgrades: number, items: number) => `Offline now: ${wholeNumber(gold)} gold, ${upgrades} upgrades, ${items} items`;
export const onlineCopy = (gold: number, upgrades: number, items: number) => `Online now: ${wholeNumber(gold)} gold, ${upgrades} upgrades, ${items} items`;
export const replaceOffline = (mode: SaveMode): Popup => ({
  title: 'REPLACE YOUR OFFLINE SAVE?',
  text: `Your offline ${MODE_NAME[mode]} save on this device is replaced by your online one.`,
});
/** Nothing online to copy yet. */
export const nothingOnline = (mode: SaveMode) => `Your online ${MODE_NAME[mode]} save holds nothing yet.`;
/** The main menu's popup on the page that wrote the copy (copyOffline.ts takeCopy). */
export const copied = (mode: SaveMode): Popup => ({
  title: 'COPIED TO OFFLINE',
  text: `Your online ${MODE_NAME[mode]} heroes are in offline play now: PLAY OFFLINE, then START. Online, nothing changed.`,
});
/**
 * Online play shut or gone (HOR-8637; the owner, 25 Nov: players must always be able to take their save): the shut
 * panel's line under the owner's; the server refusing the copy's read; and CAN'T CONNECT's copy, from the save kept on
 * this device (keptCopy.ts), dated by this device's clock.
 */
export const CLOSED_COPY = 'COPY TO OFFLINE copies your online heroes into offline play on this device.';
/**
 * Online play shut by the owner for good (no update under way; the owner, 25 Nov: online play shuts down): the shut
 * panel is the copy itself, its modes its stones; and the main menu's popup once a copy made there is written.
 */
export const CLOSED_GOOD = 'Online play has closed. Copy your online save to offline:';
const COPY_AGAIN = 'You can copy your online save again until January 31.';
export const copiedClosed = (mode: SaveMode): Popup => ({
  title: 'COPIED TO OFFLINE',
  text: `Your online ${MODE_NAME[mode]} save is now your offline ${MODE_NAME[mode]} save on this device. PLAY OFFLINE, then START.`,
  lines: [{ text: COPY_AGAIN, color: 'grey', gap: 10 }],
});
/**
 * Online play's end (HOR-9749, closing.ts; the owner's dates, 23 Dec): said on the account's panel in the last 30 days before it,
 * and on the shut panel under the copy's modes; then, with the server gone, the copy kept on this device, and the note
 * of a page that meant to open online.
 */
export const CLOSING = {
  soon: 'Online play closes on December 31.',
  how: 'ACCOUNT, then COPY TO OFFLINE, takes your heroes to offline play. You can copy until January 31.',
  until: 'Online saves can be copied until January 31.',
} as const;
export const KEPT_OVER = 'Online play has ended. This device kept a copy of your online save.';
export const NOTE_OVER: Popup = {
  title: 'ONLINE PLAY HAS ENDED',
  text: 'The game opened offline. PLAY OFFLINE has your offline heroes.',
};
export const COPY_UNREAD = "The server won't send your online save now. Try again later.";
export const KEPT_LINE = "The server can't be reached. This device kept a copy of your online save.";
export const keptAsOf = (mode: SaveMode, when: string) => `Your online ${MODE_NAME[mode]} save as of ${when}`;
export const noneKept = (mode: SaveMode) => `No online ${MODE_NAME[mode]} save is kept on this device.`;
export const COPY_FAILED: Popup = {
  title: "COULDN'T COPY",
  text: "This device wouldn't keep the copy. Your offline save is as it was.",
};
/** COPY TO OFFLINE of a save with D2R's Warlock, refused by a game without the Warlock (HOR-4429, meta.ts adoptOnlineCopy). */
export const COPY_WARLOCK: Popup = {
  title: "COULDN'T COPY",
  text: "Your online save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them, so it can't be copied here. Your offline save is as it was. Extract your game files from Diablo II: Resurrected to copy it.",
};
/** COPY TO OFFLINE in place of an offline save with D2R's Warlock, refused by a game without the Warlock (HOR-4429, meta.ts warlockKept). */
export const COPY_KEPT: Popup = {
  title: "COULDN'T COPY",
  text: "Your offline save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them, so it can't be replaced here. Your offline save is as it was. Extract your game files from Diablo II: Resurrected to replace it.",
};

// ——— COPY MY LIVE SAVE, the beta's (HOR-8709) ———

/** The beta's own stone and panel: the live game's online save copied into this beta, live only read. */
export const LIVE_COPY = {
  stone: 'COPY MY LIVE SAVE',
  title: 'COPY MY LIVE SAVE',
  /** Over the sign-in to live. */
  signIn: 'Sign in with your live account. Its online save is only read: nothing on live changes.',
  line: 'Copies your live online heroes, their gear and the stash into this beta, in place of your beta save. Live is only read: nothing there changes.',
  grey: 'Softcore goes to beta Softcore, Hardcore to beta Hardcore.',
} as const;
export const nothingLive = (mode: SaveMode) => `Your live ${MODE_NAME[mode]} save holds nothing yet.`;
export const betaNow = (gold: number, upgrades: number, items: number) => `Beta now: ${wholeNumber(gold)} gold, ${upgrades} upgrades, ${items} items`;
export const liveNow = (gold: number, upgrades: number, items: number) => `Live now: ${wholeNumber(gold)} gold, ${upgrades} upgrades, ${items} items`;
export const replaceBeta = (mode: SaveMode): Popup => ({
  title: 'REPLACE YOUR BETA SAVE?',
  text: `Your beta ${MODE_NAME[mode]} save is replaced by your live one.`,
});
export const copiedToBeta = (mode: SaveMode): Popup => ({
  title: 'COPIED TO THE BETA',
  text: `Your live ${MODE_NAME[mode]} save is now your beta ${MODE_NAME[mode]} save. Live, nothing changed.`,
});
/**
 * The beta's one sign-in (HOR-8709): PLAY ONLINE's sign-in on the beta is live's account, said plainly; the beta then
 * enters with it, and copies the live saves over the first time.
 */
export const BETA_SIGN_IN = {
  line: 'Sign in with your live account: the same email, Google or Discord you play online with.',
  grey: 'The first time, your live online save is copied to the beta. Nothing on live changes.',
  entering: 'Entering the beta...',
  copying: 'Copying your live save to the beta...',
} as const;
/** The first entry's popup (HOR-8709): what the beta is, then what was copied. */
export const BETA_WELCOME = {
  title: 'WELCOME TO THE BETA',
  line: 'Your beta heroes are your own: nothing you do here reaches live.',
  nothing: 'Your live account has no online save to copy yet.',
} as const;
export const copiedFirst = (mode: SaveMode) => `Your live ${MODE_NAME[mode]} save was copied to the beta.`;
export const copyFailedFirst = (mode: SaveMode) => `Your live ${MODE_NAME[mode]} save couldn't be copied. COPY MY LIVE SAVE tries again.`;
/** The beta server's refusals of the copy, by its error. */
export const LIVE_COPY_REFUSED: Record<string, string> = {
  run_open: 'A run is under way on this beta account. Copy once it ends.',
  bad_save: "Your live save couldn't be read by the beta.",
  save_newer: 'Your live save is from a newer build than the beta. Update the beta first.',
};

export const DELETED: Popup = {
  title: 'ACCOUNT DELETED',
  text: 'Your account and its heroes are gone. Signing in again makes a new account.',
};

/**
 * DELETE's answer lost (HOR-9522: the server took longer than the call waits, or the line dropped): the delete may have
 * gone through, so it's never said to have failed. Signed out here; signing in again shows which.
 */
export const DELETE_UNHEARD: Popup = {
  title: 'DELETE NOT CONFIRMED',
  text: "The server didn't answer in time. Your account may already be deleted: sign in again to see.",
};

/** A refusal the game has no words for (a 500, a code it doesn't know): the server answered, so it isn't "can't reach". */
export const REFUSED_OTHER = 'Something went wrong on our side. Try again in a minute.';

export const UNREACHABLE = {
  title: "CAN'T CONNECT",
  line: "The server can't be reached. Check your connection, then try again.",
  grey: 'Offline play is open meanwhile.',
} as const;

export const CLOSED = {
  title: 'ONLINE PLAY IS CLOSED',
  line: 'Online play is closed for a while. Your online heroes are safe on the server.',
  /** In the camp (moment 33). */
  camp: 'Online play closed for a while. Your hero is safe on the server, as of your last change.',
  /** Both, from the closing day on (HOR-9749, closing.ts). */
  over: 'Online play has closed. PLAY ONLINE on the main menu copies your online save to offline.',
} as const;

export const OLD = {
  title: 'A NEW BUILD IS OUT',
  web: 'Online play needs the newest build. Reload to update. Nothing is lost.',
  app: "Online play needs the newest build. The app is downloading it: restart once it's ready.",
} as const;

/**
 * A hidden or junk-loot account's standing and its appeal (HOR-9453; the owner, 15 Dec: "players with hidden and or
 * junk flag see their status and why and they can send an appeal"): the note on the modes' panel, YOUR STANDING behind
 * ACCOUNT, and APPEAL's free text, one a week. `why` by the server's kind (online/src/standing.ts StandingWhy).
 */
export const STANDING = {
  title: 'YOUR STANDING',
  note: 'Your account has a restriction. See ACCOUNT.',
  hidden: 'Your runs show on the boards to you alone.',
  junk: 'Your runs keep no item better than magic, no gold and no essences, and sales pay 1 gold.',
  why: {
    replay: "Why: the server's checks of your runs found something they could not prove.",
    script: 'Why: your game took actions that no key or click made, as outside programs do.',
    moderator: 'Why: a moderator decided it.',
  },
  ask: 'If this is a mistake, send an appeal. A person reads every one.',
  appeal: 'APPEAL',
  send: 'SEND',
  appealTitle: 'APPEAL',
  appealLine: 'Tell us what happened, in any language. We see your account and its runs.',
  empty: 'Write something first.',
  sent: 'Appeal sent. A person will read it.',
  weekly: 'You sent an appeal this week. We read it.',
} as const;
export const standingSince = (when: string) => `Since ${when}`;
export const appealedOn = (when: string) => `Your appeal of ${when} was sent. One appeal a week.`;

export const BANNED = {
  title: 'ACCOUNT CLOSED',
  line: 'This account can no longer play online. Offline play is still yours.',
  grey: 'To ask why, write on the Discord.',
} as const;

/** The owner's line for a shut server (decision 3), in the game's language; none where the server sent none. */
export type OwnerLine = { en: string; ko: string } | null | undefined;
export const ownerLine = (line: OwnerLine, lang: 'en' | 'ko'): Line[] => {
  const text = line?.[lang]?.trim() || line?.en?.trim();
  return text ? [{ text: text.slice(0, 200), color: 'gold', gap: 10 }] : [];
};

// ——— The main menu's notes, as an online page opens offline instead (moments 3, 4, 35) ———

export const NOTE_UNREACHABLE: Popup = {
  title: "ONLINE PLAY DIDN'T OPEN",
  text: "The server can't be reached, so the game opened offline. Your online heroes are safe on the server. PLAY ONLINE tries again.",
};
export const NOTE_SIGNED_OUT: Popup = {
  title: 'SIGNED OUT',
  text: 'Your session ended, so the game opened offline. PLAY ONLINE to sign in again.',
};
export const FULL_AWAY = 'You were away over 10 minutes, and the server filled meanwhile. Wait for a place under PLAY ONLINE.';
export const NOTE_FULL: Popup = { title: 'THE SERVER IS FULL', text: FULL_AWAY };
export const noteClosed = (line: Line[]): Popup => ({ title: CLOSED.title, text: closingNow() ? CLOSED.over : CLOSED.line, lines: line });
/** The camp refused for want of a beta code (HOR-7814: the code taken back meanwhile): PLAY ONLINE asks for one. */
export const NOTE_INVITE: Popup = { title: INVITE.title, text: 'Online beta is invite-only. PLAY ONLINE to enter your code.' };
export const NOTE_BANNED: Popup = { title: BANNED.title, text: BANNED.line, lines: [{ text: BANNED.grey, color: 'grey' }] };

// ——— The online camp (moments 27-46) ———

/** The Training Ground's banner, the first time it's played online (moment 27). */
export const TRAINING_ONLINE = 'Nothing in the Training Ground is saved, online or offline';
/** The camp's changes not reaching the server (moment 31). */
export const CAMP_UNREACHABLE = "Can't reach the server. Your changes are kept and sent once it's back.";
/**
 * A camp move refused while a run is under way on the account on another device or tab (HOR-9011, account.ts act's
 * `run_open`, HOR-7601): the server's save comes back with the refusal, so the move comes undone (sync.ts replace).
 */
export const CAMP_RUN_ELSEWHERE = 'A run is under way on another device or tab. Changes in the camp are undone until it ends.';
/** The Dark Wanderer online (moment 29's fallback). */
export const MODE_LINE = 'Pick Softcore or Hardcore under PLAY ONLINE';

/** The ticket's wait under D2's loading screen (moment 36). */
export const STARTING = 'Starting the run...';

export const CAMP_FULL: Popup = { title: 'THE SERVER IS FULL', text: FULL_AWAY };
export const campClosed = (line: Line[]): Popup => ({ title: CLOSED.title, text: closingNow() ? CLOSED.over : CLOSED.camp, lines: line });
export const CAMP_OLD: Popup = { title: OLD.title, text: OLD.web };
export const CAMP_OLD_APP: Popup = { title: OLD.title, text: OLD.app };
/**
 * A start refused for want of a simulation for the page's game data while it plays the player's own files (HOR-7941:
 * an extraction from before the server had one): HOSTED FILES switches to the site's.
 */
export const CAMP_OWN_FILES: Popup = { title: 'ONLINE NEEDS HOSTED FILES', text: "Online play needs the game's hosted files for now. Your heroes are kept." };
/**
 * The same refusal in the desktop shell (HOR-8373, HOR-8391): its extraction isn't one the server holds a simulation for
 * (files from an earlier build or install, a modded install), which the restart for a new build it used to ask for
 * never changes. RE-EXTRACT opens the setup screen's re-extraction, as the menu's Re-extract game files does.
 */
export const CAMP_APP_FILES: Popup = {
  title: 'EXTRACT THE GAME FILES AGAIN',
  text: "Online play needs this build's copy of your game files, and yours differs. RE-EXTRACT copies them again from your Diablo II.",
  lines: [{ text: 'Your heroes are kept. Re-extract game files is also in the app menu. Online play needs an unmodded Diablo II.', color: 'grey' }],
};

// ——— An online update (HOR-7716): warned before, said during, announced after ———

/** The warning at 10, 5 and 1 minutes, as a banner in the camp and in a run. */
export const updateIn = (minutes: number) =>
  minutes === 1 ? 'Online update in 1 minute. Finish your run or SAVE AND EXIT: your hero is kept.' : `Online update in ${minutes} minutes. Finish your run or SAVE AND EXIT: your hero is kept.`;
/** The countdown line at the top of every screen (notice.ts countdown, HOR-9147): the time left, "ONLINE UPDATE IN 7:42". */
export const updateCountdown = (seconds: number) => `ONLINE UPDATE IN ${minutesSeconds(seconds)}`;
/** Seconds as minutes and seconds: "7:42", "0:05". */
const minutesSeconds = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
/** The same line while it's shut for the update: when it's back (the player's clock), or a few minutes. */
export const updatingCountdown = (back: string | null) => (back ? `ONLINE IS UPDATING · back at about ${back}` : 'ONLINE IS UPDATING · back in a few minutes');
/** A new run refused in the update's last 2 minutes (the server's `update_soon`). */
export const startSoon = (minutes: number): Popup => ({
  title: "THE RUN DIDN'T START",
  text: minutes === 1 ? "Online update in 1 minute. New runs can start once it's done." : `Online update in ${minutes} minutes. New runs can start once it's done.`,
});
export const UPDATING_TITLE = 'ONLINE IS UPDATING';
/** In the camp and the menus while it's shut for the update: when it's back (the player's clock), or a few minutes. */
export const campUpdating = (back: string | null, line: Line[] = []): Popup => ({
  title: UPDATING_TITLE,
  text: back ? `Back at about ${back}. Your hero is safe on the server. Offline play is open meanwhile.` : 'Back in a few minutes. Your hero is safe on the server. Offline play is open meanwhile.',
  lines: line,
});
/** A run in progress as the shut comes: a banner, once. */
export const RUN_UPDATING = 'Online is updating. Your run goes on and is kept: play it out.';
/** A run that ended while it's shut, said as the camp opens. */
export const runKeptUpdating = (back: string | null): Popup => ({
  title: UPDATING_TITLE,
  text: back ? `Your run is kept. Online is back at about ${back}.` : 'Your run is kept. Online is back in a few minutes.',
});
/** Online open again after the update, once: a banner in a run, a popup with RELOAD in the camp. */
export const ONLINE_BACK = 'Online is back, with a new version. RELOAD to play it.';
export const ONLINE_BACK_APP = "Online is back, with a new version. The app is downloading it: restart once it's ready.";
export const BACK_TITLE = 'ONLINE IS BACK';

/**
 * A start refused for too many short runs in the last hour (the server's `too_many_runs`, HOR-7772), with the wait in
 * minutes from its `retryAfter`. The server's own line is the same words (online/src/runLimits.ts tooManyRuns).
 */
export const tooManyRuns = (minutes: number): Popup => ({
  title: "THE RUN DIDN'T START",
  text: minutes === 1 ? 'Too many short runs this hour. Your hero can start a new run in 1 minute.' : `Too many short runs this hour. Your hero can start a new run in ${minutes} minutes.`,
});

/** A run start the server refused as not the official app's (HOR-9409, online/src/costGuard.ts). */
export const OFFICIAL_APP_NEEDED: Popup = {
  title: 'GET THE OFFICIAL APP',
  text: 'Online play needs the official D2 Survivors app. Download it free at d2s.smurfiez.com.',
  lines: [{ text: 'Your heroes and saves are kept.', color: 'grey' }],
};

/**
 * A start refused on an account that plays D2R's Warlock (HOR-4429, the server's `d2r_account`): its save holds his
 * heroes and items, which only a game extracted from D2R with him reads, so online it plays from such a game alone.
 */
export const D2R_ACCOUNT: Popup = {
  title: 'PLAY ON YOUR D2R FILES',
  text: "This account plays the Warlock and Diablo II: Resurrected's items. Online play needs your game files extracted from Diablo II: Resurrected.",
  lines: [{ text: 'Your heroes are kept. Offline play is open.', color: 'grey' }],
};

export const START_REFUSED: Popup = {
  title: "THE RUN DIDN'T START",
  text: "This run couldn't start. Try again in a moment.",
};

/**
 * The beta's own sim pack (HOR-8709, betaPack.ts): the loading screen's line while the game sends its extraction's pack
 * to the beta server, and what's said where it couldn't.
 */
export const PACK_PREPARING = 'Preparing your game files for the beta...';
export const PACK_FAILED: Popup = {
  title: "THE RUN DIDN'T START",
  text: "Your game files couldn't be sent to the beta server. Try again in a minute.",
};

export const ELSEWHERE: Popup = {
  title: 'THIS HERO IS IN A RUN',
  text: "A run is under way on another device. Starting here ends that run, and it won't rank.",
};

// The run-over popups (HOR-7811, after the beta of 12 Nov): what happened, that it won't rank, and what the hero keeps,
// in a player's words; never which check ended it, or that one did.

/** What a Hardcore run that ended without its last seconds adds (moments 40 and 43). */
const HARDCORE_WAITS: Line = {
  text: "A lost connection never kills. Your hero can play again once the run's last seconds are saved.",
  color: 'grey',
  gap: 12,
};
const KEEPS = 'Your hero keeps what it earned up to then.';

/** A run the connection's silence ended (moment 40). */
export const lostEnded = (locked: boolean): Popup => ({
  title: 'CONNECTION LOST',
  text: "The connection was lost for over a minute, so the run ended. It won't rank.",
  lines: [{ text: 'Your hero keeps what it earned before the connection dropped.' }, ...(locked ? [HARDCORE_WAITS] : [])],
});

/** A run the server ended for anything else: no reason said (moment 41). */
export const SERVER_ENDED: Popup = { title: 'THE RUN ENDED', text: "The run stopped and won't rank.", lines: [{ text: KEEPS }] };

/** A run a reload or a closed page ended, said as the camp opens again (moment 43). */
export const reloadEnded = (locked: boolean): Popup => ({
  title: 'THE RUN ENDED',
  text: "The game was closed or reloaded during the run, so the run ended. It won't rank.",
  lines: [{ text: KEEPS }, ...(locked ? [HARDCORE_WAITS] : [])],
});

/**
 * A Hardcore hero locked until the run's tail is replayed (moments 44, 45): said as its saving, never its checking. With
 * no tail on this device, the server settles the run from what it got a couple of minutes on (HOR-9228): never "open
 * the game on the device that played it", which stranded players away from that device for a day.
 */
export const LOCKED: Popup = {
  title: 'YOUR HERO IS WAITING',
  text: "This hero's last run is still being saved. It can play again once that's done, usually within a minute.",
};
export const LOCKED_ELSEWHERE: Popup = {
  title: 'YOUR HERO IS WAITING',
  text: "This hero's last run didn't all reach the server. It's being saved from what did, and your hero can play again within a few minutes.",
};
/** A lock past a day (decision 9): LAY TO REST is offered, under the line that says what it does. */
export const LAY_TO_REST_OFFER: Line = { text: 'Still waiting after a day? LAY TO REST counts this hero as dead, and the class starts again.', color: 'grey', gap: 12 };
export const LAY_TO_REST_ASK: Popup = {
  title: 'LAY THIS HERO TO REST?',
  text: 'Your hero is buried as a death in Hardcore, with the gear worn. A new hero of the class can start at once.',
  lines: [{ text: "This can't be undone.", color: 'red' }],
};
/** Asked before its day was out (the server's `too_soon`). */
export const LAY_TO_REST_SOON = 'LAY TO REST opens once this hero has waited a whole day';

/** The tail replayed: the hero lives (a banner), or died (a popup, moment 46). */
export const TAIL_ALIVE = "Your hero's last run is saved. It can play again.";
export const TAIL_DIED: Popup = {
  title: 'YOUR HERO HAS DIED',
  text: 'Your hero fell in the last run, just before the connection was lost.',
  lines: [{ text: 'Your deeds of valor will be remembered', color: 'gold' }],
};

// ——— A run (moments 39 and 42) ———

/** The connection lost: the seconds left before the server ends the run (decision 7). */
export const connectionLost = (seconds: number) => `Connection lost. The run ends in ${seconds} seconds unless it's back.`;
export const NEVER_KILLS = 'A lost connection never kills.';
export const CONNECTION_BACK = 'Connection back.';

/** A pause cap of 10 minutes a ranked run (decision 8): what the Esc menu says, and the banner at 2 minutes left. */
export const pauseLeft = (minutes: number) => `This run may pause ${minutes} more minutes and still rank.`;
export const PAUSE_LAST_MINUTE = 'This run may pause 1 more minute and still rank.';
export const PAUSE_OVER = 'Paused over 10 minutes, so this run no longer ranks.';
export const pauseWarn = (minutes: number) => `Pause ${minutes} more minutes and this run no longer ranks.`;

/**
 * Whether the Esc menu says the pause a run may still take and rank, and the banner warns at 2 minutes left (HOR-8155):
 * only in a run that can rank, a Terror tier of the Pit (a replay and a farm already offered there too). Tools of the
 * Trade (HOR-8111), a Pandemonium level, Uber Tristram (HOR-7815: on no board), the training ground and The Siege
 * (unranked since HOR-8821, the owner's 30 Nov) carry a tier too, and showed it though they never rank.
 */
export const pauseShown = (world: Pick<World, 'terror' | 'training' | 'craft' | 'siege'> | null | undefined) =>
  !!world?.terror && !world.training && !world.craft && !world.siege && !world.terror.uber && !world.terror.finale;

/** The Esc menu's lines for a run that could rank, from the pause left (ms): gold while some is left, red once spent. */
export function pauseLine(leftMs: number): Line {
  if (leftMs <= 0) return { text: PAUSE_OVER, color: 'red' };
  const minutes = Math.ceil(leftMs / 60_000);
  return { text: minutes === 1 ? PAUSE_LAST_MINUTE : pauseLeft(minutes), color: 'gold' };
}

/** The pause cap's minutes (online/src/runLimits.ts PAUSE_MOST_MS, decision 8), as PAUSE_OVER says them. */
const PAUSE_MOST_MINUTES = 10;
/**
 * What a Terror tier's run says the moment the server stops ranking it, by the rule that did (HOR-9459, the owner's
 * 17 Dec): what happened in the player's words, and what to do where there's something to do.
 */
export function unrankedLine(cause: UnrankedCause, tier: number): string {
  switch (cause) {
    case 'slow': return `Your game is running slower than real time, so this Terror ${tier} clear won't go on the Ladder. Lower the settings in VIDEO OPTIONS.`;
    case 'paused': return `You paused for more than ${PAUSE_MOST_MINUTES} minutes, so this Terror ${tier} clear won't go on the Ladder.`;
    case 'boss': return `The server didn't see the tier's boss die, so this Terror ${tier} clear won't go on the Ladder.`;
    case 'item': return `Your hero has an item with stats the game can't roll, so this Terror ${tier} clear won't go on the Ladder.`;
    case 'hero': return `Your hero has stats or skills that can't be reached by playing, so this Terror ${tier} clear won't go on the Ladder.`;
  }
}
/** The popup in the camp when the run was already over as the server said so. */
export const unrankedPopup = (cause: UnrankedCause, tier: number): Popup => ({ title: 'NOT ON THE LADDER', text: unrankedLine(cause, tier) });

/** The seconds a lost connection's banner counts, from when the server cuts the run off; 0 at the latest. */
export const secondsLeft = (cutOffAt: number, now: number) => Math.max(0, Math.ceil((cutOffAt - now) / 1000));
