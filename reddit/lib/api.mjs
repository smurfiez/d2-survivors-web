// Reddit web API helpers. Uses the operator's logged-in session cookie and
// modhash; never logs or copies the cookie anywhere.
import { readFile } from "node:fs/promises";

export const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";

export class RedditError extends Error {
  constructor(message, fields = []) {
    super(message);
    this.name = "RedditError";
    this.fields = fields;
  }
}

async function parseRedditJson(res) {
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RedditError(`Reddit returned non-JSON (HTTP ${res.status}) — session expired or blocked`);
  }
  const errors = data?.json?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const [code, message] = errors[0];
    throw new RedditError(`${code}: ${message}`, errors);
  }
  if (!res.ok) throw new RedditError(`Reddit HTTP ${res.status}`, [["HTTP_ERROR", text.slice(0, 200), "http"]]);
  return data;
}

export async function getJson(url, { cookie, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": UA, Accept: "application/json", Cookie: cookie },
  });
  return parseRedditJson(res);
}

export async function formPost(url, fields, { file, cookie, modhash, fetchImpl = fetch } = {}) {
  const all = { api_type: "json", r: "diablo2survivors", ...fields };
  if (modhash) all.uh = modhash;
  const headers = {
    "User-Agent": UA,
    Accept: "application/json",
    Cookie: cookie,
    Origin: "https://www.reddit.com",
    Referer: "https://www.reddit.com/r/diablo2survivors/",
  };
  if (modhash) headers["X-Modhash"] = modhash;
  let body;
  if (file) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(all)) fd.append(k, String(v));
    const bytes = await readFile(file.path);
    fd.append(
      file.field,
      new Blob([bytes], { type: file.contentType || "application/octet-stream" }),
      file.filename,
    );
    body = fd;
  } else {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(all).toString();
  }
  const res = await fetchImpl(url, { method: "POST", headers, body, redirect: "manual" });
  return parseRedditJson(res);
}
