/**
 * One headless Chrome for the video tools (HOR-187), driven over the DevTools protocol: launched muted on a fresh
 * profile, its page sized so the screenshot comes out at the video's size.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Where Playwright keeps its browsers: $PLAYWRIGHT_BROWSERS_PATH, else its cache folder on this platform. */
function playwrightCache() {
  const set = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (set && set !== '0') return set;
  if (process.platform === 'darwin') return join(homedir(), 'Library/Caches/ms-playwright');
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'ms-playwright');
  return join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'ms-playwright');
}

/** The newest of Playwright's `<prefix>-<revision>` browsers with one of these binaries in it. */
function playwright(prefix: string, binaries: string[]) {
  const cache = playwrightCache();
  if (!existsSync(cache)) return null;
  const revision = (dir: string) => Number(dir.slice(prefix.length + 1)) || 0;
  const dirs = readdirSync(cache).filter((d) => d.startsWith(`${prefix}-`) && /^\d+$/.test(d.slice(prefix.length + 1)));
  for (const dir of dirs.sort((a, b) => revision(b) - revision(a))) {
    for (const bin of binaries) if (existsSync(join(cache, dir, bin))) return join(cache, dir, bin);
  }
  return null;
}

/**
 * The Chrome to run headless: $CHROME_PATH (or $CHROME), else Playwright's chrome-headless-shell (`npx playwright
 * install chromium` puts it in Playwright's cache, on a Mac or on Linux), else Playwright's full Chromium, else an
 * installed Chrome.
 */
export function findChrome() {
  const set = process.env.CHROME_PATH || process.env.CHROME;
  if (set) return set;
  const shell = playwright('chromium_headless_shell', [
    'chrome-headless-shell-mac-arm64/chrome-headless-shell',
    'chrome-headless-shell-mac-x64/chrome-headless-shell',
    'chrome-headless-shell-linux64/chrome-headless-shell',
    'chrome-headless-shell-linux-arm64/chrome-headless-shell',
    'chrome-linux/headless_shell',
  ]);
  if (shell) return shell;
  const chromium = playwright('chromium', ['chrome-linux64/chrome', 'chrome-linux/chrome']);
  if (chromium) return chromium;
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (process.platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean) as string[];
    return roots.map((root) => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')).find((bin) => existsSync(bin)) ?? 'chrome.exe';
  }
  const installed = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((bin) => existsSync(bin));
  return installed ?? 'google-chrome';
}

/**
 * Runs a command niced, as the measuring tools run their browsers (the machine may be busy): `nice -n 10` where there
 * is one, and on Windows, which has no nice, at the priority it would get from the shell (a niced GPU-bound browser
 * on Windows also starves the frame it measures, HOR-727).
 */
export function spawnNiced(command: string, args: string[], options: Parameters<typeof spawn>[2]): ChildProcess {
  if (process.platform === 'win32') return spawn(command, args, options);
  return spawn('nice', ['-n', '10', command, ...args], options);
}

/**
 * The flags Chrome needs on Linux, in a container more often than not: no sandbox when it runs as root (Chrome won't
 * start as root with one), and its shared memory in /tmp, as a container's /dev/shm is often 64 MB.
 */
export function platformFlags() {
  if (process.platform !== 'linux') return [];
  return [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--disable-dev-shm-usage'];
}

/** A minimal DevTools protocol client over Node's WebSocket, with event listeners. */
export class Cdp {
  private id = 0;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, ((params: any) => void)[]>();
  private ws: WebSocket;
  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method) {
        for (const listener of this.listeners.get(msg.method) ?? []) listener(msg.params);
        return;
      }
      const w = this.waiting.get(msg.id);
      if (!w) return;
      this.waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(`${msg.error.message}`));
      else w.resolve(msg.result);
    });
  }
  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', () => reject(new Error('CDP connection failed')));
    });
    return new Cdp(ws);
  }
  on(method: string, listener: (params: any) => void) {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), listener]);
  }
  off(method: string, listener: (params: any) => void) {
    this.listeners.set(method, (this.listeners.get(method) ?? []).filter((l) => l !== listener));
  }
  send(method: string, params: object = {}): Promise<any> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  /** Evaluates `expression` in the page (awaiting a promise) and returns its value. */
  async evaluate<T = any>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

export interface Browser {
  proc: ChildProcess;
  cdp: Cdp;
  close(): Promise<void>;
}

/**
 * Starts Chrome on `port` with a page `width`×`height` CSS pixels at `scale` device pixels each, muted, on a throwaway
 * profile (named for `name`: the video tools', the balance harness's). `gpu` asks for the GPU (Metal through ANGLE);
 * otherwise WebGL runs on SwiftShader. `args` adds Chrome flags; Linux gets platformFlags().
 */
export async function launch({ port, width, height, scale, gpu, args = [], name = 'video', headed = false }: { port: number; width: number; height: number; scale: number; gpu: boolean; args?: string[]; name?: string; headed?: boolean }): Promise<Browser> {
  const chrome = findChrome();
  const profile = mkdtempSync(join(tmpdir(), `d2s-${name}-`));
  // Niced: the capture is heavy, and the machine may be in use. `headed` opens a real window (a player's Chrome, with
  // the compositor and the display's present path a headless one skips, HOR-727).
  const proc = spawnNiced(
    chrome,
    [
      ...(headed ? [] : ['--headless=new']),
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      ...(gpu ? [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']),
      ...platformFlags(),
      ...args,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let ws = '';
  for (let i = 0; i < 100 && !ws; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[];
      ws = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? '';
    } catch {
      // Not up yet.
    }
    if (!ws) await sleep(100);
  }
  if (!ws) {
    proc.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
    throw new Error(`Chrome did not come up (${chrome}): set CHROME_PATH, or run npx playwright install chromium`);
  }
  const cdp = await Cdp.connect(ws);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  if (!headed) await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  return {
    proc,
    cdp,
    async close() {
      cdp.close();
      proc.kill('SIGTERM');
      await sleep(500);
      if (proc.exitCode === null) proc.kill('SIGKILL');
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}
