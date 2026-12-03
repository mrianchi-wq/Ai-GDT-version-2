package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Hybrid selector: fuses model direction, cross-module strength and card history.
 * It always returns one best-supported side when a usable analysis snapshot exists. */
internal object HybridEvidenceSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val values = mapOf(Outcome.DRAGON to a.dragonModelShare, Outcome.TIGER to a.tigerModelShare, Outcome.TIE to a.tieModelShare)
        val signal = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        val outcome = signal ?: values.maxByOrNull { it.value }?.key ?: return null to 0f
        val base = values[outcome] ?: return null to 0f
        val cardRate = cards?.takeIf { it.totalRounds >= 5 }?.let {
            (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val fused = if (cardRate == null) base else base * 0.80f + cardRate * 0.20f
        val confidence = fused * 0.75f + a.analyticalStrength * 0.25f
        return outcome to confidence.coerceIn(1f, 85f)
    }
}