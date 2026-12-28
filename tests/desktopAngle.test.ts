// The desktop app's WebGL backend (desktop/angle.ts, HOR-727): D3D11on12 on Windows, where Direct3D 11's GPU process
// grows without end in play, and back to Chromium's default where D3D11on12 can't start, for that version only (HOR-3356).
import { describe, expect, test } from 'vitest';
import { angleSwitch, describeAngle, fallBack, startSetting, STARTUP_SECONDS } from '../desktop/angle.ts';

const ON_GPU = { webgl: 'enabled', gpu_compositing: 'enabled' };

describe('the ANGLE backend', () => {
  test('Windows asks for D3D11on12; a Mac and Linux keep their own', () => {
    expect(angleSwitch('win32', undefined, undefined)).toBe('d3d11on12');
    expect(angleSwitch('darwin', undefined, undefined)).toBeNull();
    expect(angleSwitch('linux', undefined, undefined)).toBeNull();
  });

  test("desktop.json's 'd3d11' is Chromium's default (no switch); another value is forced; D2S_ANGLE wins", () => {
    expect(angleSwitch('win32', undefined, 'd3d11')).toBeNull();
    expect(angleSwitch('win32', undefined, 'gl')).toBe('gl');
    expect(angleSwitch('win32', 'vulkan', 'd3d11')).toBe('vulkan');
    expect(angleSwitch('win32', 'd3d11', undefined)).toBeNull();
    expect(angleSwitch('darwin', 'gl', undefined)).toBeNull();
  });

  test('D3D11on12 drawing on the GPU stays', () => {
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [])).toBeNull();
    expect(fallBack('d3d11on12', undefined, undefined, { webgl: 'enabled_force', gpu_compositing: 'enabled' }, [])).toBeNull();
  });

  test('without a GPU for the page, or a GPU process that fails to start, it goes back to the default', () => {
    expect(fallBack('d3d11on12', undefined, undefined, { webgl: 'unavailable_software', gpu_compositing: 'disabled_software' }, [])).toBe(
      'webgl unavailable_software, compositing disabled_software',
    );
    expect(fallBack('d3d11on12', undefined, undefined, { webgl: 'enabled', gpu_compositing: 'disabled_software' }, [])).toBe('webgl enabled, compositing disabled_software');
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'launch-failed', atSeconds: 2 }])).toBe('GPU process launch-failed at 2 s');
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'crashed', atSeconds: 1 }, { reason: 'crashed', atSeconds: 3 }])).toBe('GPU process crashed 2 times, at 1, 3 s');
  });

  test('one GPU process crash at launch, its restart drawing on the GPU, stays on D3D11on12 (HOR-4484)', () => {
    // An RTX 5090's app fell back for a crash at 1 s, and played that version on Direct3D 11: 6.4 GB, 3 fps an hour in.
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'crashed', atSeconds: 1 }])).toBeNull();
    // A later crash in play doesn't count toward it either.
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'crashed', atSeconds: 1 }, { reason: 'crashed', atSeconds: STARTUP_SECONDS + 5 }])).toBeNull();
  });

  test('a GPU process crashing later in play is a driver reset, not the backend', () => {
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'crashed', atSeconds: STARTUP_SECONDS + 1 }])).toBeNull();
    expect(fallBack('d3d11on12', undefined, undefined, ON_GPU, [{ reason: 'killed', atSeconds: 1 }])).toBeNull();
  });

  test("only the app's own choice falls back, so a forced backend or the default never loops", () => {
    const software = { webgl: 'unavailable_software', gpu_compositing: 'disabled_software' };
    expect(fallBack(null, undefined, 'd3d11', software, [])).toBeNull();
    expect(fallBack('d3d11on12', 'd3d11on12', undefined, software, [])).toBeNull();
    expect(fallBack('gl', undefined, 'gl', software, [])).toBeNull();
  });

  test('a fall back holds only in the version that wrote it: the next one tries D3D11on12 again (HOR-3356)', () => {
    const fellBack = { version: '2026.1026.1', reason: 'webgl unavailable_software, compositing disabled_software' };
    expect(startSetting('d3d11', fellBack, '2026.1026.1')).toBe('d3d11');
    expect(angleSwitch('win32', undefined, startSetting('d3d11', fellBack, '2026.1026.1'))).toBeNull();
    expect(startSetting('d3d11', fellBack, '2026.1027.1')).toBeUndefined();
    expect(angleSwitch('win32', undefined, startSetting('d3d11', fellBack, '2026.1027.1'))).toBe('d3d11on12');
    // Written before the version was kept: HOR-3356's player, on Direct3D 11 at 22 GB with nothing to say why.
    expect(startSetting('d3d11', undefined, '2026.1027.1')).toBeUndefined();
    // A backend forced in desktop.json stays forced.
    expect(startSetting('gl', undefined, '2026.1027.1')).toBe('gl');
    expect(startSetting(undefined, fellBack, '2026.1027.1')).toBeUndefined();
  });

  test('tried again and still without a GPU, it falls back again, for this version, and never loops within one', () => {
    const software = { webgl: 'unavailable_software', gpu_compositing: 'disabled_software' };
    const retry = startSetting('d3d11', { version: '2026.1026.1', reason: 'x' }, '2026.1027.1');
    expect(fallBack(angleSwitch('win32', undefined, retry), undefined, retry, software, [])).not.toBeNull();
    const after = startSetting('d3d11', { version: '2026.1027.1', reason: 'x' }, '2026.1027.1');
    expect(fallBack(angleSwitch('win32', undefined, after), undefined, after, software, [])).toBeNull();
  });

  test("COPY DIAGNOSTICS names the backend, and on Chromium's default the fall back that chose it", () => {
    const fellBack = { version: '2026.1027.1', reason: 'GPU process launch-failed at 4 s' };
    expect(describeAngle('d3d11on12', undefined, undefined)).toBe('d3d11on12');
    expect(describeAngle(null, 'd3d11', fellBack)).toBe('default (fell back in 2026.1027.1: GPU process launch-failed at 4 s)');
    expect(describeAngle(null, undefined, undefined)).toBe('default');
    expect(describeAngle(null, 'd3d11', undefined)).toBe('default');
  });
});
