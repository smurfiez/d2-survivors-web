// The shipped chunks' shapes a release puts (HOR-9710, tools/replay/chunkPut.ts), read out of its packed apps.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const { releaseChunks, shapesOf } = (await import('../tools/replay/chunkPut.ts' as string)) as {
  releaseChunks: (dir: string, build: string) => [string, string][];
  shapesOf: (sources: Iterable<[string, string]>) => Map<string, { lines: number[]; acts: string[] | null }>;
};

const GAME = 'class G{act(e){n(Error().stack);o.sync.act(e)}\nequip(){this.act(1)}}';

/** An app.asar as electron-builder packs one: two pickled sizes, the header, the files' bytes. */
function asar(version: string, chunks: Record<string, string>) {
  const bodies: Buffer[] = [];
  let offset = 0;
  const file = (text: string) => {
    const body = Buffer.from(text);
    bodies.push(body);
    const at = offset;
    offset += body.length;
    return { size: body.length, offset: String(at) };
  };
  const files = { 'package.json': file(JSON.stringify({ version })), desktop: { files: { dist: { files: { web: { files: { assets: { files: Object.fromEntries(Object.entries(chunks).map(([n, t]) => [n, file(t)])) } } } } } } } };
  const json = Buffer.from(JSON.stringify({ files }));
  const padded = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(16);
  head.writeUInt32LE(4, 0);
  head.writeUInt32LE(padded + 8, 4);
  head.writeUInt32LE(padded + 4, 8);
  head.writeUInt32LE(json.length, 12);
  return Buffer.concat([head, json, Buffer.alloc(padded - json.length), ...bodies]);
}

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'd2s-chunk-put-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const pack = (app: string, version: string, chunks: Record<string, string>) => {
  mkdirSync(join(dir, app), { recursive: true });
  writeFileSync(join(dir, app, 'app.asar'), asar(version, chunks));
};

describe("a release's chunks, as shipped (HOR-9710)", () => {
  it("reads every app's page chunks and measures them", () => {
    pack('win-unpacked/resources', '2026.1219.1', { 'Game-DFolb0HZ.js': GAME, 'index-B3xq9_aZ.js': 'let ü=1' });
    pack('mac/D2.app/Contents/Resources', '2026.1219.1', { 'Game-DFolb0HZ.js': GAME });
    const shapes = shapesOf(releaseChunks(dir, '20261219.1'));
    expect([...shapes.keys()].sort()).toEqual(['Game-DFolb0HZ.js', 'index-B3xq9_aZ.js']);
    expect(shapes.get('Game-DFolb0HZ.js')).toEqual({ lines: GAME.split('\n').map((l) => l.length), acts: ['1:40', '2:14'] });
    expect(shapes.get('index-B3xq9_aZ.js')).toEqual({ lines: [7], acts: null });
  });

  it("refuses another build's apps, one name for two contents, and a page whose Game.act it can't find", () => {
    pack('win-unpacked/resources', '2026.105.3', { 'Game-DFolb0HZ.js': GAME });
    expect(() => releaseChunks(dir, '20261219.1')).toThrow('is build 20260105.3, not 20261219.1');
    expect(() => shapesOf([['Game-DFolb0HZ.js', GAME], ['Game-DFolb0HZ.js', `${GAME} `]])).toThrow('two different files');
    expect(() => shapesOf([['index-B3xq9_aZ.js', 'let a']])).toThrow("no chunk holds Game.act's calls");
  });
});
