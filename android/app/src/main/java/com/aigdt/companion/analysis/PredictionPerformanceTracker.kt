package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance

/**
 * Scores the candidate derived from the history available before a new result.
 * It never uses the just-revealed result to create the prediction being scored.
 */
object PredictionPerformanceTracker {
    fun evaluatePriorPrediction(
        priorStats: CompanionSessionStats,
        priorPerformance: PredictionPerformance,
        verifiedOutcome: Outcome
    ): PredictionPerformance {
        val priorEstimate = SmartPredictionEngine.estimate(priorStats)
        // Never score a signal before the same evidence threshold required by the overlay.
        val lockedPrediction = priorEstimate.strongest
            ?.takeIf { priorEstimate.isEvidenceSufficient }
            ?: return priorPerformance.copy(
                lastPrediction = null,
                lastActualOutcome = verifiedOutcome
            )

        val correct = lockedPrediction == verifiedOutcome
        return priorPerformance.copy(
            totalPredictions = priorPerformance.totalPredictions + 1,
            correctPredictions = priorPerformance.correctPredictions + if (correct) 1 else 0,
            incorrectPredictions = priorPerformance.incorrectPredictions + if (correct) 0 else 1,
            lastPrediction = lockedPrediction,
            lastActualOutcome = verifiedOutcome
        )
    }
}
