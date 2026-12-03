package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Temporal selector: directional model signal is gated by consensus strength;
 * optional card history can add a modest reliability adjustment. */
internal object TemporalSignalSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val outcome = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        } ?: return null to 0f
        if (a.analyticalStrength < 18f || a.isConflicted && a.analyticalStrength < 35f) return null to 0f
        val base = when (outcome) {
            Outcome.DRAGON -> a.dragonModelShare
            Outcome.TIGER -> a.tigerModelShare
            Outcome.TIE -> a.tieModelShare
        }
        val factorSupport = a.mainFactors.count { it.contains(outcome.name, ignoreCase = true) }
        val factorBoost = if (factorSupport > 0) (factorSupport * 1.5f).coerceAtMost(6f) else 0f
        val historyAdjustment = cards?.takeIf { it.totalRounds >= 10 }?.let {
            val empirical = (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            (empirical - base) * 0.10f
        } ?: 0f
        return outcome to (base + factorBoost + historyAdjustment).coerceIn(1f, 85f)
    }
}