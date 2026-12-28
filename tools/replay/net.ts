/**
 * A server call from a headless page (HOR-7090: onlinePlay.ts, check.ts). Node's own fetch arms its timers with the
 * global setTimeout, which the harness's page puts on its virtual clock (tools/harness/headless/env.ts), so a call's
 * own timeout fired at once; node:http keeps to Node's real timers.
 */
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { setTimeout } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';

export interface NetAnswer {
  status: number;
  text: string;
}

/** How long a call waits with nothing heard before it's given up (HOR-7849: a call that never answered hung the update). */
export const CALL_MS = 60_000;

export interface CallInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Silence, in real ms, after which the call is rejected (CALL_MS). */
  timeoutMs?: number;
}

/** One call: its status and body as text; rejected where no answer came, or none in `timeoutMs` of silence. */
export function call(url: string, { method = 'GET', headers = {}, body, timeoutMs = CALL_MS }: CallInit = {}): Promise<NetAnswer> {
  const u = new URL(url);
  const send = u.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((done, fail) => {
    const req = send(u, { method, headers: { ...headers, ...(body !== undefined && { 'content-length': String(Buffer.byteLength(body)) }) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const answer = { status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') };
        // D2S_NET_JITTER (ms): a slow network's answers, each up to that much later in real time (HOR-7090).
        const late = Number(process.env.D2S_NET_JITTER ?? 0) * Math.random();
        if (late > 0) setTimeout(() => done(answer), late);
        else done(answer);
      });
      res.on('error', fail);
    });
    req.on('error', fail);
    // The socket's own idle timer (Node's, never the page's virtual clock).
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`${method} ${u.pathname}: no answer in ${Math.round(timeoutMs / 1000)} s`)));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/**
 * A call tried again where no answer came, or the server answered 5xx or 429 (HOR-7849: one lost answer stopped the
 * update's clear with players held): up to `tries`, a growing real-time gap between. For calls safe to make twice
 * (a read, a save put whole, an account deleted). The last answer, or the last rejection. D2S_NET_GAP_MS sets the first
 * gap (its test's, a few ms).
 */
export async function retried(url: string, init: CallInit = {}, { tries = 4, gapMs = Number(process.env.D2S_NET_GAP_MS ?? 2_000) }: { tries?: number; gapMs?: number } = {}): Promise<NetAnswer> {
  for (let i = 1; ; i++) {
    try {
      const answer = await call(url, init);
      if ((answer.status < 500 && answer.status !== 429) || i >= tries) return answer;
    } catch (error) {
      if (i >= tries) throw error;
    }
    await sleep(gapMs * i);
  }
}

/** A call's body as JSON, or {} where it isn't. */
export function json(answer: NetAnswer): Record<string, any> {
  try {
    const value = answer.text ? JSON.parse(answer.text) : {};
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
