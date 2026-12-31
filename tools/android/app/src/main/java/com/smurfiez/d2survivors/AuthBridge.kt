package com.smurfiez.d2survivors

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.browser.customtabs.CustomTabsIntent
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException

/**
 * Native side of the Google/Discord sign-in bridge in preload.js.
 *
 * Binds a loopback server on 127.0.0.1, opens the server's OAuth start URL in
 * Chrome Custom Tabs with `to=desktop:<port>`, reads the one-time code from
 * the loopback callback, resolves `window.__d2sAuthResolve(id, payload)` and
 * sends the browser tab to `d2s://auth-done`, which brings MainActivity back.
 */
class AuthBridge(
    private val context: Context,
    private val evaluate: (String) -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()
    private var active: Pending? = null

    private class Pending(
        val id: String,
        val server: ServerSocket,
        val timeout: Runnable,
    ) {
        var finished: Boolean = false
    }

    fun signIn(id: String, request: JSONObject) {
        val validated = validate(request)
        if (validated == null) {
            respond(id, errorResult("failed"))
            return
        }
        cancelActive()

        val server = try {
            ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))
        } catch (_: Throwable) {
            respond(id, errorResult("failed"))
            return
        }
        val port = server.localPort
        if (port <= 0) {
            try {
                server.close()
            } catch (_: Throwable) {
                // Server never started.
            }
            respond(id, errorResult("failed"))
            return
        }

        val startUrl = buildStartUrl(validated, port)
        val holder = arrayOfNulls<Pending>(1)
        val timeout = Runnable {
            holder[0]?.let { finish(it, errorResult("timeout")) }
        }
        val pending = Pending(id, server, timeout)
        holder[0] = pending
        synchronized(lock) {
            active = pending
        }
        mainHandler.postDelayed(pending.timeout, TIMEOUT_MS)
        val thread = Thread({ acceptLoop(pending, startUrl) }, "d2s-auth")
        thread.isDaemon = true
        thread.start()
    }

    fun cancel() {
        val pending = synchronized(lock) { active } ?: return
        finish(pending, errorResult("cancelled"))
    }

    fun destroy() {
        val pending = synchronized(lock) { active }
        if (pending != null) {
            synchronized(lock) {
                pending.finished = true
                if (active === pending) active = null
            }
            mainHandler.removeCallbacks(pending.timeout)
            try {
                pending.server.close()
            } catch (_: Throwable) {
                // Already closed.
            }
        }
    }

    private fun acceptLoop(pending: Pending, startUrl: String) {
        mainHandler.post {
            if (!isPendingActive(pending)) return@post
            launchCustomTab(startUrl)
        }
        try {
            pending.server.soTimeout = 1000
            while (isPendingActive(pending)) {
                val socket = try {
                    pending.server.accept()
                } catch (_: SocketTimeoutException) {
                    continue
                } catch (_: Throwable) {
                    if (isPendingActive(pending)) {
                        finish(pending, errorResult("failed"))
                    }
                    break
                }
                var result: JSONObject? = null
                try {
                    socket.soTimeout = 5000
                    val reader = BufferedReader(
                        InputStreamReader(socket.getInputStream(), Charsets.US_ASCII),
                    )
                    val requestLine = reader.readLine() ?: ""
                    val target = requestLine.split(' ').getOrNull(1)
                    val uri = if (target != null && target.startsWith("/")) {
                        Uri.parse("http://127.0.0.1$target")
                    } else {
                        null
                    }
                    if (uri == null) {
                        writeHttp(
                            socket.getOutputStream(),
                            400,
                            "Bad Request",
                            callbackHtml(errorResult("failed")),
                        )
                    } else if (uri.path != CALLBACK_PATH) {
                        writeHttp(
                            socket.getOutputStream(),
                            404,
                            "Not Found",
                            callbackHtml(errorResult("failed")),
                        )
                    } else {
                        val callback = parseCallback(uri)
                        writeHttp(
                            socket.getOutputStream(),
                            200,
                            "OK",
                            callbackHtml(callback),
                        )
                        result = callback
                    }
                } catch (_: Throwable) {
                    // Try the next connection until timeout or cancel.
                } finally {
                    try {
                        socket.close()
                    } catch (_: Throwable) {
                        // Already closed.
                    }
                }
                if (result != null) {
                    finish(pending, result)
                    break
                }
            }
        } finally {
            try {
                pending.server.close()
            } catch (_: Throwable) {
                // Already closed.
            }
        }
    }

    private fun isPendingActive(pending: Pending): Boolean {
        synchronized(lock) {
            return !pending.finished && active === pending
        }
    }

    private fun finish(pending: Pending, result: JSONObject) {
        synchronized(lock) {
            if (pending.finished) return
            pending.finished = true
            if (active === pending) active = null
        }
        mainHandler.removeCallbacks(pending.timeout)
        try {
            pending.server.close()
        } catch (_: Throwable) {
            // Already closed.
        }
        respond(pending.id, result)
    }

    private fun cancelActive() {
        val pending = synchronized(lock) { active }
        if (pending != null) finish(pending, errorResult("cancelled"))
    }

    private fun respond(id: String, payload: JSONObject) {
        val js = "window.__d2sAuthResolve && window.__d2sAuthResolve(" +
            "${JSONObject.quote(id)}, ${payload.toString()});"
        evaluate(js)
    }

    private fun launchCustomTab(url: String) {
        try {
            val intent = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
            intent.launchUrl(context, Uri.parse(url))
        } catch (_: Throwable) {
            try {
                val fallback = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                context.startActivity(fallback)
            } catch (_: Throwable) {
                // No browser available; the pending request times out.
            }
        }
    }

    private fun parseCallback(uri: Uri): JSONObject {
        val code = uri.getQueryParameter("code")
        if (code != null && CODE_RE.matches(code)) {
            return JSONObject().put("code", code)
        }
        val error = uri.getQueryParameter("error")
        if (error != null && ERROR_RE.matches(error)) {
            return errorResult(error)
        }
        return errorResult("failed")
    }

    private fun errorResult(code: String): JSONObject = JSONObject().put("error", code)

    private data class SignInRequest(
        val base: String,
        val provider: String,
        val challenge: String,
    )

    private fun validate(request: JSONObject): SignInRequest? {
        val baseRaw = request.opt("base") as? String ?: return null
        val provider = request.opt("provider") as? String ?: return null
        val challenge = request.opt("challenge") as? String ?: return null
        if (!PROVIDER_RE.matches(provider)) return null
        if (!CHALLENGE_RE.matches(challenge)) return null
        val uri = try {
            Uri.parse(baseRaw)
        } catch (_: Throwable) {
            return null
        }
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") return null
        val host = uri.host ?: return null
        if (host.isEmpty() || !uri.userInfo.isNullOrEmpty()) return null
        val portPart = if (uri.port != -1) ":${uri.port}" else ""
        val path = (uri.path ?: "").trimEnd('/')
        val base = "$scheme://$host$portPart$path"
        return SignInRequest(base, provider, challenge)
    }

    private fun buildStartUrl(request: SignInRequest, port: Int): String {
        val query = "to=desktop:$port&app=${Uri.encode(request.challenge)}"
        return "${request.base}/auth/${Uri.encode(request.provider)}/start?$query"
    }

    private fun writeHttp(out: OutputStream, status: Int, reason: String, body: String) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 $status $reason\r\n" +
            "Content-Type: text/html; charset=utf-8\r\n" +
            "Cache-Control: no-store\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Connection: close\r\n\r\n"
        out.write(head.toByteArray(Charsets.US_ASCII))
        out.write(bytes)
        out.flush()
    }

    private fun callbackHtml(result: JSONObject): String {
        val ok = result.has("code")
        val title = if (ok) "Signed in" else "Sign-in failed"
        val message = if (ok) {
            "You can return to D2 Survivors."
        } else {
            "Return to D2 Survivors and try again."
        }
        val detail = if (ok) "" else {
            val code = result.optString("error", "failed").replace("&", "&amp;")
                .replace("<", "&lt;").replace(">", "&gt;")
            "<p>$code</p>"
        }
        val accent = if (ok) "#f0d895" else "#ffd0d0"
        return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
            "<title>$title — D2 Survivors</title>" +
            "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a08;color:#e8dfc2;font-family:system-ui,sans-serif}" +
            "main{max-width:420px;padding:28px;text-align:center}h1{color:$accent;font-size:22px}p{color:#a99a78}" +
            "a{color:#f0d895}</style></head><body><main><h1>$title</h1><p>$message</p>$detail" +
            "<p><a href=\"d2s://auth-done\">Return to D2 Survivors</a></p></main>" +
            "<script>setTimeout(function(){location.href='d2s://auth-done';},150);</script>" +
            "</body></html>"
    }

    companion object {
        private const val CALLBACK_PATH = "/d2s-signin"
        private const val TIMEOUT_MS = 10 * 60 * 1000L
        private val PROVIDER_RE = Regex("^[a-z][a-z0-9-]{0,32}$")
        private val CHALLENGE_RE = Regex("^[A-Za-z0-9_-]{16,128}$")
        private val CODE_RE = Regex("^[A-Za-z0-9_-]{43}$")
        private val ERROR_RE = Regex("^[a-z_]{1,20}$")
    }
}
