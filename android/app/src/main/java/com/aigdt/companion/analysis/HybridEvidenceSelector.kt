package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * D track: hybrid consensus selector. It requires agreement between the backend
 * leading signal, model-share ordering and independent card-history direction.
 */
internal object HybridEvidenceSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val ranked = listOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        ).sortedByDescending { it.second }
        val top = ranked.firstOrNull() ?: return null to 0f
        val runnerUp = ranked.getOrNull(1)?.second ?: 0f
        val signal = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        if (signal != top.first || top.second - runnerUp < 3f) return null to 0f
        if (a.roundsAnalyzed < 8 || a.analyticalStrength < 24f) return null to 0f
        if (cards == null || cards.totalRounds < 5) return null to 0f
        val cardPct = (cards.outcomeCounts[top.first] ?: 0).toFloat() / cards.totalRounds * 100f
        if (cardPct < 15f) return null to 0f
        val combined = top.second * 0.8f + cardPct * 0.2f
        return top.first to combined.coerceIn(1f, 85f)
    }
}