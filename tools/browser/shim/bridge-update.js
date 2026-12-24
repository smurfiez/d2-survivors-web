// Browser implementation of the Electron `d2update` preload bridge.
//
// Method list comes from extracted/desktop/dist/preload.cjs; the state shape
// comes from the `update:state` handler in extracted/desktop/dist/main.cjs:
//   { active, check, ready, status }
// where `active` is app.isPackaged (the updater runs only in a packaged build),
// `check` is the auto-update setting (host.enabled()), `ready` is the
// downloaded update build or null, and `status` is the last update status
// ({ kind: "idle" } before any event, { kind: "current", at } once the app is
// found up to date, ...). There is no updater in the browser: no update is
// active or ready, automatic checks are off, and every state() call reports
// the app as up to date (fresh `at` timestamp). Like ipcRenderer.invoke the
// methods answer Promises; `restart` reloads the page and `onStatus` keeps its
// listener without ever firing.

export function installUpdateBridge(target) {
  let statusListener = null;

  function state() {
    return Promise.resolve({
      active: false,
      check: false,
      ready: null,
      status: { kind: "current", at: Date.now() },
    });
  }

  function setCheck() {
    return Promise.resolve();
  }

  function restart() {
    target.location.reload();
    return Promise.resolve();
  }

  function onStatus(listener) {
    statusListener = typeof listener === "function" ? listener : null;
  }

  target.d2update = { state, setCheck, restart, onStatus };
}
