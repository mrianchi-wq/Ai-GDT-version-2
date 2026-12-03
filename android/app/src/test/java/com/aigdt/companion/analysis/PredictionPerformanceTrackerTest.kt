package com.aigdt.companion.analysis

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance
import org.junit.Assert.assertEquals
import org.junit.Test

class PredictionPerformanceTrackerTest {
    private fun dragonDecision() = SmartOverlayDecision(
        isWaiting = false,
        outcome = Outcome.DRAGON,
        modelScore = 66,
        confidenceLabel = "MODERATE CONFIDENCE",
        roundsAnalyzed = 32,
        isConflicted = false,
        reason = "Backend ten-module signal"
    )

    @Test fun scoresOnlyTheSignalShownBeforeThePriorResult() {
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            dragonDecision(), PredictionPerformance(), Outcome.DRAGON
        )
        assertEquals(1, scored.totalPredictions)
        assertEquals(1, scored.correctPredictions)
        assertEquals(0, scored.incorrectPredictions)
        assertEquals(Outcome.DRAGON, scored.lastPrediction)
        assertEquals(Outcome.DRAGON, scored.lastActualOutcome)
    }

    @Test fun recordsIncorrectDisplayedSignals() {
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            dragonDecision(), PredictionPerformance(), Outcome.TIGER
        )
        assertEquals(1, scored.totalPredictions)
        assertEquals(0, scored.correctPredictions)
        assertEquals(1, scored.incorrectPredictions)
    }

    @Test fun doesNotScoreWhenOverlayWasWaiting() {
        val waiting = dragonDecision().copy(isWaiting = true, outcome = null)
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            waiting, PredictionPerformance(), Outcome.DRAGON
        )
        assertEquals(0, scored.totalPredictions)
        assertEquals(null, scored.lastPrediction)
    }
}
