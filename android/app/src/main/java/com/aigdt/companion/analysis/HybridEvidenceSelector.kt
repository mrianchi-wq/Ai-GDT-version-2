package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Hybrid selector: model leader must agree with its explicit directional signal;
 * recognized card history is corroboration, not a hard prerequisite. */
internal object HybridEvidenceSelector {
    fun select(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val ranked = listOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        ).sortedByDescending { it.second }
        val top = ranked.firstOrNull() ?: return null to 0f
        val signal = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        if (signal != top.first) return null to 0f
        val cardSupport = cards?.takeIf { it.totalRounds >= 5 }?.let {
            (it.outcomeCounts[top.first] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val confidence = if (cardSupport == null) top.second else top.second * 0.8f + cardSupport * 0.2f
        return top.first to confidence.coerceIn(1f, 85f)
    }
}