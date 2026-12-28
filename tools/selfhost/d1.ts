// The directory's move (HOR-8536, deploy/selfhost.md), both ways, line by line (live's is 3.9 GB: never read whole).
//   node tools/selfhost/d1.ts clean <export.sql> <import.sql>
//       Cloudflare's `wrangler d1 export` made ready for the box, where sqlite3 loads it straight into Miniflare's D1
//       file: SQLite's PRAGMAs, the transaction lines and Cloudflare's own `_cf_` tables and sqlite_sequence dropped.
//   node tools/selfhost/d1.ts dump <sqlite file> <out.sql>
//       The box's D1 (a consistent copy: `sqlite3 <file> ".backup 'copy'"`) as SQL that Cloudflare's D1 takes back
//       (the rollback): every statement under D1_STATEMENT_MOST, a value too long for one cut into pieces (inserted as a
//       marker, then appended a piece at a time, then the marker taken off; a blob by its hex, unhex()ed at the end), and
//       each table's row count in <out.sql>.counts.json, which `counts` checks the loaded database against.
//   node tools/selfhost/d1.ts query <counts.json>              the one query counting every table's rows
//   node tools/selfhost/d1.ts counts <counts.json> <answer.json>
//       that query's `wrangler d1 execute ... --json` answer against the dump's counts: exit 1 unless every table matches.
import { createReadStream, createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';

/** Workerd's and D1's longest statement is 100 KB; kept well under it. */
export const D1_STATEMENT_MOST = 90_000;
/** A long value's piece, before quoting (a quote doubles in SQL): at most twice this once quoted. */
const PIECE = 30_000;

/** Whether an export's line is one the box's D1 never takes. */
export function dropLine(line: string): boolean {
  return /^PRAGMA /i.test(line) || /^(BEGIN TRANSACTION|COMMIT);$/i.test(line) || /^(CREATE TABLE|INSERT INTO|DELETE FROM)\s+(IF NOT EXISTS\s+)?["`]?(_cf_|sqlite_sequence)/i.test(line);
}

/** An export made ready, as a string (the tests'; files go through `cleanFile`). */
export function cleanExport(sql: string): { text: string; kept: number; dropped: number } {
  let kept = 0;
  let dropped = 0;
  const out: string[] = [];
  for (const line of sql.split('\n')) {
    if (dropLine(line)) dropped++;
    else {
      out.push(line);
      if (line.trim()) kept++;
    }
  }
  return { text: out.join('\n'), kept, dropped };
}

async function cleanFile(input: string, output: string) {
  const out = createWriteStream(output);
  let kept = 0;
  let dropped = 0;
  for await (const line of createInterface({ input: createReadStream(input), crlfDelay: Infinity })) {
    if (dropLine(line)) dropped++;
    else {
      if (!out.write(`${line}\n`)) await new Promise<void>((done) => out.once('drain', () => done()));
      if (line.trim()) kept++;
    }
  }
  await new Promise<void>((done) => out.end(() => done()));
  return { kept, dropped };
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;
const text = (value: string) => `'${value.replace(/'/g, "''")}'`;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

/** A SQLite value as a literal. */
export function literal(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (value instanceof Uint8Array) return `X'${hex(value)}'`;
  return text(String(value));
}

/**
 * One row's statements: its INSERT, and where that would pass D1_STATEMENT_MOST, its long values put in by pieces.
 * `marker` names each long value's stand-in (unique in the dump).
 */
export function rowStatements(table: string, row: Record<string, unknown>, marker: () => string): string[] {
  const columns = Object.keys(row);
  const insert = (values: string[]) => `INSERT INTO ${ident(table)} (${columns.map(ident).join(', ')}) VALUES (${values.join(', ')});`;
  const whole = insert(columns.map((c) => literal(row[c])));
  if (whole.length <= D1_STATEMENT_MOST) return [whole];
  const values: string[] = [];
  const later: string[] = [];
  for (const column of columns) {
    const value = row[column];
    const lit = literal(value);
    if (lit.length <= 1_000 || (typeof value !== 'string' && !(value instanceof Uint8Array))) {
      values.push(lit);
      continue;
    }
    const mark = marker();
    values.push(text(mark));
    const body = value instanceof Uint8Array ? hex(value) : (value as string);
    const where = `WHERE substr(${ident(column)}, 1, ${mark.length}) = ${text(mark)}`;
    for (let at = 0; at < body.length; at += PIECE) later.push(`UPDATE ${ident(table)} SET ${ident(column)} = ${ident(column)} || ${text(body.slice(at, at + PIECE))} ${where};`);
    const whole = `substr(${ident(column)}, ${mark.length + 1})`;
    later.push(`UPDATE ${ident(table)} SET ${ident(column)} = ${value instanceof Uint8Array ? `unhex(${whole})` : whole} ${where};`);
  }
  const out = [insert(values), ...later];
  for (const statement of out) if (statement.length > D1_STATEMENT_MOST) throw new Error(`${table}: a statement of ${statement.length} characters even cut`);
  return out;
}

async function dumpFile(file: string, output: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  const out = createWriteStream(output);
  const write = async (line: string) => {
    if (!out.write(`${line}\n`)) await new Promise<void>((done) => out.once('drain', () => done()));
  };
  let n = 0;
  const marker = () => `~d2s-piece-${++n}~`;
  const counts: Record<string, number> = {};
  const tables = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all() as { name: string; sql: string }[];
  let statements = 0;
  let cut = 0;
  for (const { name, sql } of tables) {
    await write(`${sql};`);
    counts[name] = 0;
    for (const row of db.prepare(`SELECT * FROM ${ident(name)}`).iterate() as Iterable<Record<string, unknown>>) {
      const lines = rowStatements(name, row, marker);
      if (lines.length > 1) cut++;
      for (const line of lines) await write(line);
      statements += lines.length;
      counts[name]++;
    }
  }
  const rest = db.prepare("SELECT sql FROM sqlite_master WHERE type IN ('index', 'view', 'trigger') AND sql IS NOT NULL AND name NOT LIKE '_cf_%' AND tbl_name NOT LIKE '_cf_%' ORDER BY type, name").all() as { sql: string }[];
  for (const { sql } of rest) await write(`${sql};`);
  await new Promise<void>((done) => out.end(() => done()));
  db.close();
  writeFileSync(`${output}.counts.json`, JSON.stringify(counts));
  return { tables: tables.length, rows: Object.values(counts).reduce((a, b) => a + b, 0), statements, cut };
}

/**
 * Every table's rows counted, one statement a table (`SELECT '<t>' AS t, COUNT(*) AS n FROM <t>; ...`): D1 refuses one
 * compound SELECT over 36 tables ("too many terms in compound SELECT", the box's rehearsal, 24 Nov).
 */
export const countsQuery = (counts: Record<string, number>) => Object.keys(counts).map((t) => `SELECT ${text(t)} AS t, COUNT(*) AS n FROM ${ident(t)};`).join(' ');

/** A `wrangler d1 execute --json` answer of `countsQuery`: each statement's result set, table to rows. */
export const countsOf = (answer: { results: { t: string; n: number }[] }[]) => Object.fromEntries(answer.flatMap((set) => set.results.map((r) => [r.t, r.n])));

if (process.argv[1]?.endsWith('d1.ts')) {
  const [command, a, b] = process.argv.slice(2);
  if (command === 'clean' && a && b) console.log(JSON.stringify(await cleanFile(a, b)));
  else if (command === 'dump' && a && b) console.log(JSON.stringify(await dumpFile(a, b)));
  else if (command === 'query' && a) console.log(countsQuery(JSON.parse(readFileSync(a, 'utf8'))));
  else if (command === 'counts' && a && b) {
    const want = JSON.parse(readFileSync(a, 'utf8')) as Record<string, number>;
    const answer = JSON.parse(readFileSync(b, 'utf8')) as { results: { t: string; n: number }[] }[];
    const got = countsOf(answer);
    const differ = Object.keys(want).filter((t) => got[t] !== want[t]);
    console.log(JSON.stringify({ ok: differ.length === 0, tables: Object.keys(want).length, rows: Object.values(want).reduce((x, y) => x + y, 0), differ: differ.map((t) => `${t}: ${got[t] ?? 'missing'} of ${want[t]}`) }));
    process.exit(differ.length === 0 ? 0 : 1);
  } else {
    console.error('usage: node tools/selfhost/d1.ts clean <export.sql> <import.sql> | dump <sqlite> <out.sql> | query <counts.json> | counts <counts.json> <answer.json>');
    process.exit(2);
  }
}
