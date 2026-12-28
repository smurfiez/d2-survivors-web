// The landing's desktop downloads (src/landing/downloads.ts, HOR-1602): this machine's installer on the button, the
// other two beside it, and the AppImage for Linux and the Steam Deck.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BETA, desktopOs, DOWNLOADS, OS_NAMES, otherOses } from '../src/landing/downloads.ts';
import { QUESTIONS } from '../src/landing/faq.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const STEAM_DECK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

describe('the desktop download for this machine', () => {
  test('a Mac gets the .dmg', () => {
    expect(desktopOs('macOS', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('mac');
  });

  test('Linux gets the AppImage, the Steam Deck (a touch screen) too; a Chromebook does not', () => {
    expect(desktopOs('Linux', STEAM_DECK, 0)).toBe('linux');
    expect(desktopOs('Linux x86_64', STEAM_DECK, 10)).toBe('linux');
    expect(desktopOs('Linux x86_64', 'Mozilla/5.0 (X11; CrOS x86_64 15359.58.0)', 0)).toBe('windows');
  });

  test('Windows and anything else get the .exe', () => {
    expect(desktopOs('Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('windows');
    expect(desktopOs('', '', 0)).toBe('windows');
  });

  test('the other two systems sit beside the button', () => {
    expect(otherOses('windows')).toEqual(['mac', 'linux']);
    expect(otherOses('linux')).toEqual(['windows', 'mac']);
  });

  test('a beta app says so where the site offers it: the landing, the download page and the FAQ', () => {
    expect(BETA).toEqual(['linux']);
    const page = readFileSync(`${root}public/download/index.html`, 'utf8');
    const landing = readFileSync(`${root}index.html`, 'utf8');
    for (const os of BETA) {
      expect(landing).toContain(`href="${DOWNLOADS[os]}" download>${OS_NAMES[os]} (beta)</a>`);
      expect(page).toMatch(new RegExp(`href="${DOWNLOADS[os]}" download>${OS_NAMES[os]} \\(<span class="en">beta</span><span class="ko">베타</span>\\)`));
    }
    const platforms = QUESTIONS.find((entry) => entry.id === 'platforms')!;
    expect(platforms.en[1]).toContain('Linux (a beta');
    expect(platforms.ko[1]).toContain('Linux(베타');
  });

  test("the installers' fixed names are the ones deploy.sh uploads and the download page links", () => {
    const deploy = readFileSync(`${root}deploy/deploy.sh`, 'utf8');
    const page = readFileSync(`${root}public/download/index.html`, 'utf8');
    const landing = readFileSync(`${root}index.html`, 'utf8');
    for (const url of Object.values(DOWNLOADS)) {
      const name = url.replace('/download/', '');
      expect(deploy).toContain(`dist/download/${name}`);
      expect(page).toContain(`href="${url}"`);
      expect(landing).toContain(`href="${url}"`);
    }
    // Each feed the apps update from, Linux's included, is uploaded and checked.
    for (const feed of ['latest-mac.yml', 'latest.yml', 'latest-linux.yml']) expect(deploy).toContain(`release/${feed}`);
  });
});
