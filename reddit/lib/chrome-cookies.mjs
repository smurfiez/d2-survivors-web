#!/usr/bin/env node
// Refresh the Reddit session files used by reddit/apply.mjs from the
// operator's local Chrome cookies (macOS Keychain "Chrome Safe Storage").
// Works on a private copy of the Chrome cookie DB that is removed afterwards;
// writes owner-only (0600) session files to /tmp. Never prints or commits
// cookie values.
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const HEADER_PATH = "/tmp/reddit_cookie_header.txt";
export const JSON_PATH = "/tmp/reddit_cookies.json";

export function writeSessionFiles(
  cookies,
  { headerPath = HEADER_PATH, jsonPath = JSON_PATH } = {},
) {
  for (const file of [headerPath, jsonPath]) {
    try {
      fs.unlinkSync(file);
    } catch {}
  }
  fs.writeFileSync(jsonPath, JSON.stringify(cookies), { mode: 0o600 });
  fs.chmodSync(jsonPath, 0o600);
  fs.writeFileSync(
    headerPath,
    cookies
      .filter((c) => c.value)
      .map((c) => `${c.name}=${c.value}`)
      .join("; "),
    { mode: 0o600 },
  );
  fs.chmodSync(headerPath, 0o600);
  return { headerPath, jsonPath };
}

function readChromeCookies() {
  const src = path.join(os.homedir(), "Library/Application Support/Google/Chrome/Default/Cookies");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "d2s-reddit-cookies-"));
  fs.chmodSync(tmpDir, 0o700);
  const copy = path.join(tmpDir, "Cookies.db");
  let db;
  try {
    fs.copyFileSync(src, copy);
    db = new DatabaseSync(copy);
    const version = parseInt(
      db.prepare("select value from meta where key='version'").get().value,
      10,
    );
    const password = execSync(
      'security find-generic-password -w -s "Chrome Safe Storage" -a "Chrome"',
    )
      .toString()
      .trim();
    const key = crypto.pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");
    const rows = db
      .prepare(
        "select host_key,name,value,encrypted_value from cookies where host_key like '%reddit%'",
      )
      .all();
    const out = [];
    for (const r of rows) {
      let value = r.value;
      const enc = Buffer.from(r.encrypted_value);
      const prefix = enc.subarray(0, 3).toString();
      if (prefix === "v10" || prefix === "v11") {
        const decipher = crypto.createDecipheriv("aes-128-cbc", key, Buffer.from(" ".repeat(16)));
        let pt = Buffer.concat([decipher.update(enc.subarray(3)), decipher.final()]);
        if (version >= 24) pt = pt.subarray(32);
        value = pt.toString("utf8");
      }
      out.push({ name: r.name, value, domain: r.host_key });
    }
    return out;
  } finally {
    try {
      db?.close();
    } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const cookies = readChromeCookies();
  writeSessionFiles(cookies);
  console.log(`wrote ${cookies.length} reddit cookies to /tmp (owner-only, temp copy removed)`);
}
