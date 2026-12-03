package com.aigdt.companion.analysis

import com.aigdt.companion.model.NextRoundAnalysisSnapshot
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import kotlin.math.roundToInt

/**
 * One authority for deciding whether the backend's ten-module next-round signal
 * is ready to display. The score is model strength, not a win probability.
 */
data class SmartOverlayDecision(
    val isWaiting: Boolean,
    val outcome: Outcome?,
    val modelScore: Int?,
    val confidenceLabel: String?,
    val roundsAnalyzed: Int,
    val isConflicted: Boolean,
    val reason: String
)

object SmartAiCoordinator {
    private const val MINIMUM_ROUNDS = 30

    fun decide(
        observationStatus: ObservationStatus,
        learningModeActive: Boolean,
        analysis: NextRoundAnalysisSnapshot?
    ): SmartOverlayDecision {
        if (observationStatus != ObservationStatus.OBSERVING) {
            return wait("Screen observation is not actively running.", analysis?.roundsAnalyzed ?: 0)
        }
        if (learningModeActive) {
            return wait("Standard Learning is active; directional signals are suppressed.", analysis?.roundsAnalyzed ?: 0)
        }
        val current = analysis ?: return wait(
            "Waiting for the backend's live ten-module next-round analysis."
        )
        if (current.roundsAnalyzed < MINIMUM_ROUNDS) {
            return wait(
                "Building the sample: ${current.roundsAnalyzed}/$MINIMUM_ROUNDS recorded rounds.",
                current.roundsAnalyzed
            )
        }
        if (current.isEvidenceLimited) {
            return wait(current.evidenceLimitationNote.ifBlank { "The backend reports limited evidence." }, current.roundsAnalyzed)
        }

        val outcome = when (current.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON
            "TIGER LEAN" -> Outcome.TIGER
            "TIE ELEVATED" -> Outcome.TIE
            else -> null
        } ?: return wait(
            "The ten-module engine reports ${current.leadingSignal}; no clear next-round direction.",
            current.roundsAnalyzed
        )

        val conflictText = if (current.isConflicted) {
            " CAUTION: modules disagree; confidence has been reduced by ${current.conflictPenaltyApplied.toInt()} points."
        } else {
            " Module consensus: ${current.consensusLevel}."
        }
        val factorText = current.mainFactors.take(2).joinToString("; ")
        val consensusDetail = current.consensusSummary.take(120)
        val reason = buildString {
            append("Backend ten-module signal: ${current.leadingSignal}. ")
            append("Model strength: ${current.confidenceLabel} (${current.confidenceScore.roundToInt()}/100).")
            append(conflictText)
            if (consensusDetail.isNotBlank()) append(" Consensus detail: $consensusDetail.")
            if (factorText.isNotBlank()) append(" Evidence: $factorText.")
            append(" Statistical assistance only; not a guaranteed outcome.")
        }

        return SmartOverlayDecision(
            isWaiting = false,
            outcome = outcome,
            modelScore = current.confidenceScore.roundToInt(),
            confidenceLabel = current.confidenceLabel,
            roundsAnalyzed = current.roundsAnalyzed,
            isConflicted = current.isConflicted,
            reason = reason
        )
    }

    private fun wait(reason: String, roundsAnalyzed: Int = 0) = SmartOverlayDecision(
        isWaiting = true,
        outcome = null,
        modelScore = null,
        confidenceLabel = null,
        roundsAnalyzed = roundsAnalyzed,
        isConflicted = false,
        reason = reason
    )
}
