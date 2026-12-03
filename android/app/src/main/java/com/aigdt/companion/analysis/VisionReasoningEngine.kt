package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary
import kotlin.math.abs

/**
 * A's vision-led reasoning profile.
 * Separates observed directional evidence, supporting factors and verified card history.
 * This is a deterministic reasoning engine, not a trained neural network.
 */
internal object VisionReasoningEngine {
    fun decide(a: AnalysisSnapshot, cards: CardLearningSummary?): Pair<Outcome?, Float> {
        val scores = mapOf(
            Outcome.DRAGON to a.dragonModelShare,
            Outcome.TIGER to a.tigerModelShare,
            Outcome.TIE to a.tieModelShare
        )
        val direction = when (a.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        }
        val candidate = direction ?: scores.maxByOrNull { it.value }?.key ?: return null to 0f
        val visualEvidence = scores[candidate] ?: return null to 0f
        val factorSupport = a.mainFactors.count { it.contains(candidate.name, true) }
        val historySupport = cards?.takeIf { it.totalRounds >= 5 }?.let {
            ((it.outcomeCounts[candidate] ?: 0).toFloat() / it.totalRounds) * 100f
        }
        val historyWeight = if (historySupport == null) 0f else 0.18f
        val base = visualEvidence * (1f - historyWeight) + (historySupport ?: 0f) * historyWeight
        val reasoningBonus = (factorSupport * 1.25f).coerceAtMost(5f)
        val conflictPenalty = if (a.isConflicted) 7f else 0f
        val margin = scores.values.sortedDescending().let { (it.firstOrNull() ?: 0f) - (it.getOrNull(1) ?: 0f) }
        if (direction == null && margin < 2f && factorSupport == 0) return null to 0f
        return candidate to (base * 0.72f + a.analyticalStrength * 0.28f + reasoningBonus - conflictPenalty).coerceIn(1f, 85f)
    }
}