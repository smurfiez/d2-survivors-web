package com.smurfiez.d2survivors

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetStore: NativeAssetStore
    private var authBridge: AuthBridge? = null
    private var shellUpdater: ShellUpdater? = null
    private var gameOrigin: String? = null
    private var allowedOrigins: Set<String> = setOf("*")

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "d2s-io").apply { isDaemon = true }
    }

    private var runActive = false
    private var syncActive = false
    private var ioWorkActive = 0
    private var backgroundMode = false
    private var activityStarted = false
    private var webViewPaused = false

    private var ticker: ScheduledExecutorService? = null
    private val tickQueued = AtomicBoolean(false)

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingImport: PendingImport? = null

    private data class PendingImport(
        val id: String,
        val proxy: JavaScriptReplyProxy,
    )

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = fileChooserCallback
            fileChooserCallback = null
            val uris = if (result.resultCode == Activity.RESULT_OK) {
                try {
                    WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
                } catch (_: Throwable) {
                    null
                }
            } else {
                null
            }
            callback?.onReceiveValue(uris)
        }

    private val importZipLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            val pending = pendingImport
            pendingImport = null
            if (pending == null) return@registerForActivityResult
            if (uri == null) {
                postHostReply(pending.proxy, pending.id, false, error = "cancelled")
                return@registerForActivityResult
            }
            runImportZip(pending, uri)
        }

    private val installPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            shellUpdater?.onInstallPermissionResult()
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        assetStore = NativeAssetStore(this)
        gameOrigin = originOf(Uri.parse(BuildConfig.GAME_URL))
        allowedOrigins = setOf(gameOrigin ?: "*")
        applyImmersiveMode()
        val evaluateJs: (String) -> Unit = { js ->
            runOnUiThread {
                if (::webView.isInitialized) {
                    try {
                        webView.evaluateJavascript(js, null)
                    } catch (_: Throwable) {
                        // WebView is gone.
                    }
                }
            }
        }
        authBridge = AuthBridge(this, evaluateJs)
        shellUpdater = ShellUpdater(
            activity = this,
            evaluate = evaluateJs,
            requestInstallPermission = { intent ->
                installPermissionLauncher.launch(intent)
            },
        )
        setupWebView()
        shellUpdater?.start()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                dispatchEscape()
            }
        })
        requestNotificationPermission()
    }

    override fun onStart() {
        super.onStart()
        activityStarted = true
        if (webViewPaused) {
            webView.resumeTimers()
            webView.onResume()
            webViewPaused = false
        }
        if (backgroundMode) {
            exitBackgroundMode()
        }
        refreshKeepAlive()
    }

    override fun onResume() {
        super.onResume()
        applyImmersiveMode()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveMode()
    }

    override fun onStop() {
        activityStarted = false
        super.onStop()
        if (runActive) {
            enterBackgroundMode()
        }
        if (!runActive && !syncActive && ioWorkActive == 0 && !webViewPaused) {
            webView.onPause()
            webView.pauseTimers()
            webViewPaused = true
        }
        refreshKeepAlive()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.data?.scheme == "d2s") {
            // The AuthBridge already resolved the sign-in over its loopback
            // socket; returning to the task is all the callback redirect needs.
            updateOrientationForUrl(webView.url)
        }
    }

    override fun onDestroy() {
        stopTicker()
        try {
            webView.evaluateJavascript(
                "window.__d2sAndroidSetClosing && window.__d2sAndroidSetClosing(true);",
                null,
            )
        } catch (_: Throwable) {
            // WebView may already be detached.
        }
        authBridge?.destroy()
        shellUpdater?.dispose()
        shellUpdater = null
        ioExecutor.shutdownNow()
        mainHandler.removeCallbacksAndMessages(null)
        KeepAliveService.syncState(this, false, false)
        try {
            webView.destroy()
        } catch (_: Throwable) {
            // Already destroyed.
        }
        super.onDestroy()
    }

    // ---------------------------------------------------------------------
    // Window and WebView setup
    // ---------------------------------------------------------------------

    private fun applyImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val attrs = window.attributes
            attrs.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = attrs
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                NOTIFICATION_PERMISSION_REQUEST,
            )
        }
    }

    private fun setupWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        webView = WebView(this)
        webView.setBackgroundColor(Color.BLACK)
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        setContentView(webView)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.userAgentString =
            settings.userAgentString + " D2SurvivorsAndroid/${BuildConfig.VERSION_NAME}"
        webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        setupServiceWorkerInterception()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest,
            ): WebResourceResponse? {
                return interceptD2Asset(request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val uri = request.url
                val scheme = uri.scheme?.lowercase()
                if (scheme == "d2s") return true
                if (scheme == "http" || scheme == "https") return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Throwable) {
                    true
                }
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                updateOrientationForUrl(url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                updateOrientationForUrl(url)
            }

            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                updateOrientationForUrl(url)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                if (filePathCallback == null) return false
                val intent = try {
                    fileChooserParams?.createIntent()
                } catch (_: Throwable) {
                    null
                } ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Throwable) {
                    fileChooserCallback = null
                    filePathCallback.onReceiveValue(null)
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                // The game needs no camera or microphone; WebRTC asset sync uses only DataChannels.
                request?.deny()
            }

            override fun onJsBeforeUnload(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?,
            ): Boolean {
                // Never show WebView's "Leave this page?" dialog inside the APK shell.
                result?.confirm()
                return true
            }
        }

        installPreloadAndBridge()
        updateOrientationForUrl(BuildConfig.GAME_URL)
        webView.loadUrl(BuildConfig.GAME_URL)
    }

    private fun setupServiceWorkerInterception() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) return
        try {
            val controller = ServiceWorkerControllerCompat.getInstance()
            controller.setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                override fun shouldInterceptRequest(
                    request: WebResourceRequest,
                ): WebResourceResponse? {
                    return interceptD2Asset(request)
                }
            })
        } catch (_: Throwable) {
            // Older WebViews only call WebViewClient.shouldInterceptRequest.
        }
    }

    private fun installPreloadAndBridge() {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            val source = try {
                assets.open("preload.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (_: Throwable) {
                ""
            }
            if (source.isNotEmpty()) {
                try {
                    WebViewCompat.addDocumentStartJavaScript(webView, source, allowedOrigins)
                } catch (_: Throwable) {
                    // Ignore and keep loading; the page has its own fallbacks.
                }
            }
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        try {
            WebViewCompat.addWebMessageListener(
                webView,
                "__d2sAndroidHost",
                allowedOrigins,
            ) { _, message, _, isMainFrame, replyProxy ->
                val text = if (isMainFrame && message.type == WebMessageCompat.TYPE_STRING) {
                    message.data
                } else {
                    null
                }
                if (text != null) handleHostMessage(text, replyProxy)
            }
        } catch (_: Throwable) {
            // Bridge unavailable; preload checks for the host object.
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)) {
            try {
                WebViewCompat.addWebMessageListener(
                    webView,
                    "__d2sAndroidBinary",
                    allowedOrigins,
                ) { _, message, _, isMainFrame, replyProxy ->
                    if (isMainFrame && message.type == WebMessageCompat.TYPE_ARRAY_BUFFER) {
                        handleBinaryMessage(message.arrayBuffer, replyProxy)
                    }
                }
            } catch (_: Throwable) {
                // Binary channel unavailable; preload falls back to base64 on the host channel.
            }
        }
    }

    private fun interceptD2Asset(request: WebResourceRequest): WebResourceResponse? {
        val origin = originOf(request.url) ?: return null
        if (gameOrigin == null || origin != gameOrigin) return null
        val path = request.url.path ?: return null
        if (!path.startsWith("/d2/")) return null
        return assetStore.serve(path, request.requestHeaders)
    }

    private fun originOf(uri: Uri?): String? {
        if (uri == null) return null
        return try {
            val scheme = uri.scheme?.lowercase() ?: return null
            val host = uri.host?.lowercase() ?: return null
            if ((scheme != "http" && scheme != "https") || host.isEmpty()) return null
            val defaultPort = if (scheme == "https") 443 else 80
            val port = if (uri.port != -1 && uri.port != defaultPort) ":${uri.port}" else ""
            "$scheme://$host$port"
        } catch (_: Throwable) {
            null
        }
    }

    private fun updateOrientationForUrl(url: String?) {
        if (url == null) return
        val path = try {
            Uri.parse(url).path ?: ""
        } catch (_: Throwable) {
            return
        }
        val target = when {
            path == "/play" || path.startsWith("/play/") ->
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            path.startsWith("/setup") || path.startsWith("/shim/sync") ->
                ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            else -> null
        }
        if (target != null && requestedOrientation != target) {
            requestedOrientation = target
        }
    }

    // ---------------------------------------------------------------------
    // Host message handling
    // ---------------------------------------------------------------------

    private fun handleHostMessage(text: String, replyProxy: JavaScriptReplyProxy) {
        val msg = try {
            JSONObject(text)
        } catch (_: Throwable) {
            return
        }
        val id = if (msg.has("id") && !msg.isNull("id")) msg.optString("id") else null
        when (msg.optString("type")) {
            "auth:signIn" -> {
                if (id != null) authBridge?.signIn(id, msg)
            }

            "auth:cancel" -> authBridge?.cancel()

            "bg:setRunActive" -> {
                setRunActive(msg.optBoolean("active", false))
                if (id != null) postHostReply(replyProxy, id, true)
            }

            "bg:setSyncActive" -> {
                setSyncActive(msg.optBoolean("active", false))
                if (id != null) postHostReply(replyProxy, id, true)
            }

            "update:check" -> {
                shellUpdater?.check(manual = true)
                if (id != null) postHostReply(replyProxy, id, true)
            }

            "update:apply" -> {
                shellUpdater?.apply()
                if (id != null) postHostReply(replyProxy, id, true)
            }

            "update:state" -> {
                shellUpdater?.pushCurrentState()
                if (id != null) postHostReply(replyProxy, id, true)
            }

            "assets:readActive" -> {
                if (id == null) return
                runIo(id, replyProxy) { assetStore.readActive() }
            }

            "assets:importZip" -> {
                if (id == null) return
                if (pendingImport != null) {
                    postHostReply(replyProxy, id, false, error = "import already in progress")
                    return
                }
                pendingImport = PendingImport(id, replyProxy)
                try {
                    importZipLauncher.launch(
                        arrayOf(
                            "application/zip",
                            "application/x-zip-compressed",
                            "application/octet-stream",
                        ),
                    )
                } catch (error: Throwable) {
                    pendingImport = null
                    postHostReply(
                        replyProxy,
                        id,
                        false,
                        error = error.message ?: "no file picker available",
                    )
                }
            }

            "assets:syncBegin" -> {
                if (id == null) return
                val meta = msg.optJSONObject("meta")
                runIo(id, replyProxy) {
                    val sessionId = assetStore.beginSync(meta)
                    JSONObject().put("sessionId", sessionId)
                }
            }

            "assets:syncChunk" -> {
                if (id == null) return
                val sessionId = msg.optString("sessionId")
                val data = msg.optString("data")
                runIo(id, replyProxy) {
                    val bytes = Base64.decode(data, Base64.DEFAULT)
                    val written = assetStore.writeSyncChunk(sessionId, bytes)
                    JSONObject().put("bytesWritten", written)
                }
            }

            "assets:syncFinalize" -> {
                if (id == null) return
                val sessionId = msg.optString("sessionId")
                beginIoWork()
                ioExecutor.execute {
                    try {
                        val record = assetStore.finalizeSync(sessionId) { bytes, total ->
                            postProgress(replyProxy, id, bytes, total)
                        }
                        postHostReply(replyProxy, id, true, result = record)
                    } catch (error: Throwable) {
                        postHostReply(
                            replyProxy,
                            id,
                            false,
                            error = error.message ?: "sync finalize failed",
                        )
                    } finally {
                        mainHandler.post { endIoWork() }
                    }
                }
            }

            "assets:syncCancel" -> {
                if (id == null) return
                val sessionId = msg.optString("sessionId")
                runIo(id, replyProxy) {
                    assetStore.cancelSync(sessionId)
                    null
                }
            }

            "assets:exportBegin" -> {
                if (id == null) return
                runIo(id, replyProxy) { assetStore.beginExport() }
            }

            "assets:exportReadChunk" -> {
                if (id == null) return
                val sessionId = msg.optString("sessionId")
                val offset = msg.optLong("offset", -1L)
                val length = msg.optInt("length", 0)
                runIo(id, replyProxy) {
                    val bytes = assetStore.readExportChunk(sessionId, offset, length)
                    Base64.encodeToString(bytes, Base64.NO_WRAP)
                }
            }

            "assets:exportEnd" -> {
                if (id == null) return
                val sessionId = msg.optString("sessionId")
                runIo(id, replyProxy) {
                    assetStore.endExport(sessionId)
                    null
                }
            }

            else -> {
                if (id != null) {
                    postHostReply(
                        replyProxy,
                        id,
                        false,
                        error = "unknown request: ${msg.optString("type")}",
                    )
                }
            }
        }
    }

    private fun handleBinaryMessage(bytes: ByteArray, replyProxy: JavaScriptReplyProxy) {
        if (bytes.size < 4) return
        val metaLen = ((bytes[0].toInt() and 0xff) shl 24) or
            ((bytes[1].toInt() and 0xff) shl 16) or
            ((bytes[2].toInt() and 0xff) shl 8) or
            (bytes[3].toInt() and 0xff)
        if (metaLen < 0 || metaLen > bytes.size - 4) return
        val meta = try {
            JSONObject(String(bytes, 4, metaLen, Charsets.UTF_8))
        } catch (_: Throwable) {
            return
        }
        val id = if (meta.has("id") && !meta.isNull("id")) meta.optString("id") else null
        val sessionId = meta.optString("sessionId")
        if (id == null || sessionId.isEmpty()) return
        val payload = bytes.copyOfRange(4 + metaLen, bytes.size)
        ioExecutor.execute {
            try {
                val written = assetStore.writeSyncChunk(sessionId, payload)
                postHostReply(
                    replyProxy,
                    id,
                    true,
                    result = JSONObject().put("bytesWritten", written),
                )
            } catch (error: Throwable) {
                postHostReply(
                    replyProxy,
                    id,
                    false,
                    error = error.message ?: "write failed",
                )
            }
        }
    }

    private fun runImportZip(pending: PendingImport, uri: Uri) {
        beginIoWork()
        ioExecutor.execute {
            try {
                val record = assetStore.importZipUri(uri) { bytes, total ->
                    postProgress(pending.proxy, pending.id, bytes, total)
                }
                postHostReply(pending.proxy, pending.id, true, result = record)
            } catch (error: Throwable) {
                postHostReply(
                    pending.proxy,
                    pending.id,
                    false,
                    error = error.message ?: "import failed",
                )
            } finally {
                mainHandler.post { endIoWork() }
            }
        }
    }

    private fun runIo(id: String, replyProxy: JavaScriptReplyProxy, block: () -> Any?) {
        ioExecutor.execute {
            try {
                postHostReply(replyProxy, id, true, result = block())
            } catch (error: Throwable) {
                postHostReply(
                    replyProxy,
                    id,
                    false,
                    error = error.message ?: "request failed",
                )
            }
        }
    }

    private fun postHostReply(
        proxy: JavaScriptReplyProxy,
        id: String,
        ok: Boolean,
        result: Any? = null,
        error: String? = null,
    ) {
        val obj = JSONObject()
        try {
            obj.put("id", id)
            obj.put("ok", ok)
            if (ok) {
                obj.put("result", if (result == null) JSONObject.NULL else result)
            } else {
                obj.put("error", error ?: "request failed")
            }
        } catch (_: Throwable) {
            return
        }
        val text = obj.toString()
        mainHandler.post {
            try {
                proxy.postMessage(text)
            } catch (_: Throwable) {
                // Frame navigated away or WebView destroyed.
            }
        }
    }

    private fun postProgress(
        proxy: JavaScriptReplyProxy,
        id: String,
        bytes: Long,
        total: Long,
    ) {
        val obj = JSONObject()
        try {
            obj.put("type", "progress")
            obj.put("id", id)
            obj.put("bytes", bytes)
            obj.put("total", total)
        } catch (_: Throwable) {
            return
        }
        val text = obj.toString()
        mainHandler.post {
            try {
                proxy.postMessage(text)
            } catch (_: Throwable) {
                // Frame navigated away or WebView destroyed.
            }
        }
    }

    // ---------------------------------------------------------------------
    // Background play / keep-alive lifecycle
    // ---------------------------------------------------------------------

    private fun setRunActive(active: Boolean) {
        runActive = active
        if (!active && backgroundMode) {
            exitBackgroundMode()
        }
        refreshKeepAlive()
    }

    private fun setSyncActive(active: Boolean) {
        syncActive = active
        refreshKeepAlive()
    }

    private fun beginIoWork() {
        ioWorkActive += 1
        refreshKeepAlive()
    }

    private fun endIoWork() {
        if (ioWorkActive > 0) ioWorkActive -= 1
        refreshKeepAlive()
    }

    private fun refreshKeepAlive() {
        val sync = syncActive || ioWorkActive > 0
        val need = runActive || sync
        if (!need) {
            if (KeepAliveService.running) KeepAliveService.syncState(this, false, false)
            return
        }
        // Background FGS starts are restricted on Android 12+; only start or
        // update the service while the activity is in the foreground.
        if (!KeepAliveService.running || activityStarted) {
            KeepAliveService.syncState(this, runActive, sync)
        }
    }

    private fun enterBackgroundMode() {
        if (backgroundMode) return
        backgroundMode = true
        webView.evaluateJavascript(
            "window.__d2sAndroidSetBackground && window.__d2sAndroidSetBackground(true);",
            null,
        )
        startTicker()
    }

    private fun exitBackgroundMode() {
        if (!backgroundMode) return
        backgroundMode = false
        stopTicker()
        webView.evaluateJavascript(
            "window.__d2sAndroidSetBackground && window.__d2sAndroidSetBackground(false);",
            null,
        )
    }

    private fun startTicker() {
        if (ticker != null) return
        val executor = Executors.newSingleThreadScheduledExecutor { runnable ->
            Thread(runnable, "d2s-ticker").apply { isDaemon = true }
        }
        ticker = executor
        executor.scheduleWithFixedDelay(
            {
                if (!backgroundMode) return@scheduleWithFixedDelay
                if (!tickQueued.compareAndSet(false, true)) return@scheduleWithFixedDelay
                mainHandler.post {
                    tickQueued.set(false)
                    if (backgroundMode) {
                        try {
                            webView.evaluateJavascript(
                                "window.__d2sAndroidTick && window.__d2sAndroidTick();",
                                null,
                            )
                        } catch (_: Throwable) {
                            // WebView destroyed; the service will stop with the activity.
                        }
                    }
                }
            },
            0L,
            33L,
            TimeUnit.MILLISECONDS,
        )
    }

    private fun stopTicker() {
        ticker?.shutdownNow()
        ticker = null
    }

    private fun dispatchEscape() {
        val js = """
            (function(){
              var init = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
              try { document.dispatchEvent(new KeyboardEvent('keydown', init)); } catch (e) {}
              try { document.dispatchEvent(new KeyboardEvent('keyup', init)); } catch (e) {}
            })();
        """.trimIndent()
        try {
            webView.evaluateJavascript(js, null)
        } catch (_: Throwable) {
            // WebView gone.
        }
    }

    companion object {
        private const val NOTIFICATION_PERMISSION_REQUEST = 1001
    }
}
