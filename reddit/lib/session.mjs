import { readFile } from "node:fs/promises";
import { UA } from "./api.mjs";

const ME_URL = "https://old.reddit.com/api/me.json";

export async function loadSession({ cookieFile = "/tmp/reddit_cookie_header.txt", fetchImpl = fetch } = {}) {
  let cookie;
  try {
    cookie = (await readFile(cookieFile, "utf8")).trim();
  } catch {
    throw new Error(`Reddit session file not readable (${cookieFile})`);
  }
  if (!cookie) throw new Error("Reddit session expired");
  let res;
  try {
    res = await fetchImpl(ME_URL, {
      headers: { "User-Agent": UA, Accept: "application/json", Cookie: cookie },
    });
  } catch {
    throw new Error("Reddit session expired");
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Reddit session expired");
  }
  const modhash = data?.data?.modhash;
  if (!modhash) throw new Error("Reddit session expired");
  return { cookie, modhash, user: data.data.name };
}
