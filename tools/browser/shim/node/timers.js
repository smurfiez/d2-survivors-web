// `timers` shim: direct delegation to the browser globals.

export function setTimeout(fn, ms, ...args) {
  return globalThis.setTimeout(fn, ms, ...args);
}

export function clearTimeout(id) {
  return globalThis.clearTimeout(id);
}

export function setInterval(fn, ms, ...args) {
  return globalThis.setInterval(fn, ms, ...args);
}

export function clearInterval(id) {
  return globalThis.clearInterval(id);
}

export function setImmediate(fn, ...args) {
  return globalThis.setTimeout(fn, 0, ...args);
}

export function clearImmediate(id) {
  return globalThis.clearTimeout(id);
}

export function queueMicrotask(fn) {
  return globalThis.queueMicrotask(fn);
}

const timers = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, clearImmediate, queueMicrotask };
export default timers;
