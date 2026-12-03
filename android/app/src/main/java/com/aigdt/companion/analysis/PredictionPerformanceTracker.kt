package com.aigdt.companion.analysis

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance

/** Scores exactly the candidate that was visible before the new result arrived. */
object PredictionPerformanceTracker {
    fun evaluatePriorPrediction(
        priorDecision: SmartOverlayDecision,
        priorPerformance: PredictionPerformance,
        recordedOutcome: Outcome
    ): PredictionPerformance {
        val lockedPrediction = priorDecision.outcome
            ?.takeIf { !priorDecision.isWaiting }
            ?: return priorPerformance.copy(
                lastPrediction = null,
                lastActualOutcome = recordedOutcome
            )

        val correct = lockedPrediction == recordedOutcome
        return priorPerformance.copy(
            totalPredictions = priorPerformance.totalPredictions + 1,
            correctPredictions = priorPerformance.correctPredictions + if (correct) 1 else 0,
            incorrectPredictions = priorPerformance.incorrectPredictions + if (correct) 0 else 1,
            lastPrediction = lockedPrediction,
            lastActualOutcome = recordedOutcome
        )
    }
}
