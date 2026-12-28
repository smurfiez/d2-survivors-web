// The page's side of the own-files import (HOR-491): the import worker that extracts and stores the player's files
// (tools/web/import-worker.ts, built into import/worker.js), and the service worker that serves them (sw.js).
import type { FromImport, Picked, ToImport } from '../../../tools/web/protocol.ts';
import { BUILD_ID } from '../build.ts';

export type { FromImport, Picked };
export type Status = Extract<FromImport, { type: 'status' }>;
export type Done = Extract<FromImport, { type: 'done' }>;

/**
 * A file at the site's root, beside d2/ (HOR-730): sw.js and import/. The pages that use them, the game and the setup,
 * are at play/, so the service worker keeps its script at /sw.js and its scope "/" (or /next/'s), as before the move,
 * and still sees every d2/ request their pages make.
 */
export function siteUrl(path = '') {
  return new URL(`../${path}`, document.baseURI);
}

/** Whether this browser can import: workers, the Origin Private File System, and a service worker to serve it. */
export function canImport() {
  return (
    typeof Worker !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.storage?.getDirectory === 'function' &&
    location.protocol !== 'app:' &&
    // Service workers need a secure page: https, or localhost.
    window.isSecureContext
  );
}

/** Registers the service worker (at the site's root, for the whole site) and waits till it controls this page. */
export async function serveOwnFiles() {
  const registration = await navigator.serviceWorker.register(siteUrl('sw.js'), { scope: siteUrl().href });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    // A first registration: the worker claims the page as it activates (sw.ts).
    await new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      setTimeout(resolve, 3000);
    });
  }
  return registration;
}

/** Tells the service worker the stored files changed; whether the game's pages play from them now. */
export async function refreshServiceWorker(): Promise<boolean> {
  // `ready` never settles while no worker registered (sw.js failed to load): a moment, then on without it.
  const ready = Promise.race([navigator.serviceWorker.ready.then((r) => r.active), new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))]);
  const worker = navigator.serviceWorker.controller ?? (await ready);
  if (!worker) return false;
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data?.ownFiles !== 'boolean') return;
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve(event.data.ownFiles);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    worker.postMessage('refresh');
    setTimeout(() => resolve(false), 3000);
  });
}

/**
 * The import worker's URL, this build's (HOR-975): Cloudflare hands out .js files with its own four-hour max-age
 * whatever the server says (Caddy's no-cache for import/), so after a deploy a browser kept the last build's worker and
 * lanes. The page then checked the stored files by the old build's parts, and played them, or re-extracted a part with
 * the old lanes and stamped it as this build's: an extraction without HOR-866's uniques that said it was current, its
 * new uniques shown by name and with their base's stats only. Under the build's own query, the worker and its lanes
 * (which take the worker's query, import-worker.ts) are always this page's.
 */
export function importWorkerUrl(build = BUILD_ID) {
  const url = siteUrl('import/worker.js');
  url.searchParams.set('b', build);
  return url;
}

/** The import worker, one per page. */
export class Importer {
  private worker = new Worker(importWorkerUrl());
  private listeners = new Set<(message: FromImport) => void>();

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<FromImport>) => {
      for (const listener of [...this.listeners]) listener(data);
    };
  }

  /** Every progress, done, cancelled and error message of an extraction. */
  onMessage(listener: (message: FromImport) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private ask<T extends FromImport['type']>(message: ToImport, answer: T): Promise<Extract<FromImport, { type: T }>> {
    return new Promise((resolve, reject) => {
      const off = this.onMessage((reply) => {
        if (reply.type === answer) {
          off();
          resolve(reply as Extract<FromImport, { type: T }>);
        } else if (reply.type === 'error') {
          off();
          reject(new Error(reply.message));
        }
      });
      this.worker.postMessage(message);
    });
  }

  status() {
    return this.ask({ type: 'status' }, 'status');
  }

  /** Starts an extraction; its progress, end or error come to onMessage(). */
  extract(message: Omit<Extract<ToImport, { type: 'extract' }>, 'type'>) {
    this.worker.postMessage({ type: 'extract', ...message } satisfies ToImport);
  }

  cancel() {
    this.worker.postMessage({ type: 'cancel' } satisfies ToImport);
  }

  enable(on: boolean) {
    return this.ask({ type: 'enable', on }, 'ok');
  }

  clear() {
    return this.ask({ type: 'clear' }, 'ok');
  }

  /** Marks `parts` outdated in the stamp, so the setup extracts them again (staleItems.ts, HOR-975). */
  forget(parts: string[]) {
    return this.ask({ type: 'forget', parts }, 'ok');
  }

  close() {
    this.worker.terminate();
  }
}
