package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * C track: conservative signal persistence gate. This branch validates a stable
 * leading signal over the evidence summary and refuses conflicted/weak estimates.
 */
internal object TemporalSignalSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val outcome = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        } ?: return null to 0f
        if (a.roundsAnalyzed < 12 || a.analyticalStrength < 35f || a.isConflicted) return null to 0f
        if (a.consensusSummary.isBlank() || a.mainFactors.isEmpty()) return null to 0f
        val raw = when (outcome) {
            Outcome.DRAGON -> a.dragonModelShare
            Outcome.TIGER -> a.tigerModelShare
            Outcome.TIE -> a.tieModelShare
        }
        val factorAgreement = a.mainFactors.count { factor ->
            factor.contains(outcome.name, ignoreCase = true) ||
                factor.contains("support", ignoreCase = true)
        }
        if (factorAgreement == 0) return null to 0f
        val cardReliability = if (cards != null && cards.totalRounds >= 10) 1f else 0.85f
        return outcome to (raw * cardReliability).coerceIn(1f, 85f)
    }
}