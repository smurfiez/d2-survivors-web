import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { formPost, getJson, RedditError } from "../lib/api.mjs";
import { loadSession } from "../lib/session.mjs";

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks);
      handler(req, res, raw.toString("utf8"), raw);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function json(res, status, obj) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}

test("formPost injects api_type, uh, r and parses JSON", async () => {
  let seen = null;
  const srv = await startServer((req, res, body) => {
    seen = {
      method: req.method,
      url: req.url,
      body,
      ct: req.headers["content-type"],
      modhash: req.headers["x-modhash"],
      origin: req.headers.origin,
      referer: req.headers.referer,
    };
    json(res, 200, { json: { errors: [] }, data: { ok: true } });
  });
  try {
    const result = await formPost(
      `${srv.url}/api/site_admin`,
      { title: "D2 Survivors" },
      { cookie: "reddit_session=fake", modhash: "mh123" },
    );
    assert.deepEqual(result.data, { ok: true });
    assert.equal(seen.method, "POST");
    const params = new URLSearchParams(seen.body);
    assert.equal(params.get("api_type"), "json");
    assert.equal(params.get("uh"), "mh123");
    assert.equal(params.get("r"), "diablo2survivors");
    assert.equal(params.get("title"), "D2 Survivors");
    assert.match(seen.ct, /application\/x-www-form-urlencoded/);
    assert.equal(seen.modhash, "mh123");
    assert.equal(seen.origin, "https://www.reddit.com");
    assert.match(seen.referer, /reddit\.com\/r\/diablo2survivors/);
  } finally {
    await srv.close();
  }
});

test("formPost sends multipart with file bytes when file is given", async () => {
  let seen = null;
  const srv = await startServer((req, res, _body, raw) => {
    seen = { ct: req.headers["content-type"], body: raw.toString("latin1") };
    json(res, 200, { json: { errors: [] }, img_src: "https://styles.redditmedia.com/x.png" });
  });
  const dir = mkdtempSync(path.join(tmpdir(), "d2s-reddit-"));
  const filePath = path.join(dir, "icon.png");
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xde, 0xad, 0xbe, 0xef]);
  writeFileSync(filePath, bytes);
  try {
    const result = await formPost(
      `${srv.url}/api/upload_sr_img`,
      { img_type: "icon", name: "icon" },
      {
        cookie: "reddit_session=fake",
        modhash: "mh123",
        file: { field: "file", path: filePath, filename: "icon.png", contentType: "image/png" },
      },
    );
    assert.equal(result.img_src, "https://styles.redditmedia.com/x.png");
    assert.match(seen.ct, /multipart\/form-data/);
    assert.match(seen.body, /name="file"; filename="icon.png"/);
    assert.match(seen.body, /name="uh"\r\n\r\nmh123/);
    assert.equal(seen.body.includes(bytes.toString("binary")), true);
  } finally {
    await srv.close();
  }
});

test("formPost throws RedditError with field errors", async () => {
  const srv = await startServer((req, res) =>
    json(res, 200, {
      json: {
        errors: [["SUBREDDIT_NOEXIST", "that subreddit doesn't exist", "sr"]],
      },
    }),
  );
  try {
    await assert.rejects(
      () => formPost(`${srv.url}/api/site_admin`, {}, { cookie: "c", modhash: "m" }),
      (err) => {
        assert.ok(err instanceof RedditError);
        assert.equal(err.message, "SUBREDDIT_NOEXIST: that subreddit doesn't exist");
        assert.deepEqual(err.fields, [["SUBREDDIT_NOEXIST", "that subreddit doesn't exist", "sr"]]);
        return true;
      },
    );
  } finally {
    await srv.close();
  }
});

test("formPost throws RedditError when server returns HTML", async () => {
  const srv = await startServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html>blocked</html>");
  });
  try {
    await assert.rejects(
      () => formPost(`${srv.url}/api/site_admin`, {}, { cookie: "c", modhash: "m" }),
      (err) => err instanceof RedditError && /non-JSON/.test(err.message),
    );
  } finally {
    await srv.close();
  }
});

test("getJson sends cookie and parses JSON", async () => {
  let seenCookie = null;
  const srv = await startServer((req, res) => {
    seenCookie = req.headers.cookie;
    json(res, 200, { data: { name: "AggressiveMonk" } });
  });
  try {
    const out = await getJson(`${srv.url}/api/me.json`, { cookie: "reddit_session=fake" });
    assert.equal(out.data.name, "AggressiveMonk");
    assert.equal(seenCookie, "reddit_session=fake");
  } finally {
    await srv.close();
  }
});

test("loadSession throws on HTML response", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "d2s-reddit-"));
  const cookieFile = path.join(dir, "cookie.txt");
  writeFileSync(cookieFile, "reddit_session=fake");
  const fetchImpl = async () => new Response("<html>blocked</html>", { status: 200 });
  await assert.rejects(
    () => loadSession({ cookieFile, fetchImpl }),
    /Reddit session expired/,
  );
});

test("loadSession returns modhash, user and cookie from me.json", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "d2s-reddit-"));
  const cookieFile = path.join(dir, "cookie.txt");
  writeFileSync(cookieFile, "reddit_session=fake; token_v2=t");
  const fetchImpl = async (url) => {
    assert.equal(url, "https://old.reddit.com/api/me.json");
    return new Response(JSON.stringify({ data: { modhash: "abc123", name: "AggressiveMonk" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  const s = await loadSession({ cookieFile, fetchImpl });
  assert.equal(s.modhash, "abc123");
  assert.equal(s.user, "AggressiveMonk");
  assert.equal(s.cookie, "reddit_session=fake; token_v2=t");
});

test("formPost reports rate limiting distinctly and never leaks the cookie", async () => {
  const srv = await startServer((req, res) => {
    res.writeHead(429, { "content-type": "application/json", "retry-after": "30" });
    res.end(JSON.stringify({ message: "Too Many Requests" }));
  });
  try {
    await assert.rejects(
      () => formPost(`${srv.url}/api/x`, {}, { cookie: "reddit_session=SECRET", modhash: "m" }),
      (err) => {
        assert.match(err.message, /rate limit/i);
        assert.match(err.message, /30/);
        assert.equal(err.message.includes("SECRET"), false);
        return true;
      },
    );
  } finally {
    await srv.close();
  }
});

test("formPost reports 403 blocks and login redirects distinctly", async () => {
  const blocked = await startServer((req, res) => {
    res.writeHead(403, { "content-type": "text/html" });
    res.end("<html>blocked</html>");
  });
  const redirect = await startServer((req, res) => {
    res.writeHead(302, { location: "https://www.reddit.com/login", "content-type": "text/html" });
    res.end("");
  });
  try {
    await assert.rejects(
      () => formPost(`${blocked.url}/api/x`, {}, { cookie: "reddit_session=SECRET", modhash: "m" }),
      (e) => /403|blocked|captcha/i.test(e.message) && !e.message.includes("SECRET"),
    );
    await assert.rejects(
      () => formPost(`${redirect.url}/api/x`, {}, { cookie: "c", modhash: "m" }),
      (e) => /redirect|login|expired/i.test(e.message),
    );
  } finally {
    await blocked.close();
    await redirect.close();
  }
});

test("formPost passes an abort signal to fetch", async () => {
  let signal = null;
  const fetchImpl = async (_url, init) => {
    signal = init.signal;
    return new Response(JSON.stringify({ json: { errors: [] } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  await formPost("https://old.reddit.com/api/x", {}, { cookie: "c", modhash: "m", fetchImpl });
  assert.ok(signal instanceof AbortSignal);
});

test("loadSession reports network failures as a session check failure", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "d2s-reddit-"));
  const cookieFile = path.join(dir, "cookie.txt");
  writeFileSync(cookieFile, "reddit_session=fake");
  const fetchImpl = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(
    () => loadSession({ cookieFile, fetchImpl }),
    (e) => /session check failed/i.test(e.message) && /fetch failed/.test(e.message),
  );
});

test("loadSession missing-file error does not expose the temp path", async () => {
  await assert.rejects(
    () => loadSession({ cookieFile: "/tmp/definitely-missing-cookie-file.txt" }),
    (e) => /chrome-cookies\.mjs/.test(e.message) && !e.message.includes("/tmp/"),
  );
});
