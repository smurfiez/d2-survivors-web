import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildDesktopStartUrl,
  callbackHtml,
  parseLoopbackCallback,
  validateSignInRequest,
} from "../src/shared/auth.ts";
import { createAuthBridge } from "../src/bun/auth.ts";

const CODE = "A".repeat(43);
const CHALLENGE = "B".repeat(43);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await sleep(5);
  }
  assert.fail("timed out waiting for condition");
}

test("validateSignInRequest keeps only http(s) bases and safe providers/challenges", () => {
  assert.deepEqual(
    validateSignInRequest({
      base: "https://d2s-api.smurfiez.com/",
      provider: "google",
      challenge: CHALLENGE,
    }),
    { base: "https://d2s-api.smurfiez.com", provider: "google", challenge: CHALLENGE },
  );
  assert.deepEqual(
    validateSignInRequest({
      base: "http://localhost:8788/sub/",
      provider: "passkey",
      challenge: CHALLENGE,
    }),
    { base: "http://localhost:8788/sub", provider: "passkey", challenge: CHALLENGE },
  );
  for (const bad of [
    null,
    {},
    { base: "ftp://x/", provider: "google", challenge: CHALLENGE },
    { base: "https://user:pw@x/", provider: "google", challenge: CHALLENGE },
    { base: "not a url", provider: "google", challenge: CHALLENGE },
    { base: "https://x/", provider: "../evil", challenge: CHALLENGE },
    { base: "https://x/", provider: "google", challenge: "short" },
    { base: "https://x/", provider: "google", challenge: "has space".repeat(4) },
  ]) {
    assert.equal(validateSignInRequest(bad), null, JSON.stringify(bad));
  }
});

test("buildDesktopStartUrl builds the loopback start URL", () => {
  const url = new URL(
    buildDesktopStartUrl(
      { base: "https://d2s-api.smurfiez.com", provider: "google", challenge: CHALLENGE },
      41234,
    ),
  );
  assert.equal(url.origin + url.pathname, "https://d2s-api.smurfiez.com/auth/google/start");
  assert.equal(url.searchParams.get("to"), "desktop:41234");
  assert.equal(url.searchParams.get("app"), CHALLENGE);
});

test("parseLoopbackCallback validates codes and errors", () => {
  assert.deepEqual(parseLoopbackCallback(`?code=${CODE}`), { code: CODE });
  assert.deepEqual(parseLoopbackCallback(new URLSearchParams("error=access_denied")), {
    error: "access_denied",
  });
  assert.deepEqual(parseLoopbackCallback("?code=short"), { error: "failed" });
  assert.deepEqual(parseLoopbackCallback("?error=<bad>"), { error: "failed" });
  assert.deepEqual(parseLoopbackCallback(""), { error: "failed" });
});

test("callbackHtml escapes errors and reports success", () => {
  const ok = callbackHtml({ code: CODE });
  assert.match(ok, /Signed in/);
  assert.match(ok, /close this tab/);
  const bad = callbackHtml({ error: "a<b" });
  assert.match(bad, /Sign-in failed/);
  assert.match(bad, /a&lt;b/);
  assert.equal(bad.includes("a<b"), false);
});

test("auth bridge opens the system browser and resolves the loopback code", async () => {
  const replies = [];
  const opened = [];
  const bridge = createAuthBridge({
    reply: (script) => replies.push(script),
    openExternal: (url) => opened.push(url),
  });

  bridge.handleMessage({
    d2sAuth: 1,
    id: 7,
    op: "signIn",
    base: "https://d2s-api.smurfiez.com/",
    provider: "google",
    challenge: CHALLENGE,
  });
  await waitFor(() => opened.length === 1);
  const startUrl = new URL(opened[0]);
  assert.equal(startUrl.origin + startUrl.pathname, "https://d2s-api.smurfiez.com/auth/google/start");
  const port = Number(startUrl.searchParams.get("to").replace("desktop:", ""));
  assert.ok(port > 0 && port < 65536);
  assert.equal(startUrl.searchParams.get("app"), CHALLENGE);

  const notFound = await fetch(`http://127.0.0.1:${port}/other`);
  assert.equal(notFound.status, 404);
  assert.equal(replies.length, 0);

  const callback = await fetch(`http://127.0.0.1:${port}/d2s-signin?code=${CODE}`);
  assert.equal(callback.status, 200);
  assert.match(await callback.text(), /Signed in/);
  await waitFor(() => replies.length === 1);
  assert.equal(
    replies[0],
    `window.__d2sAuthResolve && window.__d2sAuthResolve(7, ${JSON.stringify({ code: CODE })});`,
  );

  // The one-shot server is closed after the callback.
  await assert.rejects(fetch(`http://127.0.0.1:${port}/d2s-signin?code=${CODE}`));
});

test("auth bridge rejects invalid requests without opening a browser", async () => {
  const replies = [];
  const opened = [];
  const bridge = createAuthBridge({
    reply: (script) => replies.push(script),
    openExternal: (url) => opened.push(url),
  });
  bridge.handleMessage({
    d2sAuth: 1,
    id: 3,
    op: "signIn",
    base: "ftp://bad/",
    provider: "google",
    challenge: CHALLENGE,
  });
  await waitFor(() => replies.length === 1);
  assert.equal(opened.length, 0);
  assert.equal(
    replies[0],
    `window.__d2sAuthResolve && window.__d2sAuthResolve(3, ${JSON.stringify({ error: "failed" })});`,
  );
});

test("auth bridge cancels the active sign-in and times out stale ones", async () => {
  const replies = [];
  let openedUrl = null;
  const bridge = createAuthBridge({
    reply: (script) => replies.push(script),
    openExternal: (url) => {
      openedUrl = url;
    },
    timeoutMs: 50,
  });
  const send = (id) => bridge.handleMessage({
    d2sAuth: 1,
    id,
    op: "signIn",
    base: "https://d2s-api.smurfiez.com",
    provider: "passkey",
    challenge: CHALLENGE,
  });
  send(1);
  await waitFor(() => openedUrl !== null);
  const port = Number(new URL(openedUrl).searchParams.get("to").replace("desktop:", ""));
  bridge.handleMessage({ d2sAuth: 1, op: "cancel" });
  await waitFor(() => replies.length === 1);
  assert.equal(
    replies[0],
    `window.__d2sAuthResolve && window.__d2sAuthResolve(1, ${JSON.stringify({ error: "cancelled" })});`,
  );
  await assert.rejects(fetch(`http://127.0.0.1:${port}/d2s-signin?code=${CODE}`));

  openedUrl = null;
  send(2);
  await waitFor(() => openedUrl !== null);
  await waitFor(() => replies.length === 2);
  assert.equal(
    replies[1],
    `window.__d2sAuthResolve && window.__d2sAuthResolve(2, ${JSON.stringify({ error: "timeout" })});`,
  );
});
