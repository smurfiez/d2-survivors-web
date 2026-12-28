// HOR-6838: SOUND OPTIONS' OTHER MUSIC in Safari. Off, the game asks WebKit for a 'playback' session as HOR-3565 did: it
// plays through the silent switch and stops other apps' music. On, an 'ambient' one: the game's sound mixes with the
// other app's music and follows the switch. Either is a fixed type, never 'auto', which HOR-3565's mid-run silence came from.
import { beforeEach, expect, test, vi } from 'vitest';
import { optionRows } from '../src/game/frontend/optionRows.ts';

const session = { type: 'auto' };
beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('navigator', { audioSession: session, maxTouchPoints: 5 });
});

const { audioSessionType, audioSettings, canMixMusic, initAudio, setOtherMusic } = await import('../src/game/audio.ts');

test('OTHER MUSIC off asks for playback, through the silent switch; on asks for ambient, beside other music', () => {
  expect(audioSessionType(false)).toBe('playback');
  expect(audioSessionType(true)).toBe('ambient');
});

test('the session follows OTHER MUSIC at once, and the choice is saved with the other sound settings', () => {
  expect(audioSettings().otherMusic).toBe(false);
  initAudio({ sounds: {}, music: {}, drops: {} });
  expect(session.type).toBe('playback');
  setOtherMusic(true);
  expect(session.type).toBe('ambient');
  expect(JSON.parse(localStorage.getItem('d2-survivors/audio/v2')!).otherMusic).toBe(true);
  setOtherMusic(false);
  expect(session.type).toBe('playback');
  expect(JSON.parse(localStorage.getItem('d2-survivors/audio/v2')!).otherMusic).toBe(false);
});

test("OTHER MUSIC is offered only on a touch screen's browser with an audio session", () => {
  expect(canMixMusic()).toBe(true);
  vi.stubGlobal('navigator', { audioSession: session, maxTouchPoints: 0 });
  expect(canMixMusic()).toBe(false);
  vi.stubGlobal('navigator', { maxTouchPoints: 5 });
  expect(canMixMusic()).toBe(false);
});

test("SOUND OPTIONS has the OTHER MUSIC line only where it's offered, before PREVIOUS MENU", () => {
  const place = { inGame: false, updates: false, files: false };
  expect(optionRows('sound', place).map((row) => row.label)).toEqual(['SOUND', 'MUSIC', 'MUTE', 'PREVIOUS MENU']);
  expect(optionRows('sound', { ...place, otherMusic: true }).map((row) => row.label)).toEqual(['SOUND', 'MUSIC', 'MUTE', 'OTHER MUSIC', 'PREVIOUS MENU']);
});
