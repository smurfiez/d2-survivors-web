package com.smurfiez.d2survivors

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.appcompat.app.AlertDialog
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Silent background self-updater checking GitHub Releases for `android/v*` APKs.
 *
 * Emits `{ kind, version, build, percent, message, at }` status updates to the
 * page through `window.__d2sShellUpdateStatus(...)` and prompts the player with
 * an unobtrusive native dialog when a newer release APK is available.
 */
class ShellUpdater(
    private val activity: Activity,
    private val evaluate: (String) -> Unit,
    private val requestInstallPermission: (Intent) -> Unit,
) {

    private data class Semver(
        val major: Int,
        val minor: Int,
        val patch: Int,
    ) : Comparable<Semver> {
        override fun compareTo(other: Semver): Int {
            if (major != other.major) return major.compareTo(other.major)
            if (minor != other.minor) return minor.compareTo(other.minor)
            return patch.compareTo(other.patch)
        }
    }

    private data class ReleaseInfo(
        val version: String,
        val semver: Semver,
        val downloadUrl: String,
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "d2s-updater").apply { isDaemon = true }
    }

    @Volatile
    private var disposed = false

    @Volatile
    private var checking = false

    @Volatile
    private var applying = false

    @Volatile
    private var pendingRelease: ReleaseInfo? = null

    @Volatile
    private var pendingInstallFile: File? = null

    @Volatile
    private var lastStatusJson: String? = null

    private var promptedVersion: String? = null
    private var activeDialog: AlertDialog? = null
    private var startupRunnable: Runnable? = null

    fun start() {
        if (disposed || startupRunnable != null) return
        val runnable = Runnable {
            startupRunnable = null
            if (!disposed) check(manual = false)
        }
        startupRunnable = runnable
        mainHandler.postDelayed(runnable, STARTUP_DELAY_MS)
    }

    fun dispose() {
        disposed = true
        startupRunnable?.let { mainHandler.removeCallbacks(it) }
        startupRunnable = null
        mainHandler.removeCallbacksAndMessages(null)
        activeDialog?.dismiss()
        activeDialog = null
        ioExecutor.shutdownNow()
    }

    fun pushCurrentState() {
        val json = lastStatusJson ?: return
        evaluate("window.__d2sShellUpdateStatus && window.__d2sShellUpdateStatus($json);")
    }

    fun check(manual: Boolean = false) {
        if (disposed || checking || applying) return
        checking = true
        if (manual) {
            pushStatus(kind = "checking")
        }
        ioExecutor.execute {
            try {
                val release = fetchNewestRelease()
                if (disposed) return@execute
                if (release == null) {
                    pendingRelease = null
                    pushStatus(kind = "current")
                    if (manual) {
                        mainHandler.post {
                            showInfoDialog(
                                title = "You're up to date",
                                message = "Version ${BuildConfig.VERSION_NAME} is the latest release.",
                            )
                        }
                    }
                    return@execute
                }
                pendingRelease = release
                pushStatus(kind = "ready", version = release.version)
                mainHandler.post {
                    if (!disposed && (manual || promptedVersion != release.version)) {
                        promptedVersion = release.version
                        showUpdateDialog(release)
                    }
                }
            } catch (error: Throwable) {
                if (disposed) return@execute
                if (manual) {
                    val detail = error.message ?: "Update check failed"
                    pushStatus(kind = "error", message = detail)
                    mainHandler.post {
                        showInfoDialog(title = "Update check failed", message = detail)
                    }
                }
            } finally {
                checking = false
            }
        }
    }

    fun apply() {
        if (disposed || applying) return
        val release = pendingRelease
        if (release == null) {
            check(manual = true)
            return
        }
        applying = true
        pushStatus(kind = "downloading", version = release.version, percent = 0)
        ioExecutor.execute {
            try {
                val apkFile = downloadApk(release)
                if (disposed) return@execute
                mainHandler.post {
                    installApk(apkFile, release)
                }
            } catch (error: Throwable) {
                if (disposed) return@execute
                val detail = error.message ?: "Update download failed"
                pushStatus(kind = "error", version = release.version, message = detail)
                mainHandler.post {
                    showInfoDialog(title = "Update failed", message = detail)
                }
            } finally {
                applying = false
            }
        }
    }

    fun onInstallPermissionResult() {
        val apkFile = pendingInstallFile ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            activity.packageManager.canRequestPackageInstalls()
        ) {
            pendingInstallFile = null
            if (apkFile.isFile) {
                launchInstallIntent(apkFile, pendingRelease?.version)
            }
        }
    }

    private fun fetchNewestRelease(): ReleaseInfo? {
        val current = parseSemver(BuildConfig.VERSION_NAME) ?: Semver(0, 0, 0)
        val raw = getText(BuildConfig.RELEASES_API_URL)
        val releases = JSONArray(raw)
        var best: ReleaseInfo? = null
        for (i in 0 until releases.length()) {
            val item = releases.optJSONObject(i) ?: continue
            if (item.optBoolean("draft", false) || item.optBoolean("prerelease", false)) {
                continue
            }
            val tag = item.optString("tag_name", "")
            if (!tag.startsWith(TAG_PREFIX)) continue
            val version = tag.removePrefix(TAG_PREFIX).trim()
            val semver = parseStrictReleaseSemver(version) ?: continue
            if (semver <= current) continue
            val apkUrl = selectApkUrl(item.optJSONArray("assets")) ?: continue
            if (best == null || semver > best.semver) {
                best = ReleaseInfo(version = version, semver = semver, downloadUrl = apkUrl)
            }
        }
        return best
    }

    private fun selectApkUrl(assets: JSONArray?): String? {
        if (assets == null) return null
        var fallback: String? = null
        for (i in 0 until assets.length()) {
            val asset = assets.optJSONObject(i) ?: continue
            val name = asset.optString("name", "")
            val url = asset.optString("browser_download_url", "")
            if (!name.endsWith(".apk", ignoreCase = true)) continue
            if (!url.startsWith("https://", ignoreCase = true)) continue
            if (name.contains("release", ignoreCase = true)) return url
            if (fallback == null) fallback = url
        }
        return fallback
    }

    private fun getText(urlString: String): String {
        val conn = openHttpGet(urlString, accept = "application/vnd.github+json")
        return try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("GitHub Releases returned HTTP $code")
            }
            conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun downloadApk(release: ReleaseInfo): File {
        val updatesDir = File(activity.cacheDir, "updates")
        if (!updatesDir.exists() && !updatesDir.mkdirs()) {
            throw IOException("Could not create updates cache directory")
        }
        val partFile = File(updatesDir, "d2s-update.apk.part")
        val finalFile = File(updatesDir, "d2s-update.apk")
        if (partFile.exists()) partFile.delete()

        val conn = openHttpGet(release.downloadUrl, accept = "application/vnd.android.package-archive")
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("APK download returned HTTP $code")
            }
            val total = conn.contentLengthLong
            var readTotal = 0L
            var lastPercent = 0
            var lastEmitAt = 0L
            val buffer = ByteArray(32 * 1024)
            conn.inputStream.use { input ->
                FileOutputStream(partFile).use { output ->
                    while (!disposed) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        if (n == 0) continue
                        output.write(buffer, 0, n)
                        readTotal += n
                        if (total > 0L) {
                            val percent = ((readTotal * 100L) / total).toInt().coerceIn(0, 100)
                            val now = System.currentTimeMillis()
                            if (percent > lastPercent && (now - lastEmitAt >= 200L || percent == 100)) {
                                lastPercent = percent
                                lastEmitAt = now
                                pushStatus(
                                    kind = "downloading",
                                    version = release.version,
                                    percent = percent,
                                )
                            }
                        }
                    }
                    output.flush()
                }
            }
            if (disposed) {
                partFile.delete()
                throw IOException("Update cancelled")
            }
            if (finalFile.exists() && !finalFile.delete()) {
                throw IOException("Could not replace previous cached APK")
            }
            if (!partFile.renameTo(finalFile)) {
                throw IOException("Could not stage downloaded APK")
            }
            pushStatus(kind = "downloading", version = release.version, percent = 100)
            return finalFile
        } catch (error: Throwable) {
            partFile.delete()
            throw error
        } finally {
            conn.disconnect()
        }
    }

    private fun openHttpGet(startUrl: String, accept: String): HttpURLConnection {
        var currentUrl = startUrl
        var redirects = 0
        while (true) {
            val parsed = URL(currentUrl)
            val protocol = parsed.protocol.lowercase()
            if (protocol != "https" && protocol != "http") {
                throw IOException("Unsupported update URL protocol: $protocol")
            }
            val conn = (parsed.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = false
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Accept", accept)
                setRequestProperty("User-Agent", "D2SurvivorsAndroid/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code in REDIRECT_CODES) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank() || redirects >= MAX_REDIRECTS) {
                    throw IOException("Too many redirects while fetching update")
                }
                currentUrl = URL(parsed, location).toString()
                redirects += 1
                continue
            }
            return conn
        }
    }

    private fun installApk(apkFile: File, release: ReleaseInfo) {
        if (disposed || activity.isFinishing || activity.isDestroyed) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !activity.packageManager.canRequestPackageInstalls()
        ) {
            pendingInstallFile = apkFile
            pushStatus(
                kind = "ready",
                version = release.version,
                message = "Allow app installs from this source to finish the update",
            )
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${activity.packageName}"),
            )
            try {
                requestInstallPermission(intent)
            } catch (_: Throwable) {
                pushStatus(
                    kind = "error",
                    version = release.version,
                    message = "Unable to open install permission settings",
                )
            }
            return
        }
        launchInstallIntent(apkFile, release.version)
    }

    private fun launchInstallIntent(apkFile: File, version: String?) {
        if (disposed || activity.isFinishing || activity.isDestroyed) return
        pushStatus(kind = "installing", version = version)
        val uri = FileProvider.getUriForFile(
            activity,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            apkFile,
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            activity.startActivity(intent)
        } catch (error: Throwable) {
            pushStatus(
                kind = "error",
                version = version,
                message = error.message ?: "Unable to launch installer",
            )
        }
    }

    private fun showUpdateDialog(release: ReleaseInfo) {
        if (disposed || activity.isFinishing || activity.isDestroyed) return
        activeDialog?.dismiss()
        activeDialog = AlertDialog.Builder(activity)
            .setTitle("Update available (v${release.version})")
            .setMessage(
                "A newer D2 Survivors APK is available. Your saves and extracted game files stay on this device.",
            )
            .setPositiveButton("Download & Install") { dialog, _ ->
                dialog.dismiss()
                apply()
            }
            .setNegativeButton("Later") { dialog, _ ->
                dialog.dismiss()
            }
            .setCancelable(true)
            .create()
            .also { dialog ->
                dialog.setOnDismissListener {
                    if (activeDialog === dialog) activeDialog = null
                }
                dialog.show()
            }
    }

    private fun showInfoDialog(title: String, message: String) {
        if (disposed || activity.isFinishing || activity.isDestroyed) return
        activeDialog?.dismiss()
        activeDialog = AlertDialog.Builder(activity)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("OK") { dialog, _ -> dialog.dismiss() }
            .setCancelable(true)
            .create()
            .also { dialog ->
                dialog.setOnDismissListener {
                    if (activeDialog === dialog) activeDialog = null
                }
                dialog.show()
            }
    }

    private fun pushStatus(
        kind: String,
        version: String? = null,
        percent: Int? = null,
        message: String? = null,
    ) {
        val obj = JSONObject()
        obj.put("kind", kind)
        obj.put("at", System.currentTimeMillis())
        if (version != null) {
            obj.put("version", version)
            obj.put("build", version)
        }
        if (percent != null) {
            obj.put("percent", percent)
        }
        if (message != null) {
            obj.put("message", message)
        }
        val json = obj.toString()
        lastStatusJson = json
        evaluate("window.__d2sShellUpdateStatus && window.__d2sShellUpdateStatus($json);")
    }

    private fun parseStrictReleaseSemver(raw: String): Semver? {
        val match = STRICT_SEMVER_RE.matchEntire(raw.trim()) ?: return null
        val major = match.groupValues[1].toIntOrNull() ?: return null
        val minor = match.groupValues[2].toIntOrNull() ?: return null
        val patch = match.groupValues[3].toIntOrNull() ?: return null
        return Semver(major, minor, patch)
    }

    private fun parseSemver(raw: String): Semver? {
        val match = LOOSE_SEMVER_RE.matchEntire(raw.trim()) ?: return null
        val major = match.groupValues[1].toIntOrNull() ?: return null
        val minor = match.groupValues[2].toIntOrNull() ?: return null
        val patch = match.groupValues[3].toIntOrNull() ?: return null
        return Semver(major, minor, patch)
    }

    companion object {
        private const val STARTUP_DELAY_MS = 5000L
        private const val CONNECT_TIMEOUT_MS = 10_000
        private const val READ_TIMEOUT_MS = 30_000
        private const val MAX_REDIRECTS = 5
        private const val TAG_PREFIX = "android/v"
        private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)
        private val STRICT_SEMVER_RE = Regex("^(\\d+)\\.(\\d+)\\.(\\d+)(?:\\+.*)?$")
        private val LOOSE_SEMVER_RE = Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)(?:[-+].*)?$")
    }
}
