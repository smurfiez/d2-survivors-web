; The Windows installer's own NSIS (HOR-1085, HOR-957), included by electron-builder ahead of its templates
; (nsis.include in desktop/electron-builder.json).
;
; customCheckAppRunning stands in for electron-builder's check that the app isn't running before files are replaced
; (app-builder-lib templates/nsis/include/allowOnlyOneInstallerInstance.nsh, CHECK_APP_RUNNING). That check asks
; PowerShell, or tasklist piped into findstr, through nsExec, and reads an exit code of 0 as "running". It takes
; PowerShell wherever powershell.exe exits 0, and Wine's powershell.exe is a stub that runs nothing and exits 0 for
; anything: under Wine the app was always "running", PowerShell's kill did nothing, and it "could not be closed", so
; even a fresh install quit before it had installed anything.
;
; Here the check runs only where the app is installed, so a fresh install never asks; and takes PowerShell only where it
; really runs what it's given, else tasklist. An update over a running app still closes it first, as before; a silent one
; waits it out longer, and where it can't be closed opens the old build again rather than quit with nothing on screen
; (HOR-1306); so too where a file of the old build stays held open, rather than install half of the new one, and where
; an all-users update's administrator prompt is declined (HOR-9412). A silent update shows a notice while it installs
; (HOR-1305).

; How many times d2sCloseApp looks for the app's processes, half a second apart, before it gives up: about a minute on Windows 11, each look a PowerShell query of ~1.85 s (measured 21 Oct).
!define D2S_CLOSE_LOOKS 30

; Closes whatever still runs from the folder on the stack and waits until it has gone, or D2S_CLOSE_LOOKS looks have
; passed. PowerShell finds each process by the folder its program is in (the app and every helper process of it: the
; GPU's, the page's, the extractor's) where it really runs what it's given (its "exit 7" probe), else tasklist finds the
; app's processes by their name, as electron-builder's own check does. The folder and this installer's own process id
; reach PowerShell through the environment, so no quote in a path can break its command. Only the installer has these
; functions: they serve customUnInstallCheck below, and an uninstaller can't keep a function it never calls (makensis -WX).
; $d2sLeft is 1 when something still runs once it gives up, else 0.
!macro d2sCloseAppFunction
  Var d2sFolder
  Var d2sLeft

  Function d2sCloseApp
    Exch $0
    StrCpy $d2sLeft 0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6
    ${GetProcessInfo} 0 $pid $1 $2 $3 $4
    System::Call 'Kernel32::SetEnvironmentVariable(t "D2S_FOLDER", t "$0")'
    System::Call 'Kernel32::SetEnvironmentVariable(t "D2S_SELF", t "$pid")'
    StrCpy $5 "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
    nsExec::Exec `"$5" -NoProfile -NonInteractive -C "exit 7"`
    Pop $6
    StrCpy $1 0
    ${Do}
      ; $2 is "0" while some are still there (each closed now, where it can be), else what came back.
      ${If} $6 S== "7"
        nsExec::Exec `"$5" -NoProfile -NonInteractive -C "$$p = @(Get-CimInstance -ClassName Win32_Process | ? { $$_.ProcessId -ne $$env:D2S_SELF -and $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:D2S_FOLDER + '\', 'OrdinalIgnoreCase') }); if ($$p.Count -eq 0) { exit 1 }; $$p | % { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0"`
        Pop $2
      ${Else}
        nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
        Pop $2
        ${If} $2 S== "0"
          nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "PID ne $pid" /FI "USERNAME eq %USERNAME%"`
          Pop $3
        ${EndIf}
      ${EndIf}
      ${IfNot} $2 S== "0"
        ${Break}
      ${EndIf}
      IntOp $1 $1 + 1
      ${If} $1 >= ${D2S_CLOSE_LOOKS}
        DetailPrint `Something of "${PRODUCT_NAME}" still runs from $0.`
        StrCpy $d2sLeft 1
        ${Break}
      ${EndIf}
      Sleep 500
    ${Loop}
    System::Call 'Kernel32::SetEnvironmentVariable(t "D2S_FOLDER", p 0)'
    System::Call 'Kernel32::SetEnvironmentVariable(t "D2S_SELF", p 0)'
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd

  ; Some file of the installed app that can't be written now, held open by a process the installer can't close (an
  ; antivirus scan, a program elevated or of another folder), in $d2sHeld, else "": the folder's own files, its
  ; resources' (app.asar, the app's code and version) and its locales'. Opening one to write it fails while anything
  ; holds it so (and the app's own .exe while it runs); it writes nothing.
  Var d2sHeld
  ; The folder d2sFindHeldIn looks in.
  Var d2sDir

  Function d2sFindHeld
    StrCpy $d2sHeld ""
    StrCpy $d2sDir "$INSTDIR"
    Call d2sFindHeldIn
    ${if} $d2sHeld == ""
      StrCpy $d2sDir "$INSTDIR\resources"
      Call d2sFindHeldIn
    ${endIf}
    ${if} $d2sHeld == ""
      StrCpy $d2sDir "$INSTDIR\locales"
      Call d2sFindHeldIn
    ${endIf}
  FunctionEnd

  Function d2sFindHeldIn
    Push $0
    Push $1
    Push $2
    ClearErrors
    FindFirst $0 $1 "$d2sDir\*.*"
    ${DoUntil} $1 == ""
      ${IfNot} ${FileExists} "$d2sDir\$1\*.*"
        ClearErrors
        FileOpen $2 "$d2sDir\$1" a
        ${If} ${Errors}
          StrCpy $d2sHeld "$d2sDir\$1"
          ${Break}
        ${EndIf}
        FileClose $2
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
    ClearErrors
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd
!macroend

; What electron-builder's own check uses, and includes only when there's no customCheckAppRunning. In customHeader, not
; at the top: electron-builder includes this file ahead of its own !addplugindir of the NSIS bundle's plugins, and
; getProcessInfo.nsh calls System::Call, which would bind System to NSIS's default plugin folder first. makensis then
; refuses the same plugin from the bundle's folder ("conflicts with a plugin in another directory") and the installer
; doesn't build. installer.nsi inserts customHeader after that !addplugindir. d2sCloseApp calls plugins too.
!macro customHeader
  !include "getProcessInfo.nsh"
  Var pid
  !ifndef BUILD_UNINSTALLER
    !insertmacro d2sCloseAppFunction
    ; 1 while the update's notice is up (d2sShowNotice).
    Var d2sBanner
  !endif
!macroend

!macro customCheckAppRunning
  ; Nothing of ours in the folder (a fresh install): nothing of ours can be running from it, and nothing to close.
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    !insertmacro IS_POWERSHELL_AVAILABLE
    ; "0" says only that powershell.exe exited 0, which Wine's stub does for anything: PowerShell is ours only if it
    ; answers 7 when told to, else tasklist. ("error", a PowerShell that never started, is tasklist already.)
    ${If} $IsPowerShellAvailable S== "0"
      nsExec::Exec `"$PowerShellPath" -NoProfile -C "exit 7"`
      Pop $0
      ${IfNot} $0 S== "7"
        StrCpy $IsPowerShellAvailable 1
      ${EndIf}
    ${Else}
      StrCpy $IsPowerShellAvailable 1
    ${EndIf}
    ; With tasklist the stock check closes the app with taskkill /FI, which Wine's taskkill refuses ("invalid option"):
    ; under Wine an update over a running app still says "cannot be closed" until the player closes it and clicks
    ; Retry. Not tested on a real Wine yet; left as it is for now.
    !ifndef BUILD_UNINSTALLER
      !insertmacro d2sCloseForUpdate
    !endif
    !insertmacro _CHECK_APP_RUNNING
  ${endIf}
!macroend

; A silent update (HOR-1306): RESTART TO UPDATE, which quits the app first (desktop/restart.ts), or a build waiting as the
; app quits. electron-builder's own check gives up after some 7 s on an app it can't close and quits, silently: the update
; is dropped and nothing opens again. Here whatever still runs from the folder, every helper process too, is closed and
; waited for first, about a minute (d2sCloseApp). Should something still run even then, the old build opens again (when the
; update was to open the new one), told so (--update-failed, desktop/updateAttempt.ts), and its corner line says the
; update didn't install and offers it again; then the installer quits, with NSIS's code for a script's abort.
!macro d2sCloseForUpdate
  ${if} ${Silent}
  ${andIf} ${isUpdated}
    ; The app's last moments on its way out, as electron-builder's check allows.
    Sleep 1000
    Push $INSTDIR
    Call d2sCloseApp
    ${if} $d2sLeft == 1
      DetailPrint `"${PRODUCT_NAME}" could not be closed: the update is not installed.`
      !insertmacro d2sGiveUp
    ${endIf}
  ${endIf}
!macroend

; A silent update that can't install leaves the old build as it is: the old build opens again (when the update was to
; open the new one), told so (--update-failed, desktop/updateAttempt.ts), and the installer quits, with NSIS's code for a
; script's abort.
!macro d2sGiveUp
  !insertmacro d2sHideNotice
  ${if} ${isForceRun}
    ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" "--update-failed"
  ${endIf}
  SetErrorLevel 2
  Quit
!macroend

; How many times a silent update looks again, a second apart, for a file of the old build it can't write, before it
; gives up: some minute more, after the old uninstaller's own tries.
!define D2S_HELD_LOOKS 60

; A silent update over files something still holds open (HOR-1306): the old uninstaller can't move them aside and puts
; them all back, and the update goes on over them (d2sUninstallAgain). electron-builder's copy then fails on each held
; file, five times, and a silent installer's last resort extracts over them ignoring errors: the held ones keep their
; old version, app.asar among them, yet the installer writes the new version down and opens the app. That was the old
; build, which offered the same update again, round and round till whatever held the file let go (a player's "it
; restarts without updating over and over"). Here the update waits for every file to be writable, some minute more,
; closing what of ours runs from the folder now and then; should one still be held, it gives up as above, the old build
; whole, rather than install half of the new one.
;
; An install run by hand over an old one waits the same (HOR-4054): electron-builder's copy offers Retry there, which
; extracts over the files ignoring errors too, and an old app.asar left beside the new app.asar.sha256 marked every run
; `patched` till the next install. Should a file still be held after the wait, the player is asked: Retry looks again,
; Cancel leaves the old build as it is.
!macro d2sWaitHeld
  Push $1
  Push $2
  StrCpy $1 0
  ${Do}
    Call d2sFindHeld
    ${If} $d2sHeld == ""
      ${Break}
    ${EndIf}
    IntOp $1 $1 + 1
    ${If} $1 >= ${D2S_HELD_LOOKS}
      DetailPrint `$d2sHeld is still held open: the update is not installed.`
      ${if} ${Silent}
        !insertmacro d2sGiveUp
      ${endIf}
      StrCpy $2 "$d2sHeld is held open by another program (a virus scan, say), so ${PRODUCT_NAME} can't be updated yet.$\r$\n$\r$\nRetry once it lets go, or Cancel to keep the installed version."
      ${if} $LANGUAGE == 1042
        StrCpy $2 "다른 프로그램(바이러스 검사 등)이 $d2sHeld 파일을 사용 중이라 아직 ${PRODUCT_NAME}을(를) 업데이트할 수 없습니다.$\r$\n$\r$\n사용이 끝나면 다시 시도를 누르거나, 취소를 눌러 설치된 버전을 그대로 두세요."
      ${endIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$2" /SD IDCANCEL IDRETRY +3
        SetErrorLevel 2
        Quit
      StrCpy $1 0
    ${EndIf}
    ${If} $1 = 1
    ${OrIf} $1 = 30
      DetailPrint `$d2sHeld is held open: closing what still runs from $INSTDIR, then waiting.`
      Push $INSTDIR
      Call d2sCloseApp
    ${EndIf}
    Sleep 1000
  ${Loop}
  Pop $2
  Pop $1
!macroend

; The update's notice (HOR-1305). A silent installer has no window, and the app's has gone: for the seconds the update
; takes (half a minute and more when it waits out an old uninstaller), nothing was on screen, and a player might open
; the old app again over the files being replaced. NSIS's Banner plugin shows a small window of its own, with no
; installer window needed, as in .onInit; in the player's language where it's Korean (LANGUAGE 1042), else English. Only
; the first instance shows it: an all-users update starts a second, elevated one (UAC) and waits for it. Its window is
; small and fixed, one short line each: the top one ($0) takes the place of NSIS's own "Please wait while Setup is
; loading..." (control 76, /set), the second ($1) is the plugin's own; one long line wrapped and was cut off.
!macro d2sShowNotice
  Push $0
  Push $1
  ${if} ${isForceRun}
    StrCpy $0 "Updating ${PRODUCT_NAME}."
    StrCpy $1 "It opens again by itself."
    ${if} $LANGUAGE == 1042
      StrCpy $0 "${PRODUCT_NAME} 업데이트 중."
      StrCpy $1 "게임이 자동으로 다시 열립니다."
    ${endIf}
  ${else}
    StrCpy $0 "Updating ${PRODUCT_NAME}..."
    StrCpy $1 "Please wait a moment."
    ${if} $LANGUAGE == 1042
      StrCpy $0 "${PRODUCT_NAME} 업데이트 중..."
      StrCpy $1 "잠시만 기다려 주세요."
    ${endIf}
  ${endIf}
  Banner::show /set 76 "$0" "$1"
  StrCpy $d2sBanner 1
  Pop $1
  Pop $0
!macroend

!macro d2sHideNotice
  ${if} $d2sBanner == 1
    Banner::destroy
    StrCpy $d2sBanner 0
  ${endIf}
!macroend

!macro customInit
  ${if} ${Silent}
  ${andIf} ${isUpdated}
  ${AndIfNot} ${UAC_IsInnerInstance}
    !insertmacro d2sShowNotice
  ${endIf}
  !insertmacro d2sElevateForUpdate
!macroend

; A silent update of an all-users install (HOR-9412) needs Windows' administrator prompt (UAC), and the app's window has
; gone by then. electron-builder's install section asks it (installer.nsi, "elevate so extracting the new app will
; succeed") and, declined or failed, quits: nothing opened again, and the next launch offered the same update. Here the
; first instance asks it first, the same way: the elevated one installs and opens the new build, or gives up itself;
; declined or failed, the old build opens again, told so, as any update that can't install does (d2sGiveUp). Only an
; elevated instance that really started ($0 0 and $1 1, UAC.nsh) is left to finish: $1 3, a user who isn't an
; administrator, started none, and gives up too. A per-user
; install, or one already elevated, goes on as before. The variables are multiUser.nsh's, which declares them only for
; an installer that may install for the user or the machine, as ours does (oneClick false, no perMachine).
!macro d2sElevateForUpdate
  !ifndef INSTALL_MODE_PER_ALL_USERS
  !ifndef ONE_CLICK
    ${if} ${Silent}
    ${andIf} ${isUpdated}
    ${andIf} $hasPerMachineInstallation == "1"
    ${AndIfNot} ${UAC_IsInnerInstance}
    ${AndIfNot} ${UAC_IsAdmin}
      !insertmacro UAC_RunElevated
      ${if} $0 == 0
      ${andIf} $1 == 1
        !insertmacro d2sHideNotice
        Quit
      ${endIf}
      DetailPrint `Windows' administrator prompt was declined or failed (code $0): the update is not installed.`
      !insertmacro d2sGiveUp
    ${endIf}
  !endif
  !endif
!macroend

; The files are in: the new build opens next (installSection.nsh's StartApp).
!macro customInstall
  !insertmacro d2sHideNotice
!macroend

; An update over the installed version (HOR-957). Before it installs, electron-builder runs the installed version's own
; uninstaller (installUtil.nsh uninstallOldVersion: a copy in $PLUGINSDIR, with /S --updated, up to five times a second
; apart). That uninstaller checks that the app isn't running ("cannot be closed" quits), then moves every old file aside
; (uninstaller.nsh un.atomicRMDir) and, on one still open, puts them all back and aborts: NSIS's exit code 2 either way.
; electron-builder then says "Failed to uninstall old application files. Please try running the installer again.: 2" and
; quits (handleUninstallResult). On a player's Windows 11 every update failed so on its first try and went in on the
; second, when nothing of the old app ran any more. The app had started the installer before it began to quit
; (electron-updater's quitAndInstall), so the installer met it on its way out, its processes still holding its files.
;
; The app now quits first and starts the installer as it goes (desktop/updates.ts, restart.ts). Here, an uninstaller that
; failed is waited out: whatever still runs from the installed folder is closed and gone (d2sCloseApp), then it runs
; again, another five tries. Only one that fails even then is let be, and the new files go in over the old ones, once
; each can be written (d2sWaitHeld): under Wine the uninstallers of 20261019.3 and before can't pass their own check at
; all (HOR-1085). Per-user installs and the
; machine's go through customUnInstallCheck; a per-user one left beside a machine's, through its CurrentUser twin.
!macro d2sUninstallAgain ROOT_KEY
  ${if} $R0 != 0
    ReadRegStr $d2sFolder ${ROOT_KEY} "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${if} $d2sFolder == ""
      StrCpy $d2sFolder $INSTDIR
    ${endIf}
    DetailPrint `The installed version's uninstaller failed (code $R0): closing what still runs from $d2sFolder, then trying it again.`
    Push $d2sFolder
    Call d2sCloseApp
    Sleep 1000
    Push ${ROOT_KEY}
    Call uninstallOldVersion
    ${if} $R0 != 0
      DetailPrint `The installed version's uninstaller failed again (code $R0); installing over it.`
    ${endIf}
  ${endIf}
!macroend

; The new files go in next (installApplicationFiles): an update, silent or run by hand, first waits till each of the old
; ones can be written.
!macro customUnInstallCheck
  !insertmacro d2sUninstallAgain SHELL_CONTEXT
  !insertmacro d2sWaitHeld
!macroend

!macro customUnInstallCheckCurrentUser
  !insertmacro d2sUninstallAgain HKEY_CURRENT_USER
!macroend
