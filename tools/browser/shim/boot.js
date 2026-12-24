// Boot wrapper for the web bundle. The served play/index.html sets
// window.__d2GameModule to the hashed game entry chunk before loading this.
//
// Later tasks add the gate (initShim() -> data source check) and the bridge
// shim here; for now it just imports the game entry.
const mod = globalThis.__d2GameModule;
if (mod) {
  await import(mod);
} else {
  console.error("boot.js: window.__d2GameModule is not set");
}
