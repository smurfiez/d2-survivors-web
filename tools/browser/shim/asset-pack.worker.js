// Asset-pack module worker.
//
// Protocol (fixed, see the browser-port plan / spec):
//   in:  { type: "export-start" }
//        { type: "import-begin", totalBytes }
//        { type: "import-chunk", data }   // ArrayBuffer, transferable
//        { type: "import-end" }
//   out: { type: "chunk", data }             // ArrayBuffer, transferable
//        { type: "export-done", manifestHash, totalBytes }
//        { type: "progress", bytes, total }
//        { type: "pack-done", manifestHash }
//        { type: "error", message }
//
// In the browser this file runs as a module Web Worker (served at
// /shim/asset-pack.worker.js). It resolves the OPFS root with
// `await navigator.storage.getDirectory()` and drives the codec in
// asset-pack.mjs:
//   export-start -> exportPack(root, onChunk) -> chunk* + export-done
//   import-begin/chunk*/import-end -> importPack(stream, root, onProgress)
//                                    -> progress* + pack-done
// Any failure emits a single `{ type: "error", message }` for the operation
// and leaves the previous active generation intact (importPack's job).
//
// Importing this file in Node only exposes the pure protocol helpers and the
// injectable `createPackWorker({ root | getRoot, post })` seam; the worker
// listener starts only when globalThis.postMessage and addEventListener exist.

import { exportPack, importPack } from "./asset-pack.mjs";

/** Format an unknown thrown value as an error message string. */
export function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function inboundChunkBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    if (
      data.buffer instanceof ArrayBuffer &&
      data.byteOffset === 0 &&
      data.byteLength === data.buffer.byteLength
    ) {
      return data.buffer;
    }
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return copy.buffer;
  }
  throw new TypeError("decodeMessage: import-chunk data must be an ArrayBuffer");
}

function outboundChunkBuffer(data) {
  // Always copy into an owning ArrayBuffer: the chunks handed to us by
  // exportPack can be subarrays backed by buffers exportPack still uses
  // (offset bookkeeping, central directory sizes), and transferring the
  // backing buffer would detach it mid-export.
  let out;
  if (data instanceof ArrayBuffer) {
    out = new Uint8Array(data.byteLength);
    out.set(new Uint8Array(data));
  } else if (ArrayBuffer.isView(data)) {
    out = new Uint8Array(data.byteLength);
    out.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  } else {
    throw new TypeError("encodeMessage: chunk data must be an ArrayBuffer or Uint8Array");
  }
  return out.buffer;
}

/**
 * Validate and normalize an inbound worker message (a structured-clone object
 * as delivered to a Web Worker). Throws on unknown or malformed shapes.
 * `import-chunk` data is normalized to an owning ArrayBuffer; views are
 * accepted as a convenience and copied to their exact byte range.
 */
export function decodeMessage(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new TypeError("decodeMessage: the message must be an object");
  }
  switch (raw.type) {
    case "export-start":
      return { type: "export-start" };
    case "import-begin": {
      const { totalBytes } = raw;
      if (typeof totalBytes !== "number" || !Number.isSafeInteger(totalBytes) || totalBytes < 0) {
        throw new TypeError(
          "decodeMessage: import-begin totalBytes must be a non-negative integer",
        );
      }
      return { type: "import-begin", totalBytes };
    }
    case "import-chunk":
      return { type: "import-chunk", data: inboundChunkBuffer(raw.data) };
    case "import-end":
      return { type: "import-end" };
    case "cancel":
      return { type: "cancel" };
    default:
      throw new TypeError(`decodeMessage: unknown message type ${JSON.stringify(raw.type)}`);
  }
}

/**
 * Validate an outbound worker message and return its normalized shape.
 * `chunk` data is copied into a fresh ArrayBuffer so the caller can transfer
 * it without detaching any buffer the codec still owns.
 */
export function encodeMessage(message) {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new TypeError("encodeMessage: the message must be an object");
  }
  switch (message.type) {
    case "chunk":
      return { type: "chunk", data: outboundChunkBuffer(message.data) };
    case "export-done": {
      const { manifestHash, totalBytes } = message;
      if (typeof manifestHash !== "string" || manifestHash.length === 0) {
        throw new TypeError("encodeMessage: export-done manifestHash must be a non-empty string");
      }
      if (typeof totalBytes !== "number" || !Number.isFinite(totalBytes) || totalBytes < 0) {
        throw new TypeError("encodeMessage: export-done totalBytes must be a non-negative number");
      }
      return { type: "export-done", manifestHash, totalBytes };
    }
    case "progress": {
      const { bytes, total } = message;
      if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
        throw new TypeError("encodeMessage: progress bytes must be a non-negative number");
      }
      if (typeof total !== "number" || !Number.isFinite(total) || total < 0) {
        throw new TypeError("encodeMessage: progress total must be a non-negative number");
      }
      return { type: "progress", bytes, total };
    }
    case "pack-done": {
      const { manifestHash } = message;
      if (typeof manifestHash !== "string" || manifestHash.length === 0) {
        throw new TypeError("encodeMessage: pack-done manifestHash must be a non-empty string");
      }
      return { type: "pack-done", manifestHash };
    }
    case "error": {
      if (typeof message.message !== "string") {
        throw new TypeError("encodeMessage: error message must be a string");
      }
      return { type: "error", message: message.message };
    }
    default:
      throw new TypeError(`encodeMessage: unknown message type ${JSON.stringify(message.type)}`);
  }
}

async function defaultGetRoot() {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.getDirectory !== "function") {
    throw new Error("asset-pack worker: navigator.storage.getDirectory is unavailable");
  }
  return await storage.getDirectory();
}

/**
 * Create a protocol handler bound to a root seam and a post sink.
 *
 * @param {object} [options]
 * @param {FileSystemDirectoryHandle | Promise<FileSystemDirectoryHandle>} [options.root]
 *   Injected OPFS root (tests / embedding).
 * @param {() => FileSystemDirectoryHandle | Promise<FileSystemDirectoryHandle>} [options.getRoot]
 *   Lazy root resolver; overrides `root`.
 * @param {(message: object, transfer: ArrayBuffer[]) => void} options.post
 *   Sink for outbound protocol messages; `chunk` messages include their
 *   transfer list containing `[message.data]`.
 * @returns {{ handleMessage: (raw: unknown) => void, whenIdle: () => Promise<void> }}
 */
export function createPackWorker({ root, getRoot, post } = {}) {
  if (typeof post !== "function") {
    throw new TypeError("createPackWorker: post must be a function");
  }
  if (getRoot !== undefined && typeof getRoot !== "function") {
    throw new TypeError("createPackWorker: getRoot must be a function");
  }
  const resolveRoot =
    typeof getRoot === "function"
      ? getRoot
      : root !== undefined
        ? async () => root
        : defaultGetRoot;

  let mode = "idle";
  let currentOp = null;
  let importController = null;
  let importInputClosed = false;

  function send(message) {
    const encoded = encodeMessage(message);
    const transfer = encoded.type === "chunk" ? [encoded.data] : [];
    try {
      post(encoded, transfer);
    } catch {
      // Worker channel closed by the manager; nothing left to notify.
    }
  }

  function sendError(error) {
    send({ type: "error", message: errorMessage(error) });
  }

  function startOp(kind, task) {
    mode = kind;
    const op = Promise.resolve()
      .then(task)
      .catch((error) => sendError(error))
      .finally(() => {
        if (mode === kind) mode = "idle";
        if (currentOp === op) currentOp = null;
      });
    currentOp = op;
    return op;
  }

  function startExport() {
    startOp("exporting", async () => {
      const rootDir = await resolveRoot();
      const result = await exportPack(rootDir, async (chunk) => {
        send({ type: "chunk", data: chunk });
      });
      send({
        type: "export-done",
        manifestHash: result.manifestHash,
        totalBytes: result.totalBytes,
      });
    });
  }

  function startImport() {
    let controller = null;
    const stream = new ReadableStream({
      start(c) {
        controller = c;
      },
      cancel() {
        importInputClosed = true;
      },
    });
    importInputClosed = false;
    importController = controller;
    startOp("importing", async () => {
      try {
        const rootDir = await resolveRoot();
        const result = await importPack(stream, rootDir, async ({ bytes, total }) => {
          send({ type: "progress", bytes, total });
        });
        send({ type: "pack-done", manifestHash: result.manifestHash });
      } finally {
        importController = null;
        importInputClosed = false;
      }
    });
  }

  function abortActiveImport(error) {
    if (mode !== "importing" || !importController || importInputClosed) {
      sendError(error);
      return;
    }
    try {
      importController.error(error);
    } catch {
      // Stream already errored/closed; the import task settles on its own.
    }
  }

  function handleMessage(raw) {
    let message;
    try {
      message = decodeMessage(raw);
    } catch (error) {
      if (mode === "importing" && !importInputClosed) abortActiveImport(error);
      else sendError(error);
      return;
    }

    switch (message.type) {
      case "export-start":
        if (mode !== "idle") {
          sendError(new Error(`asset-pack worker: busy (${mode})`));
          return;
        }
        startExport();
        return;
      case "import-begin":
        if (mode !== "idle") {
          sendError(new Error(`asset-pack worker: busy (${mode})`));
          return;
        }
        startImport();
        return;
      case "import-chunk": {
        if (mode !== "importing") {
          sendError(new Error("asset-pack worker: import-chunk before import-begin"));
          return;
        }
        if (importInputClosed || !importController) {
          sendError(new Error("asset-pack worker: import-chunk after import-end"));
          return;
        }
        try {
          const bytes = new Uint8Array(message.data);
          if (bytes.length > 0) importController.enqueue(bytes);
        } catch (error) {
          abortActiveImport(error);
        }
        return;
      }
      case "import-end":
        if (mode !== "importing") {
          sendError(new Error("asset-pack worker: import-end before import-begin"));
          return;
        }
        if (importInputClosed || !importController) {
          sendError(new Error("asset-pack worker: duplicate import-end"));
          return;
        }
        try {
          importController.close();
          importInputClosed = true;
        } catch (error) {
          abortActiveImport(error);
        }
        return;
      case "cancel": {
        if (mode !== "importing") {
          sendError(new Error("asset-pack worker: no active import to cancel"));
          return;
        }
        const cancelled = new Error("asset-pack worker: import cancelled");
        cancelled.name = "AbortError";
        // Error the stream so importPack rejects, removes its unactivated
        // generation in its catch/finally, then startOp emits the error.
        abortActiveImport(cancelled);
        return;
      }
    }
  }

  function whenIdle() {
    const op = currentOp;
    if (!op) return Promise.resolve();
    return op.then(
      () => undefined,
      () => undefined,
    );
  }

  return { handleMessage, whenIdle };
}

function startWorker() {
  const worker = createPackWorker({
    post(message, transfer) {
      if (transfer.length > 0) globalThis.postMessage(message, transfer);
      else globalThis.postMessage(message);
    },
  });
  globalThis.addEventListener("message", (event) => {
    worker.handleMessage(event.data);
  });
}

if (
  typeof globalThis.addEventListener === "function" &&
  typeof globalThis.postMessage === "function"
) {
  startWorker();
}
