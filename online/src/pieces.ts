// A text past what one value of a Durable Object's SQLite storage holds (Cloudflare's limits: 2 MB a row, a string or
// a BLOB), kept in pieces (HOR-7752): an account's save, and the save a run starts from, which a full Uniques tab, full
// stashes and seven heroes take past 1.5 to 2 MB of JSON. A text that fits one value is kept as it was, in its own
// column, so a Worker from before pieces still reads every save it could have written; one past it is kept in the
// `pieces` table by its owner's key, and its column holds the marker `#pieces:<n>`.

/** The most bytes kept in one value: under Cloudflare's 2 MB, with room for the row's other columns. */
export const VALUE_MOST = 1_900_000;
/** A piece's most characters: at four bytes a character at the most, under VALUE_MOST. */
export const PIECE_CHARS = 450_000;
/** What an owner's column holds while its text is in pieces. */
export const PIECES_MARK = '#pieces:';

const bytesOf = (text: string) => (text.length <= VALUE_MOST / 4 ? text.length : new TextEncoder().encode(text).length);

function ensure(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS pieces (owner TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (owner, n))');
}

/**
 * `text` kept for `owner`: what its own column is to hold, the text itself where it fits one value, else the marker,
 * its pieces written (a character's two UTF-16 halves never parted). Only the pieces that changed are written (HOR-8536:
 * each row written is billed, and a save of 2 MB rewrote every piece, three rows each, on every write): a piece the same
 * as the one held is left, one that differs is updated in place, one more is added, and those past the new count go. A
 * text that fits one value drops its pieces from before. Called inside a storage transaction with the write of its column
 * (account.ts write, runs.ts start): a piece refused partway (a full storage) rolls the rest back too, never leaving a
 * marker that names pieces gone or a text half old and half new.
 */
export function storeText(sql: SqlStorage, owner: string, text: string): string {
  ensure(sql);
  if (bytesOf(text) <= VALUE_MOST) {
    sql.exec('DELETE FROM pieces WHERE owner = ?', owner);
    return text;
  }
  const held = new Map(sql.exec<{ n: number; data: string }>('SELECT n, data FROM pieces WHERE owner = ?', owner).toArray().map((p) => [p.n, p.data]));
  let n = 0;
  for (let at = 0; at < text.length; n++) {
    let end = Math.min(text.length, at + PIECE_CHARS);
    // Never between a high surrogate and its low one: the piece would hold half a character, which SQLite's UTF-8 can't.
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    const piece = text.slice(at, end);
    const was = held.get(n);
    if (was === undefined) sql.exec('INSERT INTO pieces (owner, n, data) VALUES (?, ?, ?)', owner, n, piece);
    else if (was !== piece) sql.exec('UPDATE pieces SET data = ? WHERE owner = ? AND n = ?', piece, owner, n);
    at = end;
  }
  if ([...held.keys()].some((k) => k >= n)) sql.exec('DELETE FROM pieces WHERE owner = ? AND n >= ?', owner, n);
  return `${PIECES_MARK}${n}`;
}

/** The text `owner`'s column `stored` stands for: itself, or its pieces joined. */
export function readText(sql: SqlStorage, owner: string, stored: string): string;
export function readText(sql: SqlStorage, owner: string, stored: string | null): string | null;
export function readText(sql: SqlStorage, owner: string, stored: string | null): string | null {
  if (stored === null || !stored.startsWith(PIECES_MARK)) return stored;
  ensure(sql);
  const parts = sql.exec<{ data: string }>('SELECT data FROM pieces WHERE owner = ? ORDER BY n', owner).toArray();
  const want = Number(stored.slice(PIECES_MARK.length));
  if (parts.length !== want) throw new Error(`${owner}: ${parts.length} of its ${want} pieces`);
  return parts.map((p) => p.data).join('');
}

/** `owner`'s pieces dropped (its text gone: a run's start save once archived). */
export function dropPieces(sql: SqlStorage, owner: string) {
  ensure(sql);
  sql.exec('DELETE FROM pieces WHERE owner = ?', owner);
}
