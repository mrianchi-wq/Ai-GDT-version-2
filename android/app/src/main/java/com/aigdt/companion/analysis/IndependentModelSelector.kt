package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Independent one-vs-rest confidence selector: the chosen side gets its own
 * evidence score; competing sides are not forced down to make a normalized total. */
internal object IndependentModelSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val scores = mapOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        )
        val leader = scores.maxByOrNull { it.value } ?: return null to 0f
        val expectedSignal = when (leader.key) {
            Outcome.DRAGON -> "DRAGON LEAN"
            Outcome.TIGER -> "TIGER LEAN"
            Outcome.TIE -> "TIE ELEVATED"
        }
        if (a.leadingSignal != expectedSignal) return null to 0f
        val empirical = cards?.takeIf { it.totalRounds >= 8 }?.let {
            (it.outcomeCounts[leader.key] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val confidence = if (empirical == null) leader.value else leader.value * 0.75f + empirical * 0.25f
        return leader.key to confidence.coerceIn(1f, 85f)
    }
}