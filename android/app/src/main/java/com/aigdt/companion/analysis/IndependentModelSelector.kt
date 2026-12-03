package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Independent one-vs-rest selector. Each side retains its own evidence score;
 * selecting one side does not force the other side scores to sum to 100%. */
internal object IndependentModelSelector {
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
        val history = cards?.takeIf { it.totalRounds >= 8 }?.let {
            (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val evidence = if (history == null) base else base * 0.75f + history * 0.25f
        val confidence = evidence * 0.60f + a.analyticalStrength * 0.40f
        return outcome to confidence.coerceIn(1f, 85f)
    }
}