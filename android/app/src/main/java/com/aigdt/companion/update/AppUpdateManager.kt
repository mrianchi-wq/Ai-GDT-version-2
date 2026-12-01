package com.aigdt.companion.update

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

enum class UpdateChannel { STABLE, BETA }

data class AvailableAppUpdate(
    val versionName: String,
    val versionCode: Long,
    val channel: UpdateChannel,
    val releaseNotes: String,
    val apkUrl: String,
    val apkSizeBytes: Long,
    val sha256: String
)

sealed class UpdateCheckResult {
    data class Available(val update: AvailableAppUpdate) : UpdateCheckResult()
    data object UpToDate : UpdateCheckResult()
    data class Failed(val message: String) : UpdateCheckResult()
}

/**
 * Public, read-only GitHub Releases client. It never needs a GitHub token.
 * A release is installable only when the APK has a trusted SHA-256 digest.
 */
class AppUpdateManager(private val context: Context) {
    private val client = OkHttpClient.Builder()
        .callTimeout(45, TimeUnit.SECONDS)
        .build()

    suspend fun checkForUpdate(channel: UpdateChannel): UpdateCheckResult = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url(RELEASES_URL)
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@withContext UpdateCheckResult.Failed("Release check failed (HTTP ${response.code}).")
                }
                val body = response.body?.string()
                    ?: return@withContext UpdateCheckResult.Failed("The release service returned an empty response.")
                val releases = JSONArray(body)
                val installedCode = installedVersionCode()
                val candidates = mutableListOf<AvailableAppUpdate>()

                for (index in 0 until releases.length()) {
                    val release = releases.optJSONObject(index) ?: continue
                    val isPrerelease = release.optBoolean("prerelease", false)
                    if (channel == UpdateChannel.STABLE && isPrerelease) continue

                    val notes = release.optString("body", "")
                    val code = VERSION_CODE_PATTERN.find(notes)?.groupValues?.getOrNull(1)?.toLongOrNull()
                        ?: continue
                    if (code <= installedCode) continue

                    val assets = release.optJSONArray("assets") ?: continue
                    for (assetIndex in 0 until assets.length()) {
                        val asset = assets.optJSONObject(assetIndex) ?: continue
                        val name = asset.optString("name", "")
                        if (!name.startsWith("ai-gdt-") || !name.endsWith(".apk")) continue
                        val url = asset.optString("browser_download_url", "")
                        val digest = asset.optString("digest", "")
                        val sha256 = digest.removePrefix("sha256:").lowercase()
                        if (!url.startsWith("https://") || !SHA256_PATTERN.matches(sha256)) continue

                        val channelForRelease = if (isPrerelease) UpdateChannel.BETA else UpdateChannel.STABLE
                        val versionName = name.removePrefix("ai-gdt-").removeSuffix(".apk")
                        candidates += AvailableAppUpdate(
                            versionName = versionName,
                            versionCode = code,
                            channel = channelForRelease,
                            releaseNotes = notes,
                            apkUrl = url,
                            apkSizeBytes = asset.optLong("size", 0L),
                            sha256 = sha256
                        )
                    }
                }

                val newest = candidates.maxByOrNull { it.versionCode }
                if (newest == null) UpdateCheckResult.UpToDate
                else UpdateCheckResult.Available(newest)
            }
        } catch (_: Exception) {
            UpdateCheckResult.Failed("Could not check for updates. Check your internet connection and try again.")
        }
    }

    suspend fun downloadAndVerify(update: AvailableAppUpdate): File = withContext(Dispatchers.IO) {
        require(update.apkUrl.startsWith("https://")) { "Only HTTPS update downloads are allowed." }
        val request = Request.Builder().url(update.apkUrl).build()
        client.newCall(request).execute().use { response ->
            check(response.isSuccessful) { "APK download failed (HTTP ${response.code})." }
            val body = response.body ?: error("The release server returned an empty APK.")
            val contentLength = body.contentLength()
            check(update.apkSizeBytes > 0L && update.apkSizeBytes <= MAX_APK_BYTES) { "The release APK size is invalid or exceeds the safety limit." }
            check(contentLength > 0L && contentLength <= MAX_APK_BYTES) { "The downloaded APK size is invalid or exceeds the safety limit." }
            check(contentLength == update.apkSizeBytes) { "Downloaded APK size does not match the release record." }
            val updateDirectory = File(context.cacheDir, "verified-updates").apply { mkdirs() }
            val target = File(updateDirectory, "ai-gdt-update-${update.versionCode}.apk")
            try {
                body.byteStream().use { input ->
                    target.outputStream().use { output -> input.copyTo(output) }
                }
                check(target.length() == update.apkSizeBytes) { "Downloaded APK is incomplete." }
                val actualDigest = sha256(target)
                check(actualDigest.equals(update.sha256, ignoreCase = true)) {
                    "APK integrity verification failed. Installation was blocked."
                }
                val packageInfo = context.packageManager.getPackageArchiveInfo(target.absolutePath, 0)
                    ?: error("The downloaded file is not a valid Android package.")
                check(packageInfo.packageName == context.packageName) {
                    "The update package identity does not match this AI GDT installation."
                }
                check(packageInfo.versionCode.toLong() > installedVersionCode()) {
                    "The downloaded APK is not a newer version."
                }
                target
            } catch (error: Exception) {
                target.delete()
                throw error
            }
        }
    }

    fun installerIntent(apkFile: File): Intent {
        val uri: Uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, APK_MIME_TYPE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    fun canInstallPackages(): Boolean =
        context.packageManager.canRequestPackageInstalls()

    fun unknownSourcesSettingsIntent(): Intent =
        Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
            data = Uri.parse("package:${context.packageName}")
        }

    private fun installedVersionCode(): Long {
        @Suppress("DEPRECATION")
        return context.packageManager.getPackageInfo(context.packageName, 0).versionCode.toLong()
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    companion object {
        private const val RELEASES_URL =
            "https://api.github.com/repos/mrianchi-wq/Ai-GDT-version-2/releases?per_page=30"
        private const val APK_MIME_TYPE = "application/vnd.android.package-archive"
        private const val MAX_APK_BYTES = 150L * 1024L * 1024L
        private val VERSION_CODE_PATTERN = Regex("Android versionCode:\\s*(\\d+)")
        private val SHA256_PATTERN = Regex("^[a-f0-9]{64}$")
    }
}
