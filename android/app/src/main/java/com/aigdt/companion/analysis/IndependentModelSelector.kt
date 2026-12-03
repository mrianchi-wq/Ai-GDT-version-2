package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * E track: independent one-vs-rest evidence gate. Scores are treated as evidence
 * strengths, not as a normalized probability distribution; abstention is explicit.
 */
internal object IndependentModelSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val scores = mapOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        )
        val leader = scores.maxByOrNull { it.value } ?: return null to 0f
        val second = scores.filterKeys { it != leader.key }.values.maxOrNull() ?: 0f
        val edge = leader.value - second
        if (leader.value < 35f || edge < 6f || a.roundsAnalyzed < 10) return null to 0f
        if (a.isConflicted || a.analyticalStrength < 30f) return null to 0f
        val expectedSignal = when (leader.key) {
            Outcome.DRAGON -> "DRAGON LEAN"
            Outcome.TIGER -> "TIGER LEAN"
            Outcome.TIE -> "TIE ELEVATED"
        }
        if (a.leadingSignal != expectedSignal) return null to 0f
        val empiricalSupport = cards?.let {
            if (it.totalRounds >= 8) (it.outcomeCounts[leader.key] ?: 0).toFloat() / it.totalRounds * 100f
            else null
        }
        val evidence = if (empiricalSupport == null) leader.value * 0.9f
            else leader.value * 0.7f + empiricalSupport * 0.3f
        return leader.key to evidence.coerceIn(1f, 85f)
    }
}