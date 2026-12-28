// HOR-873: a music track the browser won't route through Web Audio leaves the music silent and never throws. Chrome's
// MediaElementAudioSourceNode threw ("HTMLMediaElement already connected previously to a different
// MediaElementSourceNode") as SAVE AND EXIT GAME brought up the main menu: Frontend.menu's playMusic('title') threw
// before the menu showed, so the Esc menu stayed up with the run already left, and RETURN TO GAME did nothing.
import { expect, test, vi } from 'vitest';

const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
class Node {
  gain = param();
  connect<T>(next: T) {
    return next;
  }
  disconnect() {}
}

test('a track whose source node throws leaves the music silent, and playMusic returns', async () => {
  vi.useFakeTimers();
  const listeners = new Map<string, () => void>();
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => listeners.set(type, fn));
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  vi.stubGlobal(
    'AudioContext',
    class {
      currentTime = 0;
      destination = new Node();
      resume = () => Promise.resolve();
    },
  );
  vi.stubGlobal('GainNode', Node);
  vi.stubGlobal('DynamicsCompressorNode', Node);
  const played: string[] = [];
  vi.stubGlobal(
    'Audio',
    class {
      loop = false;
      src: string;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        played.push(this.src);
        return Promise.resolve();
      }
      pause() {}
      removeAttribute() {}
      load() {}
    },
  );
  vi.stubGlobal(
    'MediaElementAudioSourceNode',
    class {
      constructor() {
        throw new DOMException('HTMLMediaElement already connected previously to a different MediaElementSourceNode.', 'InvalidStateError');
      }
    },
  );
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { initAudio, playMusic } = await import('../src/game/audio.ts');
  initAudio({ sounds: {}, music: { title: { file: 'music/title.m4a', volume: 1 }, act1: { file: 'music/act1.m4a', volume: 1 } }, drops: {} });
  // The first key unlocks the audio, as a player's does.
  listeners.get('keydown')!();
  expect(() => playMusic('title')).not.toThrow();
  expect(() => playMusic('act1')).not.toThrow();
  expect(played).toEqual([]);
  vi.useRealTimers();
});
