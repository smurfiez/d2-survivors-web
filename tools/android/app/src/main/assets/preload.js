// D2 Survivors Android WebView preload. Injected at document start on the game
// origin by MainActivity (WebViewCompat.addDocumentStartJavaScript).
//
// Exposes the same keep-alive / visibility contract the Electrobun shell does,
// plus the native bridges:
//   window.__d2sKeepAlive = true
//   window.__d2sBackgroundRenderSkip (boolean) + 'd2s-background-change' event
//   window.__d2sNativeSignIn(request) -> Promise<{code}|{error}>
//   window.__d2sNativeSignInCancel()
//   window.__d2sAndroid = { setRunActive, setSyncActive }
//   window.__d2sAndroidAssets = { readActive, importZip, beginSync,
//     writeSyncChunk, finalizeSync, cancelSync, beginExport, readExportChunk,
//     endExport }
//   window.__d2sShellUpdate = { check, apply, onStatus }
// Native calls back into window.__d2sAndroidSetBackground(bool),
// window.__d2sAndroidTick(), window.__d2sAuthResolve(id, payload),
// window.__d2sShellUpdateStatus(status) and window.__d2sAndroidSetClosing(bool).
(() => {
  "use strict";

  const win = typeof window !== "undefined" ? window : globalThis;
  const doc = typeof document !== "undefined" ? document : null;
  const host =
    win.__d2sAndroidHost && typeof win.__d2sAndroidHost.postMessage === "function"
      ? win.__d2sAndroidHost
      : null;
  const binaryHost =
    win.__d2sAndroidBinary && typeof win.__d2sAndroidBinary.postMessage === "function"
      ? win.__d2sAndroidBinary
      : null;

  const makeError = (message, name) => {
    const error = new Error(String(message || "Android bridge request failed"));
    if (name) error.name = name;
    return error;
  };

  // --- keep-alive state -----------------------------------------------------
  win.__d2sKeepAlive = true;
  win.__d2sBackgroundRenderSkip = false;

  let runActive = false;
  let syncActive = false;
  let background = false;
  let closing = false;

  // --- visibility spoofing while a run is active or backgrounded ------------
  const captureDescriptor = (name) => {
    try {
      if (doc && typeof Object.getOwnPropertyDescriptor === "function") {
        const proto =
          typeof Document !== "undefined" && Document.prototype
            ? Document.prototype
            : Object.getPrototypeOf(doc);
        return proto ? Object.getOwnPropertyDescriptor(proto, name) || null : null;
      }
    } catch {
      // Fall through to the native fallback below.
    }
    return null;
  };

  const nativeHidden =
    captureDescriptor("hidden") ||
    captureDescriptor("webkitHidden") ||
    null;
  const nativeVisibilityState =
    captureDescriptor("visibilityState") ||
    captureDescriptor("webkitVisibilityState") ||
    null;

  const readNativeHidden = () => {
    try {
      if (nativeHidden && typeof nativeHidden.get === "function") {
        return Boolean(nativeHidden.get.call(doc));
      }
      if (nativeVisibilityState && typeof nativeVisibilityState.get === "function") {
        return nativeVisibilityState.get.call(doc) === "hidden";
      }
    } catch {
      // A failed read must not pause the game.
    }
    return false;
  };

  const spoofVisible = () => runActive;

  const defineVisibility = (name, descriptor, getter) => {
    if (!doc) return;
    try {
      const proto =
        typeof Document !== "undefined" && Document.prototype
          ? Document.prototype
          : Object.getPrototypeOf(doc);
      if (!proto) return;
      Object.defineProperty(proto, name, {
        configurable: true,
        enumerable: descriptor ? Boolean(descriptor.enumerable) : true,
        get: getter,
      });
    } catch {
      // A locked-down Document prototype still keeps the pump below working.
    }
  };

  defineVisibility("hidden", captureDescriptor("hidden"), () =>
    spoofVisible() ? false : readNativeHidden(),
  );
  defineVisibility("visibilityState", captureDescriptor("visibilityState"), () =>
    spoofVisible() ? "visible" : readNativeHidden() ? "hidden" : "visible",
  );
  defineVisibility("webkitHidden", captureDescriptor("webkitHidden"), () =>
    spoofVisible() ? false : readNativeHidden(),
  );
  defineVisibility("webkitVisibilityState", captureDescriptor("webkitVisibilityState"), () =>
    spoofVisible() ? "visible" : readNativeHidden() ? "hidden" : "visible",
  );

  // --- hybrid native-rAF / __d2sAndroidTick pump ----------------------------
  const nativeRAF =
    typeof win.requestAnimationFrame === "function"
      ? win.requestAnimationFrame.bind(win)
      : null;
  const nativeCAF =
    typeof win.cancelAnimationFrame === "function"
      ? win.cancelAnimationFrame.bind(win)
      : null;
  const FRAME_MS = 1000 / 60;
  const clock =
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? () => performance.now()
      : () => Date.now();

  const callbacks = new Map();
  let nextFrameId = 1;
  let nativeFrameHandle = null;
  let timerHandle = null;

  const reportError = (error) => {
    if (typeof win.reportError === "function") {
      win.reportError(error);
      return;
    }
    try {
      setTimeout(() => {
        throw error;
      }, 0);
    } catch {
      // Nothing else to do.
    }
  };

  const flush = (timestamp) => {
    const batch = Array.from(callbacks.values());
    callbacks.clear();
    for (const callback of batch) {
      try {
        callback(timestamp);
      } catch (error) {
        reportError(error);
      }
    }
  };

  const cancelPendingFrame = () => {
    if (nativeFrameHandle !== null) {
      if (nativeCAF) {
        try {
          nativeCAF(nativeFrameHandle);
        } catch {
          // Frame already ran.
        }
      }
      nativeFrameHandle = null;
    }
    if (timerHandle !== null) {
      clearTimeout(timerHandle);
      timerHandle = null;
    }
  };

  const schedulePump = () => {
    if (callbacks.size === 0) return;
    if (background) {
      // MainActivity's 30 Hz native ticker calls __d2sAndroidTick().
      return;
    }
    if (nativeFrameHandle !== null || timerHandle !== null) return;
    if (nativeRAF) {
      nativeFrameHandle = nativeRAF((timestamp) => {
        nativeFrameHandle = null;
        flush(typeof timestamp === "number" ? timestamp : clock());
        schedulePump();
      });
      return;
    }
    timerHandle = setTimeout(() => {
      timerHandle = null;
      flush(clock());
      schedulePump();
    }, FRAME_MS);
  };

  win.requestAnimationFrame = (callback) => {
    if (typeof callback !== "function") {
      throw new TypeError("requestAnimationFrame callback must be a function");
    }
    const id = nextFrameId++;
    callbacks.set(id, callback);
    schedulePump();
    return id;
  };

  win.cancelAnimationFrame = (id) => {
    if (!callbacks.delete(id)) return;
    if (callbacks.size === 0) cancelPendingFrame();
  };

  win.__d2sAndroidTick = () => {
    if (!background) return;
    flush(clock());
  };

  win.__d2sAndroidSetBackground = (value) => {
    const next = Boolean(value);
    if (next === background) return;
    background = next;
    win.__d2sBackgroundRenderSkip = background;
    if (background) {
      cancelPendingFrame();
    } else {
      schedulePump();
    }
    try {
      const event = new CustomEvent("d2s-background-change", {
        detail: { background },
      });
      win.dispatchEvent(event);
    } catch {
      // No CustomEvent/event dispatch in this environment; flags still update.
    }
  };

  // --- pagehide guard while not closing ------------------------------------
  win.__d2sAndroidSetClosing = (value) => {
    closing = Boolean(value);
  };

  if (typeof win.addEventListener === "function") {
    win.addEventListener(
      "pagehide",
      (event) => {
        if (closing) return;
        try {
          if (typeof event.preventDefault === "function") event.preventDefault();
        } catch {
          // Ignore.
        }
        if (typeof event.stopImmediatePropagation === "function") {
          event.stopImmediatePropagation();
        }
      },
      true,
    );
    win.addEventListener(
      "beforeunload",
      (event) => {
        if (closing) return;
        try {
          if (typeof event.preventDefault === "function") event.preventDefault();
          event.returnValue = "";
        } catch {
          // Ignore.
        }
      },
      true,
    );
  }

  // --- host RPC over __d2sAndroidHost --------------------------------------
  const rpcPending = new Map();
  let nextRequestId = 1;
  let hostListenerAttached = false;

  const attachHostListener = () => {
    if (!host || hostListenerAttached) return;
    hostListenerAttached = true;
    const onHostMessage = (event) => {
      const data = event && typeof event === "object" && "data" in event ? event.data : event;
      if (typeof data !== "string") return;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "progress") {
        const key = String(msg.id);
        const entry = rpcPending.get(key);
        if (entry && typeof entry.onProgress === "function") {
          try {
            entry.onProgress({
              bytes: Number(msg.bytes) || 0,
              total: Number(msg.total) || 0,
            });
          } catch {
            // UI callback errors are isolated.
          }
        }
        return;
      }
      if (msg.id === undefined || msg.id === null) return;
      const key = String(msg.id);
      const entry = rpcPending.get(key);
      if (!entry) return;
      rpcPending.delete(key);
      if (msg.ok) {
        entry.resolve(msg.result === undefined ? null : msg.result);
      } else {
        entry.reject(makeError(msg.error || "Android bridge request failed"));
      }
    };
    try {
      if (typeof host.addEventListener === "function") {
        host.addEventListener("message", onHostMessage);
      } else {
        host.onmessage = onHostMessage;
      }
    } catch {
      // Host listener unavailable; RPCs will time out on the native side.
    }
  };

  const rpc = (type, payload, onProgress) => {
    if (!host) return Promise.reject(makeError("Android bridge unavailable"));
    attachHostListener();
    const id = `rpc-${nextRequestId++}`;
    return new Promise((resolve, reject) => {
      rpcPending.set(id, {
        resolve,
        reject,
        onProgress: typeof onProgress === "function" ? onProgress : null,
      });
      const message = Object.assign(
        {},
        payload && typeof payload === "object" ? payload : {},
        { id, type },
      );
      try {
        host.postMessage(JSON.stringify(message));
      } catch (error) {
        rpcPending.delete(id);
        reject(makeError(error && error.message ? error.message : "postMessage failed"));
      }
    });
  };

  const sendOneWay = (type, payload) => {
    if (!host) return;
    try {
      host.postMessage(
        JSON.stringify(Object.assign({}, payload && typeof payload === "object" ? payload : {}, { type })),
      );
    } catch {
      // Bridge closed; no reply expected for one-way notifications.
    }
  };

  // --- external-browser sign-in bridge -------------------------------------
  const authPending = new Map();
  let nextAuthId = 1;

  win.__d2sAuthResolve = (id, payload) => {
    const key = String(id);
    const entry = authPending.get(key);
    if (!entry) return;
    authPending.delete(key);
    if (payload && typeof payload.code === "string") {
      entry.resolve({ code: payload.code });
    } else if (payload && typeof payload.error === "string") {
      entry.resolve({ error: payload.error });
    } else {
      entry.resolve({ error: "failed" });
    }
  };

  win.__d2sNativeSignIn = (request) => {
    if (!request || typeof request !== "object" || !host) {
      return Promise.resolve({ error: "failed" });
    }
    const id = `auth-${nextAuthId++}`;
    return new Promise((resolve) => {
      authPending.set(id, { resolve });
      try {
        host.postMessage(
          JSON.stringify({
            id,
            type: "auth:signIn",
            base: String(request.base || ""),
            provider: String(request.provider || ""),
            challenge: String(request.challenge || ""),
          }),
        );
      } catch {
        authPending.delete(id);
        resolve({ error: "failed" });
      }
    });
  };

  win.__d2sNativeSignInCancel = () => {
    if (authPending.size > 0) {
      const entries = Array.from(authPending.values());
      authPending.clear();
      for (const entry of entries) entry.resolve({ error: "cancelled" });
    }
    sendOneWay("auth:cancel");
  };

  // --- native background hooks ---------------------------------------------
  win.__d2sAndroid = {
    setRunActive(active) {
      const value = Boolean(active);
      if (value === runActive) return;
      runActive = value;
      sendOneWay("bg:setRunActive", { active: value });
    },
    setSyncActive(active) {
      const value = Boolean(active);
      if (value === syncActive) return;
      syncActive = value;
      sendOneWay("bg:setSyncActive", { active: value });
    },
  };

  // --- native /d2/* asset store bridge -------------------------------------
  const bytesToBase64 = (bytes) => {
    let binary = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  };

  const base64ToArrayBuffer = (encoded) => {
    const binary = atob(String(encoded || ""));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out.buffer;
  };

  const toUint8Array = (bytes) => {
    if (!bytes || typeof bytes !== "object") {
      throw new TypeError("bytes must be an ArrayBuffer or Uint8Array");
    }
    if (typeof bytes.byteLength !== "number") {
      throw new TypeError("bytes must be an ArrayBuffer or Uint8Array");
    }
    if (bytes.buffer && typeof bytes.byteOffset === "number" && typeof bytes.length === "number") {
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    return new Uint8Array(bytes);
  };

  const binaryPending = new Map();
  let nextBinaryId = 1;
  let binaryListenerAttached = false;

  const attachBinaryListener = () => {
    if (!binaryHost || binaryListenerAttached) return;
    binaryListenerAttached = true;
    const onBinaryMessage = (event) => {
      const data = event && typeof event === "object" && "data" in event ? event.data : event;
      if (typeof data !== "string") return;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (!msg || msg.id === undefined || msg.id === null) return;
      const key = String(msg.id);
      const entry = binaryPending.get(key);
      if (!entry) return;
      binaryPending.delete(key);
      if (msg.ok) {
        entry.resolve(msg.result === undefined ? null : msg.result);
      } else {
        entry.reject(makeError(msg.error || "binary write failed"));
      }
    };
    try {
      if (typeof binaryHost.addEventListener === "function") {
        binaryHost.addEventListener("message", onBinaryMessage);
      } else {
        binaryHost.onmessage = onBinaryMessage;
      }
    } catch {
      // Fall back to base64 host writes when the binary listener is unavailable.
    }
  };

  const sendBinaryWrite = (sessionId, meta, bytes) => {
    attachBinaryListener();
    const id = `bin-${nextBinaryId++}`;
    const encoder = new TextEncoder();
    const metaBytes = encoder.encode(JSON.stringify({ id, sessionId, ...meta }));
    const frame = new ArrayBuffer(4 + metaBytes.length + bytes.length);
    const view = new Uint8Array(frame);
    view[0] = (metaBytes.length >>> 24) & 0xff;
    view[1] = (metaBytes.length >>> 16) & 0xff;
    view[2] = (metaBytes.length >>> 8) & 0xff;
    view[3] = metaBytes.length & 0xff;
    view.set(metaBytes, 4);
    view.set(bytes, 4 + metaBytes.length);
    return new Promise((resolve, reject) => {
      binaryPending.set(id, { resolve, reject });
      try {
        binaryHost.postMessage(frame);
      } catch (error) {
        binaryPending.delete(id);
        reject(makeError(error && error.message ? error.message : "binary postMessage failed"));
      }
    });
  };

  let writeSequence = 0;
  let writeQueue = Promise.resolve();

  const writeSyncChunk = (sessionId, bytes) => {
    const sid = String(sessionId || "");
    if (!sid) return Promise.reject(new TypeError("writeSyncChunk: sessionId is required"));
    let copy;
    try {
      const view = toUint8Array(bytes);
      copy = new Uint8Array(view.length);
      copy.set(view);
    } catch (error) {
      return Promise.reject(error);
    }
    const sequence = ++writeSequence;
    const task = () => {
      if (!host) return Promise.reject(makeError("Android bridge unavailable"));
      if (binaryHost) {
        return sendBinaryWrite(sid, { sequence }, copy).then(() => undefined);
      }
      return rpc("assets:syncChunk", {
        sessionId: sid,
        data: bytesToBase64(copy),
      }).then(() => undefined);
    };
    // Serialize writes so native stores chunks in the order the caller sent them.
    const result = writeQueue.then(task, task);
    writeQueue = result.catch(() => {});
    return result;
  };

  win.__d2sAndroidAssets = {
    readActive() {
      return rpc("assets:readActive").then((result) => (result == null ? null : result));
    },
    importZip(onProgress) {
      return rpc("assets:importZip", {}, onProgress);
    },
    beginSync(meta) {
      return rpc("assets:syncBegin", {
        meta: meta && typeof meta === "object" ? meta : {},
      }).then((result) => {
        if (!result || typeof result.sessionId !== "string" || !result.sessionId) {
          throw makeError("assets:syncBegin returned no sessionId");
        }
        return { sessionId: result.sessionId };
      });
    },
    writeSyncChunk,
    finalizeSync(sessionId, onProgress) {
      return rpc("assets:syncFinalize", { sessionId: String(sessionId || "") }, onProgress);
    },
    cancelSync(sessionId) {
      return rpc("assets:syncCancel", { sessionId: String(sessionId || "") }).then(
        () => undefined,
      );
    },
    beginExport() {
      return rpc("assets:exportBegin").then((result) => {
        if (!result || typeof result.sessionId !== "string" || !result.sessionId) {
          throw makeError("assets:exportBegin returned no sessionId");
        }
        return result;
      });
    },
    readExportChunk(sessionId, offset, length) {
      return rpc("assets:exportReadChunk", {
        sessionId: String(sessionId || ""),
        offset: Number(offset),
        length: Number(length),
      }).then((result) => {
        if (typeof result !== "string") return new ArrayBuffer(0);
        return base64ToArrayBuffer(result);
      });
    },
    endExport(sessionId) {
      return rpc("assets:exportEnd", { sessionId: String(sessionId || "") }).then(
        () => undefined,
      );
    },
  };

  // --- shell update bridge -------------------------------------------------
  if (host) {
    let lastUpdateStatus = null;
    const updateListeners = new Set();
    win.__d2sShellUpdateStatus = (status) => {
      lastUpdateStatus = status;
      for (const fn of [...updateListeners]) {
        try {
          fn(status);
        } catch {
          // A broken listener must not stop the others.
        }
      }
    };
    win.__d2sShellUpdate = {
      check() {
        sendOneWay("update:check");
      },
      apply() {
        sendOneWay("update:apply");
      },
      onStatus(fn) {
        if (typeof fn !== "function") return () => {};
        updateListeners.add(fn);
        if (lastUpdateStatus) {
          try {
            fn(lastUpdateStatus);
          } catch {
            // Listener errors are isolated.
          }
        } else {
          sendOneWay("update:state");
        }
        return () => {
          updateListeners.delete(fn);
        };
      },
    };
  }
})();
