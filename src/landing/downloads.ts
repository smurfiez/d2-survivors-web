// The desktop app's installers and the Android APK, as the landing offers them: this machine's on the big button,
// the others beside it. The Electrobun GitHub Releases host the desktop installers directly; the APK sits beside the
// site so staging and preview builds resolve to their own host.

export type DesktopOs = 'windows' | 'mac' | 'linux';

/** The signed Android release APK, from the site's root. */
export const ANDROID_APK = 'download/D2Survivors-android.apk';

/** Whether this is an Android user agent, which gets the APK on the main download button instead of a desktop installer. */
export function isAndroid(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent);
}

/** Each system's installer: one x64 AppImage covers desktop Linux and the Steam Deck (HOR-1602). */
export const DOWNLOADS: Record<DesktopOs, string> = {
  windows: 'https://github.com/smurfiez/d2-survivors-web/releases/latest/download/win-x64-D2Survivors-Setup.zip',
  mac: 'https://github.com/smurfiez/d2-survivors-web/releases/latest/download/macos-arm64-D2Survivors.dmg',
  linux: 'https://github.com/smurfiez/d2-survivors-web/releases/latest/download/linux-x64-D2Survivors-Setup.tar.gz',
};

/** What the small links beside the button say: the systems' own names, the same in both languages. */
export const OS_NAMES: Record<DesktopOs, string> = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };

/** The systems whose app is a beta, which the landing says beside their name: Linux, tried in a container only (HOR-1602). */
export const BETA: readonly DesktopOs[] = ['linux'];

/**
 * This machine's system, from the browser's platform and user agent: a Mac (a platform that says Mac with touch is
 * not one) gets the .dmg; Linux, the Steam Deck's desktop mode among them (which has touch), the AppImage, but not a
 * Chromebook or an Android user agent, whose platform says Linux too; everything else the .exe.
 */
export function desktopOs(platform: string, userAgent: string, maxTouchPoints: number): DesktopOs {
  if (/mac/i.test(platform)) return maxTouchPoints < 2 ? 'mac' : 'windows';
  if (/linux/i.test(platform) && !/android|cros/i.test(userAgent)) return 'linux';
  return 'windows';
}

/** The other two systems, in a fixed order, for the links beside the button. */
export function otherOses(os: DesktopOs): DesktopOs[] {
  return (['windows', 'mac', 'linux'] as const).filter((other) => other !== os);
}
