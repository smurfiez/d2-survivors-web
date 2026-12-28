// Build numbers as app versions and back (tools/build-id.ts numbers the builds). Pure, so the desktop app's main
// process (desktop/updates.ts) can read an update's version as the build it is.

/** 20261014.1 as an app version: 2026.1014.1 (Windows caps each part at 65535). Semver orders them as the days go. */
export function semver(id: string) {
  const match = /^(\d{4})(\d{4})\.(\d+)$/.exec(id);
  return match ? `${match[1]}.${Number(match[2])}.${match[3]}` : '0.0.0';
}

/** An app version back to its build number: 2026.1015.1 is 20261015.1, 2026.105.2 is 20260105.2; null for anything else. */
export function fromSemver(version: string) {
  const match = /^(\d{4})\.(\d{1,4})\.(\d+)$/.exec(version);
  return match ? `${match[1]}${match[2].padStart(4, '0')}.${match[3]}` : null;
}

/**
 * A package's path for another version: the packages are named by build number (D2-Survivors-20261016.11-mac-arm64.zip),
 * the updater knows versions (2026.1016.11). Null when the path doesn't name `version`'s build.
 */
export function forVersion(path: string, version: string, other: string) {
  const [from, to] = [fromSemver(version), fromSemver(other)];
  return from && to && path.includes(from) ? path.replaceAll(from, to) : null;
}
