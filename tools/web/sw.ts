// The website's service worker (HOR-491): serves the game's d2/ files from the player's own extraction in the Origin
// Private File System (import-worker.ts) at the same URLs the hosted copy has, so the game loads them as it always
// has, with no request to the site's d2/. Nothing else goes through it.
//
//   - The game's pages get the stored files once they're whole and this build's (the stamp's parts all current, as
//     tools/extract/parts.ts checks the desktop app's), and the player plays with them (the stamp's `enabled`). A file not
//     stored is a 404 from here, never a request to the site: the website hosts no d2/ (HOR-497). Only while the
//     stored files aren't in use (none, or switched off for the hosted files while the site's switch is on, site.ts)
//     do d2/ requests go on to the network.
//   - The setup page (setup.html) gets the stored files whatever the stamp says: it wears the front end as soon as
//     that part is extracted, before the rest. It never reaches the hosted d2/.
//
// Byte ranges are served too, for the music an <audio> element streams.
import { outdatedParts, fingerprintsOf, type PartsFile } from '../../tools/extract/parts.ts';
import type { OwnStamp } from './protocol.ts';
import { contentType, rangeOf } from './serve.ts';
import { FILES, previewRoot, STAMP, Storage, type DirectoryHandle } from './storage.ts';

declare const __D2_PARTS__: PartsFile;
/** A preview's build (VITE_PREVIEW, tools/web/build.ts): its storage is its own folder (storage.ts previewRoot, HOR-7642). */
declare const __D2_PREVIEW__: boolean;

interface FetchEvent extends Event {
  request: Request;
  clientId: string;
  resultingClientId: string;
  respondWith(response: Promise<Response> | Response): void;
}
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface ServiceWorkerScope {
  location: Location;
  clients: { claim(): Promise<void>; get(id: string): Promise<{ url: string } | undefined> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent & ExtendableEvent) => void): void;
}
const sw = self as unknown as ServiceWorkerScope;

let storage: Storage | null = null;
/** The origin's private file system, its top. */
const opfsTop = async () => (await navigator.storage.getDirectory()) as unknown as DirectoryHandle;
const store = async () => (storage ??= new Storage(__D2_PREVIEW__ ? await previewRoot(await opfsTop()) : await opfsTop()));

/** Whether the game's pages play from the stored files, as last read from the stamp. */
let usable: Promise<boolean> | null = null;
const readUsable = async () => {
  try {
    const stamp = await (await store()).readJson<OwnStamp>(STAMP);
    return !!stamp && stamp.enabled !== false && !!stamp.parts && outdatedParts(stamp, fingerprintsOf(__D2_PARTS__.parts)).length === 0;
  } catch {
    return false;
  }
};
const refresh = () => {
  // Its folders may have been removed and made again since (a fresh extraction): look them up anew.
  storage = null;
  return (usable = readUsable());
};

sw.addEventListener('install', (event) => event.waitUntil(sw.skipWaiting()));
sw.addEventListener('activate', (event) => event.waitUntil(sw.clients.claim()));
// The setup page says when the stored files changed.
sw.addEventListener('message', (event) => {
  if (event.data === 'refresh') event.waitUntil(refresh().then((on) => (event.source as MessagePort | null)?.postMessage({ ownFiles: on })));
});

/** The path under d2/ of a request for one of the game's files, or null. */
function d2Path(url: URL) {
  if (url.origin !== sw.location.origin) return null;
  const at = url.pathname.indexOf('/d2/');
  return at < 0 ? null : decodeURIComponent(url.pathname.slice(at + 4));
}

sw.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode === 'navigate') {
    // A page opening: the stamp may have changed since (another tab, the setup page).
    refresh();
    return;
  }
  if (request.method !== 'GET') return;
  const path = d2Path(new URL(request.url));
  if (!path) return;
  event.respondWith(answer(event, path));
});

async function answer(event: FetchEvent, path: string): Promise<Response> {
  const client = event.clientId ? await sw.clients.get(event.clientId) : undefined;
  const setup = !!client && /\/setup\.html$/.test(new URL(client.url).pathname);
  if (setup || (await (usable ?? refresh()))) {
    const file = await stored(path);
    if (file) return respond(file, path, event.request.headers.get('range'));
    return new Response('Not extracted', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return fetch(event.request);
}

/** The stored file at d2/`path`, or null. */
async function stored(path: string): Promise<Blob | null> {
  const names = path.split('/').filter(Boolean);
  if (!names.length || names.some((name) => name === '..')) return null;
  const folder = await (await store()).folder(`${FILES}/${names.slice(0, -1).join('/')}`);
  if (!folder) return null;
  try {
    return await (await folder.getFileHandle(names.at(-1)!)).getFile();
  } catch {
    return null;
  }
}

function respond(file: Blob, path: string, range: string | null) {
  const headers = { 'Content-Type': contentType(path), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const wanted = range ? rangeOf(range, file.size) : null;
  if (wanted === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${file.size}` } });
  if (!wanted) return new Response(file, { status: 200, headers: { ...headers, 'Content-Length': String(file.size) } });
  const [start, end] = wanted;
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, 'Content-Length': String(end + 1 - start), 'Content-Range': `bytes ${start}-${end}/${file.size}` },
  });
}
