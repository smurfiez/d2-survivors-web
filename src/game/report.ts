// REPORT (HOR-510): a player's bug, balance note or idea, sent with the run's context to POST /api/report
// (server/report.ts), which files it in GitHub Issues for triage. Pressing REPORT (the Esc menu, the death and victory
// screens, Options) captures the game canvas first, then opens this form over the screen: a kind, one free text box in
// any language, an optional contact handle, the screenshot's thumbnail with a tick box to leave it out, and "What's
// sent", every line of the context, collapsed. Plain DOM, as Transfer Save is.
//
// The website posts to its own /api/report; the desktop app's page can't leave app:// (desktop/main.ts stayOffline),
// so its main process posts it (desktop/report.ts). A report that can't go now (offline, the server down or busy)
// waits in localStorage and goes the next time the game opens. Nothing else is sent: no save file, and the contact
// only as typed.
import { LIMITS, MAX_BODY, REPORT_KINDS, validateReport, type ContextKey, type ReportKind, type ReportPayload } from '../../server/report.ts';
import { BUILD } from './build.ts';
import { keyLabel, TOUCH } from './config.ts';
import { diagnostics, diagnosticsReport } from './diagnostics.ts';
import { language, serverLanguage, tr } from './lang/index.ts';
import { makeRoomForSave } from './saveTrouble.ts';
import './report.css';

export type ReportContext = Partial<Record<ContextKey, string>>;

const KIND_LABELS: Record<ReportKind, string> = { bug: 'Bug', balance: 'Balance', idea: 'Idea' };

// ---- The screenshot ----

/** The longest side a screenshot keeps: enough to read the HUD, small enough for the 1 MB cap. */
const SHOT_SIDE = 1280;

/**
 * `canvas` as WebP (JPEG where the browser can't write WebP: Safari), scaled down and its quality lowered until it fits
 * the server's cap; null if it never does or the canvas can't be read.
 */
export async function encodeShot(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const [side, quality] of [
    [SHOT_SIDE, 0.82],
    [SHOT_SIDE, 0.6],
    [960, 0.6],
    [640, 0.5],
  ] as const) {
    const scale = Math.min(1, side / Math.max(canvas.width, canvas.height));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(canvas.width * scale));
    out.height = Math.max(1, Math.round(canvas.height * scale));
    const g = out.getContext('2d');
    if (!g) return null;
    g.drawImage(canvas, 0, 0, out.width, out.height);
    let blob = await toBlob(out, 'image/webp', quality);
    if (blob && blob.type !== 'image/webp') blob = await toBlob(out, 'image/jpeg', quality);
    if (blob && blob.size <= LIMITS.screenshot) return blob;
  }
  return null;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** The blob's bytes as base64, without the data: prefix. */
async function blobBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// ---- Context ----

/** The platform block: web or desktop, the OS and browser, the language, the screen. */
export function platformContext(): string {
  const desktop = location.protocol === 'app:';
  const agent = navigator.userAgent;
  const os = /Windows/.test(agent) ? 'Windows' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? (navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS') : /Android/.test(agent) ? 'Android' : /Linux/.test(agent) ? 'Linux' : 'other';
  return [
    `app: ${desktop ? 'desktop' : `web (${location.host})`}`,
    `os: ${os}`,
    `browser: ${agent}`,
    `language: ${language()} (browser ${navigator.language})`,
    `touch: ${navigator.maxTouchPoints > 0 ? 'yes' : 'no'}`,
  ].join('\n');
}

/**
 * The contact as the server takes it, the handle alone (HOR-5511): the box's hint and its refusal write the network
 * beside the handle, "@name (X)", so a player who copies them gets "(X)" or "(Reddit)" taken off rather than refused.
 */
export const contactHandle = (typed: string) => typed.trim().replace(/\s*\((?:x|twitter|reddit)\)$/i, '');

/** The report as it goes, from the form's fields and the context. */
export function reportPayload(fields: { kind: ReportKind; text: string; contact: string }, context: ReportContext, screenshot: string | null): ReportPayload {
  return {
    v: 1,
    kind: fields.kind,
    text: fields.text.trim().slice(0, LIMITS.text),
    ...(contactHandle(fields.contact) && { contact: contactHandle(fields.contact) }),
    build: BUILD.replace(/^Build /, '').slice(0, 40),
    lang: serverLanguage(),
    platform: location.protocol === 'app:' ? 'desktop' : 'web',
    context: clipContext(context),
    ...(screenshot && { screenshot }),
  };
}

/** The body's size as the server counts it: its JSON in UTF-8 bytes. */
export const bodyBytes = (payload: ReportPayload) => new TextEncoder().encode(JSON.stringify(payload)).length;

/** The line that starts a block's cut, so triage reads that something was left out to fit (HOR-7661). */
export const CUT_MARK = '(cut to fit the report)';

/**
 * The payload cut to fit the server's whole-body cap (HOR-7661), never the player's text: MAX_BODY leaves 64 KB beside a
 * full screenshot, and text and context in Korean (3 bytes a character) at their caps can pass it. The least useful
 * goes first: the log's oldest lines, then the other blocks from their ends (the run's line last), each down to a
 * floor; the screenshot only if that's still not enough. A cut block says so (CUT_MARK). A payload that fits comes
 * back as it was.
 */
export function fitPayload(payload: ReportPayload, max = MAX_BODY): ReportPayload {
  let over = bodyBytes(payload) - max;
  if (over <= 0) return payload;
  const context = { ...payload.context };
  const fitted = () => ({ ...payload, context });
  for (const key of CUT_ORDER) {
    while (over > 0 && context[key] !== undefined) {
      const cut = cutBlock(key, context[key]!, over);
      if (cut === null) break;
      context[key] = cut;
      over = bodyBytes(fitted()) - max;
    }
    if (over <= 0) return fitted();
  }
  const { screenshot: _, ...without } = fitted();
  diagnostics.note('warn', 'report: the screenshot left out, the report too large with it');
  return without;
}

/** Which blocks give way, in order: the log first, the run's one line last. */
const CUT_ORDER: ContextKey[] = ['diagnostics', 'gear', 'charsi', 'build', 'platform', 'run'];
/** The diagnostics' log under its facts (diagnostics.ts report). */
const LOG_HEAD = '\nLast errors and warnings:\n';
/** What a block keeps at least, in characters. */
const CUT_FLOOR = 400;

/**
 * `text` with at least `bytes` bytes less (one character is at least one), or null once it's at its floor. The log
 * loses its oldest lines (those after its facts, which stay while they can); any other block its end.
 */
function cutBlock(key: ContextKey, text: string, bytes: number): string | null {
  // What's left of the block, without the marks an earlier cut added (or each cut would put them back as it took).
  const marked = text.startsWith(CUT_MARK);
  const body = marked ? text.slice(CUT_MARK.length + 1, key === 'diagnostics' ? undefined : -1) : text;
  if (body.length <= CUT_FLOOR) return null;
  const drop = Math.min(body.length - CUT_FLOOR, Math.max(bytes, 64));
  if (key === 'diagnostics') {
    const log = body.indexOf(LOG_HEAD);
    const from = log >= 0 && body.length - (log + LOG_HEAD.length) > drop ? log + LOG_HEAD.length : 0;
    // Whole lines from the oldest on, past what has to go.
    const end = body.indexOf('\n', from + drop);
    const rest = end < 0 ? body.slice(from + drop) : body.slice(end + 1);
    return `${CUT_MARK}\n${whole(body.slice(0, from) + rest)}`;
  }
  return `${CUT_MARK}\n${whole(body.slice(0, body.length - drop))}…`;
}

/** No half of a surrogate pair left at either end of a cut (it would go as a 6-byte escape). */
const whole = (text: string) => text.replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, '');

/**
 * Each block cut to the server's cap: the log loses its oldest lines, keeping its facts and its newest (HOR-7661: it kept
 * only its end, so a long run's report lost the facts), the rest their end.
 */
function clipContext(context: ReportContext): ReportContext {
  const out: ReportContext = {};
  for (const [key, value] of Object.entries(context) as [ContextKey, string][]) {
    const cap = key === 'diagnostics' ? LIMITS.diagnostics : LIMITS.context;
    if (value.length <= cap) out[key] = value;
    else if (key === 'diagnostics') out[key] = cutBlock(key, value, value.length - cap + CUT_MARK.length + 1) ?? value.slice(-cap);
    else out[key] = `${value.slice(0, cap - 1)}…`;
  }
  return out;
}

// ---- Sending, and the queue ----

/** The website's endpoint, on its own origin. */
const ENDPOINT = '/api/report';

export type SendResult = 'sent' | 'queued' | 'refused' | 'failed';

/** How a send went, and for a refusal the server's code ({"error":"<code>"}), or null when the answer had none. */
export interface SendOutcome {
  result: SendResult;
  code: string | null;
}

/** The desktop app's bridge (desktop/preload.ts): the main process posts it. */
const desktopBridge = () => (globalThis as { d2app?: { report?(body: string): Promise<{ status: number | null; error?: string | null }> } }).d2app?.report ?? null;

/** The server's refusal code from its answer's body, or null when the body isn't one of its fixed answers. */
export const refusalCode = (body: string) => /^\{"error":"([a-z_]{1,32})"\}$/.exec(body.trim())?.[1] ?? null;

/** Posts `body`; the answer's status (null when nothing came back: offline, a timeout) and its refusal code. */
async function post(body: string): Promise<{ status: number | null; code: string | null }> {
  const bridge = desktopBridge();
  try {
    if (bridge) {
      const answer = await bridge(body);
      return { status: answer.status, code: answer.error ?? null };
    }
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    const code = response.ok ? null : refusalCode(await response.text().catch(() => ''));
    return { status: response.status, code };
  } catch {
    return { status: null, code: null };
  }
}

/** Whether a send that got `status` is worth trying again later: no answer, the server busy or down. */
const retryable = (status: number | null) => status === null || status === 429 || status >= 500;

export const QUEUE_KEY = 'd2s:report-queue';
/** At most this many wait, each for at most a week and this many launches. */
const QUEUE_MAX = 3;
const QUEUE_DAYS = 7;
const QUEUE_TRIES = 5;

interface Queued {
  at: number;
  tries: number;
  body: string;
}

function readQueue(): Queued[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((q): q is Queued => !!q && typeof q.at === 'number' && typeof q.tries === 'number' && typeof q.body === 'string');
  } catch {
    return [];
  }
}

/** Writes the queue; false where storage refuses (full, or none). */
function writeQueue(queue: Queued[]) {
  try {
    if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    else localStorage.removeItem(QUEUE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps a report for the next launch, the oldest giving way past QUEUE_MAX. Where storage is too full for its
 * screenshot, it waits without it; false if even that won't fit.
 */
export function queueReport(payload: ReportPayload, now = Date.now()) {
  const queue = readQueue();
  const keep = (body: string) => writeQueue([...queue, { at: now, tries: 0, body }].slice(-QUEUE_MAX));
  if (keep(JSON.stringify(payload))) return true;
  const { screenshot: _, ...without } = payload;
  return keep(JSON.stringify(without));
}

/**
 * Room for the save (HOR-1254): the queue shares its localStorage quota, and on Safari, which counts it as UTF-16 against
 * 5 MB, a queued screenshot of about 1.4 M characters takes over a quarter of it. When storage refuses the save, the
 * queued reports' screenshots give way first, each report waiting on without it; then, if that's not enough, the queue.
 * Each says whether it freed anything.
 */
export function dropQueuedScreenshots() {
  const queue = readQueue();
  let dropped = 0;
  const lighter = queue.map((q) => {
    try {
      const payload = JSON.parse(q.body) as Partial<ReportPayload>;
      if (payload.screenshot === undefined) return q;
      const { screenshot: _, ...without } = payload;
      dropped++;
      return { ...q, body: JSON.stringify(without) };
    } catch {
      return q;
    }
  });
  if (!dropped || !writeQueue(lighter)) return false;
  diagnostics.note('warn', `report queue: ${dropped} screenshot(s) dropped to make room for the save`);
  return true;
}

export function dropQueue() {
  const waiting = readQueue().length;
  if (!waiting || !writeQueue([])) return false;
  diagnostics.note('warn', `report queue: ${waiting} report(s) dropped to make room for the save`);
  return true;
}

/**
 * Sends `payload` now, or queues it for the next launch if it can't go yet. A refusal goes in the diagnostics with its
 * status and code (HOR-7661: one refused from outside the service, with no code, was seen only as "refused").
 */
export async function sendReport(payload: ReportPayload): Promise<SendOutcome> {
  const { status, code } = await post(JSON.stringify(payload));
  if (status !== null && status >= 200 && status < 300) return { result: 'sent', code: null };
  if (!retryable(status)) {
    diagnostics.note('warn', `report refused: ${status} ${code ?? '(no code)'}${payload.screenshot ? ', with a screenshot' : ''}`);
    return { result: 'refused', code };
  }
  return { result: queueReport(payload) ? 'queued' : 'failed', code: null };
}

let flushing = false;

/**
 * Sends the reports waiting from before (main.ts, as the game opens, and when the browser comes back online): each
 * one sent or refused leaves the queue, the rest wait again, until a week or QUEUE_TRIES launches have passed.
 */
export async function flushReports(now = Date.now()) {
  if (flushing) return;
  flushing = true;
  try {
    const waiting = readQueue().filter((q) => now - q.at < QUEUE_DAYS * 86_400_000 && q.tries < QUEUE_TRIES);
    if (!waiting.length) return void writeQueue([]);
    const kept: Queued[] = [];
    for (const q of waiting) {
      const { status } = await post(q.body);
      if (retryable(status)) kept.push({ ...q, tries: q.tries + 1 });
    }
    // Reports queued while these were going stay too.
    const added = readQueue().filter((q) => !waiting.some((w) => w.at === q.at && w.body === q.body));
    writeQueue([...kept, ...added].slice(-QUEUE_MAX));
  } finally {
    flushing = false;
  }
}

/** Sends what waits now, and whenever the browser comes back online. */
export function installReportQueue() {
  makeRoomForSave(dropQueuedScreenshots, dropQueue);
  void flushReports();
  addEventListener('online', () => void flushReports());
}

// ---- The form ----

export interface ReportOpen {
  /** The game canvas as REPORT was pressed, or null (no run, or it can't be read). */
  canvas: HTMLCanvasElement | null;
  /** The context blocks, read as REPORT was pressed (the diagnostics are added here). */
  context: ReportContext;
}

/** What the form's messages say, by how the send went (a refusal by its cause: refusalText). */
const RESULT_TEXT: Record<Exclude<SendResult, 'refused'>, string> = {
  sent: 'Thanks, sent.',
  queued: "Couldn't reach the server: it will be sent the next time the game opens.",
  failed: "Couldn't send it, and there's no room to keep it for later.",
};

/**
 * What a refusal says, by the server's code (HOR-7661: every refusal said to shorten the text). The text the form sends
 * is cut to its cap, so the text's own refusal is one with nothing readable left (only control or zero-width
 * characters); only a screenshot's asks to leave it out. Every other one, a code or none (refused before the service),
 * says the text isn't why.
 */
export function refusalText(code: string | null, withScreenshot: boolean): string {
  if (code === 'text') return 'Write a few words first.';
  if (code === 'contact') return 'A contact is @name (X) or u/name (Reddit).';
  if (withScreenshot && (code === 'screenshot' || code === 'too_large')) return 'The screenshot was refused. Leave it out and try again.';
  return 'The server refused the report, and not for its text. Try again later, or copy the diagnostics and open an issue on GitHub.';
}

/**
 * How long the form stays up after a send before it closes itself (HOR-1287), in ms: long enough to read its thanks, then
 * back to the game. A report kept for later stays open, since its line says when it will go; so does one refused or
 * failed, to try again.
 */
export function closesAfter(result: SendResult): number | null {
  return result === 'sent' ? SENT_CLOSE_MS : null;
}
const SENT_CLOSE_MS = 1500;

export class ReportForm {
  private root = div('overlay hidden', 'report');
  private kinds = div('kinds');
  private kindButtons = new Map<ReportKind, HTMLButtonElement>();
  private kind: ReportKind = 'bug';
  private text = document.createElement('textarea');
  private count = tag('p', 'count');
  private contact = document.createElement('input');
  private shotRow = tag('label', 'shot');
  private thumb = document.createElement('img');
  private include = document.createElement('input');
  private sentList = document.createElement('pre');
  private message = tag('p', 'message');
  private sendButton = button('Send', () => void this.send());
  private context: ReportContext = {};
  private shot: Blob | null = null;
  private thumbUrl = '';
  /** Bumped on every open, so a screenshot or diagnostics still on their way from an older one never show. */
  private version = 0;
  private sending = false;
  private onClose: (() => void) | null = null;
  private keys = (e: KeyboardEvent) => this.key(e);

  constructor() {
    for (const kind of REPORT_KINDS) {
      const b = button(KIND_LABELS[kind], () => this.pick(kind));
      b.setAttribute('role', 'radio');
      this.kindButtons.set(kind, b);
      this.kinds.append(b);
    }
    this.kinds.setAttribute('role', 'radiogroup');
    this.text.maxLength = LIMITS.text;
    this.text.rows = 6;
    // The DOM's translation leaves text boxes alone (lang/dom.ts): their placeholders go through tr() here.
    this.text.placeholder = tr('What happened, or what would you change? Any language is fine.');
    this.text.oninput = () => this.recount();
    this.contact.type = 'text';
    this.contact.maxLength = 31;
    this.contact.autocomplete = 'off';
    this.contact.spellcheck = false;
    this.contact.placeholder = tr('X (@name) or Reddit (u/name), only if you want a reply');
    this.include.type = 'checkbox';
    this.include.checked = true;
    this.thumb.alt = 'Screenshot';
    this.shotRow.append(this.thumb, this.include, tag('span', '', 'Include the screenshot'));
    this.sentList.dataset.noTranslate = '';
    const details = document.createElement('details');
    details.append(tag('summary', '', "What's sent"), this.sentList);
    const view = div('report-view');
    view.append(
      tag('h2', '', 'Report'),
      tag('p', 'hint', 'A bug, a balance note or an idea, with your run attached.'),
      this.kinds,
      this.text,
      this.count,
      this.contact,
      this.shotRow,
      details,
      this.message,
      actions(this.sendButton, button(keyLabel('Close', 'Esc'), () => this.close())),
    );
    this.root.append(view);
    document.body.append(this.root);
  }

  get open() {
    return !this.root.classList.contains('hidden');
  }

  /** Opens the form with what REPORT captured; `onClose` runs once it's closed. */
  show(what: ReportOpen, onClose?: () => void) {
    const version = ++this.version;
    this.onClose = onClose ?? null;
    this.context = { ...what.context };
    this.setMessage('', '');
    this.sendButton.disabled = false;
    this.pick(this.kind);
    this.recount();
    this.setShot(null);
    this.shotRow.classList.add('hidden');
    this.include.checked = true;
    this.renderSent();
    this.root.classList.remove('hidden');
    // Capture phase, ahead of every screen's own keys: typing M mustn't mute the game, nor Enter start a run behind it.
    addEventListener('keydown', this.keys, true);
    // A phone's keyboard would cover the form before it's read: there, a tap on the box brings it.
    if (!TOUCH) this.text.focus();
    if (what.canvas)
      void encodeShot(what.canvas).then((blob) => {
        if (version !== this.version || !blob) return;
        this.setShot(blob);
        this.shotRow.classList.remove('hidden');
      });
    void diagnosticsReport().then((text) => {
      if (version !== this.version) return;
      this.context.diagnostics = text;
      this.renderSent();
    });
  }

  close() {
    if (!this.open) return;
    this.version++;
    this.root.classList.add('hidden');
    removeEventListener('keydown', this.keys, true);
    this.setShot(null);
    const onClose = this.onClose;
    this.onClose = null;
    onClose?.();
  }

  private key(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.code === 'Escape') {
      e.preventDefault();
      this.close();
    } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void this.send();
    }
  }

  private pick(kind: ReportKind) {
    this.kind = kind;
    for (const [k, b] of this.kindButtons) {
      b.classList.toggle('chosen', k === kind);
      b.setAttribute('aria-checked', String(k === kind));
    }
  }

  private recount() {
    this.count.textContent = `${[...this.text.value].length} / ${LIMITS.text}`;
  }

  private setShot(blob: Blob | null) {
    if (this.thumbUrl) URL.revokeObjectURL(this.thumbUrl);
    this.shot = blob;
    this.thumbUrl = blob ? URL.createObjectURL(blob) : '';
    if (this.thumbUrl) this.thumb.src = this.thumbUrl;
    else this.thumb.removeAttribute('src');
  }

  /** "What's sent": every block of the context, as text (never markup). */
  private renderSent() {
    const blocks = Object.entries(this.context).map(([key, value]) => `== ${key} ==\n${value}`);
    this.sentList.textContent = blocks.join('\n\n') || '…';
  }

  private async send() {
    if (this.sending) return;
    const fields = { kind: this.kind, text: this.text.value, contact: this.contact.value };
    if (!fields.text.trim()) return this.setMessage('Write a few words first.', 'error');
    const screenshot = this.shot && this.include.checked ? await blobBase64(this.shot) : null;
    // Cut to the server's whole-body cap, the text untouched (HOR-7661).
    const payload = fitPayload(reportPayload(fields, this.context, screenshot));
    // The server's own checks, so a refusal is said here, in the player's language, rather than after the round trip.
    const checked = validateReport(payload);
    if ('error' in checked) return this.setMessage(refusalText(checked.error, !!payload.screenshot), 'error');
    this.sending = true;
    this.sendButton.disabled = true;
    this.setMessage('Sending…', '');
    const version = this.version;
    const { result, code } = await sendReport(payload);
    this.sending = false;
    if (version !== this.version) return;
    this.sendButton.disabled = result === 'sent' || result === 'queued';
    this.setMessage(result === 'refused' ? refusalText(code, !!payload.screenshot) : RESULT_TEXT[result], result === 'sent' || result === 'queued' ? 'done' : 'error');
    if (result === 'sent' || result === 'queued') {
      this.text.value = '';
      this.recount();
    }
    // A close or another REPORT meanwhile moves the version on: that form isn't this one's to close.
    const after = closesAfter(result);
    if (after !== null) setTimeout(() => version === this.version && this.close(), after);
  }

  private setMessage(text: string, kind: '' | 'error' | 'done') {
    this.message.textContent = text;
    this.message.className = kind ? `message ${kind}` : 'message';
  }
}

function actions(...buttons: HTMLButtonElement[]) {
  const node = div('actions');
  node.append(...buttons);
  return node;
}

function button(label: string, onClick: () => void) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.onclick = onClick;
  return node;
}

function div(className: string, id?: string) {
  const node = document.createElement('div');
  node.className = className;
  if (id) node.id = id;
  return node;
}

function tag(name: string, className: string, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
