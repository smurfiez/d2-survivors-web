package com.smurfiez.d2survivors

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.Locale
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

/**
 * App-private store for the game's /d2/ asset tree.
 *
 * Layout under filesDir/d2/:
 *   active.json          pointer + manifest of the active generation
 *   g-<timestamp>/       one generation's data files
 *   .staging/            in-flight P2P syncs, zip imports and exports
 *
 * The active pointer is written atomically after every file of a new
 * generation has been verified against the pack manifest; failures leave the
 * previous active generation untouched.
 */
class NativeAssetStore(private val context: Context) {

    private val rootDir = File(context.filesDir, "d2")
    private val activeFile = File(rootDir, "active.json")
    private val stagingDir = File(rootDir, ".staging")
    private val stateLock = Any()

    @Volatile
    private var activeCache: JSONObject? = null

    private val lock = Any()
    private val syncSessions = HashMap<String, SyncSession>()
    private val exportSessions = HashMap<String, ExportSession>()
    private var sessionCounter = 0L

    private data class ManifestEntry(
        val path: String,
        val size: Long,
        val sha256: String,
    )

    private data class SyncSession(
        val file: File,
        val output: FileOutputStream,
        var bytesWritten: Long = 0L,
    )

    private data class ExportSession(
        val file: File,
        val manifest: JSONObject,
        val manifestHash: String,
        val totalBytes: Long,
    )

    private data class ExportEntry(
        val path: String,
        val file: File,
        val size: Long,
        val sha256: String,
        val crc32: Long,
    )

    private data class PendingEntry(
        val path: String,
        val file: File,
    )

    // ---------------------------------------------------------------------
    // Active generation pointer
    // ---------------------------------------------------------------------

    @Synchronized
    fun readActive(): JSONObject? {
        val record = loadActiveLocked() ?: return null
        return activeRecordFrom(record)
    }

    private fun loadActiveLocked(): JSONObject? {
        val cached = activeCache
        if (cached != null) return cached
        if (!activeFile.isFile) return null
        val parsed = try {
            JSONObject(activeFile.readText(Charsets.UTF_8))
        } catch (_: Throwable) {
            return null
        }
        val gen = parsed.optString("gen", "")
        if (!GEN_RE.matches(gen)) return null
        if (!File(rootDir, gen).isDirectory) return null
        activeCache = parsed
        return parsed
    }

    private fun activeRecordFrom(record: JSONObject): JSONObject {
        val out = JSONObject(record.toString())
        out.put("generation", record.optString("gen"))
        out.put("active", true)
        return out
    }

    private fun activeGenDirLocked(): File? {
        val record = loadActiveLocked() ?: return null
        val gen = record.optString("gen", "")
        if (!GEN_RE.matches(gen)) return null
        val dir = File(rootDir, gen)
        return if (dir.isDirectory) dir else null
    }

    // ---------------------------------------------------------------------
    // HTTP serving for /d2/* (WebViewClient + ServiceWorkerClient)
    // ---------------------------------------------------------------------

    fun serve(rawPath: String, requestHeaders: Map<String, String>?): WebResourceResponse {
        val rel = relativeD2Path(rawPath)
            ?: return errorResponse(400, "Bad request")
        val genDir = synchronized(stateLock) {
            val active = loadActiveLocked() ?: return errorResponse(404, "Not found")
            val gen = active.optString("gen", "")
            if (!GEN_RE.matches(gen)) return errorResponse(404, "Not found")
            val dir = File(rootDir, gen)
            if (!dir.isDirectory) return errorResponse(404, "Not found")
            dir
        }
        val canonicalGen = try {
            genDir.canonicalFile
        } catch (_: Throwable) {
            return errorResponse(404, "Not found")
        }
        val target = File(canonicalGen, rel)
        val canonicalTarget = try {
            target.canonicalFile
        } catch (_: Throwable) {
            return errorResponse(400, "Bad request")
        }
        if (!canonicalTarget.path.startsWith(canonicalGen.path + File.separator)) {
            return errorResponse(400, "Bad request")
        }
        if (!canonicalTarget.isFile) return errorResponse(404, "Not found")

        val length = canonicalTarget.length()
        val mime = mimeTypeFor(canonicalTarget.name)
        val encoding = encodingFor(mime)
        val baseHeaders = hashMapOf(
            "Accept-Ranges" to "bytes",
            "Cross-Origin-Resource-Policy" to "same-origin",
            "Cache-Control" to "no-store",
        )

        val rangeHeader = headerIgnoreCase(requestHeaders, "Range")
        if (rangeHeader != null) {
            val parsed = parseRange(rangeHeader, length)
            return when (parsed) {
                is RangeResult.Unsatisfiable -> {
                    baseHeaders["Content-Range"] = "bytes */$length"
                    WebResourceResponse(
                        "text/plain",
                        "utf-8",
                        416,
                        "Range Not Satisfiable",
                        baseHeaders,
                        ByteArrayInputStream(ByteArray(0)),
                    )
                }
                is RangeResult.Invalid -> fullResponse(canonicalTarget, length, mime, encoding, baseHeaders)
                is RangeResult.Satisfiable -> {
                    val count = parsed.end - parsed.start + 1
                    baseHeaders["Content-Range"] = "bytes ${parsed.start}-${parsed.end}/$length"
                    baseHeaders["Content-Length"] = count.toString()
                    WebResourceResponse(
                        mime,
                        encoding,
                        206,
                        "Partial Content",
                        baseHeaders,
                        BoundedInputStream(canonicalTarget, parsed.start, count),
                    )
                }
            }
        }
        return fullResponse(canonicalTarget, length, mime, encoding, baseHeaders)
    }

    private fun fullResponse(
        file: File,
        length: Long,
        mime: String,
        encoding: String?,
        headers: MutableMap<String, String>,
    ): WebResourceResponse {
        headers["Content-Length"] = length.toString()
        return WebResourceResponse(
            mime,
            encoding,
            200,
            "OK",
            headers,
            BoundedInputStream(file, 0L, length),
        )
    }

    private fun errorResponse(status: Int, reason: String): WebResourceResponse {
        val headers = hashMapOf(
            "Cross-Origin-Resource-Policy" to "same-origin",
            "Cache-Control" to "no-store",
        )
        return WebResourceResponse(
            "text/plain",
            "utf-8",
            status,
            reason,
            headers,
            ByteArrayInputStream(ByteArray(0)),
        )
    }

    private sealed class RangeResult {
        data class Satisfiable(val start: Long, val end: Long) : RangeResult()
        object Unsatisfiable : RangeResult()
        object Invalid : RangeResult()
    }

    private fun parseRange(header: String, length: Long): RangeResult {
        val trimmed = header.trim()
        if (!trimmed.startsWith("bytes=", ignoreCase = true)) return RangeResult.Invalid
        val spec = trimmed.substring("bytes=".length).trim()
        if (spec.isEmpty() || spec.contains(',')) return RangeResult.Invalid
        val dash = spec.indexOf('-')
        if (dash < 0) return RangeResult.Invalid
        val startText = spec.substring(0, dash).trim()
        val endText = spec.substring(dash + 1).trim()
        if (length == 0L) return RangeResult.Unsatisfiable
        if (startText.isEmpty()) {
            val suffix = endText.toLongOrNull() ?: return RangeResult.Invalid
            if (suffix <= 0L) return RangeResult.Unsatisfiable
            val start = maxOf(0L, length - suffix)
            return RangeResult.Satisfiable(start, length - 1)
        }
        val start = startText.toLongOrNull() ?: return RangeResult.Invalid
        if (start < 0L || start >= length) return RangeResult.Unsatisfiable
        if (endText.isEmpty()) {
            return RangeResult.Satisfiable(start, length - 1)
        }
        val rawEnd = endText.toLongOrNull() ?: return RangeResult.Invalid
        if (rawEnd < start) return RangeResult.Unsatisfiable
        val end = minOf(rawEnd, length - 1)
        return RangeResult.Satisfiable(start, end)
    }

    private fun relativeD2Path(rawPath: String?): String? {
        if (rawPath == null) return null
        val raw = rawPath.split('?', '#').getOrElse(0) { rawPath }
        if (!raw.startsWith("/d2/")) return null
        val rest = raw.substring("/d2/".length)
        if (rest.isEmpty() || rest.contains('\u0000') || rest.contains('\\')) return null
        val parts = rest.split('/')
        if (parts.any { it.isEmpty() || it == "." || it == ".." }) return null
        return parts.joinToString("/")
    }

    private fun headerIgnoreCase(headers: Map<String, String>?, name: String): String? {
        if (headers == null) return null
        for ((key, value) in headers) {
            if (key.equals(name, ignoreCase = true)) return value
        }
        return null
    }

    private fun mimeTypeFor(name: String): String {
        val dot = name.lastIndexOf('.')
        if (dot < 0) return "application/octet-stream"
        return when (name.substring(dot + 1).lowercase(Locale.US)) {
            "json" -> "application/json"
            "bin" -> "application/octet-stream"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "svg" -> "image/svg+xml"
            "ico" -> "image/x-icon"
            "mp3" -> "audio/mpeg"
            "ogg" -> "audio/ogg"
            "wav" -> "audio/wav"
            "m4a" -> "audio/mp4"
            "webm" -> "audio/webm"
            "woff" -> "font/woff"
            "woff2" -> "font/woff2"
            "ttf" -> "font/ttf"
            "otf" -> "font/otf"
            "wasm" -> "application/wasm"
            "txt" -> "text/plain"
            "xml" -> "application/xml"
            "gz" -> "application/gzip"
            "zip" -> "application/zip"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "html" -> "text/html"
            else -> "application/octet-stream"
        }
    }

    private fun encodingFor(mime: String): String? = when {
        mime.startsWith("text/") -> "utf-8"
        mime == "application/json" || mime == "application/xml" || mime == "image/svg+xml" -> "utf-8"
        else -> null
    }

    private class BoundedInputStream(
        file: File,
        start: Long,
        private val maxLength: Long,
    ) : InputStream() {
        private val input = FileInputStream(file).also { stream ->
            if (start > 0L) stream.channel.position(start)
        }
        private var remaining = maxLength

        override fun read(): Int {
            if (remaining <= 0L) return -1
            val b = input.read()
            if (b >= 0) remaining -= 1
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len == 0) return 0
            if (remaining <= 0L) return -1
            val want = minOf(len.toLong(), remaining).toInt()
            val n = input.read(b, off, want)
            if (n > 0) remaining -= n
            return n
        }

        override fun close() {
            input.close()
        }
    }

    // ---------------------------------------------------------------------
    // Zip import (ACTION_OPEN_DOCUMENT and staged P2P syncs)
    // ---------------------------------------------------------------------

    fun importZipUri(uri: Uri, onProgress: ((Long, Long) -> Unit)?): JSONObject {
        stagingDir.mkdirs()
        val staging = File(stagingDir, "import-${System.currentTimeMillis()}-${nextCounter()}.zip")
        try {
            val input = context.contentResolver.openInputStream(uri)
                ?: throw IOException("cannot open selected file")
            input.use { source ->
                FileOutputStream(staging).use { out ->
                    val buffer = ByteArray(256 * 1024)
                    var copied = 0L
                    var lastBytes = 0L
                    var lastTime = 0L
                    while (true) {
                        val n = source.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        copied += n
                        if (onProgress != null) {
                            val now = System.currentTimeMillis()
                            if (copied - lastBytes >= PROGRESS_STEP_BYTES || now - lastTime >= PROGRESS_STEP_MS) {
                                lastBytes = copied
                                lastTime = now
                                onProgress(copied, 0L)
                            }
                        }
                    }
                    out.flush()
                    out.fd.sync()
                }
            }
            return importStagedZip(staging, onProgress)
        } finally {
            staging.delete()
        }
    }

    fun importStagedZip(zipFile: File, onProgress: ((Long, Long) -> Unit)?): JSONObject {
        val (manifest, entries) = readAndValidateManifest(zipFile)
        rootDir.mkdirs()
        val gen = nextGenerationName()
        val genDir = File(rootDir, gen)
        if (!genDir.mkdirs()) throw IOException("cannot create generation directory")
        try {
            val total = manifest.getLong("totalBytes")
            val canonicalGen = genDir.canonicalFile
            ZipFile(zipFile).use { zip ->
                var verified = 0L
                var lastBytes = 0L
                var lastTime = 0L
                for (entry in entries) {
                    val zipEntry = zip.getEntry(entry.path)
                        ?: throw IOException("missing entry: ${entry.path}")
                    if (zipEntry.isDirectory) throw IOException("invalid directory entry: ${entry.path}")
                    if (zipEntry.size != -1L && zipEntry.size != entry.size) {
                        throw IOException("size mismatch for ${entry.path}")
                    }
                    val target = File(genDir, entry.path).canonicalFile
                    if (!target.path.startsWith(canonicalGen.path + File.separator)) {
                        throw IOException("path traversal rejected: ${entry.path}")
                    }
                    target.parentFile?.mkdirs()
                    val digest = MessageDigest.getInstance("SHA-256")
                    var count = 0L
                    zip.getInputStream(zipEntry).use { rawInput ->
                        BufferedInputStream(rawInput).use { buffered ->
                            FileOutputStream(target).use { out ->
                                val buffer = ByteArray(256 * 1024)
                                while (true) {
                                    val n = buffered.read(buffer)
                                    if (n < 0) break
                                    count += n
                                    if (count > entry.size) {
                                        throw IOException("size mismatch for ${entry.path}")
                                    }
                                    digest.update(buffer, 0, n)
                                    out.write(buffer, 0, n)
                                }
                            }
                        }
                    }
                    if (count != entry.size) {
                        throw IOException("size mismatch for ${entry.path}")
                    }
                    if (hex(digest.digest()) != entry.sha256) {
                        throw IOException("sha256 mismatch for ${entry.path}")
                    }
                    verified += count
                    if (onProgress != null) {
                        val now = System.currentTimeMillis()
                        if (verified >= total ||
                            verified - lastBytes >= PROGRESS_STEP_BYTES ||
                            now - lastTime >= PROGRESS_STEP_MS
                        ) {
                            lastBytes = verified
                            lastTime = now
                            onProgress(verified, total)
                        }
                    }
                }
                if (verified != total) throw IOException("total bytes mismatch")
            }

            val record = JSONObject()
            record.put("gen", gen)
            record.put("build", manifest.getString("build"))
            record.put("manifestHash", computeManifestHash(entries))
            record.put("at", System.currentTimeMillis())
            record.put("totalBytes", total)
            record.put("fileCount", entries.size)
            record.put("manifest", manifest)
            synchronized(stateLock) {
                activateLocked(record)
            }
            sweepOldGenerations(gen)
            return activeRecordFrom(record)
        } catch (error: Throwable) {
            genDir.deleteRecursively()
            if (error is IOException) throw error
            throw IOException(error.message ?: "import failed", error)
        }
    }

    private fun readAndValidateManifest(zipFile: File): Pair<JSONObject, List<ManifestEntry>> {
        val manifestBytes: ByteArray
        ZipFile(zipFile).use { zip ->
            val entry = zip.getEntry("manifest.json")
                ?: throw IOException("missing manifest.json")
            if (entry.isDirectory) throw IOException("invalid manifest.json")
            manifestBytes = zip.getInputStream(entry).use { input ->
                readBounded(input, MANIFEST_SIZE_CAP)
            }
        }
        val raw = try {
            JSONObject(String(manifestBytes, Charsets.UTF_8))
        } catch (_: Throwable) {
            throw IOException("invalid manifest.json")
        }
        if (raw.opt("format") != PACK_FORMAT) {
            throw IOException("unsupported pack format: ${raw.opt("format")}")
        }
        val buildValue = raw.opt("build")
        if (buildValue !is String) throw IOException("invalid manifest build")
        val build = buildValue
        val total = nonNegativeLong(raw, "totalBytes")
        val filesArray = raw.optJSONArray("files") ?: throw IOException("invalid manifest files")
        if (filesArray.length() == 0) throw IOException("manifest lists no files")

        val entries = ArrayList<ManifestEntry>(filesArray.length())
        val seen = HashSet<String>()
        var sum = 0L
        for (i in 0 until filesArray.length()) {
            val item = filesArray.optJSONObject(i) ?: throw IOException("invalid manifest file entry")
            val pathValue = item.opt("path")
            if (pathValue !is String || !validateRelPath(pathValue)) {
                throw IOException("invalid manifest path: ${item.opt("path")}")
            }
            val path = pathValue
            if (path == "manifest.json") throw IOException("manifest cannot list manifest.json")
            if (!seen.add(path)) throw IOException("duplicate path in manifest: $path")
            val size = nonNegativeLong(item, "size")
            val shaValue = item.opt("sha256")
            if (shaValue !is String || !SHA256_RE.matches(shaValue)) {
                throw IOException("invalid sha256 for $path")
            }
            val sha = shaValue.lowercase(Locale.US)
            entries.add(ManifestEntry(path, size, sha))
            if (Long.MAX_VALUE - sum < size) throw IOException("manifest totalBytes overflow")
            sum += size
            if (sum > MAX_TOTAL_BYTES) throw IOException("manifest too large")
        }
        if (sum != total) {
            throw IOException("manifest totalBytes mismatch: declared $total, sum is $sum")
        }

        val sorted = entries.sortedBy { it.path }
        val manifest = JSONObject()
        manifest.put("format", PACK_FORMAT)
        manifest.put("build", build)
        manifest.put("totalBytes", total)
        val normalizedFiles = JSONArray()
        for (entry in sorted) {
            normalizedFiles.put(
                JSONObject()
                    .put("path", entry.path)
                    .put("size", entry.size)
                    .put("sha256", entry.sha256),
            )
        }
        manifest.put("files", normalizedFiles)
        return manifest to sorted
    }

    private fun activateLocked(record: JSONObject) {
        rootDir.mkdirs()
        val tmp = File(rootDir, "active.json.tmp")
        FileOutputStream(tmp).use { out ->
            out.write(record.toString().toByteArray(Charsets.UTF_8))
            out.flush()
            out.fd.sync()
        }
        if (!tmp.renameTo(activeFile)) {
            tmp.copyTo(activeFile, overwrite = true)
            tmp.delete()
        }
        activeCache = JSONObject(record.toString())
    }

    private fun sweepOldGenerations(keepGen: String) {
        val children = rootDir.listFiles() ?: return
        for (child in children) {
            if (!child.isDirectory) continue
            val name = child.name
            if (name == keepGen || !GEN_RE.matches(name)) continue
            child.deleteRecursively()
        }
    }

    private fun nextGenerationName(): String {
        var ts = System.currentTimeMillis()
        while (true) {
            val candidate = "g-$ts"
            if (!File(rootDir, candidate).exists()) return candidate
            ts += 1L
        }
    }

    // ---------------------------------------------------------------------
    // P2P WebRTC staging (raw pack zip streamed chunk by chunk)
    // ---------------------------------------------------------------------

    fun beginSync(meta: JSONObject?): String {
        synchronized(lock) {
            stagingDir.mkdirs()
            val sessionId = "sync-${System.currentTimeMillis()}-${nextCounter()}"
            val file = File(stagingDir, "$sessionId.zip")
            val output = FileOutputStream(file)
            syncSessions[sessionId] = SyncSession(file, output)
            return sessionId
        }
    }

    fun writeSyncChunk(sessionId: String, bytes: ByteArray): Long {
        synchronized(lock) {
            val session = syncSessions[sessionId]
                ?: throw IOException("unknown sync session: $sessionId")
            session.output.write(bytes)
            session.bytesWritten += bytes.size.toLong()
            return session.bytesWritten
        }
    }

    fun finalizeSync(sessionId: String, onProgress: ((Long, Long) -> Unit)?): JSONObject {
        val session = synchronized(lock) {
            syncSessions.remove(sessionId)
                ?: throw IOException("unknown sync session: $sessionId")
        }
        try {
            session.output.flush()
            session.output.fd.sync()
            session.output.close()
            return importStagedZip(session.file, onProgress)
        } finally {
            session.file.delete()
        }
    }

    fun cancelSync(sessionId: String) {
        val session = synchronized(lock) { syncSessions.remove(sessionId) } ?: return
        try {
            session.output.close()
        } catch (_: Throwable) {
            // Stream may already be closed by an earlier failure.
        }
        session.file.delete()
    }

    // ---------------------------------------------------------------------
    // Pack export for WebRTC send
    // ---------------------------------------------------------------------

    fun beginExport(): JSONObject {
        val genDir = synchronized(stateLock) { activeGenDirLocked() }
            ?: throw IOException("no active generation")
        val activeRecord = synchronized(stateLock) { loadActiveLocked() }
            ?: throw IOException("no active generation")
        val build = activeRecord.optString("build", "")

        val entries = collectExportEntries(genDir)
        var totalRaw = 0L
        val filesArray = JSONArray()
        for (entry in entries) {
            totalRaw += entry.size
            filesArray.put(
                JSONObject()
                    .put("path", entry.path)
                    .put("size", entry.size)
                    .put("sha256", entry.sha256),
            )
        }
        val manifest = JSONObject()
        manifest.put("format", PACK_FORMAT)
        manifest.put("build", build)
        manifest.put("totalBytes", totalRaw)
        manifest.put("files", filesArray)
        val manifestEntries = entries.map { ManifestEntry(it.path, it.size, it.sha256) }
        val manifestHash = computeManifestHash(manifestEntries)

        synchronized(lock) {
            for (existing in exportSessions.values) {
                existing.file.delete()
            }
            exportSessions.clear()
        }
        stagingDir.mkdirs()
        val sessionId = "export-${System.currentTimeMillis()}-${nextCounter()}"
        val zipFile = File(stagingDir, "$sessionId.zip")
        writePackZip(zipFile, manifest, entries)
        val totalBytes = zipFile.length()
        synchronized(lock) {
            exportSessions[sessionId] = ExportSession(zipFile, manifest, manifestHash, totalBytes)
        }
        val result = JSONObject()
        result.put("sessionId", sessionId)
        result.put("totalBytes", totalBytes)
        result.put("rawTotalBytes", totalRaw)
        result.put("manifest", manifest)
        result.put("manifestHash", manifestHash)
        return result
    }

    fun readExportChunk(sessionId: String, offset: Long, length: Int): ByteArray {
        if (offset < 0L || length <= 0) return ByteArray(0)
        val session = synchronized(lock) {
            exportSessions[sessionId]
        } ?: throw IOException("unknown export session: $sessionId")
        val fileSize = session.file.length()
        if (offset >= fileSize) return ByteArray(0)
        val toRead = minOf(length.toLong(), fileSize - offset).toInt()
        val out = ByteArray(toRead)
        RandomAccessFile(session.file, "r").use { raf ->
            raf.seek(offset)
            var written = 0
            while (written < toRead) {
                val n = raf.read(out, written, toRead - written)
                if (n < 0) break
                written += n
            }
            if (written < toRead) return out.copyOf(written)
        }
        return out
    }

    fun endExport(sessionId: String) {
        val session = synchronized(lock) { exportSessions.remove(sessionId) } ?: return
        session.file.delete()
    }

    private fun collectExportEntries(genDir: File): List<ExportEntry> {
        val files = ArrayList<PendingEntry>()
        fun walk(dir: File, prefix: String) {
            val children = dir.listFiles() ?: return
            for (child in children) {
                val rel = if (prefix.isEmpty()) child.name else "$prefix/${child.name}"
                if (child.isDirectory) {
                    walk(child, rel)
                } else if (child.isFile) {
                    if (!validateRelPath(rel)) throw IOException("invalid path in generation: $rel")
                    files.add(PendingEntry(rel, child))
                }
            }
        }
        walk(genDir, "")
        files.sortBy { it.path }
        val out = ArrayList<ExportEntry>(files.size)
        val buffer = ByteArray(256 * 1024)
        for (pending in files) {
            val digest = MessageDigest.getInstance("SHA-256")
            val crc = CRC32()
            var size = 0L
            FileInputStream(pending.file).use { input ->
                BufferedInputStream(input).use { buffered ->
                    while (true) {
                        val n = buffered.read(buffer)
                        if (n < 0) break
                        size += n
                        digest.update(buffer, 0, n)
                        crc.update(buffer, 0, n)
                    }
                }
            }
            if (size > 0xFFFFFFFFL) {
                throw IOException("entry exceeds 32-bit zip size limit: ${pending.path}")
            }
            out.add(
                ExportEntry(
                    path = pending.path,
                    file = pending.file,
                    size = size,
                    sha256 = hex(digest.digest()),
                    crc32 = crc.value,
                ),
            )
        }
        return out
    }

    private fun writePackZip(zipFile: File, manifest: JSONObject, entries: List<ExportEntry>) {
        val manifestBytes = manifest.toString().toByteArray(Charsets.UTF_8)
        ZipOutputStream(BufferedOutputStream(FileOutputStream(zipFile))).use { zip ->
            writeStoredEntry(zip, "manifest.json", manifestBytes, crc32Of(manifestBytes))
            val buffer = ByteArray(256 * 1024)
            for (entry in entries) {
                val zipEntry = ZipEntry(entry.path).apply {
                    method = ZipEntry.STORED
                    size = entry.size
                    compressedSize = entry.size
                    crc = entry.crc32
                    time = 0L
                }
                zip.putNextEntry(zipEntry)
                FileInputStream(entry.file).use { input ->
                    BufferedInputStream(input).use { buffered ->
                        var written = 0L
                        while (true) {
                            val n = buffered.read(buffer)
                            if (n < 0) break
                            zip.write(buffer, 0, n)
                            written += n
                        }
                        if (written != entry.size) {
                            throw IOException("file changed during export: ${entry.path}")
                        }
                    }
                }
                zip.closeEntry()
            }
        }
    }

    private fun writeStoredEntry(zip: ZipOutputStream, name: String, bytes: ByteArray, crcValue: Long) {
        val entry = ZipEntry(name).apply {
            method = ZipEntry.STORED
            size = bytes.size.toLong()
            compressedSize = bytes.size.toLong()
            crc = crcValue
            time = 0L
        }
        zip.putNextEntry(entry)
        zip.write(bytes)
        zip.closeEntry()
    }

    // ---------------------------------------------------------------------
    // Manifest hashing and small helpers
    // ---------------------------------------------------------------------

    private fun computeManifestHash(entries: List<ManifestEntry>): String {
        val sorted = entries.sortedBy { it.path }
        val digest = MessageDigest.getInstance("SHA-256")
        for (entry in sorted) {
            val line = "${entry.path}\u0000${entry.size}\u0000${entry.sha256}\n"
            digest.update(line.toByteArray(Charsets.UTF_8))
        }
        return hex(digest.digest())
    }

    private fun readBounded(input: InputStream, cap: Int): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        var total = 0
        while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            total += n
            if (total > cap) throw IOException("manifest.json exceeds size cap")
            out.write(buffer, 0, n)
        }
        return out.toByteArray()
    }

    private fun nonNegativeLong(obj: JSONObject, key: String): Long {
        val value = obj.opt(key)
        val result = when (value) {
            is Int -> value.toLong()
            is Long -> value
            is Double -> {
                if (value.isNaN() || value.isInfinite() || value < 0.0 ||
                    value != Math.floor(value) || value > 9_007_199_254_740_991.0
                ) {
                    throw IOException("invalid $key")
                }
                value.toLong()
            }
            else -> throw IOException("invalid $key")
        }
        if (result < 0L) throw IOException("invalid $key")
        return result
    }

    private fun validateRelPath(path: String): Boolean {
        if (path.isEmpty() || path.startsWith("/") || path.contains('\\') || path.contains('\u0000')) {
            return false
        }
        return path.split('/').all { it.isNotEmpty() && it != "." && it != ".." }
    }

    private fun crc32Of(bytes: ByteArray): Long {
        val crc = CRC32()
        crc.update(bytes)
        return crc.value
    }

    private fun hex(bytes: ByteArray): String {
        val out = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            out.append(String.format(Locale.US, "%02x", b.toInt() and 0xff))
        }
        return out.toString()
    }

    private fun nextCounter(): Long {
        synchronized(lock) {
            sessionCounter += 1L
            return sessionCounter
        }
    }

    companion object {
        private const val PACK_FORMAT = "d2s-asset-pack/1"
        private const val MANIFEST_SIZE_CAP = 16 * 1024 * 1024
        private const val MAX_TOTAL_BYTES = 16L * 1024 * 1024 * 1024
        private const val PROGRESS_STEP_BYTES = 512L * 1024
        private const val PROGRESS_STEP_MS = 200L
        private val GEN_RE = Regex("^g-[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$")
        private val SHA256_RE = Regex("^[0-9a-fA-F]{64}$")
    }
}
