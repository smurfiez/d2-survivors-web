// Minimal stub for the stock bundle's import worker status check.
//
// The stock boot gate (saveTransfer_ra / fn46) creates a Worker at
// `../import/worker.js` and asks `{type:"status"}`; a missing worker adds a
// 5 s timeout/404 before boot continues. This shim answers status as ok and
// acknowledges every other message type (enable/clear/forget/extract/cancel)
// without doing any import/extraction work in the game page.

/** Pure protocol handler, exported for Node tests. */
export function handleImportWorkerMessage(raw) {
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

if (
  typeof self !== "undefined" &&
  typeof self.addEventListener === "function" &&
  typeof self.postMessage === "function"
) {
  self.addEventListener("message", (event) => {
    const data = event && typeof event === "object" && "data" in event ? event.data : event;
    self.postMessage(handleImportWorkerMessage(data));
  });
}
