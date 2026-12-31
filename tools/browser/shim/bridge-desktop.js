// Browser implementation of the `d2desktop` bridge (setup page).
//
// The setup page talks to this bridge through window.d2desktop, served by
// injected deps (createSetupDeps). Every invoke-shaped method answers a Promise;
// extract(dir) hands the extraction worker the progress listener registered
// through onProgress.

export function installDesktopBridge(target, deps) {
  let progressListener = null;

  const emitProgress = (progress) => {
    if (typeof progressListener === "function") progressListener(progress);
  };

  async function state() {
    return deps.state();
  }

  async function pickFolder() {
    return deps.pickFolder();
  }

  async function prepare(dir) {
    return deps.prepare(dir);
  }

  async function extract(dir) {
    return deps.extract(dir, emitProgress);
  }

  async function cancel() {
    return deps.cancel();
  }

  async function play() {
    return deps.play();
  }

  function onProgress(listener) {
    progressListener = typeof listener === "function" ? listener : null;
  }

  async function report(body) {
    return deps.report(body);
  }

  target.d2desktop = { state, pickFolder, prepare, extract, cancel, play, onProgress, report };
}
