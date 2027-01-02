// Boot wrapper for the web bundle. The served play/index.html sets
// window.__d2GameModule to the hashed game entry chunk before loading this.
//
// ?sync=<code> routes to the unified /setup Receive flow before gating;
// otherwise the game only boots once the shim finds an active OPFS
// generation, else -> /setup.
import { initShim } from "/shim/index.js?v=5";

const sync = new URLSearchParams(location.search).get("sync");
if (sync !== null) {
  const mode = new URLSearchParams(location.search).get("mode");
  const keepMode = mode === "send" || mode === "receive" ? `&mode=${mode}` : "";
  location.replace(`/setup?sync=${encodeURIComponent(sync)}${keepMode}`);
} else {
  const ok = await initShim();
  if (!ok) location.replace("/setup");
  else import(window.__d2GameModule);
}
