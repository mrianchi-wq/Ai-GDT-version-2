package com.aigdt.companion.network

import com.aigdt.companion.BuildConfig
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.RoundRecordPayload
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/**
 * AI GDT Data Engine Client
 * Seamlessly connects the Android Companion to the AI GDT backend database and analytical engine.
 * Transmits recorded and observed outcomes according to session data schema.
 */
class AiGdtDataEngineClient(
    private var baseUrl: String = if (BuildConfig.DEBUG) "http://10.0.2.2:3000" else ""
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    private val gson = Gson()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun updateBaseUrl(url: String) {
        val normalized = url.trim().trimEnd('/')
        baseUrl = if (normalized.startsWith("https://") ||
            (BuildConfig.DEBUG && normalized.startsWith("http://"))
        ) normalized else ""
    }

    suspend fun pingHealth(): Boolean = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("$baseUrl/api/health")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                response.isSuccessful
            }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun recordRound(
        sessionId: String,
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float?
    ): Boolean = withContext(Dispatchers.IO) {
        try {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            val isoTimestamp = sdf.format(Date())

            val payloadMap = mapOf(
                "result" to outcome.name,
                "timestamp" to isoTimestamp,
                "source" to source.name,
                "recognitionStatus" to recognitionStatus.name,
                "confidenceScore" to confidence
            )

            val body = gson.toJson(payloadMap).toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url("$baseUrl/api/sessions/$sessionId/rounds")
                .post(body)
                .build()

            client.newCall(request).execute().use { response ->
                response.isSuccessful
            }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun undoLastRound(sessionId: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("$baseUrl/api/sessions/$sessionId/undo")
                .post("{}".toRequestBody(jsonMediaType))
                .build()

            client.newCall(request).execute().use { response ->
                response.isSuccessful
            }
        } catch (_: Exception) {
            false
        }
    }

    suspend fun clearSession(sessionId: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("$baseUrl/api/sessions/$sessionId/clear")
                .post("{}".toRequestBody(jsonMediaType))
                .build()

            client.newCall(request).execute().use { response ->
                response.isSuccessful
            }
        } catch (_: Exception) {
            false
        }
    }
}
