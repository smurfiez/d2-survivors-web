// Minimal stub for the stock bundle's import worker status check.
//
// The stock boot gate (saveTransfer_ra / fn46) creates a Worker at
// `../import/worker.js` with `new Worker(url)` (no {type:"module"}), so this
// must be a valid CLASSIC worker script: no top-level import/export. It answers
// `{type:"status"}` as ok and acknowledges every other message type
// (enable/clear/forget/extract/cancel) without doing any import/extraction work
// in the game page.

function handleImportWorkerMessage(raw) {
  try {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return { type: "error", message: "import-worker: invalid message" };
    }
    if (raw.type === "status") {
      return { type: "status", check: { state: "ok" } };
    }
    if (raw.type === "error") {
      return { type: "error", message: String(raw.message ?? "import-worker error") };
    }
    return { type: "ok" };
  } catch (err) {
    return { type: "error", message: String(err?.message ?? err) };
  }
}

if (typeof self !== "undefined" && self) {
  self.onmessage = function (event) {
    const data = event && typeof event === "object" && "data" in event ? event.data : event;
    if (typeof self.postMessage === "function") {
      self.postMessage(handleImportWorkerMessage(data));
    }
  };
}
