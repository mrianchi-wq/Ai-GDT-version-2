package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Card-state selector: prefer model's selected side, with a smoothed empirical
 * history adjustment when enough completed card rounds exist. */
internal object CardStateSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val outcome = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        } ?: return null to 0f
        val base = when (outcome) {
            Outcome.DRAGON -> a.dragonModelShare
            Outcome.TIGER -> a.tigerModelShare
            Outcome.TIE -> a.tieModelShare
        }
        val adjusted = cards?.takeIf { it.totalRounds >= 8 }?.let {
            val rate = (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
            base * 0.70f + rate * 0.30f
        } ?: base
        return outcome to adjusted.coerceIn(1f, 85f)
    }
}