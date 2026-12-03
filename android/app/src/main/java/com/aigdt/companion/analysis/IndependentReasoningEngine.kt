package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * E's independent one-vs-rest reasoning profile.
 * Scores each outcome against the alternatives rather than relying on a single
 * directional label. It abstains when the evidence margin is too small.
 */
internal object IndependentReasoningEngine {
    fun decide(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val evidence = Outcome.values().associateWith { outcome ->
            val share = when (outcome) {
                Outcome.DRAGON -> a.dragonModelShare
                Outcome.TIGER -> a.tigerModelShare
                Outcome.TIE -> a.tieModelShare
            }
            val historyRate = cards?.takeIf { it.totalRounds >= 8 }?.let {
                (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            }
            val historyTerm = if (historyRate == null) 0f else (historyRate - 33.33f) * 0.20f
            share * 0.70f + a.analyticalStrength * 0.20f + historyTerm
        }
        val ranked = evidence.entries.sortedByDescending { it.value }
        val first = ranked.firstOrNull() ?: return null to 0f
        val second = ranked.getOrNull(1)?.value ?: 0f
        val margin = first.value - second
        if (margin < 2.0f) return null to 0f
        val confidence = (first.value * 0.75f + margin * 0.25f -
            if (a.isConflicted) 6f else 0f).coerceIn(1f, 85f)
        return first.key to confidence
    }
}