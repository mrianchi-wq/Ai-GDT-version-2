package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Vision-led: honor a directional model signal, otherwise select the highest
 * available side score; verified card history only refines the selected side. */
internal object VisionEvidenceSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val signaled = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        val values = mapOf(Outcome.DRAGON to a.dragonModelShare, Outcome.TIGER to a.tigerModelShare, Outcome.TIE to a.tieModelShare)
        val outcome = signaled ?: values.maxByOrNull { it.value }?.key ?: return null to 0f
        val base = values[outcome] ?: return null to 0f
        val history = cards?.takeIf { it.totalRounds >= 5 }?.let {
            (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val visualScore = if (history == null) base else base * 0.85f + history * 0.15f
        val confidence = visualScore * 0.70f + a.analyticalStrength * 0.30f
        return outcome to confidence.coerceIn(1f, 85f)
    }
}