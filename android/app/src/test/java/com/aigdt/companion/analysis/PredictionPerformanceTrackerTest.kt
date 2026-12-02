package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance
import org.junit.Assert.assertEquals
import org.junit.Test

class PredictionPerformanceTrackerTest {
    @Test fun scoresOnlyThePredictionMadeFromPriorHistory() {
        val prior = CompanionSessionStats(dragonCount = 20, tigerCount = 10, tieCount = 2)
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            prior, PredictionPerformance(), Outcome.DRAGON
        )
        assertEquals(1, scored.totalPredictions)
        assertEquals(1, scored.correctPredictions)
        assertEquals(0, scored.incorrectPredictions)
        assertEquals(Outcome.DRAGON, scored.lastPrediction)
        assertEquals(Outcome.DRAGON, scored.lastActualOutcome)
    }

    @Test fun recordsIncorrectPredictions() {
        val prior = CompanionSessionStats(dragonCount = 20, tigerCount = 10, tieCount = 2)
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            prior, PredictionPerformance(), Outcome.TIGER
        )
        assertEquals(1, scored.totalPredictions)
        assertEquals(0, scored.correctPredictions)
        assertEquals(1, scored.incorrectPredictions)
    }

    @Test fun doesNotScoreWhenHistoryHasNoUniqueThirtyRoundCandidate() {
        val prior = CompanionSessionStats(dragonCount = 10, tigerCount = 9, tieCount = 5)
        val scored = PredictionPerformanceTracker.evaluatePriorPrediction(
            prior, PredictionPerformance(), Outcome.DRAGON
        )
        assertEquals(0, scored.totalPredictions)
        assertEquals(null, scored.lastPrediction)
    }
}
