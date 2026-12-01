package com.aigdt.companion.network

import android.content.Context
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/**
 * Authenticated Android companion client.
 *
 * Each installation receives an isolated guest workspace from /api/auth/me.
 * The bearer token and its private session ID are stored in app-private
 * SharedPreferences and are never placed in URLs or logs.
 */
class AiGdtDataEngineClient(
    context: Context,
    private var baseUrl: String = "http://10.0.2.2:3000"
) {
    private val appContext = context.applicationContext
    private val preferences = appContext.getSharedPreferences("ai_gdt_backend_auth", Context.MODE_PRIVATE)
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    private val gson = Gson()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private data class AuthSession(val token: String, val sessionId: String)

    fun updateBaseUrl(url: String) {
        val normalized = url.trimEnd('/')
        if (normalized != baseUrl) {
            preferences.edit()
                .remove(KEY_TOKEN)
                .remove(KEY_SESSION_ID)
                .apply()
        }
        baseUrl = normalized
    }

    suspend fun ensureSessionId(): String? = withContext(Dispatchers.IO) {
        ensureSessionBlocking()?.sessionId
    }

    private fun fetchGuestTokenBlocking(): String? {
        return try {
            val request = Request.Builder()
                .url("$baseUrl/api/auth/me")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null
                val body = response.body?.string() ?: return null
                val token = JSONObject(body).optString("token").takeIf { it.isNotBlank() } ?: return null
                preferences.edit()
                    .putString(KEY_TOKEN, token)
                    .remove(KEY_SESSION_ID)
                    .apply()
                token
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun ensureSessionBlocking(forceRefresh: Boolean = false): AuthSession? {
        if (forceRefresh) {
            preferences.edit().remove(KEY_TOKEN).remove(KEY_SESSION_ID).apply()
        }

        var token = preferences.getString(KEY_TOKEN, null)
        if (token.isNullOrBlank()) {
            token = fetchGuestTokenBlocking() ?: return null
        }

        val savedSessionId = preferences.getString(KEY_SESSION_ID, null)
        if (!savedSessionId.isNullOrBlank()) {
            return AuthSession(token, savedSessionId)
        }

        return try {
            val sessionsRequest = Request.Builder()
                .url("$baseUrl/api/sessions")
                .header("Authorization", "Bearer $token")
                .get()
                .build()

            val existingSessionId = client.newCall(sessionsRequest).execute().use { response ->
                if (response.code == 401) return ensureSessionBlocking(forceRefresh = true)
                if (!response.isSuccessful) return null
                val body = response.body?.string() ?: return null
                val sessions = JSONObject(body).optJSONArray("sessions")
                if (sessions != null && sessions.length() > 0) {
                    sessions.getJSONObject(0).optString("sessionId").takeIf { it.isNotBlank() }
                } else {
                    null
                }
            }

            val sessionId = existingSessionId ?: createSessionBlocking(token) ?: return null
            preferences.edit().putString(KEY_SESSION_ID, sessionId).apply()
            AuthSession(token, sessionId)
        } catch (_: Exception) {
            null
        }
    }

    private fun createSessionBlocking(token: String): String? {
        return try {
            val body = gson.toJson(mapOf("name" to "Android Companion Session"))
                .toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url("$baseUrl/api/sessions")
                .header("Authorization", "Bearer $token")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                if (response.code == 401) return null
                if (!response.isSuccessful) return null
                val responseBody = response.body?.string() ?: return null
                JSONObject(responseBody).optJSONObject("session")
                    ?.optString("sessionId")
                    ?.takeIf { it.isNotBlank() }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun executeForActiveSession(bodyJson: String, path: (String) -> String): Boolean {
        var auth = ensureSessionBlocking() ?: return false

        fun buildRequest(session: AuthSession): Request {
            val body = bodyJson.toRequestBody(jsonMediaType)
            return Request.Builder()
                .url("$baseUrl${path(session.sessionId)}")
                .header("Authorization", "Bearer ${session.token}")
                .post(body)
                .build()
        }

        return try {
            var response = client.newCall(buildRequest(auth)).execute()
            if (response.code == 401) {
                response.close()
                auth = ensureSessionBlocking(forceRefresh = true) ?: return false
                response = client.newCall(buildRequest(auth)).execute()
            } else if (response.code == 404) {
                response.close()
                preferences.edit().remove(KEY_SESSION_ID).apply()
                auth = ensureSessionBlocking() ?: return false
                response = client.newCall(buildRequest(auth)).execute()
            }
            response.use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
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

    @Suppress("UNUSED_PARAMETER")
    suspend fun recordRound(
        sessionId: String,
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float?
    ): Boolean = withContext(Dispatchers.IO) {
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

        executeForActiveSession(gson.toJson(payloadMap)) { id ->
            "/api/sessions/$id/rounds"
        }
    }

    @Suppress("UNUSED_PARAMETER")
    suspend fun undoLastRound(sessionId: String): Boolean = withContext(Dispatchers.IO) {
        executeForActiveSession("{}") { id -> "/api/sessions/$id/undo" }
    }

    @Suppress("UNUSED_PARAMETER")
    suspend fun clearSession(sessionId: String): Boolean = withContext(Dispatchers.IO) {
        executeForActiveSession("{}") { id -> "/api/sessions/$id/clear" }
    }

    private companion object {
        const val KEY_TOKEN = "backend_session_token"
        const val KEY_SESSION_ID = "backend_session_id"
    }
}
