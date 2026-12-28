// Builds and packages the desktop app under this commit's build number (tools/build-id.ts), tagging the commit first
// if it has none, into release/:
//   mac    D2-Survivors-20261014.1-mac-arm64.dmg for Apple silicon and -mac-x64.dmg for an Intel Mac (HOR-8713), each
//          with the .zip the app updates itself from, and one latest-mac.yml naming all four (electron-updater picks
//          the zips of its own chip); the apps signed with the Developer ID in desktop/electron-builder.json, notarized
//          and stapled (the .dmgs too) when the notarytool keychain profile is there (NOTARY_PROFILE; D2S_NOTARIZE=0
//          skips it for a throwaway build)
//   win    D2-Survivors-20261014.1-win-x64-setup.exe and latest.yml (unsigned)
//   linux  D2-Survivors-20261014.1-linux-x64.AppImage and latest-linux.yml (HOR-1602): one x64 AppImage for desktop
//          Linux and the Steam Deck, cross-built here; it is the app itself and updates itself in place
// Older packages of the same platform in release/ go, so it holds one of each. Then the package is checked for
// Blizzard files.
//   node desktop/dist.ts mac | win | linux [--trial]
//   node desktop/dist.ts win --beta [--trial]
// --beta packages the Windows beta app (HOR-8709, identity.ts, deploy/beta-app.md): "D2 Survivors Beta", built from the
// checkout as it stands (batch/next), into release/beta/: D2-Survivors-Beta-<number>-win-x64-setup.exe and its own
// latest.yml, for d2survivors.example/download/beta/. Its number is the day and the minute (betaId): no build tag is made,
// and changes/ may hold fragments, as batch/next always does. Windows alone.
// --trial builds a package to try out (on a Steam Deck, say) without making a build: no tag, no changelog fold
// needed, numbered today's .0 (20261022.0), below any real build of the day so the next release updates it, and
// deploy/deploy.sh won't upload it (its feed doesn't name the build it deploys).
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureId, semver, today } from '../tools/build-id.ts';
import { readFragments } from '../tools/changelog.ts';
import { BETA_IDENTITY, betaConfig, betaId } from './identity.ts';

/** The Macs' chips, as electron-builder.json's mac targets build them: Apple silicon and Intel (HOR-8713). */
const MAC_ARCHS = ['arm64', 'x64'] as const;

/** The notarytool profile (`xcrun notarytool store-credentials`) in the login keychain, made once by the maintainer. */
const NOTARY_PROFILE = 'd2s-notary';

const platform = process.argv[2];
if (platform !== 'mac' && platform !== 'win' && platform !== 'linux') throw new Error('Usage: node desktop/dist.ts mac|win|linux [--trial]');
const trial = process.argv.includes('--trial');
const beta = process.argv.includes('--beta');
if (beta && platform !== 'win') throw new Error('The beta app is built for Windows alone: node desktop/dist.ts win --beta');

const root = join(import.meta.dirname, '..');
// The app shows the NEWS of the build it is (HOR-512): lines still waiting in changes/ belong in its changelog first.
const { files: unfolded } = readFragments();
if (unfolded.length && !trial && !beta) {
  throw new Error(`${unfolded.length} changelog fragment(s) in changes/ aren't in public/changelog.json yet: run node tools/changelog.ts release --next --commit first (docs/release.md)`);
}
// A tracked file changed makes the app's build line end in "+" (vite.config.ts), which isn't the release's line: the
// leaderboard took none of 20261103.2's desktop runs till it learnt to (HOR-6178). deploy/deploy.sh refuses one too.
// .claude/ (the app's local preview settings, which marked 20261103.2) is left out, as vite.config.ts leaves it.
const changed = execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '--', '.', ':!.claude'], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' }).trim();
if (changed && !trial) throw new Error(`Tracked files are changed, so the app's build line would end in "+": commit or restore them first.\n${changed}`);
const id = beta ? betaId() : trial ? `${today()}.0` : ensureId();
if (trial) warn(`--trial: package ${id} is for trying out only. It has no build tag and isn't deployed.`);
const run = (file: string, args: string[], env?: NodeJS.ProcessEnv) => execFileSync(file, args, { cwd: root, stdio: 'inherit', env: env ?? process.env });

const release = join(root, 'release', ...(beta ? ['beta'] : []));
const own = {
  mac: /^(D2-Survivors-.*-mac-.*\.(dmg|zip)(\.blockmap)?|latest-mac\.yml)$/,
  win: beta ? /^(D2-Survivors-Beta-.*-win-.*\.exe(\.blockmap)?|latest\.yml)$/ : /^(D2-Survivors-.*-win-.*\.exe(\.blockmap)?|latest\.yml)$/,
  linux: /^(D2-Survivors-.*-linux-.*\.AppImage|latest-linux\.yml)$/,
}[platform];
for (const name of (() => { try { return readdirSync(release); } catch { return []; } })()) if (own.test(name)) rmSync(join(release, name));

const notarize = platform === 'mac' && canNotarize();

/**
 * The build number in the files' names (the .dmg and .zip alike on a Mac); electron-builder's own \${version} would
 * give 2026.1014.1. latest*.yml names them as they are. A Linux one carries no x.y.z version in its name either, so an
 * AppImage that updates itself keeps the name it has (electron-updater's AppImageUpdater renames only a file whose name
 * has one): a Steam Deck's shortcut to it still opens it after an update.
 */
const artifactName = {
  mac: `-c.mac.artifactName=D2-Survivors-${id}-mac-\${arch}.\${ext}`,
  win: `-c.nsis.artifactName=D2-Survivors-${id}-win-\${arch}-setup.\${ext}`,
  linux: `-c.appImage.artifactName=D2-Survivors-${id}-linux-x64.\${ext}`,
}[platform];

// The beta's page is named "beta <number>" (tools/page-stamps.ts buildLabel), which calls the beta's server as "dev", as /next/'s
// pages do (src/game/online/config.ts onlineBuild); its own config beside the live one, from it (identity.ts betaConfig).
run(process.execPath, [join(root, 'desktop', 'build.ts'), ...(beta ? ['--beta'] : [])], beta ? { ...process.env, D2_BUILD_ID: `beta ${id}` } : undefined);
const config = beta ? 'desktop/electron-builder.beta.json' : 'desktop/electron-builder.json';
if (beta) writeFileSync(join(root, config), `${JSON.stringify(betaConfig(JSON.parse(readFileSync(join(root, 'desktop', 'electron-builder.json'), 'utf8')), BETA_IDENTITY, id), null, 2)}\n`);
run(
  process.execPath,
  [
    join(root, 'node_modules', 'electron-builder', 'cli.js'),
    '--config',
    config,
    // Nothing goes up from here: deploy/deploy.sh uploads the packages, and latest*.yml, to the site's download/.
    '--publish',
    'never',
    `-c.extraMetadata.version=${semver(id)}`,
    // The Mac's CFBundleVersion reads 20261014.1; Windows keeps its file version at 2026.1014.1 (each part ≤ 65535).
    ...(platform === 'mac' ? [`-c.buildVersion=${id}`] : []),
    ...(beta ? [] : [artifactName]),
    ...(platform === 'mac' ? [`-c.mac.notarize=${notarize}`] : []),
    ...(platform === 'win' ? ['--win', 'nsis', '--x64'] : []),
    // x64 only: the Steam Deck and nearly every Linux PC. The app has no native module (everything is bundled into
    // desktop/dist, StormLib as WASM), so the one binary built for Linux is Electron's own, which verify-package checks.
    ...(platform === 'linux' ? ['--linux', 'AppImage', '--x64'] : []),
  ],
  // electron-builder notarizes the app with this profile (and staples it) before it goes into the .dmg and the .zip.
  notarize ? { ...process.env, APPLE_KEYCHAIN_PROFILE: NOTARY_PROFILE } : undefined,
);
if (notarize) for (const arch of MAC_ARCHS) notarizeDmg(arch);
run(process.execPath, [join(root, 'desktop', 'verify-package.ts'), release, ...(trial ? ['--trial'] : [])]);
console.log(`Packaged ${beta ? 'beta ' : ''}${trial ? 'trial package' : 'build'} ${id}${platform === 'mac' ? (notarize ? ', signed and notarized' : ', signed but NOT notarized') : ''}`);

/** Whether the notary profile is there and answers; says loudly why not when it isn't. */
function canNotarize() {
  if (process.env.D2S_NOTARIZE === '0') {
    warn('D2S_NOTARIZE=0: building signed but not notarized. Gatekeeper will refuse this build on other Macs.');
    return false;
  }
  const check = spawnSync('xcrun', ['notarytool', 'history', '--keychain-profile', NOTARY_PROFILE], { encoding: 'utf8' });
  if (check.status === 0) return true;
  warn(
    `The notarytool keychain profile "${NOTARY_PROFILE}" isn't usable (${(check.stderr || check.stdout || String(check.error ?? '')).trim().split('\n')[0]}).\n` +
      `Building signed but NOT notarized: Gatekeeper will refuse it on other Macs, so don't deploy it.\n` +
      `Store the profile once with: xcrun notarytool store-credentials ${NOTARY_PROFILE} --apple-id <Apple ID> --team-id TEAMID1234`,
  );
  return false;
}

function warn(message: string) {
  console.warn(`\n\x1b[33m*** WARNING: ${message.replaceAll('\n', '\n    ')}\x1b[0m\n`);
}

/**
 * Each .dmg holds the notarized app, but Gatekeeper checks the disk image itself when it's opened: it's notarized as
 * well, and its ticket stapled, so it opens offline too. Stapling changes the file, so latest-mac.yml's entry for it
 * gets its new hash and size (the updater itself only fetches the .zip).
 */
function notarizeDmg(arch: (typeof MAC_ARCHS)[number]) {
  const dmg = readdirSync(release).find((name) => name === `D2-Survivors-${id}-mac-${arch}.dmg`);
  if (!dmg) throw new Error(`No .dmg for build ${id} in ${release}`);
  const path = join(release, dmg);
  run('xcrun', ['notarytool', 'submit', path, '--keychain-profile', NOTARY_PROFILE, '--wait']);
  run('xcrun', ['stapler', 'staple', path]);
  const yml = join(release, 'latest-mac.yml');
  const sha512 = createHash('sha512').update(readFileSync(path)).digest('base64');
  const lines = readFileSync(yml, 'utf8').split('\n');
  const at = lines.findIndex((line) => line.trim() === `- url: ${dmg}`);
  if (at < 0) throw new Error(`latest-mac.yml has no entry for ${dmg}`);
  for (let i = at + 1; i < lines.length && !lines[i].trim().startsWith('- ') && lines[i].startsWith(' '); i++) {
    lines[i] = lines[i].replace(/^(\s+sha512: ).*$/, `$1${sha512}`).replace(/^(\s+size: ).*$/, `$1${statSync(path).size}`);
  }
  writeFileSync(yml, lines.join('\n'));
}
