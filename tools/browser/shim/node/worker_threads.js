// `worker_threads` shim: parentPort over the worker's own message channel and
// a minimal Worker wrapper over a browser module Worker.

function scope() {
  return globalThis;
}

function makeParentPort() {
  const listeners = new Map();

  function add(event, fn, once) {
    const list = listeners.get(event) ?? [];
    list.push({ fn, once });
    listeners.set(event, list);
    if (event === "message" && listeners.get(event).length === 1) {
      scope().addEventListener?.("message", onMessage);
    }
  }

  function onMessage(e) {
    const list = listeners.get("message");
    if (!list) return;
    for (const item of [...list]) {
      if (item.once) remove("message", item.fn);
      item.fn(e);
    }
  }

  function remove(event, fn) {
    const list = listeners.get(event);
    if (!list) return;
    const next = list.filter((i) => i.fn !== fn);
    if (next.length) listeners.set(event, next);
    else {
      listeners.delete(event);
      if (event === "message") scope().removeEventListener?.("message", onMessage);
    }
  }

  return {
    on(event, fn) {
      add(event, fn, false);
      return this;
    },
    addListener(event, fn) {
      return this.on(event, fn);
    },
    once(event, fn) {
      add(event, fn, true);
      return this;
    },
    off(event, fn) {
      remove(event, fn);
      return this;
    },
    removeListener(event, fn) {
      return this.off(event, fn);
    },
    start() {},
    postMessage(message, transfer) {
      const post = scope().postMessage;
      if (typeof post !== "function") throw new Error("worker_threads shim: postMessage is not available");
      if (transfer) post.call(scope(), message, transfer);
      else post.call(scope(), message);
    },
    close() {},
  };
}

export const parentPort = makeParentPort();
export const isMainThread = typeof scope().document !== "undefined";

export class Worker {
  constructor(url, options = {}) {
    if (typeof globalThis.Worker !== "function") {
      throw new Error("worker_threads shim: Worker is not available");
    }
    this._worker = new globalThis.Worker(url, { type: options.type ?? "module" });
    this._listeners = new Map();
    this._worker.onmessage = (e) => this._emit("message", e.data);
    this._worker.onerror = (e) => this._emit("error", e);
  }

  _emit(event, data) {
    const list = this._listeners.get(event);
    if (!list) return;
    for (const fn of [...list]) fn(data);
  }

  on(event, fn) {
    const list = this._listeners.get(event) ?? [];
    list.push(fn);
    this._listeners.set(event, list);
    return this;
  }

  once(event, fn) {
    const wrap = (...args) => {
      this.off(event, fn);
      fn(...args);
    };
    return this.on(event, wrap);
  }

  off(event, fn) {
    const list = this._listeners.get(event);
    if (list) this._listeners.set(event, list.filter((i) => i !== fn));
    return this;
  }

  removeListener(event, fn) {
    return this.off(event, fn);
  }

  postMessage(message, transfer) {
    if (transfer) this._worker.postMessage(message, transfer);
    else this._worker.postMessage(message);
  }

  terminate() {
    this._worker.terminate();
    return Promise.resolve(0);
  }
}

const workerThreads = { parentPort, Worker, isMainThread };
export default workerThreads;
