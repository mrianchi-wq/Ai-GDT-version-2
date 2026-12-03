package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * C's temporal reasoning profile.
 * Evaluates temporal/factor support separately from the current model-share leader.
 */
internal object TemporalReasoningEngine {
    fun decide(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val candidates = Outcome.values().associateWith { outcome ->
            val share = when (outcome) {
                Outcome.DRAGON -> a.dragonModelShare
                Outcome.TIGER -> a.tigerModelShare
                Outcome.TIE -> a.tieModelShare
            }
            val temporalMentions = a.mainFactors.count { it.contains(outcome.name, true) }
            val historyRate = cards?.takeIf { it.totalRounds >= 8 }?.let {
                (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            }
            val persistence = if (historyRate == null) 0f else (historyRate - 33.33f) * 0.12f
            share * 0.62f + a.analyticalStrength * 0.23f +
                temporalMentions.coerceAtMost(4) * 2f + persistence
        }
        val winner = candidates.maxByOrNull { it.value }?.key ?: return null to 0f
        val ranked = candidates.values.sortedDescending()
        val margin = (ranked.firstOrNull() ?: 0f) - (ranked.getOrNull(1) ?: 0f)
        val explicitSignal = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        if (margin < 1.2f && explicitSignal == null) return null to 0f
        val confidence = (candidates.getValue(winner) * 0.82f + margin * 0.18f -
            if (a.isConflicted) 5f else 0f).coerceIn(1f, 85f)
        return winner to confidence
    }
}