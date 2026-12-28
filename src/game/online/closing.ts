// Online play's end, by the calendar (HOR-9749; the owner, 23 Dec: online play closes on 31 December, online saves can be
// copied until 31 January, then the server goes). The server's own word comes first while it answers: its shut opens
// the copy (onlineScreen.ts). These dates say what no server can say once it's gone, and what the last build shows
// ahead of time, so one build is right before the close, while saves can be copied, and with no server at all.
//
// Each day has to be over in every time zone before the game acts on it: noon UTC of the next day.
import { keptCopy } from './keptCopy.ts';

// The fork's private server stays open: the stock sunset is pushed out to 2098/2099 so the menu order, replay checks
// and online play never close on their own.
/** The first moment of 31 December anywhere: from here a shut is the close, no longer "for a while". */
export const CLOSING_DAY = Date.UTC(2098, 11, 30, 10);
/** 31 December over everywhere: online play is closed. */
export const CLOSED_FROM = Date.UTC(2099, 0, 1, 12);
/** 31 January over everywhere: no online save can be read, and the server may be gone. */
export const COPIES_OVER = Date.UTC(2099, 1, 1, 12);

/** Whether the close is near enough to say on the account's panel: its last 30 days. */
export const closingSoon = (now = Date.now()) => now >= CLOSING_DAY - 30 * 86_400_000 && now < CLOSING_DAY;
/** Whether a shut heard now is the close. */
export const closingNow = (now = Date.now()) => now >= CLOSING_DAY;
/** Whether online play has closed by the calendar: PLAY OFFLINE comes first, and no app checks other players' runs. */
export const onlineClosed = (now = Date.now()) => now >= CLOSED_FROM;
/** Whether the online saves are gone: nothing asks the server any more. */
export const copiesOver = (now = Date.now()) => now >= COPIES_OVER;

/** Whether the main menu offers PLAY ONLINE: to the end, and past it only where this device kept a copy to take. */
export const onlineOffered = (now = Date.now()) => !copiesOver(now) || !!keptCopy('softcore') || !!keptCopy('hardcore');
