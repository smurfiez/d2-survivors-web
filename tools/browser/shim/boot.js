// Boot wrapper for the web bundle. The served play/index.html sets
// window.__d2GameModule to the hashed game entry chunk before loading this.
//
// ?sync=<code> routes to the sync page before gating; otherwise the game only
// boots once the shim finds an active OPFS generation, else -> /setup.html.
import { initShim } from "/shim/index.js";

const sync = new URLSearchParams(location.search).get("sync");
if (sync !== null) {
  location.replace(`/shim/sync.html?sync=${encodeURIComponent(sync)}`);
} else {
  const ok = await initShim();
  if (!ok) location.replace("/setup.html");
  else import(window.__d2GameModule);
}
