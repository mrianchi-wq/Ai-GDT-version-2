package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Temporal selector: prioritizes an explicit directional signal, then falls
 * back to the leading side score and adds bounded evidence-quality adjustments. */
internal object TemporalSignalSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val values = mapOf(Outcome.DRAGON to a.dragonModelShare, Outcome.TIGER to a.tigerModelShare, Outcome.TIE to a.tieModelShare)
        val signaled = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        val outcome = signaled ?: values.maxByOrNull { it.value }?.key ?: return null to 0f
        val base = values[outcome] ?: return null to 0f
        val support = a.mainFactors.count { it.contains(outcome.name, ignoreCase = true) }
        val temporalAdjustment = (support * 1.5f).coerceAtMost(6f)
        val historyAdjustment = cards?.takeIf { it.totalRounds >= 10 }?.let {
            val rate = (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            (rate - base) * 0.10f
        } ?: 0f
        val confidence = base * 0.65f + a.analyticalStrength * 0.35f + temporalAdjustment + historyAdjustment
        return outcome to confidence.coerceIn(1f, 85f)
    }
}