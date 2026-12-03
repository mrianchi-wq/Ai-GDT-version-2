package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/**
 * A track: vision-led evidence selection. It requires a backend directional signal
 * and corroboration from recognized card-history statistics before locking.
 */
internal object VisionEvidenceSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val candidate = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        } ?: return null to 0f
        val base = when (candidate) {
            Outcome.DRAGON -> a.dragonModelShare
            Outcome.TIGER -> a.tigerModelShare
            Outcome.TIE -> a.tieModelShare
        }
        if (cards == null || cards.totalRounds < 5) return null to 0f
        val observed = (cards.outcomeCounts[candidate] ?: 0).toFloat() / cards.totalRounds
        val support = observed * 100f
        val corroborated = (base * 0.75f) + (support * 0.25f)
        if (support < 20f || a.analyticalStrength < 20f) return null to 0f
        return candidate to corroborated.coerceIn(1f, 85f)
    }
}