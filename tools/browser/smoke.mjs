// Headless smoke runner for the browser port.
//
//   node tools/browser/smoke.mjs [--port 5391] [--wait 15000]
//     [--data <d2 data dir>] [--seed-zip <zip>]
//
// Spawns tools/browser/serve.mjs, seeds a minimal OPFS generation via
// /shim/seed.html (local D2 data JSONs + frontend/ui art, or --seed-zip),
// reloads http://127.0.0.1:<port>/play/ in a dedicated headless agent-browser
// session and asserts real boot success:
//   - location.pathname stays /play/ (not /play/setup.html)
//   - navigator.serviceWorker.controller exists and d2s:files === "own"
//   - a /d2/<file> fetch is answered by the service worker (200)
//   - the page is not the plain class-select fallback (#own-files-plain)
//   - no uncaught page errors or console errors
// Saves work/smoke.png and always tears down the browser session and server.
//
// Exits 0 only if all of the above pass. Prints one compact JSON summary.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "./shim/vendor/fflate.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const desiredPort = Number(arg("--port", process.env.SMOKE_PORT ?? 5391));
const waitMs = Number(arg("--wait", process.env.SMOKE_WAIT_MS ?? 15000));
const screenshotRel = "work/smoke.png";
const screenshotPath = path.join(repoRoot, screenshotRel);
const serverScript = path.join(repoRoot, "tools/browser/serve.mjs");
const session = `d2smoke-${process.pid}-${Date.now()}`;

function pickDataDir() {
  const explicit = arg("--data", process.env.D2_DATA_DIR ?? null);
  const candidates = [
    explicit,
    path.join(os.homedir(), "Library/Application Support/D2 Survivors/d2"),
    path.join(os.homedir(), "Library/Application Support/D2 Survivors CDP/d2"),
  ].filter(Boolean);
  for (const dir of candidates) {
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

function walkSeedFiles(rootDir, relDir, out) {
  const fullDir = path.join(rootDir, relDir);
  let entries;
  try {
    entries = fs.readdirSync(fullDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walkSeedFiles(rootDir, rel, out);
    else if (entry.isFile()) out.push(rel);
  }
}

function buildSeedZip() {
  const provided = arg("--seed-zip", process.env.SMOKE_SEED_ZIP ?? null);
  if (provided) {
    const resolved = path.resolve(provided);
    if (!fs.existsSync(resolved)) throw new Error(`smoke: --seed-zip not found: ${resolved}`);
    return { zipPath: resolved, cleanup: false, description: resolved };
  }
  const dataDir = pickDataDir();
  if (!dataDir) {
    throw new Error(
      "smoke: no D2 data dir found; pass --data <dir> or --seed-zip <zip> " +
        "(defaults: ~/Library/Application Support/D2 Survivors/d2)",
    );
  }
  const rels = [];
  for (const name of fs.readdirSync(dataDir)) {
    if (name.endsWith(".json")) {
      const full = path.join(dataDir, name);
      try {
        if (fs.statSync(full).isFile()) rels.push(name);
      } catch {
        // Ignore unreadable entries.
      }
    }
  }
  // Frontend/UI art + the small item/gear/hireling art sets cover the title/menu
  // boot path without the ~800 MB sprites tree.
  for (const dir of ["frontend", "ui", "items", "gear", "hirelings"]) {
    walkSeedFiles(dataDir, dir, rels);
  }
  if (rels.length === 0) throw new Error(`smoke: no seed files in ${dataDir}`);
  const entries = {};
  for (const rel of rels) {
    entries[rel] = [new Uint8Array(fs.readFileSync(path.join(dataDir, rel))), { level: 0 }];
  }
  const bytes = zipSync(entries);
  const zipPath = path.join(repoRoot, "work/smoke-seed.zip");
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  fs.writeFileSync(zipPath, bytes);
  return { zipPath, cleanup: true, description: `data:${dataDir} (${rels.length} files)` };
}

const canListen = (port) =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });

const pickPort = async () => {
  if (await canListen(desiredPort)) return desiredPort;
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server = null;
let serverLog = "";
let browserClosed = false;
let seedZip = null;

const ab = (args, { input, timeout = 30000 } = {}) => {
  const r = spawnSync("agent-browser", ["--session", session, ...args, "--json"], {
    encoding: "utf8",
    input,
    timeout,
    maxBuffer: 16 * 1024 * 1024,
  });
  let parsed = null;
  const raw = (r.stdout ?? "").trim();
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Leave parsed null; raw text is returned for diagnostics.
    }
  }
  return {
    status: r.status,
    error: r.error ? String(r.error.message ?? r.error) : null,
    stderr: (r.stderr ?? "").trim(),
    raw,
    json: parsed,
  };
};

const abData = (res) => (res.json && res.json.success !== false ? res.json.data ?? null : null);

const errorText = (res) =>
  res.json?.error ?? res.error ?? String(res.stderr || res.raw).slice(0, 500);

const evalInPage = (script, timeout = 20000) => {
  const res = ab(["eval", "--stdin"], { input: script, timeout });
  const data = abData(res);
  if (data && Object.prototype.hasOwnProperty.call(data, "result")) return data.result;
  throw new Error(`eval failed: ${errorText(res)}`);
};

const closeBrowser = () => {
  if (browserClosed) return;
  browserClosed = true;
  try {
    ab(["close"], { timeout: 10000 });
  } catch {
    // Best effort only.
  }
};

const killServer = () => {
  if (!server) return;
  const proc = server;
  server = null;
  try {
    proc.kill("SIGTERM");
  } catch {
    // Already gone.
  }
  setTimeout(() => {
    try {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
    } catch {
      // Already gone.
    }
  }, 1500).unref();
};

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    closeBrowser();
    killServer();
    process.exit(130);
  });
}

const waitForServer = async (url, proc, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`server exited early with code ${proc.exitCode}`);
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // Not listening yet.
    }
    await sleep(150);
  }
  throw new Error(`server did not listen within ${timeoutMs}ms`);
};

const summary = {
  ok: false,
  url: null,
  durationMs: 0,
  page: null,
  boot: null,
  uncaughtErrors: [],
  consoleErrors: [],
  consoleWarnings: [],
  screenshot: screenshotRel,
  server: null,
  agentBrowser: null,
};

const start = Date.now();
try {
  seedZip = buildSeedZip();
  const port = await pickPort();
  const pageUrl = `http://127.0.0.1:${port}/play/`;
  const seedUrl = `http://127.0.0.1:${port}/shim/seed.html`;
  summary.url = pageUrl;
  summary.seed = seedZip.description;

  server = spawn(process.execPath, [serverScript, "--port", String(port)], {
    cwd: repoRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const appendLog = (chunk) => {
    if (serverLog.length < 8000) serverLog += chunk.toString();
  };
  server.stdout.on("data", appendLog);
  server.stderr.on("data", appendLog);

  await waitForServer(seedUrl, server);

  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
  try {
    fs.rmSync(screenshotPath, { force: true });
  } catch {
    // Non-fatal.
  }

  // 1. Seed OPFS through the dev seed page (writes a new generation, activates last).
  const seedOpen = ab(["open", seedUrl], { timeout: 45000 });
  const seedOpenData = abData(seedOpen);
  if (!seedOpenData) throw new Error(`could not open seed page: ${errorText(seedOpen)}`);
  await sleep(300);
  const uploadRes = ab(["upload", "#zip", seedZip.zipPath], { timeout: 60000 });
  if (uploadRes.status !== 0) throw new Error(`seed upload failed: ${errorText(uploadRes)}`);
  let seedStatus = "";
  const seedDeadline = Date.now() + 90000;
  while (Date.now() < seedDeadline) {
    try {
      seedStatus = String(
        evalInPage('(() => document.getElementById("status")?.textContent || "")()') ?? "",
      );
    } catch {
      seedStatus = "";
    }
    if (/^Seeded /.test(seedStatus)) break;
    if (/^Seed failed:/.test(seedStatus)) throw new Error(seedStatus);
    await sleep(300);
  }
  if (!/^Seeded /.test(seedStatus)) throw new Error(`seed did not finish: ${seedStatus || "timeout"}`);
  summary.seedStatus = seedStatus;

  // 2. Reload /play/ and wait for the SW-controlled boot + game canvas.
  const openRes = ab(["open", pageUrl], { timeout: 45000 });
  const openData = abData(openRes);
  summary.agentBrowser = {
    openOk: Boolean(openData),
    openStatus: openRes.status,
    openError: openData ? null : errorText(openRes),
  };

  if (openData) {
    const bootDeadline = Date.now() + Math.max(waitMs, 15000);
    let bootState = null;
    while (Date.now() < bootDeadline) {
      try {
        bootState = evalInPage(`(() => {
          return {
            pathname: location.pathname,
            readyState: document.readyState,
            controller: Boolean(navigator.serviceWorker?.controller),
            hasCanvas: Boolean(document.querySelector("canvas")),
            plainFallback: Boolean(document.getElementById("own-files-plain")),
          };
        })()`);
      } catch {
        bootState = null;
      }
      if (bootState?.pathname?.endsWith("/setup.html")) break;
      if (
        bootState &&
        bootState.pathname === "/play/" &&
        bootState.controller &&
        bootState.hasCanvas &&
        bootState.readyState === "complete"
      ) {
        break;
      }
      await sleep(400);
    }
    // Let the frontend/title finish its first frame.
    await sleep(800);

    const evalScript = `(async () => {
      const text = (document.body && document.body.innerText ? document.body.innerText : "").slice(0, 300);
      let localStorageKeys = [];
      let d2sFiles = null;
      try {
        localStorageKeys = Object.keys(localStorage);
        d2sFiles = localStorage.getItem("d2s:files");
      } catch (e) {}
      let d2Fetch = null;
      try {
        const res = await fetch("/d2/items.json", { cache: "no-store" });
        const contentType = res.headers.get("content-type") || "";
        let parsed = null;
        if (res.ok) {
          try { parsed = await res.json(); } catch (e) { parsed = null; }
        }
        d2Fetch = {
          ok: res.ok,
          status: res.status,
          contentType,
          jsonOk: parsed !== null && typeof parsed === "object",
        };
      } catch (e) {
        d2Fetch = { ok: false, status: 0, error: String(e) };
      }
      return {
        title: document.title,
        url: location.href,
        pathname: location.pathname,
        readyState: document.readyState,
        hasCanvas: Boolean(document.querySelector("canvas")),
        canvasCount: document.querySelectorAll("canvas").length,
        plainFallback: Boolean(document.getElementById("own-files-plain")),
        controller: Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
        d2sFiles,
        d2Fetch,
        bodyText: text,
        localStorageKeys,
      };
    })()`;
    const evalRes = ab(["eval", "--stdin"], { input: evalScript, timeout: 20000 });
    const evalData = abData(evalRes);
    if (evalData && "result" in evalData) {
      summary.page = evalData.result;
    } else {
      summary.page = { error: errorText(evalRes) };
    }

    const errRes = ab(["errors"], { timeout: 15000 });
    const errData = abData(errRes);
    if (errData?.errors) {
      summary.uncaughtErrors = errData.errors.map((e) => ({
        text: String(e.text ?? "").split("\n").slice(0, 6).join("\n"),
        url: e.url ?? null,
        line: e.line ?? null,
        column: e.column ?? null,
      }));
    } else if (!errData) {
      summary.agentBrowser.errorsReadError = (errRes.stderr || errRes.raw).slice(0, 500);
    }

    const conRes = ab(["console"], { timeout: 15000 });
    const conData = abData(conRes);
    if (conData?.messages) {
      const fmt = (m) => ({
        type: m.type ?? null,
        text: String(m.text ?? "").split("\n").slice(0, 4).join("\n").slice(0, 600),
      });
      summary.consoleErrors = conData.messages.filter((m) => m.type === "error").map(fmt);
      summary.consoleWarnings = conData.messages
        .filter((m) => m.type === "warning" || m.type === "warn")
        .slice(0, 10)
        .map(fmt);
    } else if (!conData) {
      summary.agentBrowser.consoleReadError = (conRes.stderr || conRes.raw).slice(0, 500);
    }

    const shotRes = ab(["screenshot", screenshotPath], { timeout: 30000 });
    summary.agentBrowser.screenshotOk = Boolean(abData(shotRes));
    if (!summary.agentBrowser.screenshotOk) {
      summary.agentBrowser.screenshotError = errorText(shotRes);
    }

    const page = summary.page;
    const boot = {
      stayedOnPlay:
        Boolean(page) &&
        !page.error &&
        page.pathname === "/play/" &&
        typeof page.url === "string" &&
        page.url.startsWith(pageUrl),
      serviceWorkerController: page?.controller === true,
      ownFiles: page?.d2sFiles === "own",
      d2FetchServed:
        page?.d2Fetch?.ok === true &&
        page?.d2Fetch?.status === 200 &&
        typeof page?.d2Fetch?.contentType === "string" &&
        page.d2Fetch.contentType.includes("application/json"),
      gameRendered:
        Boolean(page) &&
        page.hasCanvas === true &&
        page.plainFallback !== true &&
        typeof page.bodyText === "string" &&
        !/404|not found/i.test(page.title ?? ""),
    };
    summary.boot = boot;
    const bootOk =
      boot.stayedOnPlay &&
      boot.serviceWorkerController &&
      boot.ownFiles &&
      boot.d2FetchServed &&
      boot.gameRendered;
    const pageLoaded =
      Boolean(summary.page) &&
      !summary.page.error &&
      typeof summary.page.url === "string" &&
      summary.page.url.startsWith(pageUrl) &&
      (summary.page.hasCanvas || summary.page.readyState === "complete");
    summary.pageLoaded = pageLoaded;
    summary.ok =
      bootOk &&
      pageLoaded &&
      summary.uncaughtErrors.length === 0 &&
      summary.consoleErrors.length === 0;
  }
} catch (err) {
  summary.error = String(err?.message ?? err);
} finally {
  closeBrowser();
  killServer();
  if (seedZip?.cleanup) {
    try {
      fs.rmSync(seedZip.zipPath, { force: true });
    } catch {
      // Best effort.
    }
  }
  summary.durationMs = Date.now() - start;
  summary.server = {
    log: serverLog.split("\n").slice(0, 6).join("\n").slice(0, 1200),
  };
}

console.log(JSON.stringify(summary, null, 2));
process.exit(summary.ok ? 0 : 1);
