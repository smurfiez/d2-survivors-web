// HOR-8134: a local replay plays a run only on the game data the run was played on, or says it won't. On 16 Nov a
// night's local replays ran on the main checkout's extraction while the beta's runs were played on another, and a run
// the box proved parted locally, the data's doing.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeBundle, FORMAT } from '../tools/replay/format.ts';
import { localPack, packFrom, wrongData } from '../tools/replay/simPack.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const file = (bytes: Uint8Array) => {
  const dir = mkdtempSync(join(tmpdir(), 'simpack-'));
  dirs.push(dir);
  const path = join(dir, 'x.pack.gz');
  writeFileSync(path, bytes);
  return path;
};

describe('a local replay on its own game data (HOR-8134)', () => {
  it('plays jobs on the data they were played on', () => {
    expect(wrongData([{ run: 'rA', data: '7196fe865935ef00' }, { run: 'rB', data: '7196fe865935ef00' }], '7196fe865935ef00', 'here')).toBeNull();
  });

  it('stops a job played on other data, naming both hashes and the run', () => {
    const why = wrongData([{ run: 'rOk', data: '7196fe865935ef00' }, { run: 'rAa5x', data: '7196fe865935ef00' }, { run: 'rAa6x', data: '7196fe865935ef00' }], '3fc8786123beafe5', "this checkout's extraction");
    expect(why).toContain('rAa5x was played on 7196fe865935ef00');
    expect(why).toContain('rAa6x was played on 7196fe865935ef00');
    expect(why).toContain("3fc8786123beafe5 (this checkout's extraction)");
    expect(why).toContain('D2S_SIM_PACK');
    // Only the jobs on other data are named.
    expect(wrongData([{ run: 'rOk', data: 'aaaa' }, { run: 'rOff', data: 'bbbb' }], 'aaaa', 'x')).not.toContain('rOk');
  });

  it("plays on D2S_SIM_PACK's pack in place of the extraction", () => {
    const path = file(encodeBundle({ format: FORMAT, kind: 'pack', id: '7196fe865935ef00', files: { 'd2/units.json': Buffer.from('{}').toString('base64') }, sizes: {} }));
    const env = { D2S_SIM_PACK: path };
    const here = () => {
      throw new Error("the extraction isn't read where D2S_SIM_PACK is set");
    };
    expect(localPack(here, env).id).toBe('7196fe865935ef00');
    expect(localPack(() => ({ format: FORMAT, kind: 'pack', id: '3fc8786123beafe5', files: {} }), {}).id).toBe('3fc8786123beafe5');
    expect(packFrom(env)).toBe(`D2S_SIM_PACK ${path}`);
    expect(packFrom({})).toBe("this checkout's extraction");
  });

  it("refuses a build's bundle named as a sim pack", () => {
    const path = file(encodeBundle({ format: FORMAT, kind: 'build', id: 'dev', files: {} }));
    expect(() => localPack(() => ({ format: FORMAT, kind: 'pack', id: 'x', files: {} }), { D2S_SIM_PACK: path })).toThrow(/is a build, not a sim pack/);
  });
});
