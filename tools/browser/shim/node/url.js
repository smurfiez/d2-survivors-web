// Minimal `url` shim over the browser's WHATWG URL.

export const URL = globalThis.URL;
export const URLSearchParams = globalThis.URLSearchParams;

export function fileURLToPath(url) {
  const href = typeof url === "string" ? url : url instanceof URL ? url.href : String(url?.href ?? url);
  if (!href.startsWith("file://")) throw new TypeError(`fileURLToPath: not a file URL: ${href}`);
  const u = new URL(href);
  if (u.hostname && u.hostname !== "localhost") {
    throw new TypeError(`fileURLToPath: hostname is not supported: ${u.hostname}`);
  }
  return decodeURIComponent(u.pathname);
}

export function pathToFileURL(path) {
  let p = String(path);
  if (!p.startsWith("/")) p = `/${p}`;
  const encoded = p
    .split("/")
    .map((seg) => encodeURIComponent(seg).replace(/%2F/gi, "/"))
    .join("/");
  return new URL(`file://${encoded}`);
}

const url = { URL, URLSearchParams, fileURLToPath, pathToFileURL };
export default url;
