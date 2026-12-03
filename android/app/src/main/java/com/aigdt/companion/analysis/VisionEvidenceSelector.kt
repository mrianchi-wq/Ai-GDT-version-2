package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary

/** Vision-led selector: use the backend's selected directional signal first,
 * then optionally blend verified card outcomes as a secondary check. */
internal object VisionEvidenceSelector {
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
        val verified = cards?.takeIf { it.totalRounds >= 5 }?.let {
            (it.outcomeCounts[outcome] ?: 0).toFloat() / it.totalRounds * 100f
        }
        val confidence = if (verified == null) base else base * 0.85f + verified * 0.15f
        return outcome to confidence.coerceIn(1f, 85f)
    }
}