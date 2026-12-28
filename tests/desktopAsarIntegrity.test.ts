// The desktop app's check of its own app.asar (HOR-2866, desktop/asarIntegrity.ts and afterPack.ts): the hook writes the
// packed archive's hash beside it, and the app finds it whole, or says why not in COPY DIAGNOSTICS.
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import afterPack, { resourcesOf } from '../desktop/afterPack.ts';
import { formatDesktop } from '../src/game/diagnostics.ts';
import { appCheck, asarCheck, asarIntegrity, asarState, describeAsar, HASH_FILE, leaseWord } from '../desktop/asarIntegrity.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const fs = { createReadStream, readFileSync: (path: string, encoding: 'utf8') => readFileSync(path, encoding) };

/** A packed app's folder for `platform`, its app.asar holding `content`. */
function packed(platform: string, content = 'the game') {
  const appOutDir = mkdtempSync(join(tmpdir(), 'd2s-pack-'));
  dirs.push(appOutDir);
  const context = { appOutDir, electronPlatformName: platform, packager: { appInfo: { productFilename: 'D2 Survivors' } } };
  const resources = resourcesOf(context);
  mkdirSync(resources, { recursive: true });
  writeFileSync(join(resources, 'app.asar'), content);
  return { context, resources };
}

test("the hook writes the hash where each platform's app keeps its resources", async () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    const { context, resources } = packed(platform);
    await afterPack(context);
    expect(readFileSync(join(resources, HASH_FILE), 'utf8')).toMatch(/^[0-9a-f]{64}\n$/);
    expect(await asarState(resources, fs)).toBe('ok');
  }
  expect(resourcesOf(packed('darwin').context)).toMatch(/D2 Survivors\.app\/Contents\/Resources$/);
});

test('an archive changed after packing, or its hash gone, is patched', async () => {
  const { context, resources } = packed('win32');
  await afterPack(context);
  writeFileSync(join(resources, 'app.asar'), 'the game, with a loot filter');
  expect(await asarState(resources, fs)).toBe('patched');
  rmSync(join(resources, HASH_FILE));
  expect(await asarState(resources, fs)).toBe('patched');
});

// HOR-4054: a file something holds open (an antivirus scan as the app starts) says nothing of the app's files.
test("a file that can't be read is its own state, never patched", async () => {
  const { context, resources } = packed('win32');
  await afterPack(context);
  const busy = (path: string) => Object.assign(new Error(`EBUSY: resource busy or locked, open '${path}'`), { code: 'EBUSY' });
  const heldArchive = { ...fs, createReadStream: (path: string) => (path.endsWith('app.asar') ? (() => { throw busy(path); })() : createReadStream(path)) };
  expect(await asarCheck(resources, heldArchive)).toEqual({ state: 'unreadable', detail: 'app.asar: EBUSY' });
  expect(await asarState(resources, heldArchive)).toBe('unreadable');
  const heldHash = { ...fs, readFileSync: (path: string) => (() => { throw busy(path); })() };
  expect(await asarCheck(resources, heldHash)).toEqual({ state: 'unreadable', detail: `${HASH_FILE}: EBUSY` });
  // Gone is patched; an archive changed after packing too, held or not its hash's file.
  rmSync(join(resources, HASH_FILE));
  expect(await asarCheck(resources, fs)).toEqual({ state: 'patched', detail: `no ${HASH_FILE}` });
  expect(describeAsar({ state: 'unreadable', detail: 'app.asar: EBUSY' })).toBe('unreadable (app.asar: EBUSY)');
  expect(describeAsar({ state: 'ok' })).toBe('ok');
  // COPY DIAGNOSTICS' desktop line ends with it.
  const facts = { memory: {}, gpu: {}, gone: [], data: null };
  expect(formatDesktop({ ...facts, asar: 'unreadable (app.asar: EBUSY)' })).toMatch(/; app\.asar unreadable \(app\.asar: EBUSY\)$/);
  expect(formatDesktop(facts)).toMatch(/data unknown$/);
});

test('the check is done once as the app opens, its answer for COPY DIAGNOSTICS', async () => {
  let checks = 0;
  const integrity = asarIntegrity(async () => (checks++, { state: 'unreadable', detail: 'app.asar: EBUSY' }));
  expect(integrity.latest()).toBeNull();
  await Promise.resolve();
  await Promise.resolve();
  expect(integrity.latest()).toEqual({ state: 'unreadable', detail: 'app.asar: EBUSY' });
  // Asked again by nothing since the old leaderboard's runs went (HOR-7493, HOR-7529): the app sends none to mark.
  expect(checks).toBe(1);
  expect(readFileSync('desktop/main.ts', 'utf8')).not.toMatch(/leaderboard\.ts|startLeaderboard|app:leaderboard/);
});

// Whether the running app is ours at all (HOR-9107): another app's copy of the game (a copy that runs
// our patched code from a folder on stock Electron) starts foreign, and its replay leases say so.
test("ours, packaged on each platform, is no one else's; a folder run is unpackaged; another executable, path or name is foreign", () => {
  const ours = { packaged: true, name: 'D2 Survivors' };
  expect(appCheck({ ...ours, execPath: 'C:\\Users\\p\\AppData\\Local\\Programs\\D2 Survivors\\D2 Survivors.exe', appPath: 'C:\\Users\\p\\AppData\\Local\\Programs\\D2 Survivors\\resources\\app.asar' }, 'D2 Survivors')).toBeNull();
  expect(appCheck({ ...ours, execPath: '/Applications/D2 Survivors.app/Contents/MacOS/D2 Survivors', appPath: '/Applications/D2 Survivors.app/Contents/Resources/app.asar' }, 'D2 Survivors')).toBeNull();
  expect(appCheck({ ...ours, execPath: '/opt/D2 Survivors/d2-survivors', appPath: '/opt/D2 Survivors/resources/app.asar' }, 'D2 Survivors')).toBeNull();
  expect(appCheck({ packaged: true, name: 'D2 Survivors Beta', execPath: 'C:\\B\\D2 Survivors Beta.exe', appPath: 'C:\\B\\resources\\app.asar' }, 'D2 Survivors Beta')).toBeNull();
  expect(appCheck({ ...ours, packaged: false, execPath: 'C:\\x\\electron.exe', appPath: 'C:\\repo\\desktop' }, 'D2 Survivors')).toEqual({ state: 'unpackaged' });
  expect(appCheck({ packaged: true, name: 'Another Survivors', execPath: 'C:\\Other\\game\\electron.exe', appPath: 'C:\\Other\\game\\resources\\app' }, 'D2 Survivors')).toEqual({
    state: 'foreign',
    detail: 'executable electron, not run from app.asar, named Another Survivors',
  });
  expect(describeAsar({ state: 'foreign', detail: 'executable electron' })).toBe('foreign (executable electron)');
});

test('a lease says foreign for a foreign app, and for an unpackaged one but on a dev build', () => {
  expect(leaseWord('foreign', '20261204.1')).toBe('foreign');
  expect(leaseWord('unpackaged', '20261204.1')).toBe('foreign');
  expect(leaseWord('unpackaged', 'dev')).toBe('ok');
  for (const state of ['ok', 'patched', 'unreadable', null] as const) expect(leaseWord(state, '20261204.1')).toBe('ok');
});
