// HOR-5711: a player's desktop setup stopped at Sounds and music on "ENOENT: no such file or directory, stat
// '…\d2\music\act2\valley.wav'". The audio step stats every file it wrote only to log the MB of sounds and music, so
// one file gone by then (removed after it was written, by an antivirus perhaps, or an encode that failed) threw and
// cost the whole extraction a log line. The count now skips such a file and leaves it out by name, as a sound that
// won't decode is (lib.ts decodedOrSkip), and the game plays it as silence.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { writtenBytes } from '../tools/extract-audio.ts';
import { takeLeftOut } from '../tools/lib.ts';

let out: string;
beforeEach(() => {
  takeLeftOut();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  out = mkdtempSync(join(tmpdir(), 'audio-tally-'));
  mkdirSync(join(out, 'sounds', 'monster'), { recursive: true });
  mkdirSync(join(out, 'music', 'act2'), { recursive: true });
  writeFileSync(join(out, 'sounds', 'monster', 'death1.wav'), new Uint8Array(300));
  writeFileSync(join(out, 'music', 'act2', 'harem.wav'), new Uint8Array(2000));
});
afterEach(() => {
  rmSync(out, { recursive: true, force: true });
  vi.restoreAllMocks();
});

test('a written file gone by the count is left out by name, and the audio step goes on', () => {
  const written = ['sounds/monster/death1.wav', 'music/act2/harem.wav', 'music/act2/valley.wav'];
  expect(writtenBytes(out, written)).toEqual({ sounds: 300, music: 2000 });
  expect(takeLeftOut()).toEqual([expect.stringMatching(/^music\/act2\/valley\.wav \(.*gone.*\)$/)]);
});

test("the disk's other failures still stop it", () => {
  // A path through a file, not a folder: ENOTDIR, not a file gone, so the setup still says what the disk did.
  expect(() => writtenBytes(out, ['sounds/monster/death1.wav/x.wav'])).toThrow(/ENOTDIR/);
});
