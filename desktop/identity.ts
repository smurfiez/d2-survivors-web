// Which desktop app this is (HOR-8709): D2 Survivors itself, or the Windows beta app, "D2 Survivors Beta", built from
// batch/next (node desktop/dist.ts win --beta, deploy/beta-app.md). The beta installs beside the live app and never
// touches it: its own appId (Windows' uninstall entry, shortcuts and taskbar id), product name (its folder, its
// executable and its installer), data folder (its saves, settings, extraction and online session), and update feed.
// Its game page plays the beta's server, as /next/ does (src/game/online/config.ts betaApp). Built in: desktop/build.ts
// defines __D2S_BETA__ for the main process and the preload; unset, the app is the live one, as every build before was.
import { join } from 'node:path';

export interface AppIdentity {
  beta: boolean;
  /** electron-builder's appId: Windows' AppUserModelID and its uninstall entry, the Mac's bundle id. */
  appId: string;
  /** The name the system shows, and the installer's, the program folder's and the executable's. */
  productName: string;
  /** The data folder's name under the system's app data (Windows' %APPDATA%). */
  dataFolder: string;
  /** Where the app looks for updates: its own latest*.yml and packages. */
  feed: string;
  /** The packages' names begin so. */
  artifact: string;
  /** Whether the updater reads the site's build.json beside the feed (live's balance releases, updates.ts). */
  readsBuildFile: boolean;
}

export const LIVE_IDENTITY: AppIdentity = {
  beta: false,
  appId: 'example.d2survivors.desktop',
  productName: 'D2 Survivors',
  dataFolder: 'D2 Survivors',
  feed: 'https://d2survivors.example/download/',
  artifact: 'D2-Survivors',
  readsBuildFile: true,
};

export const BETA_IDENTITY: AppIdentity = {
  beta: true,
  appId: 'example.d2survivors.desktop.beta',
  productName: 'D2 Survivors Beta',
  dataFolder: 'D2 Survivors Beta',
  feed: 'https://d2survivors.example/download/beta/',
  artifact: 'D2-Survivors-Beta',
  // The beta plays the beta's server and its boards; live's balance releases say nothing of its runs.
  readsBuildFile: false,
};

declare const __D2S_BETA__: boolean | undefined;

/** This app's identity, as desktop/build.ts built it. */
export const IDENTITY: AppIdentity = typeof __D2S_BETA__ !== 'undefined' && __D2S_BETA__ === true ? BETA_IDENTITY : LIVE_IDENTITY;

/**
 * Where the beta keeps its data: its own folder under the system's app data, never the live app's. Null for the live
 * app, which keeps Electron's own (its product name's folder), as it always has; and where D2S_USER_DATA already chose.
 */
export function dataPath(identity: AppIdentity, appData: string, chosen: string | undefined): string | null {
  if (chosen || !identity.beta) return null;
  return join(appData, identity.dataFolder);
}

/**
 * electron-builder's config for the beta's package (desktop/dist.ts --beta), from the live one (`base`,
 * desktop/electron-builder.json): Windows alone, with its own appId, name, installer, shortcuts, uninstall entry and
 * feed, its packages in release/beta so a live build's and its latest.yml are never replaced or swept by it. The live
 * app's config is `base` itself, unchanged.
 */
export function betaConfig(base: Record<string, any>, identity: AppIdentity, id: string): Record<string, any> {
  const { mac: _mac, dmg: _dmg, linux: _linux, appImage: _appImage, $schema: _schema, ...rest } = base;
  return {
    ...rest,
    appId: identity.appId,
    productName: identity.productName,
    extraMetadata: { ...(base.extraMetadata ?? {}), name: 'd2-survivors-beta', productName: identity.productName },
    directories: { ...(base.directories ?? {}), output: 'release/beta' },
    publish: [{ provider: 'generic', url: identity.feed }],
    nsis: {
      ...(base.nsis ?? {}),
      artifactName: `${identity.artifact}-${id}-win-\${arch}-setup.\${ext}`,
      shortcutName: identity.productName,
      uninstallDisplayName: identity.productName,
    },
  };
}

/**
 * A beta package's build number (HOR-8709): today's date and the minute of the day, one on (20261127.1131): never a
 * release's tag (no build/ tag is made for it), always newer than the beta before it, and within Windows' 65535 a part.
 */
export function betaId(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.${now.getHours() * 60 + now.getMinutes() + 1}`;
}
