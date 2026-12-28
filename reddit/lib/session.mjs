import { readFile } from "node:fs/promises";
import { UA } from "./api.mjs";

const ME_URL = "https://old.reddit.com/api/me.json";

export async function loadSession({ cookieFile = "/tmp/reddit_cookie_header.txt", fetchImpl = fetch } = {}) {
  let cookie;
  try {
    cookie = (await readFile(cookieFile, "utf8")).trim();
  } catch {
    throw new Error("Reddit session file not readable — refresh it with: node reddit/lib/chrome-cookies.mjs");
  }
  if (!cookie) throw new Error("Reddit session empty — refresh it with: node reddit/lib/chrome-cookies.mjs");
  let res;
  try {
    res = await fetchImpl(ME_URL, {
      headers: { "User-Agent": UA, Accept: "application/json", Cookie: cookie },
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    throw new Error(`Reddit session check failed: ${e?.message || e}`);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Reddit session expired — refresh it with: node reddit/lib/chrome-cookies.mjs");
  }
  const modhash = data?.data?.modhash;
  if (!modhash) throw new Error("Reddit session expired — refresh it with: node reddit/lib/chrome-cookies.mjs");
  return { cookie, modhash, user: data.data.name };
}
