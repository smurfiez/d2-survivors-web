// Text from the server or a player made safe for the owner's terminal (HOR-9113, the injection audit of 4 Dec). A
// player can put escape codes in what the tools print: an item's name or id in a save, a Discord suggestion. Printed
// raw, they move the cursor, erase or forge the lines above, hide links (OSC 8) or write the clipboard (OSC 52). Each
// such character is shown as its `\uXXXX` instead, so the owner sees it was there; nothing is dropped silently.

/** C0 and C1 controls, DEL, zero-width characters, bidirectional overrides and isolates, the BOM, and the interlinear marks. */
const UNSAFE = '\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff\\ufff9-\\ufffb';
/** Every unsafe character but the line feed and the tab, which the tools' own lines use. */
const UNSAFE_KEEPING_LINES = new RegExp(`[${UNSAFE.replace('\\u0000-\\u001f', '\\u0000-\\u0008\\u000b-\\u001f')}]`, 'g');
const UNSAFE_ALL = new RegExp(`[${UNSAFE}]`, 'g');

const shown = (c: string) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;

/** A whole answer as printed: its own line breaks and tabs kept, every other unsafe character shown as `\uXXXX`. */
export function printable(text: string): string {
  return text.replace(UNSAFE_KEEPING_LINES, shown);
}

/** One value inside a line (a name, an id, a reason): its line breaks shown too, so it can't start a line of its own. */
export function oneLine(value: unknown): string {
  return String(value).replace(UNSAFE_ALL, shown);
}

/** JSON as the tools print it: JSON.stringify escapes C0 itself; the C1 controls and the bidirectional marks too. */
export function printableJson(value: unknown, indent?: number): string {
  return printable(JSON.stringify(value, null, indent));
}

/**
 * A CSV cell a spreadsheet reads as text, never a formula (HOR-9113): quoted, its quotes doubled, and a cell that opens
 * with `=`, `+`, `-`, `@`, a tab or a carriage return (Numbers and Excel run those, `=HYPERLINK(...)` among them) opened
 * with an apostrophe. A plain number (`-3`) stays a number.
 */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(?:\.\d+)?$/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
