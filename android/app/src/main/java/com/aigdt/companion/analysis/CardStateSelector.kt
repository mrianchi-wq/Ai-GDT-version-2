package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * B track: card-history state selector. It blends model evidence with verified
 * completed-card outcome frequency, while refusing low-sample card histories.
 */
internal object CardStateSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        if (cards == null || cards.totalRounds < 8) return null to 0f
        val counts = Outcome.values().associateWith { cards.outcomeCounts[it] ?: 0 }
        val total = counts.values.sum().toFloat()
        if (total <= 0f) return null to 0f
        val empirical = counts.mapValues { it.value / total * 100f }
        val model = mapOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        )
        val fused = Outcome.values().associateWith { outcome ->
            model.getValue(outcome) * 0.60f + empirical.getValue(outcome) * 0.40f
        }
        val winner = fused.maxByOrNull { it.value } ?: return null to 0f
        val margin = winner.value - (fused.filterKeys { it != winner.key }.values.maxOrNull() ?: 0f)
        if (margin < 4f || a.isConflicted && a.analyticalStrength < 25f) return null to 0f
        val signalMatches = when (winner.key) {
            Outcome.DRAGON -> a.leadingSignal == "DRAGON LEAN"
            Outcome.TIGER -> a.leadingSignal == "TIGER LEAN"
            Outcome.TIE -> a.leadingSignal == "TIE ELEVATED"
        }
        if (!signalMatches) return null to 0f
        return winner.key to winner.value.coerceIn(1f, 85f)
    }
}