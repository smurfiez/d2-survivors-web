import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { betaPage, FALLBACK_RELEASE, liveCopyApi, liveCopyBuild, liveCopyHere, LIVE_API, onlineApi, onlineBuild, onlinePage, STAGING_API } from '../src/game/online/config.ts';

afterEach(() => {
  delete (globalThis as { __d2ApiBase?: unknown }).__d2ApiBase;
});

describe('online API selection', () => {
  test('reads the runtime base first, then dev, preview, and the release switch', () => {
    (globalThis as { __d2ApiBase?: string }).__d2ApiBase = 'https://api.example.test/';
    expect(onlineApi({}, false)).toBe('https://api.example.test');
    delete (globalThis as { __d2ApiBase?: string }).__d2ApiBase;
    expect(onlineApi({ DEV: true }, false)).toBe(STAGING_API);
    expect(onlineApi({ DEV: true, VITE_ONLINE_API: 'http://127.0.0.1:8787' }, false)).toBe('http://127.0.0.1:8787');
    expect(onlineApi({ DEV: true, MODE: 'warlock' }, false)).toBeNull();
    expect(onlineApi({ VITE_PREVIEW: '1' }, false)).toBe(STAGING_API);
    expect(onlineApi({}, false)).toBeNull();
    expect(onlineApi({}, true)).toBe(LIVE_API);
    expect(onlineApi({ VITE_ONLINE: '1' }, false)).toBe(LIVE_API);
    // The removed Windows beta app flag no longer selects staging.
    expect(onlineApi({ VITE_BETA_APP: '1' } as never, false)).toBeNull();
  });

  test('onlineBuild normalizes release ids and non-release labels to dev', () => {
    expect(onlineBuild('20261125.1')).toBe('20261125.1');
    expect(onlineBuild('20261125.1-fork.2')).toBe('20261125.1');
    expect(onlineBuild('beta 20261127.1131 ·abc1234')).toBe('dev');
    expect(onlineBuild('preview branch')).toBe('dev');
  });
});

describe('beta and preview pages', () => {
  test('betaPage is a non-dev preview build', () => {
    expect(betaPage({ VITE_PREVIEW: '1' })).toBe(true);
    expect(betaPage({})).toBe(false);
    expect(betaPage({ DEV: true, VITE_PREVIEW: '1' })).toBe(false);
  });

  test('COPY MY LIVE SAVE is offered on previews and dev stand-ins only', () => {
    expect(liveCopyHere({ VITE_PREVIEW: '1' })).toBe(true);
    expect(liveCopyHere({ DEV: true, VITE_LIVE_API: 'http://127.0.0.1:8788' })).toBe(true);
    expect(liveCopyHere({ DEV: true })).toBe(false);
    expect(liveCopyHere({})).toBe(false);
    expect(liveCopyHere({ VITE_BETA_APP: '1' } as never)).toBe(false);
    expect(liveCopyApi({ VITE_PREVIEW: '1' })).toBe(LIVE_API);
    expect(liveCopyApi({ DEV: true, VITE_LIVE_API: 'http://x' })).toBe('http://x');
    expect(liveCopyBuild('20261125.1')).toBe('20261125.1');
    expect(liveCopyBuild('')).toBe(FALLBACK_RELEASE);
    expect(liveCopyBuild('dev')).toBe(FALLBACK_RELEASE);
  });

  test("liveCopyBuild() defaults to the release stamped into the build's changelog", () => {
    const newest = JSON.parse(readFileSync('public/changelog.json', 'utf8')) as { build: string }[];
    expect(liveCopyBuild()).toBe(newest[0].build);
  });

  test('onlinePage names the page commit and time on preview pages only when the header is on', () => {
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'dev ·abc1234', 100, true)).toBe('abc1234@100');
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'dev ·abc1234', 100, false)).toBeNull();
    expect(onlinePage({}, 'dev ·abc1234', 100, true)).toBeNull();
    expect(onlinePage({ DEV: true, VITE_PREVIEW: '1' }, 'dev ·abc1234', 100, true)).toBeNull();
    expect(onlinePage({ VITE_PREVIEW: '1' }, 'no commit here', 100, true)).toBeNull();
  });
});
