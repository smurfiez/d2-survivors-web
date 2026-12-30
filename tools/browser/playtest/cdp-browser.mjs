// Playtest Chrome launcher and native CDP input helpers.
//
// Launch is deliberately free of background-suppression flags
// (--disable-renderer-backgrounding, --disable-background-timer-throttling,
// --disable-backgrounding-occluded-windows) so switching tabs fires real
// visibilitychange / hidden events.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { findChrome, platformFlags, Cdp, sleep } from '../../video/browser.ts';

const KEY_TABLE = {
  Enter: { key: 'Enter', vk: 13 },
  Escape: { key: 'Escape', vk: 27 },
  ArrowUp: { key: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', vk: 39 },
  Digit1: { key: '1', vk: 49 },
  Digit2: { key: '2', vk: 50 },
  Digit3: { key: '3', vk: 51 },
  KeyC: { key: 'c', vk: 67 },
  KeyO: { key: 'o', vk: 79 },
  KeyI: { key: 'i', vk: 73 },
  KeyW: { key: 'w', vk: 87 },
  Space: { key: ' ', vk: 32 },
};

function keyInfo(code) {
  const entry = KEY_TABLE[code];
  if (!entry) throw new Error(`pressKey: unsupported key code ${JSON.stringify(code)}`);
  return entry;
}

function formatException(params) {
  const d = params?.exceptionDetails ?? {};
  const description = d.exception?.description ?? d.text ?? 'Uncaught exception';
  const where = d.url
    ? ` (${d.url}:${Number(d.lineNumber ?? 0) + 1}:${Number(d.columnNumber ?? 0) + 1})`
    : '';
  return `${String(description)}${where}`;
}

function formatConsoleArg(arg) {
  if (!arg || typeof arg !== 'object') return String(arg);
  if (Object.prototype.hasOwnProperty.call(arg, 'value')) {
    if (typeof arg.value === 'string') return arg.value;
    try {
      return JSON.stringify(arg.value);
    } catch {
      return String(arg.value);
    }
  }
  if (arg.unserializableValue !== undefined) return String(arg.unserializableValue);
  if (arg.description !== undefined) return String(arg.description);
  return String(arg.type ?? 'error');
}

/**
 * Launch Chrome on `port` with a persistent `profileDir` and connect both page
 * and browser CDP sockets. No background-throttling suppression flags: tab
 * switches must produce real visibilitychange events.
 */
export async function launchPlaytestBrowser({
  port,
  profileDir,
  width = 1280,
  height = 720,
  scale = 1,
  gpu = process.platform === 'darwin',
  headed = false,
}) {
  if (!port) throw new Error('launchPlaytestBrowser: port is required');
  if (!profileDir) throw new Error('launchPlaytestBrowser: profileDir is required');
  mkdirSync(profileDir, { recursive: true });

  const chrome = findChrome();
  const args = [
    ...(headed ? [] : ['--headless=new']),
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${port}`,
    `--window-size=${width},${height}`,
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
    ...(gpu
      ? [
          ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
          '--enable-gpu',
          '--ignore-gpu-blocklist',
        ]
      : ['--enable-unsafe-swiftshader']),
    ...platformFlags(),
    'about:blank',
  ];

  const proc = spawn(chrome, args, { stdio: 'ignore' });
  let spawnError = null;
  proc.once('error', (err) => {
    spawnError = err;
  });

  let target = null;
  for (let i = 0; i < 150 && !target; i++) {
    if (spawnError || proc.exitCode !== null) break;
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t?.type === 'page' && t.webSocketDebuggerUrl) ?? null;
    } catch {
      // Not up yet.
    }
    if (!target) await sleep(100);
  }
  if (!target) {
    try {
      proc.kill('SIGKILL');
    } catch {
      // Already gone.
    }
    const detail = spawnError ? `: ${spawnError.message}` : '';
    throw new Error(
      `Chrome did not come up (${chrome})${detail}: set CHROME_PATH, or run npx playwright install chromium`,
    );
  }

  let version = null;
  for (let i = 0; i < 50 && !version; i++) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch {
      version = null;
    }
    if (!version) await sleep(100);
  }
  if (!version?.webSocketDebuggerUrl) {
    try {
      proc.kill('SIGKILL');
    } catch {
      // Already gone.
    }
    throw new Error(`Chrome browser endpoint did not answer (${chrome})`);
  }

  const pageTargetId = target.id;
  const pageCdp = await Cdp.connect(target.webSocketDebuggerUrl);
  const browserCdp = await Cdp.connect(version.webSocketDebuggerUrl);

  const uncaughtErrors = [];
  const consoleErrors = [];
  pageCdp.on('Runtime.exceptionThrown', (params) => {
    uncaughtErrors.push(formatException(params));
  });
  pageCdp.on('Runtime.consoleAPICalled', (params) => {
    if (params?.type !== 'error') return;
    const text = (params.args ?? []).map(formatConsoleArg).join(' ');
    consoleErrors.push(text);
  });

  await pageCdp.send('Runtime.enable');
  await pageCdp.send('Page.enable');
  if (!headed) {
    await pageCdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false,
    });
  }

  let closed = false;
  async function close({ deleteProfile = false } = {}) {
    if (closed) return;
    closed = true;
    try {
      pageCdp.close();
    } catch {
      // Already closed.
    }
    try {
      browserCdp.close();
    } catch {
      // Already closed.
    }
    try {
      proc.kill('SIGTERM');
    } catch {
      // Already gone.
    }
    for (let i = 0; i < 20 && proc.exitCode === null && proc.signalCode === null; i++) {
      await sleep(100);
    }
    if (proc.exitCode === null && proc.signalCode === null) {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Already gone.
      }
    }
    if (deleteProfile) {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  return {
    proc,
    pageCdp,
    browserCdp,
    pageTargetId,
    getErrors: () => ({
      uncaughtErrors: [...uncaughtErrors],
      consoleErrors: [...consoleErrors],
    }),
    clearErrors: () => {
      uncaughtErrors.length = 0;
      consoleErrors.length = 0;
    },
    close,
  };
}

/**
 * Press a key natively (rawKeyDown -> hold -> keyUp). `code` is a physical
 * KeyboardEvent.code from the built-in key table.
 */
export async function pressKey(cdp, code, { key, holdMs = 80 } = {}) {
  const info = keyInfo(code);
  const keyName = key ?? info.key;
  const base = {
    code,
    key: keyName,
    windowsVirtualKeyCode: info.vk,
  };
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  try {
    await sleep(holdMs);
  } finally {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }
}

/** Hold one or more keys for `durationMs`, releasing all of them in finally. */
export async function holdKeys(cdp, codes, durationMs) {
  const list = Array.isArray(codes) ? codes : [codes];
  if (list.length === 0) throw new Error('holdKeys: at least one key code is required');
  const held = list.map((code) => {
    const info = keyInfo(code);
    return {
      code,
      key: info.key,
      windowsVirtualKeyCode: info.vk,
    };
  });
  const pressed = [];
  try {
    for (const base of held) {
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      pressed.push(base);
    }
    await sleep(durationMs);
  } finally {
    for (const base of pressed.reverse()) {
      try {
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      } catch {
        // Socket may already be gone during teardown; keep releasing the rest.
      }
    }
  }
}

/**
 * Click at 800x600 D2 logical coordinates mapped through the live canvas
 * bounding rect. Uses native mouse events only.
 */
export async function clickCanvasD2(cdp, d2X, d2Y) {
  const rect = await cdp.evaluate(`(() => {
    const el = document.querySelector('#frontend canvas') || document.querySelector('canvas');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) {
    throw new Error('clickCanvasD2: no canvas with a non-zero bounding rect');
  }
  const x = rect.left + (d2X / 800) * rect.width;
  const y = rect.top + (d2Y / 600) * rect.height;
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x,
    y,
    button: 'left',
    buttons: 0,
    clickCount: 0,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  return { x, y };
}

/**
 * Open a blank tab, activate it so the game tab really becomes hidden for
 * `awayMs`, then activate the game tab again and close the blank tab.
 */
export async function switchToBlankTabAndBack(browserCdp, pageTargetId, awayMs) {
  const created = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
  const blankTargetId = created.targetId;
  try {
    await browserCdp.send('Target.activateTarget', { targetId: blankTargetId });
    await sleep(awayMs);
    await browserCdp.send('Target.activateTarget', { targetId: pageTargetId });
    await sleep(150);
  } finally {
    try {
      await browserCdp.send('Target.closeTarget', { targetId: blankTargetId });
    } catch {
      // Blank tab may already be gone.
    }
  }
  return { blankTargetId };
}

/** Capture a PNG screenshot of the page and write it to `outPath`. */
export async function screenshot(cdp, outPath) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(data, 'base64'));
  return outPath;
}

/**
 * Seed the online session token on /shim/seed.html (same origin as /play/),
 * before navigating to the game. Writes `session` into IndexedDB `d2s-web` /
 * object store `kv` (matching shim/idb.js) and clears stale session-related
 * localStorage keys while preserving `d2s:files` and any OPFS keys.
 */
export async function setIndexedDbSession(cdp, token) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new TypeError('setIndexedDbSession: token must be a non-empty string');
  }
  return await cdp.evaluate(`(async () => {
    const token = ${JSON.stringify(token)};
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('d2s-web', 1);
      req.onupgradeneeded = () => {
        const handle = req.result;
        if (!handle.objectStoreNames.contains('kv')) handle.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
      req.onblocked = () => reject(new Error('indexedDB open blocked: d2s-web'));
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(token, 'session');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('indexedDB put failed'));
        tx.onabort = () => reject(tx.error || new Error('indexedDB transaction aborted'));
      });
    } finally {
      db.close();
    }
    const removedLocalStorageKeys = [];
    try {
      for (const key of Object.keys(localStorage)) {
        if (key === 'd2s:files' || /opfs/i.test(key)) continue;
        if (/session|token|online/i.test(key)) {
          localStorage.removeItem(key);
          removedLocalStorageKeys.push(key);
        }
      }
    } catch {
      // localStorage may be unavailable; IDB session write already succeeded.
    }
    return {
      ok: true,
      db: 'd2s-web',
      store: 'kv',
      key: 'session',
      tokenLength: token.length,
      removedLocalStorageKeys,
    };
  })()`);
}
