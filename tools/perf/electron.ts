/**
 * The desktop app (desktop/dist, built by desktop/build.ts) launched for a measurement and driven over the DevTools
 * protocol, as tools/video/browser.ts launches Chrome (HOR-466): Electron's own binary on this checkout, muted, on a
 * data folder of its own (D2S_USER_DATA), with its page's DevTools on `port` and, with `inspect`, the main process's
 * Node inspector there too (its heap: the app:// protocol handler runs in it).
 *
 *   const app = await launchApp({ userData, port: 24910, query: 'camp&perf' });
 *   await app.page(/^app:\/\/game\//);   // the game page's CDP, once it's up
 */
import type { ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { Cdp, sleep, spawnNiced } from '../video/browser.ts';

const ROOT = join(import.meta.dirname, '..', '..');

/** Electron's binary in node_modules (the app is this checkout: package.json's main is desktop/dist/main.cjs). */
export function electronBinary() {
  if (process.platform === 'darwin') return join(ROOT, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');
  if (process.platform === 'win32') return join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
  return join(ROOT, 'node_modules', 'electron', 'dist', 'electron');
}

export interface LaunchedApp {
  proc: ChildProcess;
  /** The page target whose URL matches, once there is one, connected. */
  page(url: RegExp, timeout?: number): Promise<Cdp>;
  /** The main process's Node inspector (with `inspect`), connected. */
  main(): Promise<Cdp | null>;
  close(): Promise<void>;
}

export interface LaunchOptions {
  userData: string;
  /** The page's DevTools port (Chromium's --remote-debugging-port). */
  port: number;
  /** The main process's Node inspector port, or none. */
  inspect?: number;
  /**
   * D2S_QUERY: a query for the game's page. The app's page (app://) reads none of config.ts's dev knobs (HOR-8172):
   * ?class=, ?god, ?t= and the rest do nothing there; ?perf, ?texturecheck and ?camp still do.
   */
  query?: string;
  /** More environment for the app (D2_AUDIO=wav for a Windows-like extraction). */
  env?: Record<string, string>;
  /** More Chromium or Electron switches. */
  args?: string[];
  /** What Electron runs: this checkout (the app, desktop/dist), or a main script of its own (web-shell.cjs). */
  entry?: string;
  /**
   * An installed app's own executable instead of this checkout's Electron (HOR-727: the build players run, e.g.
   * `%LOCALAPPDATA%\Programs\D2 Survivors\D2 Survivors.exe`). It plays a release build, which sets no window.game on
   * app:// (HOR-8105): exposeGame finds it.
   */
  binary?: string;
}

/** Starts the app, muted, niced as the perf tools' Chrome is. */
export async function launchApp({ userData, port, inspect, query, env = {}, args = [], entry = ROOT, binary }: LaunchOptions): Promise<LaunchedApp> {
  const proc = spawnNiced(
    binary ?? electronBinary(),
    [...(inspect ? [`--inspect=${inspect}`] : []), ...(binary ? [] : [entry]), `--remote-debugging-port=${port}`, '--mute-audio', ...args],
    {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, D2S_USER_DATA: userData, ...(query ? { D2S_QUERY: query } : {}), ELECTRON_ENABLE_LOGGING: '0', ...env },
    },
  );
  // The main process's console (the extractor's progress, [offline] notes), kept for a failure.
  let log = '';
  const keep = (chunk: Buffer) => void (log = (log + chunk.toString()).slice(-20000));
  proc.stdout?.on('data', keep);
  proc.stderr?.on('data', keep);
  const targets = async () => {
    try {
      return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    } catch {
      return [];
    }
  };
  const connected: Cdp[] = [];
  return {
    proc,
    async page(url, timeout = 120_000) {
      const t0 = Date.now();
      for (;;) {
        if (proc.exitCode !== null) throw new Error(`The app exited (${proc.exitCode}).\n${log.slice(-3000)}`);
        const target = (await targets()).find((t) => t.type === 'page' && url.test(t.url));
        if (target) {
          const cdp = await Cdp.connect(target.webSocketDebuggerUrl);
          connected.push(cdp);
          await cdp.send('Runtime.enable');
          await cdp.send('Page.enable');
          return cdp;
        }
        if (Date.now() - t0 > timeout) throw new Error(`No page matching ${url} within ${timeout / 1000} s.\n${log.slice(-3000)}`);
        await sleep(250);
      }
    },
    async main() {
      if (!inspect) return null;
      for (let i = 0; i < 100; i++) {
        try {
          const list = (await (await fetch(`http://127.0.0.1:${inspect}/json/list`)).json()) as { webSocketDebuggerUrl: string }[];
          if (list[0]) {
            const cdp = await Cdp.connect(list[0].webSocketDebuggerUrl);
            connected.push(cdp);
            await cdp.send('Runtime.enable');
            return cdp;
          }
        } catch {
          // Not up yet.
        }
        await sleep(100);
      }
      return null;
    },
    async close() {
      for (const cdp of connected) cdp.close();
      proc.kill('SIGTERM');
      for (let i = 0; i < 30 && proc.exitCode === null; i++) await sleep(100);
      if (proc.exitCode === null) proc.kill('SIGKILL');
      await sleep(300);
    },
  };
}

/**
 * Puts the app page's running game in its console as `game`, from outside (HOR-8105). A release build no longer sets it
 * with ?smoke on app:// (only on a page this machine serves at localhost: site.ts exposesGame), so the tools that drive
 * an installed app find it over the DevTools protocol instead: the Game class among the page's functions (the one whose
 * prototype has startTerror and enterCamp, names a minified build keeps), then its one instance. Nothing the page runs or
 * a player's query can ask for; polled until the game is built.
 */
export async function exposeGame(cdp: Cdp, timeout = 180_000) {
  const t0 = Date.now();
  const group = 'expose-game';
  for (;;) {
    if (await cdp.evaluate<boolean>('!!window.game').catch(() => false)) return;
    try {
      const fn = await cdp.send('Runtime.evaluate', { expression: 'Function.prototype', objectGroup: group });
      const fns = await cdp.send('Runtime.queryObjects', { prototypeObjectId: fn.result.objectId, objectGroup: group });
      const cls = await cdp.send('Runtime.callFunctionOn', {
        objectId: fns.objects.objectId,
        functionDeclaration: `function () { return this.find((f) => { try { return !!f.prototype && typeof f.prototype.startTerror === 'function' && typeof f.prototype.enterCamp === 'function'; } catch { return false; } }) ?? null; }`,
        objectGroup: group,
      });
      if (cls.result.objectId) {
        const proto = await cdp.send('Runtime.callFunctionOn', { objectId: cls.result.objectId, functionDeclaration: 'function () { return this.prototype; }', objectGroup: group });
        const games = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId, objectGroup: group });
        await cdp.send('Runtime.callFunctionOn', { objectId: games.objects.objectId, functionDeclaration: 'function () { if (this.length === 1) window.game = this[0]; }', objectGroup: group });
      }
    } catch {
      // The page is between documents: again.
    } finally {
      await cdp.send('Runtime.releaseObjectGroup', { objectGroup: group }).catch(() => {});
    }
    if (await cdp.evaluate<boolean>('!!window.game').catch(() => false)) return;
    if (Date.now() - t0 > timeout) throw new Error(`No game on the page within ${timeout / 1000} s`);
    await sleep(1000);
  }
}
