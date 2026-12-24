// Service worker: answers same-origin /d2/* asset requests from OPFS.
// Data JSONs (.json) are never served from or stored in local storage - they
// always go to the network. Assets are local-first; a miss falls back to the
// configured account file archive, else 404 (fail closed).
import {
  ACCOUNT_CONFIG_PATH,
  contentTypeFor,
  d2OpfsPath,
  isDataJson,
  readManifest,
  readOpfsFile,
} from "/shim/opfs.js";

const notFound = () => new Response("not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

async function readAccountConfig(root) {
  try {
    const file = await readOpfsFile(root, ACCOUNT_CONFIG_PATH);
    const config = JSON.parse(await file.text());
    return config && typeof config.api === "string" && typeof config.manifestHash === "string" ? config : null;
  } catch {
    return null;
  }
}

async function fetchFromAccount(root, pathname) {
  const config = await readAccountConfig(root);
  if (!config) return null;
  const rel = d2OpfsPath(pathname).slice("d2/".length);
  const encoded = rel.split("/").map(encodeURIComponent).join("/");
  const api = config.api.replace(/\/+$/, "");
  const headers = {};
  if (config.token) headers.authorization = `Bearer ${config.token}`;
  try {
    const upstream = await fetch(`${api}/v1/files/${encodeURIComponent(config.manifestHash)}/${encoded}`, { headers });
    return upstream.ok ? upstream : null;
  } catch {
    return null;
  }
}

async function handleD2Asset(pathname) {
  const root = await navigator.storage.getDirectory();
  const manifest = await readManifest(root);
  if (!manifest) return notFound();
  try {
    const file = await readOpfsFile(root, d2OpfsPath(pathname));
    return new Response(file, {
      status: 200,
      headers: {
        "content-type": contentTypeFor(pathname),
        "content-length": String(file.size),
      },
    });
  } catch {
    // OPFS miss: fall back to the signed-in account's shared archive.
  }
  try {
    return (await fetchFromAccount(root, pathname)) ?? notFound();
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
    const pathname = decodeURIComponent(url.pathname);
    // Data JSONs always come from the server: don't call respondWith.
    if (isDataJson(pathname)) return;
    event.respondWith(handleD2Asset(pathname));
  });
}
