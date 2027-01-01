// The landing's downloads (src/landing/downloads.ts, HOR-1602): this machine's installer on the button, the other
// two beside it, the AppImage for Linux and the Steam Deck, and the Android APK beside the landing and /download/.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ANDROID_APK, BETA, desktopOs, DOWNLOADS, isAndroid, OS_NAMES, otherOses } from '../src/landing/downloads.ts';
import { QUESTIONS } from '../src/landing/faq.ts';
import { TEXT, wireDownloadChoice } from '../src/landing/home.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const STEAM_DECK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36';

function wireFor(userAgent: string, platform: string, maxTouchPoints: number) {
  const label = { dataset: { t: 'app' } as Record<string, string> };
  const app = {
    href: '',
    querySelector: (selector: string) => (selector === '[data-t="app"]' ? label : null),
  };
  const appOs = { dataset: {} as Record<string, string> };
  const links = ['windows', 'mac', 'mac-intel', 'linux', 'android'].map((os) => ({ dataset: { os }, hidden: false }));
  wireDownloadChoice({
    app: app as unknown as HTMLAnchorElement,
    appOs: appOs as unknown as HTMLElement,
    alsoFor: links as unknown as Iterable<HTMLAnchorElement>,
    userAgent,
    platform,
    maxTouchPoints,
  });
  return {
    app,
    label,
    appOs,
    hidden: () => Object.fromEntries(links.map((link) => [link.dataset.os, link.hidden])),
  };
}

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
      expect(page).toContain(`href="${DOWNLOADS[os]}" download>${OS_NAMES[os]} (`);
    }
    const platforms = QUESTIONS.find((entry) => entry.id === 'platforms')!;
    expect(platforms.en[1]).toContain('Linux (a beta');
    expect(platforms.ko[1]).toContain('Linux(베타');
  });

  test('the installers are GitHub Releases assets, linked from the landing and download page', () => {
    const page = readFileSync(`${root}public/download/index.html`, 'utf8');
    const landing = readFileSync(`${root}index.html`, 'utf8');
    for (const url of Object.values(DOWNLOADS)) {
      expect(url).toMatch(/^https:\/\/github\.com\/smurfiez\/d2-survivors-web\/releases\/latest\/download\//);
      expect(page).toContain(`href="${url}"`);
      expect(landing).toContain(`href="${url}"`);
    }
  });
});

describe('the Android app', () => {
  test('Android user agents are recognised; desktop and iOS ones are not', () => {
    expect(isAndroid(ANDROID_UA)).toBe(true);
    expect(isAndroid('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(false);
    expect(isAndroid('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(isAndroid(STEAM_DECK)).toBe(false);
    expect(isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false);
    expect(isAndroid('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)')).toBe(false);
  });

  test('the signed APK sits in the site tree at the shared path', () => {
    expect(ANDROID_APK).toBe('download/D2Survivors-android.apk');
    expect(existsSync(`${root}public/${ANDROID_APK}`)).toBe(true);
  });

  test('the landing offers the APK under Also for, with a direct download link', () => {
    const landing = readFileSync(`${root}index.html`, 'utf8');
    expect(landing).toContain(`href="./${ANDROID_APK}" download>Android APK</a>`);
  });

  test('Android gets the APK on the main button, hides the extra Android link, and toggles both languages', () => {
    const choice = wireFor(ANDROID_UA, 'Linux', 5);
    expect(choice.app.href).toBe('./' + ANDROID_APK);
    expect(choice.label.dataset.t).toBe('appAndroid');
    expect(TEXT.en[choice.label.dataset.t!]).toBe('Get Android app');
    expect(TEXT.ko[choice.label.dataset.t!]).toBe('Android 앱 받기');
    expect(choice.appOs.dataset.t).toBe('osAndroid');
    expect(TEXT.en.osAndroid).toBe('Android');
    expect(TEXT.ko.osAndroid).toBe('Android');
    expect(choice.hidden()).toEqual({ windows: false, mac: false, 'mac-intel': false, linux: false, android: true });
  });

  test('desktop and iOS keep their desktop button and hide only their own OS link', () => {
    const win = wireFor('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Windows', 0);
    expect(win.app.href).toBe(DOWNLOADS.windows);
    expect(win.label.dataset.t).toBe('app');
    expect(win.appOs.dataset.t).toBe('osWindows');
    expect(win.hidden()).toEqual({ windows: true, mac: false, 'mac-intel': false, linux: false, android: false });

    const mac = wireFor('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'macOS', 0);
    expect(mac.app.href).toBe(DOWNLOADS.mac);
    expect(mac.appOs.dataset.t).toBe('osMac');
    expect(mac.hidden()).toEqual({ windows: false, mac: true, 'mac-intel': false, linux: false, android: false });

    const ios = wireFor('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5);
    expect(ios.app.href).toBe(DOWNLOADS.windows);
    expect(ios.label.dataset.t).toBe('app');
    expect(ios.appOs.dataset.t).toBe('osWindows');
  });

  test('the download page offers the APK, explains installing it, and lists Android requirements', () => {
    const page = readFileSync(`${root}public/download/index.html`, 'utf8');
    expect(page).toContain(`href="./${ANDROID_APK.split('/').pop()}" download>Android</a>`);
    expect(page).toContain('<h2><span class="en">On Android</span><span class="ko">Android에서</span></h2>');
    expect(page).toContain('allow installs from your browser');
    expect(page).toContain('The app loads the site.');
    expect(page).toContain('브라우저에서 설치를 허용');
    expect(page).toContain('앱은 사이트를 불러옵니다.');
    expect(page).toMatch(/<title>D2 Survivors: the desktop and Android apps<\/title>/);
    expect(page).toContain('desktop and Android app');
    expect(page).toContain('Android 8.0 or later');
    expect(page).toContain('Android 8.0 이상');
  });

  test('the FAQ platforms answer names the Android APK in both languages', () => {
    const platforms = QUESTIONS.find((entry) => entry.id === 'platforms')!;
    expect(platforms.en[1]).toContain('Android APK');
    expect(platforms.ko[1]).toContain('Android APK');
  });
});
