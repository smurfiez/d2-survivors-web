// The website's own-files import (HOR-491): the browser's stand-ins for Node (tools/web/node), the storage writer
// (tools/web/storage.ts), the service worker's byte ranges (tools/web/serve.ts), the install check (tools/install.ts)
// and StormLib's file system over picked files (tools/sourcefs.ts). All on synthetic data: no Diablo II file.
import { createHash as nodeHash } from 'node:crypto';
import { crc32 as nodeCrc32, deflateSync as nodeDeflate, inflateSync as nodeInflate } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { blobFileSource, pickedFiles } from '../tools/casc/source.ts';
import { detectInstall, installReads } from '../tools/install-check.ts';
import { sourceFs, type EmscriptenFs, type FsNode } from '../tools/sourcefs.ts';
import { createHash } from '../tools/web/node/crypto.ts';
import * as fs from '../tools/web/node/fs.ts';
import { base64, WebBuffer } from '../tools/web/node/globals.ts';
import { dirname, join } from '../tools/web/node/path.ts';
import { crc32, deflateSync, inflateSync } from '../tools/web/node/zlib.ts';
import { contentType, rangeOf } from '../tools/web/serve.ts';
import { readFileSync } from 'node:fs';
import { ownRoot, PREVIEW_FOLDER, Storage, type DirectoryHandle, type FileHandle } from '../tools/web/storage.ts';

/** Deterministic bytes. */
function bytes(n: number, seed = 1) {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out[i] = x >>> 24;
  }
  return out;
}

describe('the browser’s node:crypto', () => {
  test.each(['sha256', 'sha1'])('%s digests as Node’s do, at every block boundary and fed in pieces', (algorithm) => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70_000]) {
      const data = bytes(n, n + 7);
      expect(createHash(algorithm).update(data).digest('hex')).toBe(nodeHash(algorithm).update(data).digest('hex'));
      const pieces = createHash(algorithm);
      for (let at = 0; at < n; at += 37) pieces.update(data.subarray(at, at + 37));
      expect(pieces.digest('hex')).toBe(nodeHash(algorithm).update(data).digest('hex'));
    }
    const mixed = createHash(algorithm).update('100x200\0').update(bytes(300)).digest('hex');
    expect(mixed).toBe(nodeHash(algorithm).update('100x200\0').update(bytes(300)).digest('hex'));
  });
});

describe('the browser’s node:zlib', () => {
  test('deflates to zlib streams Node inflates, at the PNG writer’s levels', () => {
    // Sprite-like data: long see-through runs between bursts of palette indices.
    const sheet = new Uint8Array(200_000);
    sheet.set(bytes(5000).map((b) => b & 15), 60_000);
    sheet.set(bytes(3000, 9), 150_000);
    for (const level of [1, 6, 9]) {
      const packed = deflateSync(sheet, { level, memLevel: 9, strategy: 0 });
      expect(new Uint8Array(nodeInflate(packed))).toEqual(sheet);
      expect(packed.length).toBeLessThan(sheet.length / 10);
    }
    expect(inflateSync(nodeDeflate(sheet))).toEqual(sheet);
  });

  test('CRC-32 matches Node’s, continued or not', () => {
    for (const n of [0, 1, 13, 4096]) expect(crc32(bytes(n))).toBe(nodeCrc32(bytes(n)));
    expect(crc32(bytes(100, 3), crc32(bytes(50)))).toBe(nodeCrc32(bytes(100, 3), nodeCrc32(bytes(50))));
    expect(crc32('IEND')).toBe(nodeCrc32('IEND'));
  });
});

describe('the browser’s node:path and Buffer', () => {
  test('POSIX paths as the extractors join them', () => {
    expect(join('/d2', 'sprites', 'monsters', 'x.png')).toBe('/d2/sprites/monsters/x.png');
    expect(join('/d2', 'sounds/', './a.wav')).toBe('/d2/sounds/a.wav');
    expect(dirname('/d2/music/act1/town.wav')).toBe('/d2/music/act1');
    expect(dirname('/d2')).toBe('/');
  });

  test('base64 as Buffer gives it', () => {
    for (const n of [0, 1, 2, 3, 100, 70_000]) expect(base64(bytes(n))).toBe(Buffer.from(bytes(n)).toString('base64'));
  });

  test('Buffer.from(base64) and Buffer.alloc as Tristram’s map cut uses them (HOR-2344)', () => {
    for (const n of [0, 1, 7, 100, 70_000]) {
      const text = Buffer.from(bytes(n)).toString('base64');
      expect([...WebBuffer.from(text, 'base64')]).toEqual([...Buffer.from(text, 'base64')]);
    }
    const out = WebBuffer.alloc(5);
    out[2] |= 1 << 3;
    expect(out.toString('base64')).toBe(Buffer.from([0, 0, 8, 0, 0]).toString('base64'));
    expect(WebBuffer.from('Tristram').toString()).toBe('Tristram');
  });
});

describe('the browser’s node:fs', () => {
  const sink = () => {
    const ops: string[] = [];
    const written = new Map<string, Uint8Array>();
    return {
      ops,
      written,
      write(path: string, data: Uint8Array) {
        ops.push(`write ${path}`);
        written.set(path, data);
      },
      remove(path: string) {
        ops.push(`remove ${path}`);
      },
    };
  };

  test('writes go to the sink in order; manifests, sizes and listings read back', () => {
    const s = sink();
    fs.useFs(s, [['/d2/sprites/monsters/old.png', 10]], [['/d2/monster-catalog.json', new TextEncoder().encode('{"acts":[]}')]]);
    fs.mkdirSync();
    fs.writeFileSync('/d2/units.json', JSON.stringify({ a: 1 }));
    fs.writeFileSync('/d2/sprites/monsters/zombie-WL.png', bytes(42));
    expect(fs.readFileSync('/d2/units.json', 'utf8')).toBe('{"a":1}');
    expect(JSON.parse(fs.readFileSync('/d2/monster-catalog.json', 'utf8') as string)).toEqual({ acts: [] });
    expect(fs.statSync('/d2/sprites/monsters/zombie-WL.png').size).toBe(42);
    expect(fs.readdirSync('/d2/sprites/monsters')).toEqual(['old.png', 'zombie-WL.png']);
    expect(fs.readdirSync('/d2')).toEqual(['monster-catalog.json', 'sprites', 'units.json']);
    expect(fs.existsSync('/d2/sprites')).toBe(true);
    expect(fs.existsSync('/d2/nothing.json')).toBe(false);
    expect(() => fs.readFileSync('/d2/sprites/monsters/zombie-WL.png')).toThrow(/ENOENT/);
    fs.rmSync('/d2/sprites/monsters');
    expect(fs.existsSync('/d2/sprites/monsters/old.png')).toBe(false);
    expect(s.ops).toEqual(['write /d2/units.json', 'write /d2/sprites/monsters/zombie-WL.png', 'remove /d2/sprites/monsters']);
  });

  test('a manifest stays readable after its bytes moved to the sink (a worker transfers them)', () => {
    const s = sink();
    fs.useFs(s);
    fs.writeFileSync('/d2/audio.json', '{"sounds":{}}');
    // What a transfer does to the sender's buffer.
    structuredClone(s.written.get('/d2/audio.json')!.buffer, { transfer: [s.written.get('/d2/audio.json')!.buffer] });
    expect(fs.readFileSync('/d2/audio.json', 'utf8')).toBe('{"sounds":{}}');
  });

  test('the caller’s buffer is copied: drawing into it again changes nothing written', () => {
    const s = sink();
    fs.useFs(s);
    const pixels = bytes(16);
    fs.writeFileSync('/d2/a.png', pixels);
    pixels.fill(0);
    expect(s.written.get('/d2/a.png')).toEqual(bytes(16));
  });
});

/** An Origin Private File System in memory, as FileSystemDirectoryHandle behaves. */
class MemoryDirectory implements DirectoryHandle {
  readonly kind = 'directory';
  entries = new Map<string, MemoryDirectory | MemoryFile>();
  readonly name: string;
  private sync: boolean;
  constructor(name: string, sync = true) {
    this.name = name;
    this.sync = sync;
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) this.entries.set(name, (entry = new MemoryDirectory(name, this.sync)));
    if (!(entry instanceof MemoryDirectory)) throw Object.assign(new Error(name), { name: entry ? 'TypeMismatchError' : 'NotFoundError' });
    return entry;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    let entry = this.entries.get(name);
    if (!entry && options?.create) this.entries.set(name, (entry = new MemoryFile(name, this.sync)));
    if (!(entry instanceof MemoryFile)) throw Object.assign(new Error(name), { name: entry ? 'TypeMismatchError' : 'NotFoundError' });
    return entry;
  }
  async removeEntry(name: string) {
    if (!this.entries.delete(name)) throw Object.assign(new Error(name), { name: 'NotFoundError' });
  }
  async *values() {
    yield* this.entries.values();
  }
}

class MemoryFile implements FileHandle {
  readonly kind = 'file';
  data = new Uint8Array();
  createSyncAccessHandle?: FileHandle['createSyncAccessHandle'];
  createWritable?: FileHandle['createWritable'];
  readonly name: string;
  constructor(name: string, sync: boolean) {
    this.name = name;
    if (sync) {
      this.createSyncAccessHandle = async () => ({
        truncate: (size: number) => void (this.data = this.data.slice(0, size)),
        write: (data: Uint8Array, options?: { at: number }) => {
          const at = options?.at ?? 0;
          const next = new Uint8Array(Math.max(this.data.length, at + data.length));
          next.set(this.data);
          next.set(data, at);
          this.data = next;
          return data.length;
        },
        flush() {},
        close() {},
      });
    } else {
      this.createWritable = async () => {
        const parts: Uint8Array[] = [];
        return {
          write: async (data: Uint8Array) => void parts.push(data.slice()),
          close: async () => {
            this.data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
            let at = 0;
            for (const part of parts) {
              this.data.set(part, at);
              at += part.length;
            }
          },
        };
      };
    }
  }
  async getFile() {
    return new Blob([this.data.slice()]);
  }
}

describe('the storage writer', () => {
  test.each([true, false])('writes nested files in order with removals, reads and lists them (sync handles: %s)', async (sync) => {
    const root = new MemoryDirectory('', sync);
    const storage = new Storage(root);
    void storage.write('d2/sounds/a.wav', bytes(100));
    void storage.write('d2/sounds/b.wav', bytes(50));
    // A step empties its folder, then fills it: the order they were asked in.
    void storage.remove('d2/sounds');
    void storage.write('d2/sounds/c.wav', bytes(7));
    void storage.writeJson('d2-stamp.json', { parts: { Units: 'abc' } });
    expect(storage.pending).toBe(157 + JSON.stringify({ parts: { Units: 'abc' } }, null, 2).length);
    await storage.flush();
    expect(storage.pending).toBe(0);
    expect(await storage.list('d2')).toEqual([['d2/sounds/c.wav', 7]]);
    expect(await storage.read('d2/sounds/c.wav')).toEqual(bytes(7));
    expect(await storage.read('d2/sounds/a.wav')).toBeNull();
    expect(await storage.readJson('d2-stamp.json')).toEqual({ parts: { Units: 'abc' } });
    expect(await storage.list('nothing')).toEqual([]);
    expect(await storage.folder('d2/nothing')).toBeNull();
  });

  test('a write over a file replaces it whole', async () => {
    const storage = new Storage(new MemoryDirectory(''));
    void storage.write('d2/x.json', bytes(1000));
    void storage.write('d2/x.json', bytes(10, 5));
    await storage.flush();
    expect(await storage.read('d2/x.json')).toEqual(bytes(10, 5));
  });

  test('removing what isn’t there is fine; a failed write fails the flush, once', async () => {
    const root = new MemoryDirectory('');
    const storage = new Storage(root);
    void storage.remove('d2/never');
    await storage.flush();
    root.getDirectoryHandle = async () => {
      throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    };
    void storage.write('d2/y.png', bytes(5));
    await expect(storage.flush()).rejects.toThrow('quota');
    await expect(storage.flush()).resolves.toBeUndefined();
  });
});

describe('the preview’s own storage (HOR-7642)', () => {
  test('a preview build’s root is its own folder; a live build’s is the top, as ever', async () => {
    const top = new MemoryDirectory('');
    expect(await ownRoot(top, false)).toBe(top);
    const preview = await ownRoot(top, true);
    expect(preview.name).toBe(PREVIEW_FOLDER);
    expect(await top.getDirectoryHandle(PREVIEW_FOLDER)).toBe(preview);
  });

  test('a preview’s extraction and stamp never reach the live ones, nor its clear live’s files', async () => {
    const top = new MemoryDirectory('');
    const live = new Storage(await ownRoot(top, false));
    void live.write('d2/data/units.json', bytes(10));
    void live.writeJson('d2-stamp.json', { parts: { Units: 'live' } });
    await live.flush();
    const preview = new Storage(await ownRoot(top, true));
    expect(await preview.readJson('d2-stamp.json')).toBeNull();
    void preview.write('d2/data/units.json', bytes(20, 3));
    void preview.writeJson('d2-stamp.json', { parts: { Units: 'preview' } });
    await preview.flush();
    expect(await live.readJson('d2-stamp.json')).toEqual({ parts: { Units: 'live' } });
    expect(await live.read('d2/data/units.json')).toEqual(bytes(10));
    // The import worker's clear (its stamp and d2/), on the preview's storage.
    void preview.remove('d2-stamp.json');
    void preview.remove('d2');
    await preview.flush();
    expect(await live.list('d2')).toEqual([['d2/data/units.json', 10]]);
    expect(await live.readJson('d2-stamp.json')).toEqual({ parts: { Units: 'live' } });
  });

  test('both workers take a preview’s folder by the build’s VITE_PREVIEW alone, the top otherwise', () => {
    for (const file of ['tools/web/sw.ts', 'tools/web/import-worker.ts']) {
      const code = readFileSync(file, 'utf8');
      expect(code).toContain('new Storage(__D2_PREVIEW__ ? await previewRoot(await opfsTop()) : await opfsTop())');
      expect(code.match(/navigator\.storage\.getDirectory\(\)/g)).toHaveLength(1);
    }
    expect(readFileSync('tools/web/build.ts', 'utf8')).toContain("__D2_PREVIEW__: JSON.stringify(process.env.VITE_PREVIEW === '1')");
  });
});

describe('the service worker’s byte ranges', () => {
  test('ranges as <audio> asks for them', () => {
    expect(rangeOf('bytes=0-', 1000)).toEqual([0, 999]);
    expect(rangeOf('bytes=100-199', 1000)).toEqual([100, 199]);
    expect(rangeOf('bytes=900-5000', 1000)).toEqual([900, 999]);
    expect(rangeOf('bytes=-100', 1000)).toEqual([900, 999]);
    expect(rangeOf('bytes=1000-', 1000)).toBe('unsatisfiable');
    expect(rangeOf('items=0-1', 1000)).toBeNull();
    expect(contentType('music/act1/town1.wav')).toBe('audio/wav');
    expect(contentType('sprites/monsters/fallen-WL.PNG')).toBe('image/png');
  });
});

describe('what a picked folder holds', () => {
  const classic = ['d2data.mpq', 'd2char.mpq', 'd2sfx.mpq', 'd2exp.mpq', 'patch_d2.mpq', 'd2music.mpq', 'd2xmusic.mpq', 'd2speech.mpq', 'd2xtalk.mpq', 'Game.exe', 'save/Hero.d2s'];

  test('a whole 1.14 install, in any case', () => {
    expect(detectInstall(classic)).toEqual({ kind: 'classic', ok: true, problem: null, missing: [], optional: [] });
    expect(detectInstall(classic.map((name) => name.toUpperCase())).ok).toBe(true);
  });

  test('what’s missing, as the desktop app says it', () => {
    const without = (...names: string[]) => classic.filter((name) => !names.includes(name));
    expect(detectInstall(without('d2music.mpq', 'd2xtalk.mpq'))).toMatchObject({ ok: true, optional: ['d2music.mpq', 'd2xtalk.mpq'] });
    expect(detectInstall(without('d2char.mpq', 'd2sfx.mpq'))).toMatchObject({ ok: false, problem: 'base', missing: ['d2char.mpq', 'd2sfx.mpq'] });
    expect(detectInstall(without('d2exp.mpq'))).toMatchObject({ ok: false, problem: 'expansion' });
    expect(detectInstall(without('patch_d2.mpq'))).toMatchObject({ ok: false, problem: 'patch' });
    expect(detectInstall(['Photos/a.jpg'])).toMatchObject({ kind: null, ok: false, problem: 'not-d2' });
    // An MPQ a folder down isn't the install's.
    expect(detectInstall(classic.map((name) => `old/${name}`))).toMatchObject({ ok: false, problem: 'not-d2' });
  });

  test('D2R’s storage is recognised, and extracts', () => {
    expect(detectInstall(['.build.info', 'Data/data/data.000', 'Data/data/0000000001.idx', 'Data/config/ab/cd/abcd'])).toEqual({ kind: 'd2r', ok: true, problem: null, missing: [], optional: [] });
    // Its .build.info alone isn't one.
    expect(detectInstall(['.build.info', 'Launcher.db'])).toMatchObject({ kind: null, ok: false, problem: 'not-d2' });
  });

  test('the browser’s picked paths lose the folder’s own name; only what the extraction reads is kept', () => {
    const file = (path: string) => Object.assign(new File([], path.split('/').pop()!), { webkitRelativePath: path });
    const picked = pickedFiles([file('Diablo II/d2data.mpq'), file('Diablo II/save/Hero.d2s')]);
    expect(picked.map(([path]) => path)).toEqual(['d2data.mpq', 'save/Hero.d2s']);
    expect(['d2data.mpq', 'D2EXP.MPQ', 'Game.exe', 'save/Hero.d2s', '.build.info', 'Data/data/data.000', 'Data/hd/x.png'].filter(installReads)).toEqual([
      'd2data.mpq',
      'D2EXP.MPQ',
      '.build.info',
      'Data/data/data.000',
    ]);
  });
});

describe('StormLib’s file system over picked files', () => {
  /** Emscripten's FS, as much of it as sourcefs.ts uses. */
  function fakeFs(): EmscriptenFs {
    let id = 0;
    return {
      createNode: (parent, name, mode) => ({ id: ++id, name, mode, parent }) as unknown as FsNode,
      isFile: (mode) => (mode & 0o170000) === 0o100000,
      ErrnoError: class extends Error {
        constructor(errno: number) {
          super(`errno ${errno}`);
        }
      },
    };
  }
  const reader = { readAsArrayBuffer: (blob: never) => new Uint8Array((blob as unknown as { bytes: Uint8Array }).bytes).buffer as ArrayBuffer };
  const blob = (data: Uint8Array) => ({ size: data.length, bytes: data, slice: (start: number, end: number) => blob(data.slice(start, end)) });

  test('mounts the picked MPQs under their lower-case names and reads them by range', () => {
    const data = bytes(10_000);
    const source = blobFileSource([['D2DATA.MPQ', blob(data)]], reader);
    const type = sourceFs(fakeFs());
    const root = type.mount({ opts: { source, files: [{ path: 'D2DATA.MPQ', name: 'd2data.mpq' }, { path: 'missing.mpq', name: 'missing.mpq' }] } });
    const children = root.contents as Record<string, FsNode & { stream_ops: { read: Function; llseek: Function }; node_ops: { getattr: Function; lookup: Function } }>;
    expect(Object.keys(children)).toEqual(['d2data.mpq']);
    const node = children['d2data.mpq'];
    expect(node.node_ops.getattr(node).size).toBe(10_000);
    const buffer = new Uint8Array(64);
    expect(node.stream_ops.read({ node, position: 0 }, buffer, 8, 32, 5000)).toBe(32);
    expect(buffer.subarray(8, 40)).toEqual(data.subarray(5000, 5032));
    expect(node.stream_ops.read({ node, position: 0 }, buffer, 0, 64, 9990)).toBe(10);
    expect(node.stream_ops.read({ node, position: 0 }, buffer, 0, 64, 10_000)).toBe(0);
    expect(node.stream_ops.llseek({ node, position: 100 }, 20, 1)).toBe(120);
    expect(node.stream_ops.llseek({ node, position: 0 }, -10, 2)).toBe(9990);
    expect(() => node.node_ops.lookup(root, 'patch_d2.mpq')).toThrow('errno 44');
  });
});
