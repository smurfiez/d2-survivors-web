// Headless smoke runner for the browser port.
//
//   node tools/browser/smoke.mjs [--port 5391] [--wait 15000]
//
// Spawns tools/browser/serve.mjs, opens http://127.0.0.1:<port>/play/ in a
// dedicated headless agent-browser session, waits for the game to boot,
// collects page errors / console errors / page state, saves work/smoke.png,
// and always tears down the browser session and server.
//
// Exits 0 only if the page loaded and reported no uncaught page errors or
// console errors. Prints one compact JSON summary to stdout.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
  uncaughtErrors: [],
  consoleErrors: [],
  consoleWarnings: [],
  screenshot: screenshotRel,
  server: null,
  agentBrowser: null,
};

const start = Date.now();
try {
  const port = await pickPort();
  const pageUrl = `http://127.0.0.1:${port}/play/`;
  summary.url = pageUrl;

  server = spawn(process.execPath, [serverScript, "--port", String(port)], {
    cwd: repoRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const appendLog = (chunk) => {
    if (serverLog.length < 8000) serverLog += chunk.toString();
  };
  server.stdout.on("data", appendLog);
  server.stderr.on("data", appendLog);

  await waitForServer(pageUrl, server);

  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
  try {
    fs.rmSync(screenshotPath, { force: true });
  } catch {
    // Non-fatal.
  }

  const openRes = ab(["open", pageUrl], { timeout: 45000 });
  const openData = abData(openRes);
  summary.agentBrowser = {
    openOk: Boolean(openData),
    openStatus: openRes.status,
    openError: openData
      ? null
      : openRes.json?.error ?? openRes.error ?? String(openRes.stderr || openRes.raw).slice(0, 500),
  };

  if (openData) {
    await sleep(waitMs);

    const evalScript = `(() => {
      const text = (document.body && document.body.innerText ? document.body.innerText : "").slice(0, 200);
      let localStorageKeys = [];
      try { localStorageKeys = Object.keys(localStorage); } catch (e) {}
      return {
        title: document.title,
        url: location.href,
        readyState: document.readyState,
        hasCanvas: Boolean(document.querySelector("canvas")),
        canvasCount: document.querySelectorAll("canvas").length,
        bodyText: text,
        localStorageKeys,
      };
    })()`;
    const evalRes = ab(["eval", "--stdin"], { input: evalScript, timeout: 20000 });
    const evalData = abData(evalRes);
    if (evalData && "result" in evalData) {
      summary.page = evalData.result;
    } else {
      summary.page = { error: evalRes.json?.error ?? evalRes.error ?? (evalRes.stderr || evalRes.raw).slice(0, 500) };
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
      summary.agentBrowser.screenshotError =
        shotRes.json?.error ?? shotRes.error ?? (shotRes.stderr || shotRes.raw).slice(0, 500);
    }

    const pageLoaded =
      Boolean(summary.page) &&
      !summary.page.error &&
      typeof summary.page.url === "string" &&
      summary.page.url.startsWith(pageUrl) &&
      (summary.page.hasCanvas || summary.page.readyState === "complete" || summary.page.readyState === "interactive");
    summary.pageLoaded = pageLoaded;
    summary.ok = pageLoaded && summary.uncaughtErrors.length === 0 && summary.consoleErrors.length === 0;
  }
} catch (err) {
  summary.error = String(err?.message ?? err);
} finally {
  closeBrowser();
  killServer();
  summary.durationMs = Date.now() - start;
  summary.server = {
    log: serverLog.split("\n").slice(0, 6).join("\n").slice(0, 1200),
  };
}

console.log(JSON.stringify(summary, null, 2));
process.exit(summary.ok ? 0 : 1);
