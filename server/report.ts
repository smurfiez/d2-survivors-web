// POST /api/report (HOR-510): a player's report from the game's REPORT form, filed as a Linear issue for triage.
// Open to the internet, so everything here assumes the worst of what comes in:
//
// - The body is capped as it streams (MAX_BODY), and must be JSON with exactly the fields below, each of its type,
//   length and allowed values (validateReport). Anything else is refused whole.
// - The screenshot must decode to a WebP or JPEG (read from its own bytes, not from what the client says) of at most
//   MAX_SCREENSHOT bytes.
// - What the player wrote goes into the issue only inside code fences longer than any run of backticks in it, so no
//   markdown, HTML, link, image or @mention in it ever renders (fenced); the title is one plain line.
// - Each address may send RATE_LIMIT reports an hour, and all of them together GLOBAL_LIMIT, counted in memory under a
//   salted hash of the address (the address itself is never kept, nor logged).
// - Answers are fixed JSON codes: nothing the client sent is echoed back, and no Linear error is passed on.
// - The Linear key comes from the environment (LINEAR_API_KEY) and is used only in the Authorization header of the
//   requests to Linear: never logged, never answered.
//
// This module is plain TypeScript over fetch and Web Crypto, so the tests drive it with a mocked Linear; main.ts puts it
// behind node:http.

export const REPORT_KINDS = ['bug', 'balance', 'idea'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** The context the game attaches, by key, each a block of plain text (shown to the player before it's sent). */
export const CONTEXT_KEYS = ['platform', 'run', 'build', 'gear', 'charsi', 'diagnostics'] as const;
export type ContextKey = (typeof CONTEXT_KEYS)[number];

export const LIMITS = {
  /** The player's text, in characters (after trimming). */
  text: 4000,
  /** A contact handle: @name or u/name. */
  contact: 32,
  /** Each context block, in characters; the diagnostics block (the log) gets more. */
  context: 3000,
  diagnostics: 12000,
  /** The screenshot, decoded. */
  screenshot: 1_000_000,
} as const;

/** The whole body: the screenshot's base64 (4/3 of its bytes) and room for the text and context. */
export const MAX_BODY = Math.ceil((LIMITS.screenshot * 4) / 3) + 64_000;
/** Reports an hour from one address, and from everyone together (Linear's quota, and triage's patience). */
export const RATE_LIMIT = 5;
export const GLOBAL_LIMIT = 60;
const HOUR = 3600_000;

/** A report as the game sends it (version 1). */
export interface ReportPayload {
  v: 1;
  kind: ReportKind;
  text: string;
  contact?: string;
  build: string;
  lang: 'en' | 'ko';
  platform: 'web' | 'desktop';
  context: Partial<Record<ContextKey, string>>;
  /** The game canvas as WebP (or JPEG where the browser can't write WebP), base64, without a data: prefix. */
  screenshot?: string;
}

/** A report that passed validateReport: its text cleaned, its screenshot decoded. */
export interface ValidReport {
  kind: ReportKind;
  text: string;
  contact: string | null;
  build: string;
  lang: 'en' | 'ko';
  platform: 'web' | 'desktop';
  context: Partial<Record<ContextKey, string>>;
  screenshot: { bytes: Uint8Array; type: 'image/webp' | 'image/jpeg' } | null;
}

const TOP_KEYS = new Set(['v', 'kind', 'text', 'contact', 'build', 'lang', 'platform', 'context', 'screenshot']);
/** @name (X) or u/name (Reddit): letters, digits, _ and -. */
const CONTACT = /^(?:@|u\/)?[A-Za-z0-9_-]{1,30}$/;
/**
 * The game's build line: "20261017.14 · 82066fb", "dev · 82066fb+", or a preview's at /next/, "preview
 * claude/online-into-batch ·2215f0dbf" (HOR-7661: its branch's slash and length refused every beta report).
 */
const BUILD = /^[A-Za-z0-9.+_\-/ ·]{1,80}$/;
/** A build line from the preview at /next/ (deploy/deploy.sh --preview labels it "preview <branch>"). */
export const fromPreview = (build: string) => build.startsWith('preview ');
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Text as it may go into the issue: newlines as \n, tabs kept, and every other control character, zero-width character,
 * bidirectional override and byte-order mark taken out (they could hide or reorder what triage reads).
 */
export function cleanText(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿￹-￻]/g, '')
    .normalize('NFC');
}

type Refusal = { error: string };

/** The report, checked field by field, or why it's refused (a fixed code, never the offending value). */
export function validateReport(raw: unknown): ValidReport | Refusal {
  if (!isPlainObject(raw)) return { error: 'not_an_object' };
  for (const key of Object.keys(raw)) if (!TOP_KEYS.has(key)) return { error: 'unknown_field' };
  if (raw.v !== 1) return { error: 'version' };
  if (typeof raw.kind !== 'string' || !(REPORT_KINDS as readonly string[]).includes(raw.kind)) return { error: 'kind' };
  if (typeof raw.text !== 'string' || raw.text.length > LIMITS.text * 2) return { error: 'text' };
  const text = cleanText(raw.text).trim();
  if (!text || [...text].length > LIMITS.text) return { error: 'text' };
  let contact: string | null = null;
  if (raw.contact !== undefined && raw.contact !== '') {
    if (typeof raw.contact !== 'string' || raw.contact.length > LIMITS.contact || !CONTACT.test(raw.contact.trim())) return { error: 'contact' };
    contact = raw.contact.trim();
  }
  if (typeof raw.build !== 'string' || !BUILD.test(raw.build)) return { error: 'build' };
  if (raw.lang !== 'en' && raw.lang !== 'ko') return { error: 'lang' };
  if (raw.platform !== 'web' && raw.platform !== 'desktop') return { error: 'platform' };
  if (!isPlainObject(raw.context)) return { error: 'context' };
  const context: Partial<Record<ContextKey, string>> = {};
  for (const [key, value] of Object.entries(raw.context)) {
    if (!(CONTEXT_KEYS as readonly string[]).includes(key)) return { error: 'context' };
    const cap = key === 'diagnostics' ? LIMITS.diagnostics : LIMITS.context;
    if (typeof value !== 'string' || value.length > cap) return { error: 'context' };
    context[key as ContextKey] = cleanText(value);
  }
  let screenshot: ValidReport['screenshot'] = null;
  if (raw.screenshot !== undefined) {
    const shot = raw.screenshot;
    if (typeof shot !== 'string' || shot.length > Math.ceil((LIMITS.screenshot * 4) / 3) + 4 || shot.length % 4 !== 0 || !BASE64.test(shot)) return { error: 'screenshot' };
    const bytes = fromBase64(shot);
    const type = imageType(bytes);
    if (!bytes || bytes.length > LIMITS.screenshot || !type) return { error: 'screenshot' };
    screenshot = { bytes, type };
  }
  return { kind: raw.kind as ReportKind, text, contact, build: raw.build, lang: raw.lang, platform: raw.platform, context, screenshot };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function fromBase64(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** WebP (RIFF....WEBP) or JPEG (FF D8 FF) by the file's own first bytes; anything else is no image of ours. */
export function imageType(bytes: Uint8Array | null): 'image/webp' | 'image/jpeg' | null {
  if (!bytes || bytes.length < 12) return null;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

// ---- The issue ----

const KIND_NAMES: Record<ReportKind, string> = { bug: 'Bug', balance: 'Balance', idea: 'Idea' };

/**
 * `text` as a fenced code block that nothing in it can close: a fence of backticks longer than its longest run of
 * them. Inside, Linear renders no markdown, HTML, link or mention. A line opening with +++ (the collapsible block's
 * fence) is moved a space in, so it can't close the block around it either.
 */
export function fenced(text: string) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  const body = text.replace(/^(\s*)\+\+\+/gm, '$1 +++');
  return `${fence}text\n${body}\n${fence}`;
}

/**
 * The issue's title: the kind and the text's first line, one plain line of at most 80 characters. Linear shows titles
 * as text, but they travel on (notifications, Slack), so @ < > and backticks are swapped for look-alikes that start no
 * mention, tag or code there.
 */
export function issueTitle(report: Pick<ValidReport, 'kind' | 'text'>) {
  const first = report.text.split('\n').find((line) => line.trim()) ?? '';
  const line = first
    .replace(/\s+/g, ' ')
    .replace(/@/g, '＠')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/`/g, 'ˋ')
    .trim();
  const chars = [...line];
  const short = chars.length > 72 ? `${chars.slice(0, 71).join('').trimEnd()}…` : line;
  return `[${KIND_NAMES[report.kind]}] ${short}`;
}

/** The issue's body: who and what in plain words, the player's text, the context collapsed, the screenshot. */
export function issueBody(report: ValidReport, screenshotUrl: string | null, screenshotFailed = false) {
  const lines = [
    `**${KIND_NAMES[report.kind]}** report from the game's REPORT form.`,
    '',
    `- Build: ${fenceInline(report.build)}`,
    ...(fromPreview(report.build) ? ['- Where: **the beta at /next/**, not the live game'] : []),
    `- Platform: ${report.platform === 'desktop' ? 'desktop app' : 'website'}`,
    `- Language: ${report.lang === 'ko' ? 'Korean' : 'English'}`,
    `- Contact: ${report.contact ? fenceInline(report.contact) : 'none'}`,
    '',
    '**What the player wrote**',
    '',
    fenced(report.text),
  ];
  const context = CONTEXT_KEYS.filter((key) => report.context[key]);
  if (context.length) {
    lines.push('', "+++ What's sent", '');
    for (const key of context) lines.push(`**${key}**`, '', fenced(report.context[key]!), '');
    lines.push('+++');
  }
  if (screenshotUrl) lines.push('', `![Screenshot](${screenshotUrl})`);
  else if (screenshotFailed) lines.push('', '_The screenshot could not be uploaded._');
  else lines.push('', '_No screenshot (the player left it out, or there was none)._');
  return lines.join('\n');
}

/** A short value (the build, the contact, both checked against their patterns) as inline code. */
function fenceInline(text: string) {
  return `\`${text.replace(/`/g, '')}\``;
}

// ---- Linear ----

export const LINEAR_API = 'https://api.linear.app/graphql';

/** Where reports are filed: the D2 Survivors project of your Linear team, in Backlog, labelled Player report, and Beta too when it came from the preview at /next/. */
export const LINEAR_DEFAULTS = {
  teamId: '00000000-0000-4000-8000-000000000001',
  projectId: '00000000-0000-4000-8000-000000000002',
  stateId: '00000000-0000-4000-8000-000000000003',
  labelId: '00000000-0000-4000-8000-000000000004',
  betaLabelId: '00000000-0000-4000-8000-000000000005',
};

export interface ReportConfig {
  /** The Linear API key (LINEAR_API_KEY). */
  apiKey: string;
  /** Linear's GraphQL endpoint; only a local http:// one may replace it, for testing. */
  apiUrl: string;
  teamId: string;
  projectId: string;
  stateId: string;
  labelId: string;
  /** The label a report from the beta at /next/ gets beside labelId (HOR-7661). */
  betaLabelId: string;
  /** Origins a browser may send from: the website's. The desktop app sends from its main process, with none. */
  origins: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The config from the environment; throws, naming the variable but never its value, when one is missing or wrong. */
export function readConfig(env: Record<string, string | undefined>): ReportConfig {
  const apiKey = env.LINEAR_API_KEY?.trim();
  if (!apiKey) throw new Error('LINEAR_API_KEY is not set');
  const apiUrl = env.REPORT_LINEAR_URL?.trim() || LINEAR_API;
  if (apiUrl !== LINEAR_API) {
    const url = new URL(apiUrl);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('REPORT_LINEAR_URL must be a local http:// URL');
  }
  const id = (name: string, fallback: string) => {
    const value = env[name]?.trim() || fallback;
    if (!UUID.test(value)) throw new Error(`${name} must be a Linear UUID`);
    return value;
  };
  return {
    apiKey,
    apiUrl,
    teamId: id('REPORT_LINEAR_TEAM', LINEAR_DEFAULTS.teamId),
    projectId: id('REPORT_LINEAR_PROJECT', LINEAR_DEFAULTS.projectId),
    stateId: id('REPORT_LINEAR_STATE', LINEAR_DEFAULTS.stateId),
    labelId: id('REPORT_LINEAR_LABEL', LINEAR_DEFAULTS.labelId),
    betaLabelId: id('REPORT_LINEAR_BETA_LABEL', LINEAR_DEFAULTS.betaLabelId),
    origins: (env.REPORT_ORIGINS ?? 'https://d2survivors.example')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };
}

const UPLOAD = `mutation ReportUpload($contentType: String!, $filename: String!, $size: Int!) {
  fileUpload(contentType: $contentType, filename: $filename, size: $size) { success uploadFile { uploadUrl assetUrl headers { key value } } }
}`;
const CREATE = `mutation ReportCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id } } }`;
const ATTACH = `mutation ReportAttach($input: AttachmentCreateInput!) { attachmentCreate(input: $input) { success } }`;

/** Linear's calls, each with its own timeout; values go in as GraphQL variables, never into the query text. */
export class Linear {
  private config: ReportConfig;
  private fetch: typeof fetch;
  constructor(config: ReportConfig, fetcher: typeof fetch) {
    this.config = config;
    this.fetch = fetcher;
  }

  private async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const response = await this.fetch(this.config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: this.config.apiKey },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new LinearError(`HTTP ${response.status}`);
    const json = (await response.json()) as { data?: T; errors?: unknown[] };
    if (json.errors?.length || !json.data) throw new LinearError('GraphQL error');
    return json.data;
  }

  /** Whether `url` may be Linear's storage: https, or a local http:// one while Linear itself is a local test's. */
  private storage(url: string) {
    if (/^https:\/\//.test(url)) return true;
    return this.config.apiUrl !== LINEAR_API && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
  }

  /** Uploads the screenshot to Linear's storage; its URL for the issue. */
  async upload(shot: NonNullable<ValidReport['screenshot']>): Promise<string> {
    const filename = shot.type === 'image/webp' ? 'screenshot.webp' : 'screenshot.jpg';
    const data = await this.graphql<{ fileUpload: { success: boolean; uploadFile: { uploadUrl: string; assetUrl: string; headers: { key: string; value: string }[] } | null } }>(UPLOAD, {
      contentType: shot.type,
      filename,
      size: shot.bytes.length,
    });
    const file = data.fileUpload.uploadFile;
    if (!data.fileUpload.success || !file || !this.storage(file.uploadUrl) || !this.storage(file.assetUrl)) throw new LinearError('upload refused');
    const headers: Record<string, string> = { 'Content-Type': shot.type, 'Cache-Control': 'public, max-age=31536000' };
    for (const { key, value } of file.headers) headers[key] = value;
    const put = await this.fetch(file.uploadUrl, { method: 'PUT', headers, body: shot.bytes as Uint8Array<ArrayBuffer>, signal: AbortSignal.timeout(15_000) });
    if (!put.ok) throw new LinearError(`upload HTTP ${put.status}`);
    return file.assetUrl;
  }

  /** Files the issue, labelled Beta too when `beta` (a report from the preview at /next/); its id. */
  async create(title: string, description: string, beta = false): Promise<string> {
    const { teamId, projectId, stateId, labelId, betaLabelId } = this.config;
    const labelIds = beta ? [labelId, betaLabelId] : [labelId];
    const data = await this.graphql<{ issueCreate: { success: boolean; issue: { id: string } | null } }>(CREATE, {
      input: { teamId, projectId, stateId, labelIds, title, description },
    });
    if (!data.issueCreate.success || !data.issueCreate.issue) throw new LinearError('issue refused');
    return data.issueCreate.issue.id;
  }

  /** The screenshot in the issue's attachments too, beside its picture in the body. */
  async attach(issueId: string, url: string) {
    await this.graphql(ATTACH, { input: { issueId, url, title: 'Screenshot' } });
  }
}

/** A failed call to Linear: its message is ours (a status, a stage), never Linear's text or anything of the key. */
export class LinearError extends Error {}

// ---- The rate limit ----

/**
 * Sliding-hour counts per address, under a SHA-256 of a random salt made as the process starts and the address: the
 * address itself is never kept, and the hashes mean nothing once the process ends.
 */
export class RateLimit {
  private hits = new Map<string, number[]>();
  private all: number[] = [];
  private salt = crypto.getRandomValues(new Uint8Array(16));
  private perAddress: number;
  private overall: number;
  constructor(perAddress = RATE_LIMIT, overall = GLOBAL_LIMIT) {
    this.perAddress = perAddress;
    this.overall = overall;
  }

  private async key(address: string) {
    const bytes = new Uint8Array([...this.salt, ...new TextEncoder().encode(address)]);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Counts a request from `address`; false once it has had its hour's share. */
  async take(address: string, now: number) {
    const key = await this.key(address);
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < HOUR);
    if (recent.length >= this.perAddress) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    // Old entries go now and then, so the map stays small however many addresses come.
    if (this.hits.size > 5000) for (const [k, times] of this.hits) if (times.every((at) => now - at >= HOUR)) this.hits.delete(k);
    return true;
  }

  /** Counts a report about to go to Linear; false once everyone together has had the hour's share. */
  takeOverall(now: number) {
    this.all = this.all.filter((at) => now - at < HOUR);
    if (this.all.length >= this.overall) return false;
    this.all.push(now);
    return true;
  }

  /** How many addresses it holds counts for (for the tests). */
  get size() {
    return this.hits.size;
  }
}

// ---- The handler ----

export interface ReportRequest {
  method: string;
  /** The path, without the query. */
  path: string;
  /** The client's address (main.ts: Caddy's X-Forwarded-For, trusted only from loopback). */
  address: string;
  headers: { contentType?: string; contentLength?: string; origin?: string; fetchSite?: string };
  body: AsyncIterable<Uint8Array>;
}

export interface ReportResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface HandlerDeps {
  fetch: typeof fetch;
  now(): number;
  /** One line to the service's log: never the key, the address or what the player wrote. */
  log(line: string): void;
  limit?: RateLimit;
}

export const PATH = '/api/report';

/** The answer: a fixed code, and headers that keep the browser from reading it as anything but JSON. */
function answer(status: number, code: string, extra: Record<string, string> = {}): ReportResponse {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      ...extra,
    },
    body: JSON.stringify(status < 300 ? { ok: true } : { error: code }),
  };
}

/** Reads the body up to `max` bytes; null once it's more (the rest is not read). */
export async function readBody(body: AsyncIterable<Uint8Array>, max: number): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** The endpoint: every request in, one fixed answer out. */
export function reportHandler(config: ReportConfig, deps: HandlerDeps) {
  const linear = new Linear(config, deps.fetch);
  const limit = deps.limit ?? new RateLimit();
  return async (request: ReportRequest): Promise<ReportResponse> => {
    if (request.path !== PATH) return answer(404, 'not_found');
    if (request.method !== 'POST') return answer(405, 'method', { Allow: 'POST' });
    // Browsers only from the website itself; the desktop app's main process sends no Origin. No CORS is answered, so
    // no other site's page can send one either.
    const { origin, fetchSite, contentType, contentLength } = request.headers;
    if (origin !== undefined && !config.origins.includes(origin)) return answer(403, 'origin');
    if (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none') return answer(403, 'origin');
    if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(contentType?.trim() ?? '')) return answer(415, 'content_type');
    if (!(await limit.take(request.address, deps.now()))) return answer(429, 'rate_limited', { 'Retry-After': '3600' });
    if (contentLength !== undefined && !(/^\d{1,9}$/.test(contentLength) && Number(contentLength) <= MAX_BODY)) return answer(413, 'too_large');
    const bytes = await readBody(request.body, MAX_BODY);
    if (!bytes) return answer(413, 'too_large');
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return answer(400, 'malformed');
    }
    const report = validateReport(raw);
    if ('error' in report) return answer(400, report.error);
    if (!limit.takeOverall(deps.now())) return answer(429, 'busy', { 'Retry-After': '3600' });
    try {
      let shotUrl: string | null = null;
      let shotFailed = false;
      if (report.screenshot) {
        try {
          shotUrl = await linear.upload(report.screenshot);
        } catch (error) {
          shotFailed = true;
          deps.log(`report: screenshot upload failed (${reason(error)})`);
        }
      }
      const id = await linear.create(issueTitle(report), issueBody(report, shotUrl, shotFailed), fromPreview(report.build));
      if (shotUrl) await linear.attach(id, shotUrl).catch((error) => deps.log(`report: attachment failed (${reason(error)})`));
      deps.log(`report: filed a ${report.kind} report (${report.platform}, ${report.lang})`);
      return answer(202, 'ok');
    } catch (error) {
      deps.log(`report: Linear refused the issue (${reason(error)})`);
      return answer(502, 'upstream');
    }
  };
}

/** Why a call failed, in our own words only: a LinearError's stage, else the error's kind (TimeoutError, TypeError). */
function reason(error: unknown) {
  if (error instanceof LinearError) return error.message;
  return error instanceof Error ? error.name : 'unknown';
}
