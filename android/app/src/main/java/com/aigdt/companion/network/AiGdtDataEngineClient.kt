package com.aigdt.companion.network

import android.content.Context
import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.StoredRound
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

data class SessionHydrationResult(
    val sessionId: String,
    val rounds: List<StoredRound>,
    val analysis: AnalysisSnapshot?
)

/**
 * Authenticated Android companion client.
 *
 * Each installation receives an isolated guest workspace from /api/auth/me.
 * The bearer token and its private session ID are stored encrypted via
 * [SecureTokenStore] and are never placed in URLs or logs.
 */
class AiGdtDataEngineClient(
    context: Context,
    defaultBaseUrl: String = "http://10.0.2.2:3000"
) {
    private val appContext = context.applicationContext
    private val secureTokenStore = SecureTokenStore(appContext)
    private val clientPrefs = appContext.getSharedPreferences(CLIENT_PREFS, Context.MODE_PRIVATE)
    private var baseUrl: String =
        (clientPrefs.getString(KEY_BASE_URL, null) ?: defaultBaseUrl).trimEnd('/')

    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val gson = Gson()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private data class AuthSession(val token: String, val sessionId: String)

    fun currentBaseUrl(): String = baseUrl

    fun updateBaseUrl(url: String) {
        val normalized = url.trim().trimEnd('/')
        if (normalized.isEmpty()) return
        if (normalized != baseUrl) {
            secureTokenStore.clearAll()
            baseUrl = normalized
            clientPrefs.edit().putString(KEY_BASE_URL, normalized).apply()
        }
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

            var authExpired = false
            val existingSessionId = client.newCall(sessionsRequest).execute().use { response ->
                if (response.code == 401) {
                    authExpired = true
                    return@use null
                }
                if (!response.isSuccessful) return@use null
                val body = response.body?.string() ?: return@use null
                val sessions = JSONObject(body).optJSONArray("sessions")
                if (sessions != null && sessions.length() > 0) {
                    sessions.getJSONObject(0).optString("sessionId").takeIf { it.isNotBlank() }
                } else {
                    null
                }
            }

            if (authExpired && !forceRefresh) {
                return ensureSessionBlocking(forceRefresh = true)
            }
            if (authExpired) return null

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

    private fun executeGetForSessionJson(path: (String) -> String): JSONObject? {
        var auth = ensureSessionBlocking() ?: return null

        fun buildRequest(session: AuthSession): Request {
            return Request.Builder()
                .url("$baseUrl${path(session.sessionId)}")
                .header("Authorization", "Bearer ${session.token}")
                .get()
                .build()
        }

        return try {
            var response = client.newCall(buildRequest(auth)).execute()
            if (response.code == 401) {
                response.close()
                auth = ensureSessionBlocking(forceRefresh = true) ?: return null
                response = client.newCall(buildRequest(auth)).execute()
            } else if (response.code == 404) {
                response.close()
                secureTokenStore.clearSessionId()
                auth = ensureSessionBlocking() ?: return null
                response = client.newCall(buildRequest(auth)).execute()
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

    private fun executeForActiveSession(bodyJson: String, path: (String) -> String): Boolean {
        return executeForActiveSessionJson(bodyJson, path) != null
    }

    private fun executeForActiveSessionJson(
        bodyJson: String,
        path: (String) -> String
    ): JSONObject? {
        var auth = ensureSessionBlocking() ?: return null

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
                auth = ensureSessionBlocking(forceRefresh = true) ?: return null
                response = client.newCall(buildRequest(auth)).execute()
            } else if (response.code == 404) {
                response.close()
                secureTokenStore.clearSessionId()
                auth = ensureSessionBlocking() ?: return null
                response = client.newCall(buildRequest(auth)).execute()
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

    suspend fun fetchSessionSnapshot(): SessionHydrationResult? = withContext(Dispatchers.IO) {
        val response = executeGetForSessionJson { id -> "/api/sessions/$id" } ?: return@withContext null
        parseHydrationResponse(response)
    }

    suspend fun createNewSession(name: String? = null): SessionHydrationResult? = withContext(Dispatchers.IO) {
        val auth = ensureSessionBlocking() ?: return@withContext null
        try {
            val payload = gson.toJson(mapOf("name" to (name?.trim()?.takeIf { it.isNotEmpty() } ?: "Live Companion Session")))
                .toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url("$baseUrl/api/sessions")
                .header("Authorization", "Bearer ${auth.token}")
                .post(payload)
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string() ?: return@withContext null
                val result = parseHydrationResponse(JSONObject(body)) ?: return@withContext null
                secureTokenStore.writeSessionId(result.sessionId)
                result
            }
        } catch (_: Exception) {
            null
        }
    }

    suspend fun switchToSession(targetSessionId: String): SessionHydrationResult? = withContext(Dispatchers.IO) {
        val cleanId = targetSessionId.trim()
        if (cleanId.isEmpty()) return@withContext null
        val auth = ensureSessionBlocking() ?: return@withContext null
        try {
            val request = Request.Builder()
                .url("$baseUrl/api/sessions/$cleanId")
                .header("Authorization", "Bearer ${auth.token}")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string() ?: return@withContext null
                val result = parseHydrationResponse(JSONObject(body)) ?: return@withContext null
                secureTokenStore.writeSessionId(result.sessionId)
                result
            }
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Records a round and returns the server's freshly computed ten-module analysis.
     * A failed request or malformed analysis returns null; callers must not reuse a stale candidate as new.
     */
    @Suppress("UNUSED_PARAMETER")
    suspend fun recordRoundWithAnalysis(
        sessionId: String,
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float?,
        dragonCard: String? = null,
        tigerCard: String? = null
    ): AnalysisSnapshot? = withContext(Dispatchers.IO) {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        val isoTimestamp = sdf.format(Date())
        val payloadMap = mutableMapOf<String, Any?>(
            "result" to outcome.name,
            "timestamp" to isoTimestamp,
            "source" to source.name,
            "recognitionStatus" to recognitionStatus.name,
            "confidenceScore" to confidence
        )
        if (!dragonCard.isNullOrBlank()) payloadMap["dragonCard"] = dragonCard
        if (!tigerCard.isNullOrBlank()) payloadMap["tigerCard"] = tigerCard

        val response = executeForActiveSessionJson(
            bodyJson = gson.toJson(payloadMap),
            path = { id -> "/api/sessions/$id/rounds" }
        ) ?: return@withContext null

        parseAnalysisSnapshot(response.optJSONObject("analysis"))
    }

    @Suppress("UNUSED_PARAMETER")
    suspend fun undoLastRoundWithSnapshot(sessionId: String): SessionHydrationResult? = withContext(Dispatchers.IO) {
        val response = executeForActiveSessionJson(
            bodyJson = "{}",
            path = { id -> "/api/sessions/$id/undo" }
        ) ?: return@withContext null
        parseHydrationResponse(response)
    }

    private fun parseHydrationResponse(response: JSONObject): SessionHydrationResult? {
        val sessionObj = response.optJSONObject("session") ?: return null
        val sid = sessionObj.optString("sessionId").takeIf { it.isNotBlank() } ?: return null
        val roundsArray = sessionObj.optJSONArray("rounds") ?: JSONArray()
        val parsedRounds = mutableListOf<StoredRound>()

        for (i in 0 until roundsArray.length()) {
            val item = roundsArray.optJSONObject(i) ?: continue
            val outcome = runCatching { Outcome.valueOf(item.optString("result")) }.getOrNull() ?: continue
            val source = runCatching { RecordSource.valueOf(item.optString("source")) }
                .getOrDefault(RecordSource.MANUAL)
            val recStatus = runCatching { RecognitionStatus.valueOf(item.optString("recognitionStatus")) }
                .getOrDefault(RecognitionStatus.MANUAL_ENTRY)
            val conf = item.optDouble("confidenceScore", 0.0).toFloat().takeIf { it.isFinite() } ?: 0f
            val dCard = item.optString("dragonCard").takeIf { it.isNotBlank() }
            val tCard = item.optString("tigerCard").takeIf { it.isNotBlank() }

            parsedRounds.add(
                StoredRound(
                    roundNumber = item.optInt("roundNumber", i + 1),
                    outcome = outcome,
                    source = source,
                    recognitionStatus = recStatus,
                    confidence = conf,
                    dragonCard = dCard,
                    tigerCard = tCard
                )
            )
        }

        val analysis = parseAnalysisSnapshot(response.optJSONObject("analysis"))
        return SessionHydrationResult(
            sessionId = sid,
            rounds = parsedRounds,
            analysis = analysis
        )
    }

    private fun parseAnalysisSnapshot(analysisRoot: JSONObject?): AnalysisSnapshot? {
        val nextRound = analysisRoot?.optJSONObject("nextRound") ?: return null
        val rawDragon = nextRound.optDouble("dragonSignalPct", Double.NaN)
        val rawTiger = nextRound.optDouble("tigerSignalPct", Double.NaN)
        val rawTie = nextRound.optDouble("tieSignalPct", Double.NaN)
        val rawValues = listOf(rawDragon, rawTiger, rawTie)
        if (rawValues.any { !it.isFinite() || it < 0.0 }) return null
        val total = rawValues.sum()
        if (!total.isFinite() || total <= 0.0) return null

        val dragon = (rawDragon / total * 100.0).toFloat()
        val tiger = (rawTiger / total * 100.0).toFloat()
        val tie = (100f - dragon - tiger).coerceAtLeast(0f)
        if (listOf(dragon, tiger, tie).any { !it.isFinite() || it < 0f }) return null

        val strength = nextRound.optDouble("confidenceScore", 0.0).toFloat()
        val factorsArray = nextRound.optJSONArray("mainFactors")
        val factors = buildList {
            if (factorsArray != null) {
                for (i in 0 until factorsArray.length()) {
                    val text = factorsArray.optString(i)
                    if (text.isNotBlank()) add(text)
                }
            }
        }
        val consensusSummary = nextRound.optJSONObject("moduleAgreement")?.optString("summary", "").orEmpty()

        return AnalysisSnapshot(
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
            ),
            isConflicted = nextRound.optBoolean("isConflicted", false),
            evidenceLimitationNote = nextRound.optString("evidenceLimitationNote", ""),
            mainFactors = factors,
            consensusSummary = consensusSummary
        )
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

    fun isOwnerAuthenticated(): Boolean =
        secureTokenStore.readRole() == ROLE_OWNER_ADMIN && !secureTokenStore.readToken().isNullOrBlank()

    suspend fun authenticateOwner(email: String, adminAccessKey: String): Result<String> = withContext(Dispatchers.IO) {
        val cleanEmail = email.trim()
        val cleanKey = adminAccessKey.trim()
        if (cleanEmail.isBlank() || cleanKey.isBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Email and access key are required"))
        }
        try {
            val payload = gson.toJson(
                mapOf(
                    "email" to cleanEmail,
                    "displayName" to "AI GDT Master Owner",
                    "adminAccessKey" to cleanKey
                )
            ).toRequestBody(jsonMediaType)
            val request = Request.Builder()
                .url("$baseUrl/api/auth/login")
                .post(payload)
                .build()
            client.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                val json = runCatching { JSONObject(body) }.getOrNull()
                if (!response.isSuccessful) {
                    val message = json?.optString("message").takeUnless { it.isNullOrBlank() }
                        ?: "Owner authentication failed (${response.code})"
                    return@withContext Result.failure(IllegalStateException(message))
                }
                val token = json?.optString("token").orEmpty()
                val userObj = json?.optJSONObject("user")
                val role = userObj?.optString("role").orEmpty()
                val resolvedEmail = userObj?.optString("email").orEmpty()
                if (token.isBlank() || role != ROLE_OWNER_ADMIN) {
                    return@withContext Result.failure(IllegalStateException("Owner privileges were not granted"))
                }
                secureTokenStore.clearAll()
                secureTokenStore.writeToken(token)
                secureTokenStore.writeRole(role)
                Result.success(resolvedEmail.ifBlank { cleanEmail })
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun lockOwnerMode(): Boolean = withContext(Dispatchers.IO) {
        val token = secureTokenStore.readToken()
        try {
            if (!token.isNullOrBlank()) {
                val request = Request.Builder()
                    .url("$baseUrl/api/auth/logout-admin")
                    .header("Authorization", "Bearer $token")
                    .post("{}".toRequestBody(jsonMediaType))
                    .build()
                client.newCall(request).execute().close()
            }
        } catch (_: Exception) {
            // Fall through and clear local credentials regardless of network reachability
        }
        secureTokenStore.clearAll()
        true
    }

    private companion object {
        const val CLIENT_PREFS = "ai_gdt_client_prefs"
        const val KEY_BASE_URL = "backend_base_url"
        const val ROLE_OWNER_ADMIN = "OWNER_ADMIN"
    }
}
