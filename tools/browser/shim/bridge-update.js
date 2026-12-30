// Browser implementation of the `d2update` preload bridge, extended for web
// builds: checks /build.json, surfaces the game's native reload prompt on a
// build/lock mismatch, forwards Electrobun shell-update status when present,
// and polls in the background (silently tolerating offline).

const AUTO_UPDATE_KEY = "d2s:auto-update";
const BUILD_FILE = "/build.json";
const DEFAULT_POLL_MS = 5 * 60_000;
const DEFAULT_MIN_GAP_MS = 15_000;
const SKIP_WAITING_TIMEOUT_MS = 1000;
const SW_UPDATE_TIMEOUT_MS = 10_000;
const SHELL_PRIORITY_KINDS = new Set(["downloading", "ready", "installing"]);

export function installUpdateBridge(target, options = {}) {
  const currentBuild = String(options.build ?? target?.__d2Build ?? "dev");
  const rawLockId = options.lockId ?? target?.__d2LockId ?? null;
  const currentLockId = typeof rawLockId === "string" && rawLockId ? rawLockId : null;
  const rawWebRev = options.webRev ?? target?.__d2WebRev ?? null;
  const currentWebRev =
    typeof rawWebRev === "string" && rawWebRev.trim() ? rawWebRev.trim() : null;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const minGapMs = options.minGapMs ?? DEFAULT_MIN_GAP_MS;
  const storage = options.storage ?? target?.localStorage ?? null;
  const shell = options.shellUpdate ?? target?.__d2sShellUpdate ?? null;
  const fetchImpl =
    options.fetch ??
    ((...args) => {
      const impl = target?.fetch ?? globalThis.fetch;
      return impl(...args);
    });
  const reloadImpl =
    options.reload ??
    (() => {
      target.location.reload();
    });
  const checkOnStart = options.checkOnStart !== false;

  function buildFileUrl() {
    const base = target?.document?.baseURI ?? target?.location?.href;
    if (typeof base === "string" && base) {
      try {
        return new URL("../build.json", base).href;
      } catch {
        // Fall through to the root path.
      }
    }
    return BUILD_FILE;
  }

  let check = readAutoUpdate();
  let ready = null;
  let pendingWebReloadBuild = null;
  let status = { kind: "current", at: Date.now() };
  let statusListener = null;
  let lastCheckAt = null;
  let pollTimer = null;
  let onlineHandler = null;
  let shellUnsubscribe = null;
  let disposed = false;
  const watchedInstalling = new WeakSet();
  const installingCleanups = new Set();

  function readAutoUpdate() {
    try {
      const raw = storage?.getItem?.(AUTO_UPDATE_KEY);
      return raw !== "false" && raw !== "0";
    } catch {
      return true;
    }
  }

  function writeAutoUpdate(on) {
    try {
      storage?.setItem?.(AUTO_UPDATE_KEY, on ? "true" : "false");
    } catch {
      // Preference persistence is best-effort.
    }
  }

  function emitStatus(next) {
    status = next;
    if (next.kind === "ready") ready = next.build ?? null;
    else if (
      next.kind === "idle" ||
      next.kind === "current" ||
      next.kind === "error" ||
      next.kind === "reload"
    ) {
      ready = null;
    }
    if (typeof statusListener === "function") {
      try {
        statusListener(next);
      } catch {
        // A broken UI listener must not break the bridge.
      }
    }
  }

  function emitReload(build) {
    pendingWebReloadBuild = build;
    if (ready !== null || SHELL_PRIORITY_KINDS.has(status.kind)) return;
    emitStatus({ kind: "reload", build, at: Date.now() });
  }

  function getServiceWorker() {
    return options.serviceWorker ?? target?.navigator?.serviceWorker ?? null;
  }

  async function resolveRegistration(sw) {
    if (!sw) return null;
    if (typeof sw.update === "function" || "waiting" in sw || "installing" in sw) return sw;
    try {
      if (typeof sw.getRegistration === "function") {
        const reg = await sw.getRegistration();
        if (reg) return reg;
      }
    } catch {
      // Fall through to ready.
    }
    try {
      if (sw.ready && typeof sw.ready.then === "function") return await sw.ready;
    } catch {
      // No registration available.
    }
    return null;
  }

  function triggerServiceWorkerUpdate() {
    void (async () => {
      let timer = null;
      try {
        const reg = await resolveRegistration(getServiceWorker());
        if (!reg || typeof reg.update !== "function") return;
        await Promise.race([
          Promise.resolve()
            .then(() => reg.update())
            .catch(() => {}),
          new Promise((resolve) => {
            timer = setTimeout(resolve, SW_UPDATE_TIMEOUT_MS);
            if (timer && typeof timer.unref === "function") timer.unref();
          }),
        ]);
      } catch {
        // Best-effort: the reload prompt still appears.
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    })();
  }

  function postSkipWaiting(worker) {
    if (disposed || !worker || typeof worker.postMessage !== "function") return;
    if (status.kind === "reload" || status.kind === "ready" || ready !== null) return;
    try {
      worker.postMessage({ type: "d2s:sw:skipWaiting" });
    } catch {
      // Best-effort: skipWaiting failures must not break the update bridge.
    }
  }

  function activateWaitingServiceWorker() {
    void (async () => {
      try {
        const reg = await resolveRegistration(getServiceWorker());
        if (disposed || !reg) return;
        if (reg.waiting) {
          postSkipWaiting(reg.waiting);
        }
        const installing = reg.installing;
        if (installing && !watchedInstalling.has(installing)) {
          watchedInstalling.add(installing);
          if (installing.state === "installed") {
            postSkipWaiting(installing);
          } else if (typeof installing.addEventListener === "function") {
            const cleanup = () => {
              installingCleanups.delete(cleanup);
              try {
                installing.removeEventListener?.("statechange", onStateChange);
              } catch {
                // Listener cleanup is best-effort.
              }
            };
            const onStateChange = () => {
              if (
                disposed ||
                installing.state === "installed" ||
                installing.state === "activated" ||
                installing.state === "redundant"
              ) {
                cleanup();
              }
              if (!disposed && installing.state === "installed") {
                postSkipWaiting(installing);
              }
            };
            installingCleanups.add(cleanup);
            try {
              installing.addEventListener("statechange", onStateChange);
            } catch {
              cleanup();
            }
          }
        }
      } catch {
        // Best-effort: SW activation check must not break the update bridge.
      }
    })();
  }

  async function checkWebUpdate({ force = false } = {}) {
    if (currentBuild === "dev" && !options.allowDevCheck) {
      return { ok: false, skipped: true };
    }
    const now = Date.now();
    if (!force && lastCheckAt !== null && now - lastCheckAt < minGapMs) {
      return { ok: false, throttled: true };
    }
    lastCheckAt = now;

    let response;
    try {
      response = await fetchImpl(buildFileUrl(), { cache: "no-store" });
    } catch {
      return { ok: false, offline: true };
    }
    if (!response || !response.ok) return { ok: false, offline: true };
    let served = null;
    try {
      served =
        typeof response.json === "function"
          ? await response.json()
          : JSON.parse(await response.text());
    } catch {
      return { ok: false, offline: true };
    }
    const servedBuild = typeof served?.build === "string" ? served.build : "";
    if (!servedBuild) return { ok: false, offline: true };
    const servedLockId =
      typeof served?.lockId === "string" && served.lockId ? served.lockId : null;
    const servedWebRev =
      typeof served?.webRev === "string" && served.webRev ? served.webRev : null;
    const hardMismatch = servedBuild !== currentBuild || servedLockId !== currentLockId;
    const webMismatch = Boolean(
      currentWebRev && servedWebRev && servedWebRev !== currentWebRev,
    );

    if (hardMismatch || webMismatch) {
      emitReload(servedBuild);
      triggerServiceWorkerUpdate();
      if (hardMismatch) {
        return {
          ok: true,
          mismatch: true,
          ...(webMismatch ? { webMismatch: true } : {}),
          served,
        };
      }
      return { ok: true, mismatch: false, webMismatch: true, served };
    }
    activateWaitingServiceWorker();
    return { ok: true, mismatch: false, served };
  }

  function notifyMismatch(served = null) {
    if (
      served &&
      typeof served === "object" &&
      typeof served.build === "string" &&
      served.build
    ) {
      if (status.kind !== "reload" || status.build !== served.build) {
        emitReload(served.build);
      }
      return Promise.resolve({ ok: true, mismatch: true, served });
    }
    return checkWebUpdate({ force: true });
  }

  async function releaseWaitingServiceWorker() {
    const sw = getServiceWorker();
    const reg = await resolveRegistration(sw);
    const waiting = reg?.waiting;
    if (!waiting || typeof waiting.postMessage !== "function") return;
    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        try {
          sw?.removeEventListener?.("controllerchange", finish);
        } catch {
          // Listener cleanup is best-effort.
        }
        resolve();
      };
      try {
        sw?.addEventListener?.("controllerchange", finish);
      } catch {
        // A missing event target still times out.
      }
      timer = setTimeout(finish, SKIP_WAITING_TIMEOUT_MS);
      if (timer && typeof timer.unref === "function") timer.unref();
      try {
        waiting.postMessage({ type: "d2s:sw:skipWaiting" });
      } catch {
        finish();
      }
    });
  }

  async function restart() {
    if (status.kind === "ready" && shell && typeof shell.apply === "function") {
      emitStatus({ kind: "installing", at: Date.now() });
      try {
        await shell.apply();
      } catch {
        emitStatus({ kind: "error", at: Date.now() });
      }
      return;
    }
    await releaseWaitingServiceWorker();
    reloadImpl();
  }

  function state() {
    return Promise.resolve({
      active: Boolean(shell),
      check,
      ready,
      status,
    });
  }

  function setCheck(on) {
    check = Boolean(on);
    writeAutoUpdate(check);
    if (check) startPolling();
    else stopPolling();
    return Promise.resolve();
  }

  function onStatus(listener) {
    statusListener = typeof listener === "function" ? listener : null;
  }

  function startPolling() {
    if (!check || currentBuild === "dev") return;
    if (pollTimer !== null) return;
    if (checkOnStart) void checkWebUpdate({ force: true });
    pollTimer = setInterval(() => {
      void checkWebUpdate({ force: true });
    }, pollMs);
    if (pollTimer && typeof pollTimer.unref === "function") pollTimer.unref();
    if (typeof target?.addEventListener === "function") {
      onlineHandler = () => {
        void checkWebUpdate({ force: true });
      };
      try {
        target.addEventListener("online", onlineHandler);
      } catch {
        onlineHandler = null;
      }
    }
  }

  function stopPolling() {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (onlineHandler !== null && typeof target?.removeEventListener === "function") {
      try {
        target.removeEventListener("online", onlineHandler);
      } catch {
        // Listener cleanup is best-effort.
      }
      onlineHandler = null;
    }
  }

  function dispose() {
    disposed = true;
    stopPolling();
    for (const cleanup of [...installingCleanups]) cleanup();
    if (typeof shellUnsubscribe === "function") {
      try {
        shellUnsubscribe();
      } catch {
        // Unsubscribe errors are ignored.
      }
      shellUnsubscribe = null;
    }
  }

  if (shell && typeof shell.onStatus === "function") {
    try {
      const off = shell.onStatus((next) => {
        if (!next || typeof next !== "object") return;
        if (SHELL_PRIORITY_KINDS.has(next.kind)) {
          emitStatus(next);
        } else if (pendingWebReloadBuild !== null) {
          if (status.kind !== "reload") {
            emitStatus({ kind: "reload", build: pendingWebReloadBuild, at: Date.now() });
          }
        } else {
          emitStatus(next);
        }
      });
      if (typeof off === "function") shellUnsubscribe = off;
    } catch {
      // A shell bridge without working subscription still allows web checks.
    }
  }

  target.d2update = { state, setCheck, restart, onStatus };
  startPolling();
  return { checkWebUpdate, notifyMismatch, dispose };
}
