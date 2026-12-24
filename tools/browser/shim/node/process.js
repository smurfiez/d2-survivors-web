// Minimal `process` shim for the replay kit worker.

import { parentPort } from "./worker_threads.js";

const env = {};
const cwd = () => "/";
const listeners = new Map();

function on(event, fn) {
  const list = listeners.get(event) ?? [];
  list.push(fn);
  listeners.set(event, list);
}

function emit(event, ...args) {
  for (const fn of listeners.get(event) ?? []) fn(...args);
}

const proc = {
  env,
  argv: [],
  platform: "browser",
  version: "v0.0.0-browser",
  versions: {},
  browser: true,
  pid: 0,
  cwd,
  chdir() {},
  exit(code = 0) {
    emit("exit", code);
    if (typeof globalThis.close === "function") globalThis.close();
  },
  nextTick(fn, ...args) {
    queueMicrotask(() => fn(...args));
  },
  on,
  once(event, fn) {
    const wrap = (...a) => {
      listeners.set(event, (listeners.get(event) ?? []).filter((f) => f !== wrap));
      fn(...a);
    };
    on(event, wrap);
  },
  off(event, fn) {
    listeners.set(event, (listeners.get(event) ?? []).filter((f) => f !== fn));
  },
  emit,
  stdout: { write() {} },
  stderr: { write() {} },
  memoryUsage: () => ({ heapUsed: 0, rss: 0 }),
  cpuUsage: () => ({ user: 0, system: 0 }),
  hrtime: Object.assign(() => [0, 0], { bigint: () => 0n }),
  getBuiltinModule() {
    throw new Error("not available in the browser");
  },
  parentPort,
};

export { env, cwd };
export const { argv, platform, exit, nextTick, memoryUsage, cpuUsage } = proc;
export default proc;
