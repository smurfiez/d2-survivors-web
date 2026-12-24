// Browser bridge for Node worker_threads used by the shipped extractor's lane
// scheduler. On the host worker, Worker spawns nested module Web Workers
// (the same extractor.worker.js) and opens a broker SAB for each child; in a
// nested lane worker, Worker throws and MessageChannel is a clone-safe stub.

function createEmitter() {
  const listeners = new Map();
  const api = {
    on(event, fn) {
      const list = listeners.get(event);
      if (list) list.push(fn);
      else listeners.set(event, [fn]);
      return api;
    },
    addListener(event, fn) {
      return api.on(event, fn);
    },
    once(event, fn) {
      const wrap = (...args) => {
        api.off(event, wrap);
        fn(...args);
      };
      return api.on(event, wrap);
    },
    off(event, fn) {
      const list = listeners.get(event);
      if (!list) return api;
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
      return api;
    },
    removeListener(event, fn) {
      return api.off(event, fn);
    },
    emit(event, ...args) {
      const list = listeners.get(event);
      if (!list || list.length === 0) return false;
      for (const fn of [...list]) fn(...args);
      return true;
    },
  };
  return api;
}

function createNoopPort() {
  const port = {
    on() {
      return port;
    },
    addListener() {
      return port;
    },
    once() {
      return port;
    },
    off() {
      return port;
    },
    removeListener() {
      return port;
    },
    start() {
      return port;
    },
    close() {
      return port;
    },
    postMessage() {},
  };
  return port;
}

class StubMessageChannel {
  constructor() {
    this.port1 = createNoopPort();
    this.port2 = null;
  }
}

function defaultCreateWorker(url, options) {
  const WorkerCtor = globalThis.Worker;
  if (typeof WorkerCtor !== "function") {
    throw new Error("worker_threads shim: Worker is not available");
  }
  return new WorkerCtor(url, options);
}

export function createWorkerThreadsShim(options = {}) {
  const {
    parentPort,
    isMainThread = true,
    workerData,
    postHost = null,
    workerUrl = null,
    sabSize = 0,
    init = {},
    createWorker = null,
    makeSab = null,
  } = options ?? {};

  if (isMainThread === false) {
    class LaneWorker {
      constructor() {
        throw new Error("extractor lane thread cannot spawn workers");
      }
    }
    return {
      isMainThread: false,
      workerData,
      parentPort,
      Worker: LaneWorker,
      MessageChannel: StubMessageChannel,
      receiveMessageOnPort: () => undefined,
    };
  }

  const allocateSab =
    typeof makeSab === "function" ? makeSab : (size) => new SharedArrayBuffer(size);
  const spawnChild = typeof createWorker === "function" ? createWorker : defaultCreateWorker;
  const postToHost = typeof postHost === "function" ? postHost : () => {};
  let nextBrokerId = 1;

  class HostWorker {
    constructor(_file, workerOptions = {}) {
      const emitter = createEmitter();
      this._emitter = emitter;
      const id = nextBrokerId++;
      const sab = allocateSab(sabSize);
      postToHost({ type: "broker-open", id, sab });
      const child = spawnChild(workerUrl, { type: "module" });
      this._child = child;
      const initMessage = {
        type: "thread-init",
        workerData: workerOptions?.workerData,
        sab,
        ...init,
      };
      try {
        child.postMessage(initMessage);
      } catch (err) {
        if (init && init.rootHandle !== undefined && init.rootHandle !== null) {
          child.postMessage({ ...initMessage, rootHandle: null });
        } else {
          throw err;
        }
      }
      if (child && typeof child === "object") {
        child.onmessage = (event) => {
          const data = event && typeof event === "object" && "data" in event ? event.data : event;
          emitter.emit("message", data);
        };
        child.onerror = (event) => {
          emitter.emit("error", new Error(event?.message || "extractor thread failed"));
        };
      }
    }
    on(event, fn) {
      this._emitter.on(event, fn);
      return this;
    }
    addListener(event, fn) {
      return this.on(event, fn);
    }
    once(event, fn) {
      this._emitter.once(event, fn);
      return this;
    }
    off(event, fn) {
      this._emitter.off(event, fn);
      return this;
    }
    removeListener(event, fn) {
      return this.off(event, fn);
    }
    postMessage(message) {
      this._child.postMessage(message);
    }
    unref() {
      return this;
    }
    terminate() {
      const child = this._child;
      if (child && typeof child.terminate === "function") child.terminate();
      return Promise.resolve(0);
    }
  }

  return {
    isMainThread: true,
    workerData,
    parentPort,
    Worker: HostWorker,
    MessageChannel: StubMessageChannel,
    receiveMessageOnPort: () => undefined,
  };
}

export function createLaneParentPort({ post, flushWrites = null } = {}) {
  if (typeof post !== "function") {
    throw new TypeError("createLaneParentPort: post is required");
  }
  const emitter = createEmitter();
  const port = {
    on(event, fn) {
      emitter.on(event, fn);
      return port;
    },
    addListener(event, fn) {
      return port.on(event, fn);
    },
    once(event, fn) {
      emitter.once(event, fn);
      return port;
    },
    off(event, fn) {
      emitter.off(event, fn);
      return port;
    },
    removeListener(event, fn) {
      return port.off(event, fn);
    },
    start() {
      return port;
    },
    close() {
      return port;
    },
    postMessage(message) {
      if (message && typeof message === "object" && message.type === "done") {
        const flush = typeof flushWrites === "function" ? flushWrites : () => undefined;
        let pending;
        try {
          pending = flush();
        } catch (err) {
          post({ type: "error", error: { message: String(err?.message ?? err) } });
          return;
        }
        Promise.resolve(pending).then(
          () => {
            post(message);
          },
          (err) => {
            post({ type: "error", error: { message: String(err?.message ?? err) } });
          },
        );
        return;
      }
      post(message);
    },
    _dispatch(data) {
      emitter.emit("message", data);
    },
  };
  return port;
}
