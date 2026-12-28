// A Mac whose GPU Chromium leaves off by its own blocklist (desktop/gpuBlocklist.ts, HOR-9279): a 2015 iMac's Iris Pro
// 6200 played on Pixi's canvas renderer, on the CPU, at 13 fps, its units washed out and its corner map black. The app
// starts again ignoring the blocklist, keeps that where WebGL then draws on the GPU, and goes back where it doesn't.
import { describe, expect, test } from 'vitest';
import { blocklistStep, describeBlocklist, ignoresBlocklist, type BlocklistSetting } from '../desktop/gpuBlocklist.ts';

const ON_GPU = { webgl: 'enabled', gpu_compositing: 'enabled' };
// The player's COPY DIAGNOSTICS, 8 Dec: "GPU webgl disabled_off, compositing disabled_software ... processes gone: none".
const LISTED = { webgl: 'disabled_off', gpu_compositing: 'disabled_software' };
const V = '2026.1208.1';

const step = (o: Partial<Parameters<typeof blocklistStep>[0]>) =>
  blocklistStep({ platform: 'darwin', env: undefined, ignoring: false, setting: undefined, version: V, status: ON_GPU, gpuGone: [], onLoad: true, ...o });

describe('a GPU Chromium leaves off on a Mac', () => {
  test('a Mac drawing on its GPU is left alone', () => {
    expect(step({})).toBeNull();
    expect(ignoresBlocklist('darwin', undefined, undefined, V)).toBe(false);
  });

  test('a Mac whose GPU is off with no GPU process gone starts again ignoring the blocklist', () => {
    expect(step({ status: LISTED })).toEqual({
      save: { version: V, state: 'trying', reason: 'webgl disabled_off, compositing disabled_software' },
      relaunch: true,
    });
    const trying: BlocklistSetting = { version: V, state: 'trying', reason: 'webgl disabled_off, compositing disabled_software' };
    expect(ignoresBlocklist('darwin', undefined, trying, V)).toBe(true);
  });

  test('ignoring it, WebGL on the GPU keeps it, in later versions too', () => {
    const trying: BlocklistSetting = { version: V, state: 'trying', reason: 'webgl disabled_off, compositing disabled_software' };
    const kept = step({ ignoring: true, setting: trying });
    expect(kept).toEqual({ save: { ...trying, state: 'on' }, relaunch: false });
    expect(ignoresBlocklist('darwin', undefined, kept!.save, '2026.1220.1')).toBe(true);
    // Once on, a load on the GPU changes nothing.
    expect(step({ ignoring: true, setting: kept!.save })).toBeNull();
  });

  test('ignoring it, the GPU still off or its process failing goes back without it, for that version', () => {
    const trying: BlocklistSetting = { version: V, state: 'trying', reason: 'webgl disabled_off, compositing disabled_software' };
    expect(step({ ignoring: true, setting: trying, status: LISTED })).toEqual({
      save: { version: V, state: 'off', reason: 'webgl disabled_off, compositing disabled_software' },
      relaunch: true,
    });
    expect(step({ ignoring: true, setting: trying, gpuGone: [{ reason: 'launch-failed', atSeconds: 2 }] })).toEqual({
      save: { version: V, state: 'off', reason: 'GPU process launch-failed at 2 s' },
      relaunch: true,
    });
    expect(step({ ignoring: true, setting: trying, gpuGone: [{ reason: 'crashed', atSeconds: 1 }, { reason: 'crashed', atSeconds: 4 }] })).toEqual({
      save: { version: V, state: 'off', reason: 'GPU process crashed 2 times, at 1, 4 s' },
      relaunch: true,
    });
    // A lone crash is Chromium's to start again (HOR-4484).
    expect(step({ ignoring: true, setting: trying, gpuGone: [{ reason: 'crashed', atSeconds: 1 }] })).toEqual({ save: { ...trying, state: 'on' }, relaunch: false });
  });

  test('gone back, it plays that version without, and tries once more in the next', () => {
    const off: BlocklistSetting = { version: V, state: 'off', reason: 'webgl disabled_off, compositing disabled_software' };
    expect(ignoresBlocklist('darwin', undefined, off, V)).toBe(false);
    expect(step({ setting: off, status: LISTED })).toBeNull();
    expect(step({ setting: off, status: LISTED, version: '2026.1220.1' })?.save.state).toBe('trying');
    // A try in another version doesn't carry over.
    expect(ignoresBlocklist('darwin', undefined, { ...off, state: 'trying' }, '2026.1220.1')).toBe(false);
  });

  test('a GPU off after its process went is a driver failing, not the blocklist: nothing forced', () => {
    expect(step({ status: LISTED, gpuGone: [{ reason: 'crashed', atSeconds: 40 }] })).toBeNull();
  });

  test('in play (a GPU process gone, not a load), it never starts the app again', () => {
    expect(step({ status: LISTED, onLoad: false })).toBeNull();
    const on: BlocklistSetting = { version: V, state: 'on', reason: 'webgl disabled_off, compositing disabled_software' };
    expect(step({ ignoring: true, setting: on, status: LISTED, onLoad: false, gpuGone: [{ reason: 'crashed', atSeconds: 900 }] })).toEqual({
      save: { version: V, state: 'off', reason: 'webgl disabled_off, compositing disabled_software' },
      relaunch: false,
    });
  });

  test('only on a Mac: Windows has its ANGLE fall back, and on Linux the blocklist keeps WebGL off llvmpipe', () => {
    expect(step({ platform: 'win32', status: LISTED })).toBeNull();
    expect(step({ platform: 'linux', status: LISTED })).toBeNull();
    expect(ignoresBlocklist('win32', undefined, { version: V, state: 'on', reason: '' }, V)).toBe(false);
  });

  test('D2S_GPU_BLOCKLIST forces it either way and the app does nothing on its own', () => {
    expect(ignoresBlocklist('linux', 'ignore', undefined, V)).toBe(true);
    expect(ignoresBlocklist('darwin', 'keep', { version: V, state: 'on', reason: '' }, V)).toBe(false);
    expect(step({ env: 'keep', status: LISTED })).toBeNull();
    expect(step({ env: 'ignore', ignoring: true, status: LISTED })).toBeNull();
  });

  test("COPY DIAGNOSTICS' words for it", () => {
    const reason = 'webgl disabled_off, compositing disabled_software';
    expect(describeBlocklist(false, undefined, undefined)).toBeNull();
    expect(describeBlocklist(true, undefined, { version: V, state: 'trying', reason })).toBe(`ignored, trying (${reason})`);
    expect(describeBlocklist(true, undefined, { version: V, state: 'on', reason })).toBe(`ignored since ${V} (${reason})`);
    expect(describeBlocklist(false, undefined, { version: V, state: 'off', reason })).toBe(`kept (ignoring it failed in ${V}: ${reason})`);
    expect(describeBlocklist(true, 'ignore', undefined)).toBe('ignored (D2S_GPU_BLOCKLIST)');
  });
});
