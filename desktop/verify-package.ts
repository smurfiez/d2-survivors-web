// Proves a packaged app carries none of Blizzard's files: walks every file in it, inside app.asar too (and, on a
// Mac, inside each .dmg, mounted read-only, and each .zip the app updates itself from, unpacked; and inside each
// Windows NSIS installer, with 7-Zip when it's installed),
// and fails on anything that looks extracted or copied from Diablo II, or on an app.asar without its hash beside it
// (HOR-2866, afterPack.ts).
//   node desktop/verify-package.ts [release folder] [--trial]     (default: release/)
// --trial (desktop/dist.ts): a package to try out may lack D2R's Korean and Chinese fonts, which need a Resurrected
// install to make. It says so, and those languages use the system's fonts.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';

const trial = process.argv.includes('--trial');
const release = process.argv.slice(2).find((arg) => arg !== '--trial') ?? join(import.meta.dirname, '..', 'release');

/** D2's own formats, and what the extractor writes them as. */
const FORBIDDEN_EXTENSIONS = new Set(['.mpq', '.dc6', '.dcc', '.dt1', '.ds1', '.cof', '.pl2', '.tbl', '.wav', '.m4a', '.ttf', '.otf']);
/** The manifests tools/extract-all.ts writes. */
const MANIFESTS = new Set(['units.json', 'tiles.json', 'items.json', 'monster-catalog.json', 'monsters.json', 'monster-missiles.json', 'missiles.json', 'audio.json', 'classes.json', 'gear.json', 'ui.json', 'scenery.json', 'frontend.json', 'automap.json']);
/**
 * D2R's Korean fonts (tools/korean-fonts.ts, public/fonts-ko): the one thing of Blizzard's the app carries, by the
 * user's choice (HOR-404), so Korean reads as in D2R. Every package must have both, or its Korean falls back to Galmuri.
 */
const KOREAN_FONTS = ['web/fonts-ko/kodia.woff2', 'web/fonts-ko/irisl.woff2'];
/** D2R's Simplified Chinese fonts (tools/chinese-fonts.ts, public/fonts-zh, HOR-8561), by the same choice. */
const CHINESE_FONTS = ['web/fonts-zh/title.woff2', 'web/fonts-zh/text.woff2'];
/** D2R's Traditional Chinese fonts (tools/chinese-fonts.ts, public/fonts-zh-tw, HOR-8586), by the same choice. */
const TRADITIONAL_FONTS = ['web/fonts-zh-tw/title.woff2', 'web/fonts-zh-tw/text.woff2'];
/** Our own images (public/), the only PNGs the game ships. */
const OUR_PNGS = new Set(['favicon-32.png', 'favicon-48.png', 'icon-512.png', 'apple-touch-icon.png']);

let checked = 0;
const problems: string[] = [];
let asarFiles: string[] = [];
/** Every app.asar's files, by where it was found, for the Korean fonts' check. */
const asars = new Map<string, string[]>();

function check(path: string) {
  checked++;
  const name = basename(path);
  const ext = extname(name).toLowerCase();
  const why =
    /(^|\/)d2\//.test(path) ? 'a d2/ folder' :
    FORBIDDEN_EXTENSIONS.has(ext) ? `a ${ext} file` :
    MANIFESTS.has(name) && path.includes('app.asar') ? 'an extraction manifest' :
    ext === '.png' && path.includes('app.asar') && !OUR_PNGS.has(name) ? 'a PNG that isn’t ours' :
    null;
  if (why) problems.push(`${path}: ${why}`);
}

/** Every file under `dir`, and inside any app.asar found there. */
function walk(dir: string, shown: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const label = `${shown}/${entry.name}`;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(path, label);
    else {
      check(label);
      if (entry.name === 'app.asar') {
        asarFiles = asarListing(path).map((file) => `${label}/${file}`);
        asars.set(label, asarFiles);
        asarFiles.forEach(check);
        hashBeside(path, join(dir, 'app.asar.sha256'), label);
      }
    }
  }
}

/**
 * An app.asar's hash beside it (HOR-2866, afterPack.ts), or every run the app sends goes marked patched: in the folders,
 * and in what the installers and the AppImage put on the player's disk (HOR-4054).
 */
function hashBeside(asar: string, hashFile: string, label: string) {
  const hash = createHash('sha256').update(readFileSync(asar)).digest('hex');
  if (!existsSync(hashFile)) problems.push(`${label}: no app.asar.sha256 beside it (afterPack.ts didn't run)`);
  else if (readFileSync(hashFile, 'utf8').trim() !== hash) problems.push(`${label}: app.asar.sha256 isn't its hash`);
}

/** The files in an asar archive, from its header: a pickled JSON tree after two 32-bit sizes. */
function asarListing(file: string) {
  const fd = openSync(file, 'r');
  const head = Buffer.alloc(16);
  readSync(fd, head, 0, 16, 0);
  const json = Buffer.alloc(head.readUInt32LE(12));
  readSync(fd, json, 0, json.length, 16);
  closeSync(fd);
  const files: string[] = [];
  const visit = (node: { files?: Record<string, unknown> }, at: string) => {
    for (const [name, child] of Object.entries(node.files ?? {})) {
      const path = at ? `${at}/${name}` : name;
      if ((child as { files?: unknown }).files) visit(child as { files: Record<string, unknown> }, path);
      else files.push(path);
    }
  };
  visit(JSON.parse(json.toString('utf8')), '');
  return files;
}

/** 7-Zip's command, whichever name it has here, or null without one. */
function sevenZip() {
  for (const command of ['7zz', '7z', '7za']) {
    if (spawnSync(command, ['i'], { stdio: 'ignore' }).status === 0) return command;
  }
  return null;
}

/** The files in an archive 7-Zip can open (an NSIS installer, the .7z inside it), by their paths. */
function sevenZipListing(command: string, archive: string) {
  const out = execFileSync(command, ['l', '-ba', '-slt', archive], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out
    .split(/\r?\n\r?\n/)
    .filter((block) => !/^Folder = \+$/m.test(block))
    .map((block) => /^Path = (.+)$/m.exec(block)?.[1])
    .filter((path): path is string => !!path)
    .map((path) => path.replaceAll('\\', '/'));
}

/** Where the app.asar's hash sits in the installer's payload and the AppImage. */
const HASH_INSIDE = 'resources/app.asar.sha256';

/**
 * A Windows NSIS installer, opened with 7-Zip: its own files, then the app's files in the app-64.7z it carries, and
 * those in that app.asar (taken out to read its header), with its hash beside it.
 */
function checkInstaller(command: string, file: string, shown: string) {
  const work = mkdtempSync(join(tmpdir(), 'd2s-nsis-'));
  try {
    const own = sevenZipListing(command, file);
    own.forEach((path) => check(`${shown}/${path}`));
    const payloads = own.filter((path) => /^\$PLUGINSDIR\/app-[^/]*\.7z$/.test(path));
    if (!payloads.length) problems.push(`${shown}: no app-*.7z inside, so the app's files couldn't be checked`);
    for (const payload of payloads) {
      execFileSync(command, ['e', '-y', `-o${work}`, file, payload], { stdio: 'ignore' });
      const archive = join(work, basename(payload));
      const label = `${shown}/${payload}`;
      const files = sevenZipListing(command, archive);
      files.forEach((path) => check(`${label}/${path}`));
      const asar = files.find((path) => path === 'resources/app.asar');
      if (!asar) {
        problems.push(`${label}: no resources/app.asar inside`);
        continue;
      }
      execFileSync(command, ['e', '-y', `-o${work}`, archive, asar], { stdio: 'ignore' });
      asarFiles = asarListing(join(work, 'app.asar')).map((path) => `${label}/${asar}/${path}`);
      asars.set(label, asarFiles);
      asarFiles.forEach(check);
      if (files.includes(HASH_INSIDE)) execFileSync(command, ['e', '-y', `-o${work}`, archive, HASH_INSIDE], { stdio: 'ignore' });
      hashBeside(join(work, 'app.asar'), join(work, 'app.asar.sha256'), `${label}/${asar}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * A Linux AppImage (HOR-1602), opened with 7-Zip, which reads the SquashFS after its runtime: its files, those in its
 * resources/app.asar (taken out to read its header) with its hash beside it, and its executable, which must be Linux
 * x86-64.
 */
function checkAppImage(command: string, file: string, shown: string) {
  const work = mkdtempSync(join(tmpdir(), 'd2s-appimage-'));
  try {
    const files = sevenZipListing(command, file);
    files.forEach((path) => check(`${shown}/${path}`));
    for (const [inside, label] of [['resources/app.asar', 'app.asar'], [LINUX_EXECUTABLE, LINUX_EXECUTABLE]]) {
      if (!files.includes(inside)) {
        problems.push(`${shown}: no ${inside} inside`);
        continue;
      }
      execFileSync(command, ['e', '-y', `-o${work}`, file, inside], { stdio: 'ignore' });
      if (label === 'app.asar') {
        asarFiles = asarListing(join(work, label)).map((path) => `${shown}/${inside}/${path}`);
        asars.set(shown, asarFiles);
        asarFiles.forEach(check);
        if (files.includes(HASH_INSIDE)) execFileSync(command, ['e', '-y', `-o${work}`, file, HASH_INSIDE], { stdio: 'ignore' });
        hashBeside(join(work, label), join(work, 'app.asar.sha256'), `${shown}/${inside}`);
      } else checkLinuxBinary(join(work, label), `${shown}/${inside}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The Linux app's executable (desktop/electron-builder.json linux.executableName). */
const LINUX_EXECUTABLE = 'd2-survivors';

/**
 * An ELF executable for x86-64 (e_machine 62), as the Steam Deck and Linux PCs run: the AppImage carries no other
 * binary of ours, every module of the app being bundled JavaScript or WASM (desktop/build.ts).
 */
function checkLinuxBinary(file: string, shown: string) {
  const head = Buffer.alloc(20);
  const fd = openSync(file, 'r');
  readSync(fd, head, 0, 20, 0);
  closeSync(fd);
  const elf = head.readUInt32BE(0) === 0x7f454c46;
  if (!elf || head[4] !== 2 || head.readUInt16LE(18) !== 62) problems.push(`${shown}: not a Linux x86-64 executable`);
}

/** Native modules in an app.asar: built for one system, they would break on another (a Mac's on Linux). */
function nativeModules() {
  return [...asars.values()].flat().filter((path) => /\.(node|so|dylib|dll)$/i.test(path));
}

for (const entry of readdirSync(release)) {
  const path = join(release, entry);
  if (entry.endsWith('.AppImage')) {
    const command = sevenZip();
    if (command) counted(entry, () => checkAppImage(command, path, entry));
    // linux-unpacked/ is still checked, and holds the same files.
    else console.log(`${entry}: skipped, 7-Zip isn't installed to open it (brew install sevenzip); linux-unpacked/ holds the same files.`);
  } else if (/\.exe$/i.test(entry)) {
    const command = sevenZip();
    if (command) counted(entry, () => checkInstaller(command, path, entry));
    // win-unpacked/ is still checked, and holds the same files.
    else console.log(`${entry}: skipped, 7-Zip isn't installed to open it (brew install sevenzip, or 7-Zip on Windows); win-unpacked/ holds the same files.`);
  } else if (entry.endsWith('.dmg') && process.platform === 'darwin') {
    const mount = mkdtempSync(join(tmpdir(), 'd2s-dmg-'));
    execFileSync('hdiutil', ['attach', '-readonly', '-nobrowse', '-noverify', '-mountpoint', mount, path], { stdio: 'ignore' });
    try {
      counted(entry, () => walk(mount, entry));
    } finally {
      execFileSync('hdiutil', ['detach', mount, '-force'], { stdio: 'ignore' });
      rmSync(mount, { recursive: true, force: true });
    }
  } else if (entry.endsWith('.zip')) {
    // The updater's .zip (HOR-186): unpacked as Squirrel.Mac would (ditto keeps the app's symlinks), then walked.
    const out = mkdtempSync(join(tmpdir(), 'd2s-zip-'));
    try {
      if (process.platform === 'darwin') execFileSync('ditto', ['-x', '-k', path, out], { stdio: 'ignore' });
      else execFileSync('unzip', ['-q', path, '-d', out], { stdio: 'ignore' });
      counted(entry, () => walk(out, entry));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  } else if (statSync(path).isDirectory() && /^(mac|win|linux)/.test(entry)) {
    counted(entry, () => walk(path, entry));
    if (entry === 'linux-unpacked') checkLinuxBinary(join(path, LINUX_EXECUTABLE), `${entry}/${LINUX_EXECUTABLE}`);
  }
}

/** Runs one package's walk and says how many files it held. */
function counted(name: string, run: () => void) {
  const before = checked;
  run();
  console.log(`${name}: ${checked - before} files, ${asarFiles.length} of them in app.asar`);
}

console.log(`The app's own files (app.asar):\n${asarFiles.map((f) => `  ${f.replace(/^.*app\.asar\//, '')}`).join('\n')}`);
let fontless = false;
for (const [where, files] of asars) {
  const inAsar = new Set(files.map((f) => f.replace(/^.*app\.asar\//, '')));
  // The asar holds them under desktop/dist/: match on the end of the path.
  const lacks = (fonts: string[]) => fonts.filter((font) => ![...inAsar].some((file) => file.endsWith(`/${font}`)));
  for (const [language, fonts, make] of [
    ['Korean', KOREAN_FONTS, `node tools/korean-fonts.ts "<D2R's data/hd/ui/fonts>"`],
    ['Chinese', CHINESE_FONTS, `node tools/chinese-fonts.ts "<D2R's install>"`],
    ['Traditional Chinese', TRADITIONAL_FONTS, `node tools/chinese-fonts.ts "<D2R's install>"`],
  ] as const) {
    const missing = lacks([...fonts]);
    if (!missing.length) continue;
    const what = `${where} lacks D2R's ${language} fonts (${missing.join(', ')})`;
    if (trial) {
      fontless = true;
      console.warn(`\n${what}: ${language} uses the system's fonts in this trial package.`);
      continue;
    }
    console.error(`\n${what}: run ${make} and build again.`);
    process.exit(1);
  }
}
const native = nativeModules();
if (native.length) {
  console.error(`\nThe app carries native modules, built for this machine only: bundle them as JavaScript or WASM instead.\n${native.join('\n')}`);
  process.exit(1);
}
if (problems.length) {
  console.error(`\nFound ${problems.length} problem(s), files that may be Blizzard's or a binary for the wrong system:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`No Blizzard files${fontless ? '' : " but D2R's Korean and Chinese fonts"}: no MPQ, DC6, DCC, DT1, COF, audio, other font, d2/ folder, extraction manifest or extracted PNG.`);
