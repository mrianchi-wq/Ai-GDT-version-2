package com.aigdt.companion.network

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.RoundRecordPayload
import com.aigdt.companion.model.StoredRound
import com.aigdt.companion.model.BackendSessionSnapshot
import com.aigdt.companion.model.NextRoundAnalysisSnapshot
import com.google.gson.Gson
import com.google.gson.JsonParser
import com.google.gson.JsonObject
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
    private var baseUrl: String = "http://10.0.2.2:3000"
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    private val gson = Gson()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun updateBaseUrl(url: String) {
        baseUrl = url.trimEnd('/')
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

    /**
     * Restore the selected session's real stored outcomes so the overlay does not
     * restart with empty counters after the app/service is relaunched.
     * Returns null on network/API failure; an empty list is a valid empty session.
     */
    suspend fun fetchSessionSnapshot(sessionId: String): BackendSessionSnapshot? = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("$baseUrl/api/sessions/$sessionId")
                .get()
                .build()
            val call = client.newCall(request)
            call.timeout().timeout(8, TimeUnit.SECONDS)
            call.execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string() ?: return@withContext null
                val root = JsonParser.parseString(body).asJsonObject
                val session = root.getAsJsonObject("session") ?: return@withContext null
                val rounds = session.getAsJsonArray("rounds")?.mapNotNull { element ->
                    runCatching {
                        val item = element.asJsonObject
                        val outcome = Outcome.valueOf(item.get("result").asString)
                        val source = item.get("source")?.takeUnless { it.isJsonNull }?.asString
                            ?.let { runCatching { RecordSource.valueOf(it) }.getOrNull() }
                            ?: RecordSource.MANUAL
                        val status = item.get("recognitionStatus")?.takeUnless { it.isJsonNull }?.asString
                            ?.let { runCatching { RecognitionStatus.valueOf(it) }.getOrNull() }
                            ?: RecognitionStatus.MANUAL_ENTRY
                        val confidence = item.get("confidenceScore")?.takeUnless { it.isJsonNull }?.asFloat
                        StoredRound(outcome, source, status, confidence)
                    }.getOrNull()
                } ?: emptyList()
                BackendSessionSnapshot(rounds, parseNextRoundAnalysis(root))
            }
        } catch (_: Exception) {
            null
        }
    }

    suspend fun fetchSessionRounds(sessionId: String): List<StoredRound>? =
        fetchSessionSnapshot(sessionId)?.rounds

    /**
     * Record the just-finished round and return the backend's fresh next-round
     * analysis from the same response. This ensures the overlay never displays
     * a stale signal from before the latest result.
     */
    suspend fun recordRoundAndFetchNextAnalysis(
        sessionId: String,
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float?
    ): NextRoundAnalysisSnapshot? = withContext(Dispatchers.IO) {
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
                if (!response.isSuccessful) return@withContext null
                val responseBody = response.body?.string() ?: return@withContext null
                parseNextRoundAnalysis(JsonParser.parseString(responseBody).asJsonObject)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun parseNextRoundAnalysis(root: JsonObject): NextRoundAnalysisSnapshot? {
        val next = root.getAsJsonObject("analysis")?.getAsJsonObject("nextRound") ?: return null
        val agreement = next.getAsJsonObject("moduleAgreement")
        val factors = next.getAsJsonArray("mainFactors")?.mapNotNull { item ->
            runCatching { item.asString }.getOrNull()
        } ?: emptyList()
        return NextRoundAnalysisSnapshot(
            dragonSignalPct = next.number("dragonSignalPct"),
            tigerSignalPct = next.number("tigerSignalPct"),
            tieSignalPct = next.number("tieSignalPct"),
            leadingSignal = next.string("leadingSignal", "INSUFFICIENT DATA"),
            confidenceScore = next.number("confidenceScore"),
            confidenceLabel = next.string("confidenceLabel", "INSUFFICIENT DATA"),
            roundsAnalyzed = next.integer("roundsAnalyzed"),
            isEvidenceLimited = next.boolean("isEvidenceLimited", true),
            evidenceLimitationNote = next.string("evidenceLimitationNote", "Evidence is insufficient."),
            isConflicted = next.boolean("isConflicted", false),
            conflictPenaltyApplied = next.number("conflictPenaltyApplied"),
            mainFactors = factors,
            consensusLevel = agreement?.string("consensusLevel", "INSUFFICIENT DATA") ?: "INSUFFICIENT DATA",
            consensusSummary = agreement?.string("summary", "No module consensus data.") ?: "No module consensus data."
        )
    }

    private fun JsonObject.number(key: String): Float =
        get(key)?.takeUnless { it.isJsonNull }?.asFloat ?: 0f

    private fun JsonObject.integer(key: String): Int =
        get(key)?.takeUnless { it.isJsonNull }?.asInt ?: 0

    private fun JsonObject.boolean(key: String, default: Boolean): Boolean =
        get(key)?.takeUnless { it.isJsonNull }?.asBoolean ?: default

    private fun JsonObject.string(key: String, default: String): String =
        get(key)?.takeUnless { it.isJsonNull }?.asString ?: default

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
