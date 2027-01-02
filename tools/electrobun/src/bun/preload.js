// Electrobun main-frame preload. Runs at document start, before any page script.
//
// Two jobs:
//   1. Keep the game visible and animating while the window is in the
//      background (see the keep-alive section below).
//   2. Replace showDirectoryPicker with a bridge to the main process, because
//      Electrobun's macOS CEF build has no file-dialog handler: Chromium's own
//      folder/file pickers never resolve there. The main process opens the
//      native folder dialog (Utils.openFileDialog) and serves entries and
//      file chunks only from the folder the user picked.
(() => {
  "use strict";

  const trustedGamePage =
    (location.protocol === "https:" || location.protocol === "http:") &&
    (location.hostname === "d2s.smurfiez.com" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1") &&
    location.pathname === "/play/";

  // Read-only WebGL capability probe. No version or host configuration comes
  // from the page; only this diagnostic result crosses the trusted host channel.
  // Intentional probe disposal is excluded from the later-crash counter below.
  const probeOnce = () => {
    let gl;
    let renderer = null;
    const notify = (webgl) => {
      try {
        window.__electrobunSendToHost?.({
          d2sGpu: 1,
          kind: "startup",
          webgl,
          renderer,
        });
      } catch {
        // No host bridge.
      }
    };
    try {
      const canvas = window.document.createElement("canvas");
      canvas.__d2sStartupProbe = true;
      gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!gl) return notify(false);
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      // A live context with unavailable/unknown renderer information is not
      // evidence of software rendering. Only the known CPU strings may retry.
      if (!debug) return;
      const value = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      if (typeof value === "string" && value.trim()) renderer = value.slice(0, 240);
      if (!renderer) return;
      notify(
        !!renderer &&
          !/swiftshader|basic render driver|llvmpipe|lavapipe|softpipe|software renderer|software rasterizer/i.test(renderer),
      );
    } catch {
      if (!gl) notify(false);
    } finally {
      try {
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        // Best-effort disposal of the probe context only.
      }
    }
  };
  if (trustedGamePage) {
    if (document.readyState === "complete") window.setTimeout(probeOnce, 0);
    else window.addEventListener("load", probeOnce, { once: true });
  }

  // The page is in the desktop shell, not a browser: the Options hint uses
  // this to offer the graphics driver rather than a browser acceleration
  // switch. Older shells only exposed the bridges below, which the page
  // checks too.
  window.__d2sElectrobunShell = true;

  // --- no browser context menu ---------------------------------------------
  // The shell loads the deployed site, whose game pages may be older than the
  // shell; keep the browser's own right-click menu shut here too. Capturing
  // and only preventing the default, so the page's own right-click handlers
  // still run.
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("contextmenu", (event) => event.preventDefault(), true);
  }

  // --- keep-alive -----------------------------------------------------------
  // CEF is bundled with background timer/renderer throttling disabled (see
  // electrobun.config.ts), but Chromium still reports a hidden page and stops
  // requestAnimationFrame when the window is minimized or hidden. The game
  // pauses itself on visibilitychange and drives its simulation from the Pixi
  // ticker's rAF loop, so both are kept alive here. While the window is on
  // screen the native rAF and visibility values are used unchanged. When
  // Chromium hides the page, document visibility reads as visible and rAF
  // callbacks are pumped by an unthrottled 60 Hz timer instead.
  if (!window.__d2sKeepAlive) {
    window.__d2sKeepAlive = true;

    const nativeHidden = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
    const nativeVisibilityState = Object.getOwnPropertyDescriptor(
      Document.prototype,
      "visibilityState",
    );

    const readNativeHidden = () => {
      try {
        if (nativeHidden && typeof nativeHidden.get === "function") {
          return Boolean(nativeHidden.get.call(document));
        }
        if (nativeVisibilityState && typeof nativeVisibilityState.get === "function") {
          return nativeVisibilityState.get.call(document) === "hidden";
        }
      } catch {
        // Fall through to "visible": a failed read must not pause the game.
      }
      return false;
    };

    const visibleProperty = (value, descriptor) => ({
      configurable: true,
      enumerable: descriptor ? Boolean(descriptor.enumerable) : true,
      get() {
        return value;
      },
    });

    try {
      Object.defineProperty(Document.prototype, "hidden", visibleProperty(false, nativeHidden));
      Object.defineProperty(
        Document.prototype,
        "visibilityState",
        visibleProperty("visible", nativeVisibilityState),
      );
      Object.defineProperty(
        Document.prototype,
        "webkitHidden",
        visibleProperty(
          false,
          Object.getOwnPropertyDescriptor(Document.prototype, "webkitHidden"),
        ),
      );
      Object.defineProperty(
        Document.prototype,
        "webkitVisibilityState",
        visibleProperty(
          "visible",
          Object.getOwnPropertyDescriptor(Document.prototype, "webkitVisibilityState"),
        ),
      );
    } catch {
      // A locked-down Document prototype is unexpected in this webview; the
      // rAF pump below still keeps the game loop running.
    }

    const nativeRAF =
      typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame.bind(window)
        : null;
    const nativeCAF =
      typeof window.cancelAnimationFrame === "function"
        ? window.cancelAnimationFrame.bind(window)
        : null;
    const FRAME_MS = 1000 / 60;
    const clock =
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? () => performance.now()
        : () => Date.now();

    const callbacks = new Map();
    let nextId = 1;
    let pump = null;
    let timerMode = readNativeHidden();

    const report = (error) => {
      if (typeof reportError === "function") {
        reportError(error);
        return;
      }
      setTimeout(() => {
        throw error;
      }, 0);
    };

    const flush = (timestamp) => {
      const batch = Array.from(callbacks.values());
      callbacks.clear();
      for (const callback of batch) {
        try {
          callback(timestamp);
        } catch (error) {
          report(error);
        }
      }
    };

    const cancelPump = () => {
      if (!pump) return;
      if (pump.kind === "native") {
        if (nativeCAF) nativeCAF(pump.handle);
      } else {
        clearTimeout(pump.handle);
      }
      pump = null;
    };

    const schedulePump = () => {
      if (pump || callbacks.size === 0) return;
      if (timerMode || !nativeRAF) {
        const handle = setTimeout(() => {
          pump = null;
          flush(clock());
          schedulePump();
        }, FRAME_MS);
        pump = { kind: "timer", handle };
        return;
      }
      const handle = nativeRAF((timestamp) => {
        pump = null;
        flush(typeof timestamp === "number" ? timestamp : clock());
        schedulePump();
      });
      pump = { kind: "native", handle };
    };

    const syncMode = () => {
      const hidden = readNativeHidden();
      if (hidden === timerMode) return;
      timerMode = hidden;
      // Pending callbacks move to the new pump; a native rAF scheduled just
      // before hiding would otherwise never fire.
      cancelPump();
      schedulePump();
    };

    if (typeof document.addEventListener === "function") {
      document.addEventListener("visibilitychange", syncMode, true);
    }

    window.requestAnimationFrame = (callback) => {
      if (typeof callback !== "function") {
        throw new TypeError("requestAnimationFrame callback must be a function");
      }
      const id = nextId++;
      callbacks.set(id, callback);
      schedulePump();
      return id;
    };

    window.cancelAnimationFrame = (id) => {
      if (!callbacks.delete(id)) return;
      if (callbacks.size === 0) cancelPump();
    };
  }

  // --- native folder picker bridge -----------------------------------------
  // Sandboxed webviews still get window.__electrobunSendToHost (event
  // emission); the main process replies with window.__d2sPickerResolve via
  // executeJavascript. Every request is a host-message event.
  const sendToHost = window.__electrobunSendToHost;
  if (typeof sendToHost !== "function") return;

  let nextRequest = 1;
  const pending = new Map();

  window.__d2sPickerResolve = (id, payload) => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (payload && payload.ok) {
      entry.resolve(payload.value);
      return;
    }
    const name =
      payload && payload.name === "AbortError"
        ? "AbortError"
        : payload && payload.name === "NotFoundError"
          ? "NotFoundError"
          : payload && payload.name === "NotAllowedError"
            ? "NotAllowedError"
            : "Error";
    const message = String((payload && payload.message) || "file access failed");
    entry.reject(new DOMException(message, name));
  };

  const call = (op, params) =>
    new Promise((resolve, reject) => {
      const id = nextRequest++;
      pending.set(id, { resolve, reject });
      try {
        sendToHost({ d2sPicker: 1, id, op, ...params });
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });

  const assertEntryName = (name) => {
    if (
      typeof name !== "string" ||
      name === "" ||
      name === "." ||
      name === ".." ||
      name.includes("/") ||
      name.includes("\\") ||
      name.includes("\0")
    ) {
      throw new TypeError("invalid entry name");
    }
    return name;
  };

  const childPath = (base, name) => (base ? `${base}/${name}` : name);

  const decodeBase64 = (encoded) => {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  };

  // File sizes do not change during an extraction; one stat per path keeps the
  // broker's per-chunk read path down to a single round trip.
  const sizes = new Map();
  const sizeOf = (handleId, path) => {
    const key = `${handleId}:${path}`;
    let entry = sizes.get(key);
    if (!entry) {
      entry = call("stat", { handleId, path });
      sizes.set(key, entry);
      entry.catch(() => sizes.delete(key));
    }
    return entry;
  };

  const makeFile = (handleId, path, name) => ({
    kind: "file",
    name,
    async getFile() {
      const size = await sizeOf(handleId, path);
      return {
        name,
        size,
        slice(start = 0, end = size) {
          const from = Math.max(0, Math.min(size, Math.trunc(start)));
          const to = Math.max(from, Math.min(size, Math.trunc(end)));
          return {
            async arrayBuffer() {
              if (to === from) return new ArrayBuffer(0);
              const encoded = await call("read", {
                handleId,
                path,
                offset: from,
                length: to - from,
              });
              return decodeBase64(encoded);
            },
          };
        },
      };
    },
  });

  const makeDirectory = (handleId, path, name) => {
    const directory = {
      kind: "directory",
      name,
      async *keys() {
        const entries = await call("list", { handleId, path });
        for (const entry of entries) yield entry.name;
      },
      async *values() {
        for await (const [, child] of directory.entries()) yield child;
      },
      async *entries() {
        const entries = await call("list", { handleId, path });
        for (const entry of entries) {
          const entryPath = childPath(path, entry.name);
          yield [
            entry.name,
            entry.kind === "directory"
              ? makeDirectory(handleId, entryPath, entry.name)
              : makeFile(handleId, entryPath, entry.name),
          ];
        }
      },
      [Symbol.asyncIterator]() {
        return directory.entries();
      },
      async getDirectoryHandle(childName) {
        assertEntryName(childName);
        return makeDirectory(handleId, childPath(path, childName), childName);
      },
      async getFileHandle(childName) {
        assertEntryName(childName);
        return makeFile(handleId, childPath(path, childName), childName);
      },
    };
    return directory;
  };

  // File inputs (the sync page's "Import .zip File", setup's fallback picker)
  // get a lazy file backed by the same chunked read bridge instead of CEF's
  // native file chooser, which never opens on macOS.
  const makeLazyFile = ({ handleId, name, size }) => {
    const chunkBytes = 1024 * 1024;
    const readRange = async (offset, length) => {
      const encoded = await call("read", { handleId, path: "", offset, length });
      return new Uint8Array(decodeBase64(encoded));
    };
    const readAll = async (start, end) => {
      const out = new Uint8Array(end - start);
      let written = 0;
      while (written < out.length) {
        const chunk = await readRange(
          start + written,
          Math.min(chunkBytes, out.length - written),
        );
        if (chunk.length === 0) break;
        out.set(chunk, written);
        written += chunk.length;
      }
      return written === out.length ? out.buffer : out.slice(0, written).buffer;
    };
    const slice = (start = 0, end = size) => {
      const from = Math.max(0, Math.min(size, Math.trunc(start)));
      const to = Math.max(from, Math.min(size, Math.trunc(end)));
      return {
        name,
        size: to - from,
        async arrayBuffer() {
          return readAll(from, to);
        },
      };
    };
    return {
      name,
      size,
      type: "",
      lastModified: Date.now(),
      async arrayBuffer() {
        return readAll(0, size);
      },
      slice,
      stream() {
        let offset = 0;
        return new ReadableStream({
          async pull(controller) {
            if (offset >= size) {
              controller.close();
              return;
            }
            const current = offset;
            const length = Math.min(chunkBytes, size - current);
            offset += length;
            try {
              const chunk = await readRange(current, length);
              if (chunk.length === 0) {
                offset = size;
                controller.close();
                return;
              }
              controller.enqueue(chunk);
            } catch (error) {
              controller.error(error);
            }
          },
        });
      },
    };
  };

  try {
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      writable: true,
      value: async () => {
        const picked = await call("pickFolder", {});
        return makeDirectory(picked.handleId, "", picked.name || "install");
      },
    });
  } catch {
    // If the picker cannot be replaced the setup page falls back to
    // <input type=file>, which the click bridge below handles.
  }

  if (
    typeof HTMLInputElement !== "undefined" &&
    typeof Event !== "undefined" &&
    typeof document.addEventListener === "function"
  ) {
    document.addEventListener(
      "click",
      (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== "file") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        try {
          if (target.dataset && target.dataset.d2sPicking === "1") return;
          if (target.dataset) target.dataset.d2sPicking = "1";
        } catch {
          // Continue without the re-entry guard.
        }
        call("pickFiles", { multiple: Boolean(target.multiple) })
          .then((picked) => {
            const files = picked.map(makeLazyFile);
            try {
              Object.defineProperty(target, "files", {
                configurable: true,
                get: () => files,
              });
            } catch {
              // Could not shadow files; treat as cancelled.
              target.dispatchEvent(new Event("cancel", { bubbles: true }));
              return;
            }
            target.dispatchEvent(new Event("change", { bubbles: true }));
          })
          .catch(() => {
            try {
              target.dispatchEvent(new Event("cancel", { bubbles: true }));
            } catch {
              // No cancel listener in this page.
            }
          })
          .finally(() => {
            try {
              if (target.dataset) delete target.dataset.d2sPicking;
            } catch {
              // Ignore.
            }
          });
      },
      true,
    );
  }

  // --- GPU crash signal -----------------------------------------------------
  // A crashed GPU process loses the page's WebGL contexts. The main process
  // counts them and falls back to --disable-direct-composition after two on
  // Windows (and for AMD adapters on the first launch). Collapse one crash's
  // burst of context-lost events.
  if (typeof window.addEventListener === "function") {
    let lastGpuLossAt = -Infinity;
    const clock = () => {
      try {
        return typeof performance !== "undefined" && typeof performance.now === "function"
          ? performance.now()
          : Date.now();
      } catch {
        return Date.now();
      }
    };
    window.addEventListener(
      "webglcontextlost",
      (event) => {
        if (event && event.target && event.target.__d2sStartupProbe) return;
        const now = clock();
        if (now - lastGpuLossAt < 500) return;
        lastGpuLossAt = now;
        try {
          sendToHost({ d2sGpu: 1, kind: "context-lost" });
        } catch {
          // No host bridge; nothing to report.
        }
      },
      true,
    );
  }

  // --- external-browser sign-in bridge -------------------------------------
  // CEF has no platform authenticator/passkey UI, so sign-in is handed to the
  // system browser; the main process listens on loopback and returns the
  // one-time code (or an error) through __d2sAuthResolve.
  let nextAuthRequest = 1;
  const authPending = new Map();

  window.__d2sAuthResolve = (id, payload) => {
    const entry = authPending.get(id);
    if (!entry) return;
    authPending.delete(id);
    if (payload && typeof payload.code === "string") {
      entry.resolve({ code: payload.code });
    } else if (payload && typeof payload.error === "string") {
      entry.resolve({ error: payload.error });
    } else {
      entry.resolve({ error: "failed" });
    }
  };

  window.__d2sElectrobunSignIn = (request) => {
    if (!request || typeof request !== "object") {
      return Promise.resolve({ error: "failed" });
    }
    return new Promise((resolve) => {
      const id = nextAuthRequest++;
      authPending.set(id, { resolve });
      try {
        sendToHost({
          d2sAuth: 1,
          id,
          op: "signIn",
          base: String(request.base || ""),
          provider: String(request.provider || ""),
          challenge: String(request.challenge || ""),
        });
      } catch {
        authPending.delete(id);
        resolve({ error: "failed" });
      }
    });
  };

  window.__d2sElectrobunSignInCancel = () => {
    try {
      sendToHost({ d2sAuth: 1, op: "cancel" });
    } catch {
      // No host bridge; the pending request times out on the main side.
    }
  };
  // --- native Bun replay pool bridge ---------------------------------------
  let nextReplayRequest = 1;
  const replayPending = new Map();
  window.__d2sReplayResolve = (reqId, payload) => {
    const entry = replayPending.get(reqId);
    if (!entry) return;
    replayPending.delete(reqId);
    if (payload && payload.error !== undefined) entry.reject(new Error(String(payload.error)));
    else entry.resolve(payload && payload.verdict !== undefined ? payload.verdict : payload);
  };
  window.__d2sElectrobunReplay = {
    run(job, due) {
      return new Promise((resolve, reject) => {
        const reqId = nextReplayRequest++;
        replayPending.set(reqId, { resolve, reject });
        try { sendToHost({ type: "d2s:replay:run", reqId, job, due }); }
        catch (error) { replayPending.delete(reqId); reject(error); }
      });
    },
  };

  // --- shell update bridge ------------------------------------------------
  let lastStatus = null;
  const listeners = new Set();
  window.__d2sShellUpdateStatus = (status) => {
    lastStatus = status;
    for (const fn of listeners) {
      try {
        fn(status);
      } catch {
        // A broken listener must not stop the others.
      }
    }
  };
  window.__d2sShellUpdate = {
    check() {
      sendToHost({ type: "d2s:update:check" });
    },
    apply() {
      sendToHost({ type: "d2s:update:apply" });
    },
    onStatus(fn) {
      listeners.add(fn);
      if (lastStatus) fn(lastStatus);
      else sendToHost({ type: "d2s:update:state" });
      return () => listeners.delete(fn);
    },
  };
})();
