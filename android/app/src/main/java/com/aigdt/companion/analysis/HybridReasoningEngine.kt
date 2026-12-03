package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * D's deliberative fusion profile.
 * Compares model, history and factor evidence and penalises disagreement.
 */
internal object HybridReasoningEngine {
    fun decide(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val shares = Outcome.values().associateWith { outcome ->
            when (outcome) {
                Outcome.DRAGON -> a.dragonModelShare
                Outcome.TIGER -> a.tigerModelShare
                Outcome.TIE -> a.tieModelShare
            }
        }
        val history = Outcome.values().associateWith { outcome ->
            cards?.takeIf { it.totalRounds >= 5 }?.let {
                (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            }
        }
        val factor = Outcome.values().associateWith { outcome ->
            a.mainFactors.count { it.contains(outcome.name, true) }.coerceAtMost(5) * 1.5f
        }
        val fused = Outcome.values().associateWith { outcome ->
            val h = history[outcome]
            shares.getValue(outcome) * (if (h == null) 0.78f else 0.58f) +
                (h ?: 0f) * (if (h == null) 0f else 0.20f) +
                factor.getValue(outcome) + a.analyticalStrength * 0.22f
        }
        val winner = fused.maxByOrNull { it.value }?.key ?: return null to 0f
        val ranked = fused.values.sortedDescending()
        val margin = (ranked.firstOrNull() ?: 0f) - (ranked.getOrNull(1) ?: 0f)
        if (margin < 1f && a.isConflicted) return null to 0f
        return winner to (fused.getValue(winner) * 0.78f + margin * 0.22f -
            if (a.isConflicted) 4f else 0f).coerceIn(1f, 85f)
    }
}