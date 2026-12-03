package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * B's card-knowledge reasoning profile.
 * Uses smoothed empirical outcome frequencies as a separate evidence stream.
 */
internal object CardReasoningEngine {
    fun decide(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val outcomes = Outcome.values().toList()
        val prior = outcomes.associateWith { (aShare(a, it)).coerceAtLeast(0f) }
        val n = cards?.totalRounds ?: 0
        val posterior = outcomes.associateWith { outcome ->
            val count = (cards?.outcomeCounts?.get(outcome) ?: 0).toFloat()
            // Laplace smoothing avoids treating an unseen outcome as impossible.
            if (n <= 0) prior.getValue(outcome)
            else ((count + 1f) / (n + 3f)) * 100f
        }
        val combined = outcomes.associateWith { outcome ->
            if (n < 6) prior.getValue(outcome) * 0.8f + a.analyticalStrength * 0.2f
            else prior.getValue(outcome) * 0.55f + posterior.getValue(outcome) * 0.30f + a.analyticalStrength * 0.15f
        }
        val winner = combined.maxByOrNull { it.value }?.key ?: return null to 0f
        val ordered = combined.values.sortedDescending()
        val margin = (ordered.firstOrNull() ?: 0f) - (ordered.getOrNull(1) ?: 0f)
        if (margin < 1.5f && n < 6) return null to 0f
        val confidence = (combined.getValue(winner) * 0.75f + margin * 0.25f).coerceIn(1f, 85f)
        return winner to confidence
    }

    private fun aShare(a: AnalysisSnapshot, outcome: Outcome): Float = when (outcome) {
        Outcome.DRAGON -> a.dragonModelShare
        Outcome.TIGER -> a.tigerModelShare
        Outcome.TIE -> a.tieModelShare
    }
}