// The desktop app's permissions (HOR-9113, desktop/permissions.ts): the app's own pages keep every one they had; a page
// from anywhere else (the server's Turnstile page, Cloudflare's script, a page an XSS brought in) gets none.
import { describe, expect, it } from 'vitest';
import { permissionAllowed } from '../desktop/permissions.ts';

describe('permissionAllowed', () => {
  it("grants the game's, the setup screen's and the wiki's pages", () => {
    expect(permissionAllowed('app://game/index.html', 'app://game/index.html')).toBe(true);
    expect(permissionAllowed('app://game/index.html', 'app://game')).toBe(true);
    expect(permissionAllowed('app://setup/index.html', undefined)).toBe(true);
    expect(permissionAllowed('app://game/wiki/', 'app://game')).toBe(true);
    // A check from no window: by its origin alone.
    expect(permissionAllowed(null, 'app://game')).toBe(true);
    expect(permissionAllowed('', 'app://game')).toBe(true);
  });

  it('refuses any other page, and a frame from elsewhere inside our own page', () => {
    expect(permissionAllowed('https://api.d2survivors.example/turnstile', 'https://challenges.cloudflare.com')).toBe(false);
    expect(permissionAllowed('https://evil.example/', 'https://evil.example')).toBe(false);
    expect(permissionAllowed('app://game/index.html', 'https://evil.example')).toBe(false);
    expect(permissionAllowed('devtools://devtools/bundled/devtools_app.html', undefined)).toBe(false);
    expect(permissionAllowed('file:///etc/passwd', 'file://')).toBe(false);
  });

  it('refuses when nothing says who asks', () => {
    expect(permissionAllowed(undefined, undefined)).toBe(false);
    expect(permissionAllowed('', '')).toBe(false);
  });
});
