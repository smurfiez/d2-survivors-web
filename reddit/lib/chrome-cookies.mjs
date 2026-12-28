#!/usr/bin/env node
// Refresh the Reddit session files used by reddit/apply.mjs from the
// operator's local Chrome cookies (macOS Keychain "Chrome Safe Storage").
// Writes /tmp/reddit_cookie_header.txt and /tmp/reddit_cookies.json; never
// prints or commits cookie values.
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

const src = path.join(os.homedir(), "Library/Application Support/Google/Chrome/Default/Cookies");
const copy = "/tmp/reddit-cookies-copy.db";
fs.copyFileSync(src, copy);
const db = new DatabaseSync(copy);
const version = parseInt(db.prepare("select value from meta where key='version'").get().value, 10);
const password = execSync(
  'security find-generic-password -w -s "Chrome Safe Storage" -a "Chrome"',
).toString().trim();
const key = crypto.pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");
const rows = db.prepare("select host_key,name,value,encrypted_value from cookies where host_key like '%reddit%'").all();
const out = [];
for (const r of rows) {
  let value = r.value;
  const enc = Buffer.from(r.encrypted_value);
  if (enc.subarray(0, 3).toString() === "v10" || enc.subarray(0, 3).toString() === "v11") {
    const decipher = crypto.createDecipheriv("aes-128-cbc", key, Buffer.from(" ".repeat(16)));
    let pt = Buffer.concat([decipher.update(enc.subarray(3)), decipher.final()]);
    if (version >= 24) pt = pt.subarray(32);
    value = pt.toString("utf8");
  }
  out.push({ name: r.name, value, domain: r.host_key });
}
fs.writeFileSync("/tmp/reddit_cookies.json", JSON.stringify(out));
fs.writeFileSync(
  "/tmp/reddit_cookie_header.txt",
  out.filter((c) => c.value).map((c) => `${c.name}=${c.value}`).join("; "),
);
console.log(`wrote ${out.length} reddit cookies to /tmp (session files refreshed)`);
