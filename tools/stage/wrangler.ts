/**
 * What the stage reads of a checkout's online/wrangler.toml (HOR-7871): one environment's vars and bindings, so the
 * stage's server runs each commit with that commit's own settings (a queue's consumers, a var added, a bucket bound),
 * as its deploy would. A reader of the file's own shape, not all of TOML: tables, arrays of tables, keys with strings,
 * numbers, booleans, arrays and inline tables, and comments.
 */

export type Value = string | number | boolean | Value[] | { [key: string]: Value };
type Table = { [key: string]: Value };

/** One value as written: a string, a number, a boolean, an array or an inline table. Its end where it stops. */
function readValue(text: string, from: number): [Value, number] {
  let i = from;
  const skip = () => {
    while (i < text.length && /[\s,]/.test(text[i])) i++;
  };
  skip();
  const c = text[i];
  if (c === '"' || c === "'") {
    let out = '';
    i++;
    while (i < text.length && text[i] !== c) {
      if (c === '"' && text[i] === '\\') {
        const n = text[++i];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
      } else out += text[i];
      i++;
    }
    return [out, i + 1];
  }
  if (c === '[') {
    const list: Value[] = [];
    i++;
    for (;;) {
      skip();
      while (text[i] === '#') {
        while (i < text.length && text[i] !== '\n') i++;
        skip();
      }
      if (text[i] === ']') return [list, i + 1];
      const [v, end] = readValue(text, i);
      list.push(v);
      i = end;
    }
  }
  if (c === '{') {
    const table: Table = {};
    i++;
    for (;;) {
      skip();
      if (text[i] === '}') return [table, i + 1];
      const eq = text.indexOf('=', i);
      const key = text.slice(i, eq).trim().replace(/^["']|["']$/g, '');
      const [v, end] = readValue(text, eq + 1);
      table[key] = v;
      i = end;
    }
  }
  const m = /^[^\s,\]}#]+/.exec(text.slice(i));
  const word = m ? m[0] : '';
  i += word.length;
  if (word === 'true') return [true, i];
  if (word === 'false') return [false, i];
  const n = Number(word.replace(/_/g, ''));
  return [Number.isNaN(n) ? word : n, i];
}

/** The file read into nested tables (an array of tables a list). */
export function readToml(text: string): Table {
  const root: Table = {};
  let here: Table = root;
  const walk = (path: string[], array: boolean) => {
    let t: Table = root;
    path.forEach((part, k) => {
      const last = k === path.length - 1;
      if (last && array) {
        const list = (t[part] ??= []) as Table[];
        const fresh: Table = {};
        list.push(fresh);
        t = fresh;
        return;
      }
      const at = t[part];
      if (Array.isArray(at)) t = at[at.length - 1] as Table;
      else t = (t[part] ??= {}) as Table;
    });
    return t;
  };
  let i = 0;
  while (i < text.length) {
    const nl = text.indexOf('\n', i);
    const lineEnd = nl < 0 ? text.length : nl;
    const line = text.slice(i, lineEnd).trim();
    if (!line || line.startsWith('#')) {
      i = lineEnd + 1;
      continue;
    }
    const header = /^\[\[\s*([^\]]+?)\s*\]\]|^\[\s*([^\]]+?)\s*\]/.exec(line);
    if (header) {
      here = walk((header[1] ?? header[2]).split('.').map((p) => p.trim()), !!header[1]);
      i = lineEnd + 1;
      continue;
    }
    const eq = text.indexOf('=', i);
    const key = text.slice(i, eq).trim().replace(/^["']|["']$/g, '');
    const [value, end] = readValue(text, eq + 1);
    // A dotted key (`triggers.crons = ...`) as nested tables.
    const parts = key.split('.');
    let t = here;
    for (const p of parts.slice(0, -1)) t = (t[p] ??= {}) as Table;
    t[parts[parts.length - 1]] = value;
    const after = text.indexOf('\n', end);
    i = after < 0 ? text.length : after + 1;
  }
  return root;
}

export interface Settings {
  vars: Record<string, string>;
  d1: string[];
  objects: { name: string; className: string }[];
  buckets: string[];
  producers: string[];
  consumer: { maxBatchSize: number; maxConcurrency: number; maxRetries: number } | null;
  email: string[];
  crons: string[];
}

/** One environment's settings (`staging`, `candidate`, `live`; the top level for none), as wrangler reads them. */
export function settingsOf(text: string, env: string | null): Settings {
  const all = readToml(text);
  const top = (env ? ((all.env as Table)?.[env] as Table) : all) ?? {};
  const list = (v: Value | undefined) => (Array.isArray(v) ? (v as Table[]) : []);
  const objects = (top.durable_objects as Table | undefined)?.bindings;
  const queues = (top.queues as Table | undefined) ?? {};
  const consumer = list(queues.consumers)[0];
  return {
    vars: Object.fromEntries(Object.entries((top.vars as Table) ?? {}).map(([k, v]) => [k, String(v)])),
    d1: list(top.d1_databases).map((d) => String(d.binding)),
    objects: list(objects).map((o) => ({ name: String(o.name), className: String(o.class_name) })),
    buckets: list(top.r2_buckets).map((b) => String(b.binding)),
    producers: list(queues.producers).map((p) => String(p.binding)),
    consumer: consumer ? { maxBatchSize: Number(consumer.max_batch_size ?? 10), maxConcurrency: Number(consumer.max_concurrency ?? 1), maxRetries: Number(consumer.max_retries ?? 3) } : null,
    email: list(top.send_email).map((e) => String(e.name)),
    crons: ((top.triggers as Table | undefined)?.crons as string[] | undefined) ?? [],
  };
}
