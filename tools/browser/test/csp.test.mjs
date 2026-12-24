import test from "node:test";
import assert from "node:assert/strict";
import { hardenSetupCsp } from "../lib/csp.mjs";

test("hardenSetupCsp appends script-src/style-src/connect-src when absent", () => {
  const out = hardenSetupCsp("default-src 'self'; font-src 'self'", {
    apiBase: "https://api.example.com/v1",
  });
  assert.match(out, /script-src 'self' 'unsafe-inline'/);
  assert.match(out, /style-src 'self' 'unsafe-inline'/);
  assert.match(out, /connect-src 'self' https:\/\/api\.example\.com/);
});

test("hardenSetupCsp adds unsafe-inline to an existing script-src and keeps style-src self", () => {
  const out = hardenSetupCsp("default-src 'self'; script-src 'self'; style-src 'unsafe-inline'", {
    apiBase: "",
  });
  assert.match(out, /script-src 'self' 'unsafe-inline'/);
  assert.match(out, /style-src 'unsafe-inline' 'self'/);
  assert.equal(out.includes("connect-src"), false);
});

test("hardenSetupCsp does not duplicate existing tokens and extends existing connect-src", () => {
  const out = hardenSetupCsp(
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'",
    { apiBase: "https://api.example.com" },
  );
  assert.equal((out.match(/'unsafe-inline'/g) ?? []).length, 2);
  assert.match(out, /connect-src 'self' https:\/\/api\.example\.com/);
});

test("hardenSetupCsp throws when script-src cannot allow unsafe-inline (nonce/hash)", () => {
  assert.throws(
    () => hardenSetupCsp("default-src 'self'; script-src 'nonce-abc123'"),
    /nonce\/hash|unsafe-inline/,
  );
  assert.throws(
    () => hardenSetupCsp("script-src 'sha256-deadbeef'"),
    /nonce\/hash|unsafe-inline/,
  );
});
