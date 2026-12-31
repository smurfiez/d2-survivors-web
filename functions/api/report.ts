// Cloudflare Pages Function for POST /api/report on the live site: adapts the Pages Request and env to
// server/report.ts's handler, which files the report as a GitHub issue. Pages answers other methods with 405.
import { RateLimit, readConfig, reportHandler } from '../../server/report.ts';
import type { ReportConfig, ReportRequest } from '../../server/report.ts';

/** The isolate's rate limiter: per-isolate on Pages (best effort across the edge). */
let limit: RateLimit | undefined;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function internal(): Response {
  return new Response('{"error":"internal"}', { status: 500, headers: JSON_HEADERS });
}

/** Yields the request body's chunks, releasing the reader when the handler stops reading early. */
async function* bodyChunks(body: ReadableStream<Uint8Array> | null): AsyncGenerator<Uint8Array> {
  if (!body) return;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function onRequestPost(context: { request: Request; env: Record<string, string | undefined> }): Promise<Response> {
  const { request, env } = context;
  let config: ReportConfig;
  try {
    config = readConfig(env);
  } catch (error) {
    console.error(`report: ${(error as Error).message}`);
    return internal();
  }
  const header = (name: string) => request.headers.get(name) ?? undefined;
  const req: ReportRequest = {
    method: request.method,
    path: new URL(request.url).pathname,
    address: request.headers.get('cf-connecting-ip')?.trim() || 'unknown',
    headers: {
      contentType: header('content-type'),
      contentLength: header('content-length'),
      origin: header('origin'),
      fetchSite: header('sec-fetch-site'),
    },
    body: bodyChunks(request.body),
  };
  try {
    const res = await reportHandler(config, {
      fetch,
      now: Date.now,
      log: (line) => console.log(line),
      limit: (limit ??= new RateLimit()),
    })(req);
    return new Response(res.body, { status: res.status, headers: res.headers });
  } catch (error) {
    // Our own shape only: a name or a status, never the token or what the player wrote.
    console.error(`report: ${(error as Error).name}`);
    return internal();
  }
}
