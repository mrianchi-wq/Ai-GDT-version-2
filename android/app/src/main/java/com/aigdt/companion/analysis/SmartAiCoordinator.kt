package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome

/**
 * Single authority for whether the floating overlay may show a directional signal.
 * Historical percentages are descriptive frequencies, not calibrated win probabilities.
 */
data class SmartOverlayDecision(
    val isWaiting: Boolean,
    val outcome: Outcome?,
    val displayedPercent: Int?,
    val reason: String
)

object SmartAiCoordinator {
    fun decide(
        observationStatus: ObservationStatus,
        learningModeActive: Boolean,
        stats: CompanionSessionStats
    ): SmartOverlayDecision {
        if (observationStatus != ObservationStatus.OBSERVING) {
            return wait("Screen observation is not actively running.")
        }
        if (learningModeActive) {
            return wait("Standard Learning is active; directional signals are suppressed.")
        }

        val estimate = SmartPredictionEngine.estimate(stats)
        if (!estimate.isEvidenceSufficient) {
            return wait(estimate.explanation)
        }
        val outcome = estimate.strongest ?: return wait(
            "Historical leader is tied or ambiguous; waiting for clearer evidence."
        )

        val percent = when (outcome) {
            Outcome.DRAGON -> estimate.dragonPercent
            Outcome.TIGER -> estimate.tigerPercent
            Outcome.TIE -> estimate.tiePercent
        }
        return SmartOverlayDecision(
            isWaiting = false,
            outcome = outcome,
            displayedPercent = percent,
            reason = "Highest smoothed historical frequency from ${estimate.sampleSize} verified rounds; not a prediction guarantee."
        )
    }

    private fun wait(reason: String) = SmartOverlayDecision(
        isWaiting = true,
        outcome = null,
        displayedPercent = null,
        reason = reason
    )
}
