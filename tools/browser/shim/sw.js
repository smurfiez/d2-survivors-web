// Service worker: answers same-origin /d2/* requests from the active OPFS
// generation only. active.json -> d2/<gen>/<path>; no active pointer, no
// network pass-through: a miss is 404 (fail closed). Data JSONs are part of the
// generation and are served the same way as assets.
import {
  contentTypeFor,
  d2OpfsPath,
  genPath,
  readActive,
  readOpfsFile,
} from "/shim/opfs.js";

const notFound = () =>
  new Response("not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

async function handleD2Asset(pathname) {
  let rel;
  try {
    rel = d2OpfsPath(pathname);
  } catch {
    return notFound();
  }
  try {
    const root = await navigator.storage.getDirectory();
    const active = await readActive(root);
    if (!active) return notFound();
    const file = await readOpfsFile(root, `${genPath(active.gen)}/${rel}`);
    return new Response(file, {
      status: 200,
      headers: {
        "content-type": contentTypeFor(pathname),
        "content-length": String(file.size),
      },
    });
  } catch {
    return notFound();
  }
}

if (typeof self !== "undefined" && typeof self.addEventListener === "function") {
  self.addEventListener("install", () => {
    self.skipWaiting();
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
  });

  self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return;
    }
    if (url.origin !== self.location.origin) return;
    if (!url.pathname.startsWith("/d2/")) return;
    event.respondWith(handleD2Asset(url.pathname));
  });
}
