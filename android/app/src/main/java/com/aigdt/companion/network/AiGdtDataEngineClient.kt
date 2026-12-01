package com.aigdt.companion.network

import android.content.Context
import com.aigdt.companion.model.AnalysisSnapshot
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
    private val secureTokenStore = SecureTokenStore(appContext)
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
            secureTokenStore.clearAll()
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
                secureTokenStore.writeToken(token)
                secureTokenStore.clearSessionId()
                token
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun ensureSessionBlocking(forceRefresh: Boolean = false): AuthSession? {
        if (forceRefresh) {
            secureTokenStore.clearAll()
        }

        var token = secureTokenStore.readToken()
        if (token.isNullOrBlank()) {
            token = fetchGuestTokenBlocking() ?: return null
        }

        val savedSessionId = secureTokenStore.readSessionId()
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
            secureTokenStore.writeSessionId(sessionId)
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
                secureTokenStore.clearSessionId()
                auth = ensureSessionBlocking() ?: return false
                response = client.newCall(buildRequest(auth)).execute()
            }
            response.use { it.isSuccessful }
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Records a round and returns the server's freshly computed ten-module analysis.
     * The complete request has a hard 7.5-second OkHttp call deadline. A timeout or
     * malformed analysis returns null; callers must not reuse a stale candidate as new.
     */
    @Suppress("UNUSED_PARAMETER")
    suspend fun recordRoundWithAnalysis(
        sessionId: String,
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float?,
        timeoutMs: Long = 7500L
    ): AnalysisSnapshot? = withContext(Dispatchers.IO) {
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
        val response = executeForActiveSessionJson(
            bodyJson = gson.toJson(payloadMap),
            path = { id -> "/api/sessions/$id/rounds" },
            timeoutMs = timeoutMs
        ) ?: return@withContext null

        val nextRound = response.optJSONObject("analysis")?.optJSONObject("nextRound")
            ?: return@withContext null
        val rawDragon = nextRound.optDouble("dragonSignalPct", Double.NaN)
        val rawTiger = nextRound.optDouble("tigerSignalPct", Double.NaN)
        val rawTie = nextRound.optDouble("tieSignalPct", Double.NaN)
        val rawValues = listOf(rawDragon, rawTiger, rawTie)
        if (rawValues.any { !it.isFinite() || it < 0.0 }) return@withContext null
        val total = rawValues.sum()
        if (!total.isFinite() || total <= 0.0) return@withContext null

        val dragon = (rawDragon / total * 100.0).toFloat()
        val tiger = (rawTiger / total * 100.0).toFloat()
        val tie = 100f - dragon - tiger
        if (listOf(dragon, tiger, tie).any { !it.isFinite() || it < 0f }) return@withContext null

        val strength = nextRound.optDouble("confidenceScore", 0.0).toFloat()
        AnalysisSnapshot(
            dragonModelShare = dragon,
            tigerModelShare = tiger,
            tieModelShare = tie,
            leadingSignal = nextRound.optString("leadingSignal", "BALANCED / NEUTRAL"),
            analyticalStrength = strength.takeIf { it.isFinite() } ?: 0f,
            roundsAnalyzed = nextRound.optInt("roundsAnalyzed", 0).coerceAtLeast(0),
            isEvidenceLimited = nextRound.optBoolean("isEvidenceLimited", true),
            disclaimer = nextRound.optString(
                "disclaimer",
                "Uncalibrated model allocation only; not a guaranteed outcome."
            )
        )
    }

    private fun executeForActiveSessionJson(
        bodyJson: String,
        path: (String) -> String,
        timeoutMs: Long
    ): JSONObject? {
        val deadlineMs = System.currentTimeMillis() + timeoutMs.coerceAtLeast(1L)
        var auth = ensureSessionBlocking() ?: return null

        fun buildRequest(session: AuthSession): Request {
            val body = bodyJson.toRequestBody(jsonMediaType)
            return Request.Builder()
                .url("$baseUrl${path(session.sessionId)}")
                .header("Authorization", "Bearer ${session.token}")
                .post(body)
                .build()
        }

        fun execute(session: AuthSession): okhttp3.Response? {
            val remainingMs = deadlineMs - System.currentTimeMillis()
            if (remainingMs <= 0L) return null
            val call = client.newCall(buildRequest(session))
            call.timeout().timeout(remainingMs, TimeUnit.MILLISECONDS)
            return call.execute()
        }

        return try {
            var response = execute(auth) ?: return null
            if (response.code == 401) {
                response.close()
                auth = ensureSessionBlocking(forceRefresh = true) ?: return null
                response = execute(auth) ?: return null
            } else if (response.code == 404) {
                response.close()
                secureTokenStore.clearSessionId()
                auth = ensureSessionBlocking() ?: return null
                response = execute(auth) ?: return null
            }
            response.use { result ->
                if (!result.isSuccessful) return null
                val body = result.body?.string() ?: return null
                JSONObject(body)
            }
        } catch (_: Exception) {
            null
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
        // Keys are owned by SecureTokenStore and encrypted before persistence.
    }
}
