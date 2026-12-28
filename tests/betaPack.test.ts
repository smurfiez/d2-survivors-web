// The beta's own sim pack (HOR-8709): what the beta app's main process (desktop/betaPack.ts) and a /next/ page on its own
// files (src/game/online/betaPack.ts ownPack) build from an extraction is exactly the pack tools/replay/bundle.ts makePack
// builds from it, the one the replay box unpacks (format.ts), named by the same game data hash the page works out; and
// the game sends it only where it has a way to.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, test } from 'vitest';
import { packAt, packBytes } from '../desktop/betaPack.ts';
import { decodeBundle, FORMAT } from '../tools/replay/format.ts';
import { OnlineClient, desktopTransport, type Answer, type Transport } from '../src/game/online/api.ts';
import { ownPack, packSender, sendBetaPack } from '../src/game/online/betaPack.ts';
import { packHash, packProblem, PACK_FORMAT } from '../src/game/simPack.ts';
import type { DirectoryHandle, FileHandle } from '../tools/web/storage.ts';

const root = join(import.meta.dirname, '..');
// bundle.ts by a path the type-check doesn't follow (its Node is more than vite-node.d.ts declares).
const { makePack } = (await import('../tools/replay/bundle.ts' as string)) as { makePack(d2: string): { id: string; files: Record<string, string>; sizes?: Record<string, [number, number]> } };
const png = (w: number, h: number) => {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

/** A small extraction: data files with UTF-8 beyond ASCII, nested folders, pictures, a file the pack leaves out, a link. */
const dir = mkdtempSync(join(tmpdir(), 'd2s-pack-'));
const write = (path: string, bytes: string | Buffer) => {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), bytes);
};
write('monsters.json', JSON.stringify({ zombie: { name: 'Zombie', ko: '좀비' } }));
write('itemstats.json', JSON.stringify({ sword: [1, 2, 3] }));
write('timings.json', '{"walk":8}');
write('sprites/zombie.json', '{"frames":8}');
write('sprites/zombie/walk/0.png', png(96, 80));
write('sprites/zombie/walk/1.png', png(97, 81));
write('tiles/act1.png', png(160, 80));
write('sounds/hit.ogg', 'not in a pack');
write('notes.txt', 'nor this');
symlinkSync(join(dir, 'timings.json'), join(dir, 'linked.json'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** `dir` as the browser's private file system holds an extraction (tools/web/storage.ts): the preview's folder, then d2/. */
function opfs(path: string): DirectoryHandle {
  const folder = (at: string, name: string): DirectoryHandle => ({
    kind: 'directory',
    name,
    getDirectoryHandle: async (child) => folder(join(at, child), child),
    getFileHandle: async () => {
      throw new Error('unused');
    },
    removeEntry: async () => {},
    async *values() {
      for (const entry of readdirSync(at, { withFileTypes: true })) {
        if (entry.isDirectory()) yield folder(join(at, entry.name), entry.name);
        else if ((entry as unknown as { isFile(): boolean }).isFile()) yield { kind: 'file', name: entry.name, getFile: async () => new Blob([new Uint8Array(readFileSync(join(at, entry.name)))]) } as FileHandle;
      }
    },
  });
  const top = mkdtempSync(join(tmpdir(), 'd2s-opfs-'));
  mkdirSync(join(top, 'd2s-next'), { recursive: true });
  symlinkSync(path, join(top, 'd2s-next', 'd2'));
  return folder(top, '');
}

describe("the beta's sim pack is makePack's", () => {
  test("the format is format.ts's", () => {
    expect(PACK_FORMAT).toBe(FORMAT);
  });

  test("the desktop app's, from its extraction folder: every JSON whole, each picture's size, its game data hash", async () => {
    const made = makePack(dir);
    const ours = await packAt(dir);
    expect(ours).toEqual(made);
    expect(Object.keys(ours.files).sort()).toEqual(['d2/itemstats.json', 'd2/monsters.json', 'd2/sprites/zombie.json', 'd2/timings.json']);
    expect(ours.sizes['d2/sprites/zombie/walk/1.png']).toEqual([97, 81]);
    expect(packHash(ours.files)).toBe(made.id);
    expect(packProblem(ours)).toBeNull();
    // Gzipped as encodeBundle does: the replay box's decodeBundle reads it.
    const bytes = await packBytes(ours);
    expect(decodeBundle(bytes)).toEqual(made);
    expect(JSON.parse(gunzipSync(bytes).toString('utf8'))).toEqual(made);
  });

  test("a /next/ page's, from the files it extracted in the browser", async () => {
    expect(await ownPack(opfs(dir), true)).toEqual(makePack(dir));
  });

  test.skipIf(!existsSync(join(root, 'public/d2/itemstats.json')))("the real extraction's, the same to the last file", async () => {
    const made = makePack(join(root, 'public/d2'));
    const ours = await packAt(join(root, 'public/d2'));
    expect(ours.id).toBe(made.id);
    expect(Object.keys(ours.files).length).toBe(Object.keys(made.files).length);
    expect(Object.keys(ours.sizes).length).toBe(Object.keys(made.sizes ?? {}).length);
    expect(ours).toEqual(made);
    expect(packProblem(ours)).toBeNull();
  }, 60_000);
});

describe('the game sends it where it has a way to', () => {
  const transport = (answer: Answer | null, sent: string[] = []): Transport => ({
    call: async () => ({ status: 200, body: {} }),
    ...(answer && {
      sendPack: async (data: string) => {
        sent.push(data);
        return answer;
      },
    }),
  });

  test("the beta app's main process sends it: kept, or held already, is sent", async () => {
    const sent: string[] = [];
    expect(await sendBetaPack(new OnlineClient(transport({ status: 200, body: { data: 'a', stored: true } }, sent)), '0123456789abcdef')).toEqual({ sent: true });
    expect(await sendBetaPack(new OnlineClient(transport({ status: 200, body: { data: 'a', stored: false, held: true } })), '0123456789abcdef')).toEqual({ sent: true });
    expect(sent).toEqual(['0123456789abcdef']);
  });

  test("a refusal or no answer isn't, saying the server's status and code", async () => {
    expect(await sendBetaPack(new OnlineClient(transport({ status: 400, body: { error: 'wrong_hash' } })), 'x')).toEqual({ sent: false, status: 400, error: 'wrong_hash' });
    expect(await sendBetaPack(new OnlineClient(transport({ status: null, body: {} })), 'x')).toEqual({ sent: false, status: null, error: null });
  });

  test('nothing to send it with: the live app, a page on the hosted files, a release', async () => {
    const page: Transport = { call: async () => ({ status: 200, body: {} }), sendBytes: async () => ({ status: 200, body: {} }) };
    expect(packSender(page, { getDirectory: async () => opfs(dir) })).toBeNull();
    expect(await sendBetaPack(new OnlineClient(transport(null)), 'x')).toBeNull();
  });

  test("the desktop page's transport offers it where the app's preload does, the beta app's alone", () => {
    const g = globalThis as { d2app?: unknown };
    try {
      g.d2app = { online: async () => ({ status: 200, body: '{}' }) };
      expect(desktopTransport('https://api-staging.d2survivors.example', 'dev')?.sendPack).toBeUndefined();
      g.d2app = { online: async () => ({ status: 200, body: '{}' }), betaPack: async () => ({ status: 200, body: '{"stored":true}' }) };
      expect(desktopTransport('https://api-staging.d2survivors.example', 'dev')?.sendPack).toBeTypeOf('function');
    } finally {
      delete g.d2app;
    }
  });
});
