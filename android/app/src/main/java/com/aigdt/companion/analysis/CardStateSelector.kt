package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Card-state first: combines each side's model score with its verified outcome
 * frequency, then selects the strongest combined side without normalizing scores. */
internal object CardStateSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val model = mapOf(Outcome.DRAGON to a.dragonModelShare, Outcome.TIGER to a.tigerModelShare, Outcome.TIE to a.tieModelShare)
        val empirical = cards?.takeIf { it.totalRounds >= 8 }?.let { history ->
            Outcome.values().associateWith { (history.outcomeCounts[it] ?: 0).toFloat() / history.totalRounds * 100f }
        }
        val scores = Outcome.values().associateWith { side ->
            val base = model[side] ?: 0f
            val history = empirical?.get(side)
            if (history == null) base else base * 0.70f + history * 0.30f
        }
        val signal = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        val outcome = signal ?: scores.maxByOrNull { it.value }?.key ?: return null to 0f
        val score = scores[outcome] ?: return null to 0f
        val confidence = score * 0.60f + a.analyticalStrength * 0.40f
        return outcome to confidence.coerceIn(1f, 85f)
    }
}