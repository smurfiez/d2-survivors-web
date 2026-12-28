// The Windows installer's app-running check (HOR-1085): electron-builder's takes PowerShell wherever powershell.exe exits
// 0, and Wine's is a stub that exits 0 for anything, so under Wine the app was always "running" and a fresh install
// stopped on "D2 Survivors is running" and "cannot be closed". desktop/installer.nsh replaces it (customCheckAppRunning),
// and lets an update go on over an old version's uninstaller that failed the same way (customUnInstallCheck). These pin
// what the installer needs of it; the NSIS itself compiles only with makensis (see docs/reference/desktop.md#windows).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const config = JSON.parse(readFileSync('desktop/electron-builder.json', 'utf8'));
const script = readFileSync('desktop/installer.nsh', 'utf8');
// What runs, without its comments (whole lines: a ; inside a quoted command, as PowerShell's, is no comment to NSIS).
const code = script
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith(';'))
  .join('\n');

describe("the Windows installer's app-running check", () => {
  test('electron-builder includes the script', () => {
    expect(config.nsis.include).toBe('desktop/installer.nsh');
  });

  test('defines customCheckAppRunning, with what the stock check it calls needs', () => {
    expect(code).toMatch(/^!macro customCheckAppRunning$/m);
    // electron-builder includes these only when there's no customCheckAppRunning (allowOnlyOneInstallerInstance.nsh).
    // In customHeader, after electron-builder's !addplugindir: at the top, getProcessInfo.nsh's System::Call binds
    // System to NSIS's default plugin folder first, and makensis refuses the bundle's ("conflicts with a plugin in
    // another directory").
    const start = code.indexOf('!macro customHeader\n');
    expect(start).toBeGreaterThanOrEqual(0);
    const header = code.slice(start, code.indexOf('!macroend', start));
    expect(header).toContain('!include "getProcessInfo.nsh"');
    expect(header).toMatch(/^Var pid$/m);
    const outside = code.slice(0, start) + code.slice(start + header.length);
    expect(outside).not.toContain('getProcessInfo.nsh');
    expect(outside).not.toMatch(/^Var pid$/m);
  });

  test("checks only where the app is installed, and takes PowerShell only where it runs what it's given", () => {
    const start = code.indexOf('!macro customCheckAppRunning');
    const body = code.slice(start, code.indexOf('!macroend', start));
    const gate = body.indexOf('${if} ${FileExists} "$INSTDIR\\${APP_EXECUTABLE_FILENAME}"');
    expect(gate).toBeGreaterThan(0);
    // Wine's stub exits 0 for anything, so a 0 from IS_POWERSHELL_AVAILABLE is asked again, for a 7. String compares:
    // "error", a PowerShell that never started, isn't a number.
    const exited0 = body.indexOf('${If} $IsPowerShellAvailable S== "0"');
    const probe = body.indexOf('nsExec::Exec `"$PowerShellPath" -NoProfile -C "exit 7"`');
    const answered7 = body.indexOf('${IfNot} $0 S== "7"');
    expect(exited0).toBeGreaterThan(gate);
    expect(probe).toBeGreaterThan(exited0);
    expect(answered7).toBeGreaterThan(probe);
    expect(body.indexOf('!insertmacro _CHECK_APP_RUNNING')).toBeGreaterThan(answered7);
  });

  test("an update goes on over an old version's uninstaller that failed", () => {
    // Defining it stands in for handleUninstallResult's "Failed to uninstall old application files" and quit.
    expect(macro('customUnInstallCheck')).toBeTruthy();
    expect(macro('d2sUninstallAgain ROOT_KEY')).not.toMatch(/\b(Quit|Abort|SetErrorLevel|MessageBox)\b/);
  });
});

/** A macro's body, without its comments: '' when the script has none of that name. */
function macro(name: string) {
  const start = code.indexOf(`!macro ${name}\n`);
  return start < 0 ? '' : code.slice(start + `!macro ${name}\n`.length, code.indexOf('!macroend', start));
}

// HOR-957: every update's first try failed on a player's Windows 11 with "Failed to uninstall old application files.
// Please try running the installer again.: 2", and went in on the second. An update runs the installed version's own
// uninstaller (electron-builder's installUtil.nsh uninstallOldVersion), which aborts with NSIS's exit code 2 when the app
// is still running ("cannot be closed") or one of its files is still open (uninstaller.nsh un.atomicRMDir puts back what
// it moved). The app now starts the installer only once it has quit (tests/desktopRestart.test.ts); here, the new
// installer waits out an uninstaller that failed and runs it again, before it would install over it.
describe('an update over an old version whose uninstaller failed (HOR-957)', () => {
  test('both of handleUninstallResult\'s hooks retry: per-user and per-machine installs, and a per-user one beside a machine\'s', () => {
    // electron-builder asks customUnInstallCheck for SHELL_CONTEXT and customUnInstallCheckCurrentUser for
    // HKEY_CURRENT_USER; without the second, a per-machine update still showed the stock dialog for the per-user one.
    expect(macro('customUnInstallCheck').trim()).toBe('!insertmacro d2sUninstallAgain SHELL_CONTEXT\n!insertmacro d2sWaitHeld');
    expect(macro('customUnInstallCheckCurrentUser').trim()).toBe('!insertmacro d2sUninstallAgain HKEY_CURRENT_USER');
  });

  test('a failed uninstaller is waited out, then run again, from the folder that install is in', () => {
    const body = macro('d2sUninstallAgain ROOT_KEY');
    // Only when it failed: 0 is electron-builder's own way on.
    expect(body.startsWith('${if} $R0 != 0\n')).toBe(true);
    const where = body.indexOf('ReadRegStr $d2sFolder ${ROOT_KEY} "${INSTALL_REGISTRY_KEY}" InstallLocation');
    const close = body.indexOf('Push $d2sFolder\nCall d2sCloseApp');
    const again = body.indexOf('Push ${ROOT_KEY}\nCall uninstallOldVersion');
    expect(where).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(where);
    expect(again).toBeGreaterThan(close);
  });

  test("the wait closes whatever runs from the installed folder, each helper process too, and waits for it to go, a while only", () => {
    const fn = code.slice(code.indexOf('Function d2sCloseApp'), code.indexOf('FunctionEnd', code.indexOf('Function d2sCloseApp')));
    expect(fn).toBeTruthy();
    // PowerShell only where it runs what it's given (Wine's stub doesn't), as in customCheckAppRunning.
    const probe = fn.indexOf('-C "exit 7"');
    const byPath = fn.indexOf('$$_.ExecutablePath.StartsWith($$env:D2S_FOLDER + \'\\\', \'OrdinalIgnoreCase\')');
    expect(probe).toBeGreaterThan(0);
    expect(byPath).toBeGreaterThan(probe);
    // Not this installer itself; force, since the app has had its chance to go.
    expect(fn).toContain('$$_.ProcessId -ne $$env:D2S_SELF');
    expect(fn).toContain('Stop-Process -Id $$_.ProcessId -Force');
    // The folder through the environment, so a quote in a path can't break PowerShell's command.
    expect(fn).toContain('SetEnvironmentVariable(t "D2S_FOLDER", t "$0")');
    // Else tasklist and taskkill by the app's name, this user's, as electron-builder's own check.
    expect(fn).toContain('tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}"');
    expect(fn).toContain('taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "PID ne $pid" /FI "USERNAME eq %USERNAME%"');
    // Looks again half a second apart until none is left, D2S_CLOSE_LOOKS times at most.
    expect(fn).toMatch(/\$\{IfNot\} \$2 S== "0"\n\$\{Break\}/);
    expect(fn).toContain('${If} $1 >= ${D2S_CLOSE_LOOKS}');
    expect(fn).toContain('Sleep 500');
    expect(Number(/^!define D2S_CLOSE_LOOKS (\d+)$/m.exec(code)?.[1])).toBeGreaterThanOrEqual(20);
  });

  test('only the installer has the wait: an uninstaller never calls it, and makensis -WX refuses a function never called', () => {
    const header = macro('customHeader');
    expect(header).toMatch(/!ifndef BUILD_UNINSTALLER\n!insertmacro d2sCloseAppFunction\nVar d2sBanner\n!endif/);
    // The function and its variable live in that macro only.
    const outside = code.replace(/!macro d2sCloseAppFunction\n[\s\S]*?\n!macroend/, '');
    expect(outside).not.toMatch(/^Function d2sCloseApp$/m);
    expect(outside).not.toMatch(/^Var d2sFolder$/m);
  });
});

// HOR-1306: in a silent update electron-builder's own check gave up after some 7 s on an app it couldn't close and quit:
// the update was dropped, nothing opened again, nothing said why. HOR-1305: a silent update showed nothing while it
// installed, and a player might open the old app again over the files being replaced.
describe('a silent update that cannot close the app (HOR-1306)', () => {
  test("waits it out first, only in an installer's silent update, before electron-builder's own check", () => {
    const body = macro('customCheckAppRunning');
    const ours = body.indexOf('!ifndef BUILD_UNINSTALLER\n!insertmacro d2sCloseForUpdate\n!endif');
    expect(ours).toBeGreaterThan(body.indexOf('${IfNot} $0 S== "7"'));
    expect(body.indexOf('!insertmacro _CHECK_APP_RUNNING')).toBeGreaterThan(ours);
    const update = macro('d2sCloseForUpdate');
    expect(update.startsWith('${if} ${Silent}\n${andIf} ${isUpdated}\n')).toBe(true);
    expect(update.indexOf('Push $INSTDIR\nCall d2sCloseApp')).toBeGreaterThan(update.indexOf('Sleep 1000'));
  });

  test('where something still runs, the old build opens again, told so, and the installer quits', () => {
    const update = macro('d2sCloseForUpdate');
    const left = update.indexOf('${if} $d2sLeft == 1');
    expect(left).toBeGreaterThan(update.indexOf('Call d2sCloseApp'));
    expect(update.indexOf('!insertmacro d2sGiveUp', left)).toBeGreaterThan(left);
    const giveUp = macro('d2sGiveUp');
    const hide = giveUp.indexOf('!insertmacro d2sHideNotice');
    const open = giveUp.indexOf('${StdUtils.ExecShellAsUser} $0 "$INSTDIR\\${APP_EXECUTABLE_FILENAME}" "open" "--update-failed"');
    expect(hide).toBe(0);
    // Only when the update was to open the new build: an update on quit leaves the app closed, as the player did.
    expect(giveUp.lastIndexOf('${if} ${isForceRun}', open)).toBeGreaterThan(hide);
    expect(giveUp.indexOf('SetErrorLevel 2\nQuit')).toBeGreaterThan(open);
    // The flag the app reads.
    expect(readFileSync('desktop/updateAttempt.ts', 'utf8')).toContain("UPDATE_FAILED_ARG = '--update-failed'");
  });

  test("d2sCloseApp says whether something is left: 0 unless it gave up", () => {
    const fn = code.slice(code.indexOf('Function d2sCloseApp'), code.indexOf('FunctionEnd', code.indexOf('Function d2sCloseApp')));
    expect(fn).toMatch(/^Exch \$0\nStrCpy \$d2sLeft 0$/m);
    expect(fn).toMatch(/\$\{If\} \$1 >= \$\{D2S_CLOSE_LOOKS\}\n[^\n]*\nStrCpy \$d2sLeft 1\n\$\{Break\}/);
    expect(macro('d2sCloseAppFunction')).toMatch(/^Var d2sLeft$/m);
  });
});

// HOR-1306 again: a file held open by something the installer can't close kept its old version (electron-builder's last
// resort extracts over the files ignoring errors), the installer opened the app anyway, and the old build offered the
// same update again, round and round.
describe('an update over a file held open', () => {
  // HOR-4054: run by hand too, where electron-builder's Retry extracted over the held files and left an old app.asar
  // beside the new app.asar.sha256, every run `patched` till the next install.
  test('waits, once the old uninstaller is done, till each old file can be written, silent or run by hand', () => {
    const check = macro('customUnInstallCheck');
    expect(check.indexOf('!insertmacro d2sWaitHeld')).toBeGreaterThan(check.indexOf('!insertmacro d2sUninstallAgain SHELL_CONTEXT'));
    const wait = macro('d2sWaitHeld');
    expect(wait.startsWith('Push $1\nPush $2\nStrCpy $1 0\n${Do}\nCall d2sFindHeld')).toBe(true);
    expect(wait).toContain('Call d2sFindHeld\n${If} $d2sHeld == ""\n${Break}');
    expect(wait).toContain('Push $INSTDIR\nCall d2sCloseApp');
    expect(wait).toContain('Sleep 1000');
    expect(Number(/^!define D2S_HELD_LOOKS (\d+)$/m.exec(code)?.[1])).toBeGreaterThanOrEqual(30);
  });

  test('a silent one gives up as an app it cannot close does: the old build whole, opened again, told so', () => {
    const wait = macro('d2sWaitHeld');
    expect(wait.indexOf('!insertmacro d2sGiveUp')).toBeGreaterThan(wait.indexOf('${If} $1 >= ${D2S_HELD_LOOKS}'));
    expect(wait).toContain('${if} ${Silent}\n!insertmacro d2sGiveUp\n${endIf}');
  });

  test('one run by hand asks: Retry looks again, Cancel quits with the old build whole, in Korean on a Korean Windows', () => {
    const wait = macro('d2sWaitHeld');
    const ask = wait.slice(wait.indexOf('!insertmacro d2sGiveUp'));
    expect(ask).toContain('MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$2" /SD IDCANCEL IDRETRY +3\nSetErrorLevel 2\nQuit\nStrCpy $1 0\n${EndIf}');
    expect(ask).toMatch(/StrCpy \$2 "\$d2sHeld is held open by another program/);
    expect(ask).toMatch(/\$\{if\} \$LANGUAGE == 1042\nStrCpy \$2 "[^"]*\$d2sHeld[^"]*"\n\$\{endIf\}/);
    // It pushed what it uses, and pops it.
    expect(wait.trimEnd().endsWith('${Loop}\nPop $2\nPop $1')).toBe(true);
  });

  test('looks at the folder, its resources (app.asar) and its locales, opening each file to write it, writing nothing', () => {
    const fns = code.slice(code.indexOf('Function d2sFindHeld'), code.indexOf('!macroend', code.indexOf('Function d2sFindHeld')));
    for (const dir of ['"$INSTDIR"', '"$INSTDIR\\resources"', '"$INSTDIR\\locales"']) expect(fns).toContain(`StrCpy $d2sDir ${dir}`);
    expect(fns).toContain('FileOpen $2 "$d2sDir\\$1" a');
    expect(fns).toContain('StrCpy $d2sHeld "$d2sDir\\$1"');
    expect(fns).toContain('FileClose $2');
    expect(fns).not.toMatch(/FileWrite/);
    // Folders aren't files.
    expect(fns).toContain('${IfNot} ${FileExists} "$d2sDir\\$1\\*.*"');
  });

  test('only the installer has it, as d2sCloseApp', () => {
    const outside = code.replace(/!macro d2sCloseAppFunction\n[\s\S]*?\n!macroend/, '');
    expect(outside).not.toMatch(/^Function d2sFindHeld/m);
    expect(outside).not.toMatch(/^Var d2sHeld$/m);
  });
});

describe("a silent update's notice (HOR-1305)", () => {
  test('shows from the start, in the first instance only, and goes once the files are in', () => {
    const init = macro('customInit');
    expect(init).toContain('${if} ${Silent}\n${andIf} ${isUpdated}\n${AndIfNot} ${UAC_IsInnerInstance}\n!insertmacro d2sShowNotice');
    expect(macro('customInstall').trim()).toBe('!insertmacro d2sHideNotice');
    const show = macro('d2sShowNotice');
    expect(show).toContain('Banner::show /set 76 "$0" "$1"\nStrCpy $d2sBanner 1');
    const hide = macro('d2sHideNotice');
    expect(hide).toBe('${if} $d2sBanner == 1\nBanner::destroy\nStrCpy $d2sBanner 0\n${endIf}\n');
  });

  test('says it opens again only when it will, in Korean on a Korean Windows', () => {
    const show = macro('d2sShowNotice');
    expect(show).toContain('StrCpy $0 "Updating ${PRODUCT_NAME}."\nStrCpy $1 "It opens again by itself."');
    expect(show).toContain('StrCpy $0 "Updating ${PRODUCT_NAME}..."\nStrCpy $1 "Please wait a moment."');
    expect(show.match(/\$\{if\} \$LANGUAGE == 1042\nStrCpy \$0 "\$\{PRODUCT_NAME\} 업데이트 중[^\n]*\nStrCpy \$1 "/g)?.length).toBe(2);
    expect(show.indexOf('${if} ${isForceRun}')).toBeLessThan(show.indexOf('It opens again by itself.'));
  });

  test('one short line each, in place of NSIS\'s own "Please wait" line: a long one wrapped and was cut off', () => {
    // English and Korean alike: the banner's window is fixed, about 257 by 76 pixels.
    const lines = [...macro('d2sShowNotice').matchAll(/StrCpy \$[01] "([^"]*)"/g)].map((m) => m[1].replace('${PRODUCT_NAME}', 'D2 Survivors'));
    expect(lines).toHaveLength(8);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(26);
  });
});

// HOR-9412: an all-users install's silent update asks Windows' administrator prompt (UAC) once the app's window has
// gone. electron-builder's section asks it and, declined or failed, quits: nothing opened again, and the next launch
// offered the same update. Now the first instance asks it first (customInit) and, declined, opens the old build again,
// told so, as any update that can't install does (d2sGiveUp).
describe('an all-users update whose administrator prompt is declined (HOR-9412)', () => {
  test('the first instance of a silent update asks for it, where an all-users install is there and it is no admin', () => {
    const init = macro('customInit');
    expect(init.indexOf('!insertmacro d2sElevateForUpdate')).toBeGreaterThan(init.indexOf('!insertmacro d2sShowNotice'));
    const elevate = macro('d2sElevateForUpdate');
    // The variables electron-builder's multiUser.nsh declares only for an assisted, per-user-or-machine installer.
    expect(elevate.startsWith('!ifndef INSTALL_MODE_PER_ALL_USERS\n!ifndef ONE_CLICK\n')).toBe(true);
    expect(elevate).toContain(
      '${if} ${Silent}\n${andIf} ${isUpdated}\n${andIf} $hasPerMachineInstallation == "1"\n${AndIfNot} ${UAC_IsInnerInstance}\n${AndIfNot} ${UAC_IsAdmin}\n!insertmacro UAC_RunElevated',
    );
  });

  test('the elevated instance installed: the first one quits, as electron-builder\'s does; else the old build opens again', () => {
    const elevate = macro('d2sElevateForUpdate');
    const ran = elevate.indexOf('!insertmacro UAC_RunElevated');
    // Only an elevated instance that really started (UAC.nsh: $0 0, $1 1); $1 3, a user who isn't an admin, started none.
    const done = elevate.indexOf('${if} $0 == 0\n${andIf} $1 == 1\n!insertmacro d2sHideNotice\nQuit\n${endIf}');
    expect(done).toBeGreaterThan(ran);
    expect(elevate.indexOf('!insertmacro d2sGiveUp', done)).toBeGreaterThan(done);
  });
});
