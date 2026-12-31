// Worker-like shim for the Android shell: speaks the asset-pack.worker.js
// message protocol but streams imports and exports through the native
// __d2sAndroidAssets bridge (app-private filesDir/d2 storage) instead of OPFS.

const DEFAULT_CHUNK_SIZE = 256 * 1024;

function manifestHashOf(value) {
  const pick = (candidate) => {
    if (typeof candidate === "string" && candidate) return candidate;
    if (!candidate || typeof candidate !== "object") return "";
    for (const key of ["manifestHash", "hash", "manifestHashSha256"]) {
      if (typeof candidate[key] === "string" && candidate[key]) return candidate[key];
    }
    return "";
  };
  if (!value || typeof value !== "object") return pick(value);
  const direct = pick(value);
  if (direct) return direct;
  for (const child of [value.manifest, value.active, value.record, value.result]) {
    const found = pick(child);
    if (found) return found;
  }
  return "";
}

function toOwnedBuffer(data) {
  if (data === null || data === undefined) return null;
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return bytes.slice().buffer;
  }
  throw new TypeError("android-pack-worker: readExportChunk must return an ArrayBuffer or Uint8Array");
}

function importChunkData(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new TypeError("android-pack-worker: import-chunk data must be an ArrayBuffer or Uint8Array");
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && typeof error.message === "string") return error.message;
  return String(error ?? "android-pack-worker error");
}

export function createAndroidPackWorker(options = {}) {
  const chunkSize =
    Number.isFinite(Number(options.chunkSize)) && Number(options.chunkSize) > 0
      ? Math.floor(Number(options.chunkSize))
      : DEFAULT_CHUNK_SIZE;
  const listeners = new Map([
    ["message", new Set()],
    ["error", new Set()],
  ]);
  let onmessage = null;
  let onerror = null;
  let closed = false;
  let queue = Promise.resolve();
  let mode = "idle";
  let syncActive = false;
  let importSession = null;
  let importTotal = 0;
  let exportSession = null;
  let exportTotal = 0;
  let exportOffset = 0;

  function getAssets() {
    let assets = options.assets ?? null;
    if (!assets) {
      try {
        assets = globalThis.__d2sAndroidAssets ?? null;
      } catch {
        assets = null;
      }
    }
    if (!assets) throw new Error("android-pack-worker: __d2sAndroidAssets is unavailable");
    return assets;
  }

  function setSyncActive(active) {
    const next = Boolean(active);
    if (syncActive === next) return;
    syncActive = next;
    let android = options.android ?? null;
    if (!android) {
      try {
        android = globalThis.__d2sAndroid ?? null;
      } catch {
        android = null;
      }
    }
    try {
      const result = android?.setSyncActive?.(next);
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // Sync activity notifications are best-effort.
    }
  }

  function emit(data) {
    if (closed) return;
    const event = { data };
    if (typeof onmessage === "function") {
      try {
        onmessage(event);
      } catch {
        // Listener errors are isolated.
      }
    }
    for (const fn of [...(listeners.get("message") ?? [])]) {
      try {
        fn(event);
      } catch {
        // Listener errors are isolated.
      }
    }
  }

  function emitError(error) {
    emit({ type: "error", message: errorMessage(error) });
  }

  function enqueue(task) {
    queue = queue.then(task).catch((error) => {
      if (!closed) emitError(error);
    });
    return queue;
  }

  async function startImport(message) {
    if (closed) return;
    if (mode !== "idle") throw new Error(`android-pack-worker: busy (${mode})`);
    const assets = getAssets();
    const rawTotal = message.totalBytes ?? message.total;
    const total =
      typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal >= 0
        ? Math.floor(rawTotal)
        : 0;
    mode = "importing";
    importTotal = total;
    importSession = null;
    setSyncActive(true);
    try {
      const meta = {
        ...(message.meta && typeof message.meta === "object" ? message.meta : {}),
        totalBytes: total,
      };
      if (typeof message.name === "string" && !("name" in meta)) meta.name = message.name;
      const started = await assets.beginSync(meta);
      const sessionId =
        started?.sessionId ?? started?.session ?? (typeof started === "string" ? started : null);
      if (!sessionId) throw new Error("android-pack-worker: beginSync returned no sessionId");
      importSession = sessionId;
    } catch (error) {
      mode = "idle";
      importSession = null;
      importTotal = 0;
      setSyncActive(false);
      throw error;
    }
  }

  async function writeImportChunk(message) {
    if (mode !== "importing" || !importSession) {
      throw new Error("android-pack-worker: import-chunk before import-begin");
    }
    const assets = getAssets();
    await assets.writeSyncChunk(importSession, importChunkData(message.data));
  }

  async function finishImport() {
    if (mode !== "importing" || !importSession) {
      throw new Error("android-pack-worker: import-end before import-begin");
    }
    const assets = getAssets();
    const sessionId = importSession;
    const total = importTotal;
    const report = (progress) => {
      const rawBytes = Number(progress?.bytes ?? progress?.loaded ?? progress ?? 0);
      const rawTotal = Number(progress?.total ?? total);
      emit({
        type: "progress",
        bytes: Number.isFinite(rawBytes) && rawBytes > 0 ? rawBytes : 0,
        total: Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : Math.max(0, total),
      });
    };
    try {
      const active = await assets.finalizeSync(sessionId, report);
      const manifestHash = manifestHashOf(active);
      mode = "idle";
      importSession = null;
      importTotal = 0;
      setSyncActive(false);
      emit({ type: "pack-done", manifestHash });
    } catch (error) {
      mode = "idle";
      importSession = null;
      importTotal = 0;
      setSyncActive(false);
      throw error;
    }
  }

  async function cancelImport() {
    if (mode !== "importing" || !importSession) {
      throw new Error("android-pack-worker: no active import to cancel");
    }
    const assets = getAssets();
    const sessionId = importSession;
    mode = "idle";
    importSession = null;
    importTotal = 0;
    try {
      await assets.cancelSync(sessionId);
    } catch {
      // Cancellation still reports the abort even if native cleanup failed.
    }
    setSyncActive(false);
    const error = new Error("android-pack-worker: import cancelled");
    error.name = "AbortError";
    throw error;
  }

  async function finishExportSession(sessionId) {
    if (!sessionId || exportSession !== sessionId) return;
    exportSession = null;
    try {
      const assets = getAssets();
      await assets.endExport(sessionId);
    } catch {
      // Ending an export session is best-effort during teardown.
    }
  }

  async function startExport() {
    if (closed) return;
    if (mode !== "idle") throw new Error(`android-pack-worker: busy (${mode})`);
    const assets = getAssets();
    mode = "exporting";
    setSyncActive(true);
    let sessionId = null;
    try {
      const info = await assets.beginExport();
      sessionId = info?.sessionId ?? info?.session ?? (typeof info === "string" ? info : null);
      if (!sessionId) throw new Error("android-pack-worker: beginExport returned no sessionId");
      exportSession = sessionId;
      const rawTotal = Number(info?.totalBytes);
      exportTotal = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.floor(rawTotal) : 0;
      exportOffset = 0;
      const manifestHash = manifestHashOf(info?.manifest ?? info);
      while (!closed && exportOffset < exportTotal) {
        const want = Math.min(chunkSize, exportTotal - exportOffset);
        const chunk = await assets.readExportChunk(sessionId, exportOffset, want);
        if (closed) break;
        const buffer = toOwnedBuffer(chunk);
        if (!buffer || buffer.byteLength === 0) break;
        exportOffset += buffer.byteLength;
        emit({ type: "chunk", data: buffer });
      }
      await finishExportSession(sessionId);
      const totalBytes = exportTotal;
      mode = "idle";
      exportTotal = 0;
      exportOffset = 0;
      setSyncActive(false);
      if (!closed) emit({ type: "export-done", manifestHash, totalBytes });
    } catch (error) {
      await finishExportSession(sessionId);
      mode = "idle";
      exportTotal = 0;
      exportOffset = 0;
      setSyncActive(false);
      throw error;
    }
  }

  function postMessage(message) {
    if (closed) return;
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      enqueue(async () => {
        throw new TypeError("android-pack-worker: message must be an object");
      });
      return;
    }
    switch (message.type) {
      case "import-begin":
      case "import-start":
        enqueue(() => startImport(message));
        return;
      case "import-chunk":
        enqueue(() => writeImportChunk(message));
        return;
      case "import-end":
      case "import-finish":
        enqueue(() => finishImport());
        return;
      case "cancel":
        enqueue(() => cancelImport());
        return;
      case "export-start":
        enqueue(() => startExport());
        return;
      case "terminate":
        terminate();
        return;
      default:
        enqueue(async () => {
          throw new TypeError(`android-pack-worker: unknown message type ${JSON.stringify(message.type)}`);
        });
    }
  }

  function terminate() {
    if (closed) return;
    closed = true;
    const hadImport = mode === "importing" && Boolean(importSession);
    const hadExport = Boolean(exportSession);
    const importId = importSession;
    const exportId = exportSession;
    mode = "idle";
    importSession = null;
    exportSession = null;
    importTotal = 0;
    exportTotal = 0;
    exportOffset = 0;
    if (hadImport && importId) {
      try {
        const assets = getAssets();
        Promise.resolve(assets.cancelSync(importId)).catch(() => {});
      } catch {
        // Teardown is best-effort.
      }
    }
    if (hadExport && exportId) {
      try {
        const assets = getAssets();
        Promise.resolve(assets.endExport(exportId)).catch(() => {});
      } catch {
        // Teardown is best-effort.
      }
    }
    if (hadImport || hadExport) setSyncActive(false);
    listeners.get("message")?.clear();
    listeners.get("error")?.clear();
    onmessage = null;
    onerror = null;
  }

  return {
    addEventListener(type, fn) {
      if (typeof fn !== "function") return;
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    get onmessage() {
      return onmessage;
    },
    set onmessage(fn) {
      onmessage = typeof fn === "function" ? fn : null;
    },
    get onerror() {
      return onerror;
    },
    set onerror(fn) {
      onerror = typeof fn === "function" ? fn : null;
    },
    postMessage,
    terminate,
    get closed() {
      return closed;
    },
  };
}

export default createAndroidPackWorker;
