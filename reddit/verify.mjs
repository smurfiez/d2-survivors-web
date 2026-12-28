#!/usr/bin/env node
// Full read-back verification of the r/diablo2survivors refresh.
import { loadSession } from "./lib/session.mjs";
import { runVerifyAll } from "./apply.mjs";

try {
  const session = await loadSession();
  const ok = await runVerifyAll(session);
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
