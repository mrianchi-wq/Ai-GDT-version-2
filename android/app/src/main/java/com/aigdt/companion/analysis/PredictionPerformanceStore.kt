package com.aigdt.companion.analysis

import android.content.Context
import com.aigdt.companion.model.PredictionPerformance
import com.google.gson.Gson

/**
 * Persists pre-result prediction performance records per session ID across
 * service restarts so accuracy reflects cumulative verified history.
 */
class PredictionPerformanceStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val gson = Gson()

    @Synchronized
    fun read(sessionId: String): PredictionPerformance {
        if (sessionId.isBlank()) return PredictionPerformance()
        val json = prefs.getString(keyFor(sessionId), null) ?: return PredictionPerformance()
        return runCatching {
            gson.fromJson(json, PredictionPerformance::class.java) ?: PredictionPerformance()
        }.getOrDefault(PredictionPerformance())
    }

    @Synchronized
    fun write(sessionId: String, performance: PredictionPerformance) {
        if (sessionId.isBlank()) return
        prefs.edit().putString(keyFor(sessionId), gson.toJson(performance)).apply()
    }

    @Synchronized
    fun clear(sessionId: String) {
        if (sessionId.isBlank()) return
        prefs.edit().remove(keyFor(sessionId)).apply()
    }

    private fun keyFor(sessionId: String): String = "perf_$sessionId"

    companion object {
        private const val PREFS_NAME = "ai_gdt_prediction_perf_v1"
    }
}
