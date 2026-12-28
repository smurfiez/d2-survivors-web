// HOR-7986: the Druid's Ravens vanished depending on which way they flew. The Raven's idle and flight COFs (druidhawk,
// hk NU and WL) list 16 directions over DCCs of 8, and the extraction drew each COF direction from the DCC direction of
// its own number, so the eight in-between ones (8-15) came out empty: a raven flying SSW or WNW was drawn as nothing.
// D2 draws those as the DCCs' nearest way round, and so does the extraction now.
import { describe, expect, test } from 'vitest';
import { clockwise } from '../src/d2/cof.ts';
import { sameAsNeighbours } from '../tools/extract-classes.ts';
import type { Sheet } from '../tools/lib.ts';

/** A 16-direction sheet of 2 frames whose first 8 directions draw (each its own colour index) and the rest don't. */
function ravenLike(): Sheet {
  const frames = Array.from({ length: 16 }, (_, d) => Array.from({ length: 2 }, () => new Uint8Array(4).fill(d < 8 ? d + 1 : 0)));
  return { directions: 16, framesPerDirection: 2, box: { left: 0, top: 0, width: 2, height: 2 } as Sheet['box'], frames };
}

const drawn = (sheet: Sheet, d: number) => sheet.frames[d].every((frame) => frame.some((index) => index));

describe('a COF with more directions than its DCCs (HOR-7986)', () => {
  test('every direction draws, as its nearest drawn one', () => {
    const sheet = sameAsNeighbours(ravenLike())!;
    for (let d = 0; d < 16; d++) expect(drawn(sheet, d), `direction ${d}`).toBe(true);
    // Clockwise from facing the camera: S (4), SSW (8), SW (0)...: each in-between one takes the next one round's art.
    const order = clockwise(16);
    for (let at = 1; at < 16; at += 2) {
      const d = order[at];
      expect(sheet.frames[d][0][0], `direction ${d}`).toBe(order[(at + 1) % 16] + 1);
    }
    // The ones the DCCs draw keep their own.
    for (let d = 0; d < 8; d++) expect(sheet.frames[d][0][0]).toBe(d + 1);
  });

  test('a sheet with every direction drawn, or none, is left as it is', () => {
    const full = ravenLike();
    for (let d = 8; d < 16; d++) for (const frame of full.frames[d]) frame.fill(9);
    expect(sameAsNeighbours(full)).toBe(full);
    const empty = ravenLike();
    for (const row of empty.frames) for (const frame of row) frame.fill(0);
    expect(sameAsNeighbours(empty)).toBe(empty);
    expect(sameAsNeighbours(null)).toBe(null);
  });

  test('its shadow and colour frames follow the same directions', () => {
    const sheet = ravenLike();
    sheet.shadow = sheet.frames.map((row) => row.map((frame) => frame.slice()));
    sheet.rgba = sheet.frames.map((row) => row.map((frame) => new Uint8Array(16).fill(frame[0])));
    const filled = sameAsNeighbours(sheet)!;
    for (let d = 0; d < 16; d++) {
      expect(filled.shadow![d][0][0]).toBe(filled.frames[d][0][0]);
      expect(filled.rgba![d][0][0]).toBe(filled.frames[d][0][0]);
    }
  });
});
