// Main-process side of the external-browser sign-in bridge in preload.js.
//
// The CEF window has no platform authenticator, so the page asks the main
// process to open the system browser for OAuth/passkey sign-in. A one-shot
// loopback server receives the desktop redirect (desktop:<port>) and returns
// the one-time code to the page, which finishes the handoff with its PKCE
// verifier. The server allowlists desktop redirects only when
// D2S_ALLOW_DESKTOP_REDIRECT=1.
import { createServer, type Server } from "node:http";
import {
  buildDesktopStartUrl,
  callbackHtml,
  parseLoopbackCallback,
  validateSignInRequest,
  type SignInResult,
} from "../shared/auth.ts";

const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000;
const CALLBACK_PATH = "/d2s-signin";

type PendingSignIn = {
  id: number;
  server: Server;
  timer: ReturnType<typeof setTimeout>;
};

export function createAuthBridge({
  reply,
  openExternal,
  timeoutMs = SIGN_IN_TIMEOUT_MS,
}: {
  reply: (script: string) => void;
  openExternal: (url: string) => void;
  timeoutMs?: number;
}) {
  let active: PendingSignIn | null = null;

  const respond = (id: number, payload: SignInResult) => {
    reply(
      `window.__d2sAuthResolve && window.__d2sAuthResolve(${JSON.stringify(id)}, ${JSON.stringify(payload)});`,
    );
  };

  const finish = (pending: PendingSignIn, payload: SignInResult) => {
    if (active !== pending) return;
    active = null;
    clearTimeout(pending.timer);
    try {
      pending.server.close();
      if (typeof pending.server.closeAllConnections === "function") {
        pending.server.closeAllConnections();
      }
    } catch {
      // Server already closed.
    }
    respond(pending.id, payload);
  };

  const cancelActive = () => {
    if (active) finish(active, { error: "cancelled" });
  };

  const startSignIn = async (id: number, raw: unknown) => {
    const request = validateSignInRequest(raw);
    if (!request) {
      respond(id, { error: "failed" });
      return;
    }
    cancelActive();

    let pending: PendingSignIn | null = null;
    const server = createServer((req, res) => {
      let url: URL;
      try {
        url = new URL(req.url ?? "/", "http://127.0.0.1");
      } catch {
        res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
        res.end("Bad request");
        return;
      }
      if ((req.method ?? "GET").toUpperCase() !== "GET" || url.pathname !== CALLBACK_PATH) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      const result = parseLoopbackCallback(url.searchParams);
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(callbackHtml(result));
      if (pending) finish(pending, result);
    });

    pending = {
      id,
      server,
      timer: setTimeout(() => {
        if (pending) finish(pending, { error: "timeout" });
      }, timeoutMs),
    };
    active = pending;

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          server.off("error", reject);
          resolve();
        });
      });
    } catch (error) {
      console.warn("[auth] loopback listen failed:", error);
      if (active === pending) {
        active = null;
        clearTimeout(pending.timer);
      }
      try {
        server.close();
      } catch {
        // Server never started.
      }
      respond(id, { error: "failed" });
      return;
    }

    if (active !== pending) return;
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    if (!port) {
      finish(pending, { error: "failed" });
      return;
    }
    openExternal(buildDesktopStartUrl(request, port));
  };

  const handleMessage = (detail: unknown) => {
    if (!detail || typeof detail !== "object") return;
    const request = detail as Record<string, unknown>;
    if (request["d2sAuth"] !== 1) return;
    const op = request["op"];
    if (op === "cancel") {
      cancelActive();
      return;
    }
    if (op === "signIn") {
      const id = request["id"];
      if (typeof id !== "number" || !Number.isInteger(id)) return;
      void startSignIn(id, request);
    }
  };

  return { handleMessage };
}
