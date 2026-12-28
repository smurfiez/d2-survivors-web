// The beta's own sim pack, sent from the game (HOR-8709). A run start the beta server refuses for want of a simulation
// for the page's game data (426 `build_old`, `why: 'no_simulation'`) is the beta's every tester's: batch/next's extractor
// gives each extraction a game data hash no pack on the server had, and extracting again changes nothing. So the game
// sends its own extraction's pack (src/game/simPack.ts, as tools/replay/bundle.ts makePack builds it), the server checks
// its files hash as the run's data and keeps it (online/src/beta.ts), and the start is asked once more (Game.ts
// withTicket). Two ways, on the beta alone:
//
// - **The beta app** (its preload alone offers d2app.betaPack): its main process builds the pack from the app's own
//   extraction folder and sends it with the app's token (desktop/betaPack.ts), so the page reads none of its files.
// - **A /next/ page on the player's own files** (liveCopyHere, ownFilesInUse): the files it extracted in the browser's
//   private file system (tools/web/storage.ts), read and gzipped here and posted with the page's session. A page on the
//   site's hosted files has nothing to send: the beta update puts their pack.
import type { Answer, OnlineClient, Transport } from './api.ts';
import { betaPage, liveCopyHere } from './config.ts';
import { ownFilesInUse } from '../ownFiles/choice.ts';
import { packOf, type PackFile, type SimPack } from '../simPack.ts';
import { FILES, ownRoot, type DirectoryHandle } from '../../../tools/web/storage.ts';

/** Where the beta server takes a pack (online/src/beta.ts). */
export const PACK_PATH = '/v1/beta/pack';

/** How a pack's sending went: kept (or the server held one already), or not, with the server's status and code. */
export type PackSent = { sent: true } | { sent: false; status: number | null; error: string | null };

/** An extraction's files under `dir` in the browser's private file system, each by its path under it. */
async function* filesIn(dir: DirectoryHandle, at = ''): AsyncGenerator<PackFile> {
  for await (const entry of dir.values()) {
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') yield* filesIn(entry, path);
    else if (path.endsWith('.json')) yield { path, bytes: async () => new Uint8Array(await (await entry.getFile()).arrayBuffer()) };
    else if (path.endsWith('.png')) yield { path, bytes: async () => new Uint8Array(await (await entry.getFile()).slice(0, 24).arrayBuffer()) };
  }
}

/** The sim pack of the files this page extracted (the preview's own folder at /next/, storage.ts ownRoot). */
export async function ownPack(top: DirectoryHandle, preview = betaPage()): Promise<SimPack> {
  return packOf(filesIn(await (await ownRoot(top, preview)).getDirectoryHandle(FILES)));
}

/** `text` gzipped, as a page's CompressionStream makes it. */
async function gzip(text: string): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

type Storage = { getDirectory?(): Promise<DirectoryHandle> };

/** How this page sends its sim pack for game data `data`, or null where it has none to send (the module's header). */
export function packSender(transport: Transport, storage: Storage | undefined = (globalThis.navigator as { storage?: Storage } | undefined)?.storage): ((data: string) => Promise<Answer>) | null {
  if (transport.sendPack) return (data) => transport.sendPack!(data);
  const getDirectory = storage?.getDirectory?.bind(storage);
  if (!transport.sendBytes || !getDirectory || !liveCopyHere() || !ownFilesInUse()) return null;
  return async (data) => {
    const pack = await ownPack(await getDirectory());
    // Files changed since the page hashed them (an extraction under way in another tab): the start's data isn't theirs.
    if (pack.id !== data) return { status: 409, body: { error: 'data_differs' } };
    return transport.sendBytes!(`${PACK_PATH}?data=${data}`, await gzip(JSON.stringify(pack)), 'application/gzip');
  };
}

/** The page's sim pack for game data `data` sent (the module's header): null where it has none to send. */
export async function sendBetaPack(client: OnlineClient, data: string, storage?: Storage): Promise<PackSent | null> {
  const send = packSender(client.transport, storage);
  if (!send) return null;
  try {
    const answer = await send(data);
    if (answer.status === 200 && (answer.body.stored === true || answer.body.held === true)) return { sent: true };
    return { sent: false, status: answer.status, error: typeof answer.body.error === 'string' ? answer.body.error : null };
  } catch {
    return { sent: false, status: null, error: null };
  }
}
