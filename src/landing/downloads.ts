// The desktop app's installers, as the landing offers them: this machine's on the big button, the others beside it.
// deploy/deploy.sh puts them under download/ by these fixed names (docs/release.md).

export type DesktopOs = 'windows' | 'mac' | 'linux';

/** Each system's installer: one x64 AppImage covers desktop Linux and the Steam Deck (HOR-1602). */
export const DOWNLOADS: Record<DesktopOs, string> = {
  windows: '/download/D2-Survivors-Setup-win-x64.exe',
  mac: '/download/D2-Survivors-mac-arm64.dmg',
  linux: '/download/D2-Survivors-linux-x64.AppImage',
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
