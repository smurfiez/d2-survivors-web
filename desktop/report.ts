// REPORT from the desktop app (HOR-510): the game page can't leave app:// (main.ts stayOffline), so it hands the
// report to the main process (preload.ts's d2app.report, and the setup screen's d2desktop.report for a failed
// extraction, HOR-1569), which posts it to the website's POST /api/report in a
// session of its own that reaches that one URL and nothing else. The page gets the answer's status back, or null when
// none came (offline), and queues the report itself (src/game/report.ts).
import { ipcMain, session } from 'electron';

const ENDPOINT = 'https://d2survivors.example/api/report';
/** server/report.ts MAX_BODY, and a little room: the page has cut the report to the server's caps already. */
const MAX_BODY = 1_500_000;

/**
 * The endpoint: the website's, or for testing D2S_REPORT_URL, but only on this machine (a local report service), so no
 * setting can point a player's app at another host.
 */
function endpoint() {
  const test = process.env.D2S_REPORT_URL;
  if (!test) return ENDPOINT;
  const url = new URL(test);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error(`D2S_REPORT_URL must be a local http:// URL, not ${test}`);
  return url.href;
}

export function startReports() {
  const url = endpoint();
  const reports = session.fromPartition('d2s-report', { cache: false });
  reports.webRequest.onBeforeRequest((details, callback) => {
    const allowed = details.url === url;
    if (!allowed) console.warn(`[report] blocked ${details.url}`);
    callback({ cancel: !allowed });
  });
  ipcMain.handle('app:report', async (event, body: unknown): Promise<{ status: number | null; error?: string | null }> => {
    const from = event.senderFrame?.url ?? '';
    if (!from.startsWith('app://game/') && !from.startsWith('app://setup/')) throw new Error('Not the game or the setup page');
    if (typeof body !== 'string' || body.length > MAX_BODY) return { status: 413, error: 'too_large' };
    try {
      const response = await reports.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      // A refusal's code (HOR-7661), so the page says why: only the server's own fixed answers, nothing else of the body.
      const error = response.ok ? null : (/^\{"error":"([a-z_]{1,32})"\}$/.exec((await response.text().catch(() => '')).trim())?.[1] ?? null);
      return { status: response.status, error };
    } catch {
      return { status: null };
    }
  });
}
