package com.aigdt.companion.analysis

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PredictionPerformance
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.SmartOverlayDecision
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class PredictionPerformanceTrackerTest {

    @Test
    fun scoresOnlyLockedPreResultPredictionsMatchingRoundNumber() {
        val lockedFor17 = SmartOverlayDecision(
            targetRoundNumber = 17,
            isWaiting = false,
            isLocked = true,
            outcome = Outcome.DRAGON,
            evidencePct = 58
        )

        val afterHit = PredictionPerformanceTracker.evaluateRound(
            priorDecision = lockedFor17,
            priorPerformance = PredictionPerformance(),
            recordedRoundNumber = 17,
            actualOutcome = Outcome.DRAGON
        )
        assertEquals(1, afterHit.totalPredictions)
        assertEquals(1, afterHit.correctPredictions)
        assertEquals(0, afterHit.incorrectPredictions)
        assertEquals(0, afterHit.abstainedRounds)
        assertEquals(true, afterHit.lastWasCorrect)
        assertEquals(100f, afterHit.accuracyPct!!, 0.01f)

        val lockedFor18 = lockedFor17.copy(targetRoundNumber = 18, outcome = Outcome.TIGER, evidencePct = 54)
        val afterMiss = PredictionPerformanceTracker.evaluateRound(
            priorDecision = lockedFor18,
            priorPerformance = afterHit,
            recordedRoundNumber = 18,
            actualOutcome = Outcome.TIE
        )
        assertEquals(2, afterMiss.totalPredictions)
        assertEquals(1, afterMiss.correctPredictions)
        assertEquals(1, afterMiss.incorrectPredictions)
        assertEquals(false, afterMiss.lastWasCorrect)
        assertEquals(50f, afterMiss.accuracyPct!!, 0.01f)
    }

    @Test
    fun countsWaitingAndMismatchedRoundsAsAbstentions() {
        val waiting = SmartOverlayDecision(
            targetRoundNumber = 5,
            isWaiting = true,
            isLocked = false,
            outcome = null
        )
        val afterAbstain = PredictionPerformanceTracker.evaluateRound(
            priorDecision = waiting,
            priorPerformance = PredictionPerformance(),
            recordedRoundNumber = 5,
            actualOutcome = Outcome.DRAGON
        )
        assertEquals(0, afterAbstain.totalPredictions)
        assertEquals(1, afterAbstain.abstainedRounds)
        assertNull(afterAbstain.lastWasCorrect)
        assertNull(afterAbstain.accuracyPct)

        val wrongRoundLock = SmartOverlayDecision(
            targetRoundNumber = 6,
            isWaiting = false,
            isLocked = true,
            outcome = Outcome.DRAGON,
            evidencePct = 55
        )
        val afterMismatch = PredictionPerformanceTracker.evaluateRound(
            priorDecision = wrongRoundLock,
            priorPerformance = afterAbstain,
            recordedRoundNumber = 7,
            actualOutcome = Outcome.DRAGON
        )
        assertEquals(0, afterMismatch.totalPredictions)
        assertEquals(2, afterMismatch.abstainedRounds)
    }

    @Test
    fun tracksConfidenceCalibrationBrierScoreAndIgnoresUnverifiedRounds() {
        val preLocked = SmartOverlayDecision(
            targetRoundNumber = 12,
            isWaiting = false,
            isLocked = true,
            outcome = Outcome.DRAGON,
            evidencePct = 60,
            dragonPct = 60f,
            tigerPct = 32f,
            tiePct = 8f
        )

        val afterConfirmed = PredictionPerformanceTracker.evaluateRound(
            priorDecision = preLocked,
            priorPerformance = PredictionPerformance(),
            recordedRoundNumber = 12,
            actualOutcome = Outcome.DRAGON,
            recognitionStatus = RecognitionStatus.CONFIRMED
        )

        assertEquals(1, afterConfirmed.totalPredictions)
        assertNotNull(afterConfirmed.meanPredictedConfidencePct)
        assertNotNull(afterConfirmed.meanBrierScore)
        assertNotNull(afterConfirmed.calibrationGapPct)
        assertEquals(60f, afterConfirmed.meanPredictedConfidencePct!!, 0.05f)
        // Expected Brier for (0.6, 0.32, 0.08) vs (1, 0, 0): ((0.4^2)+(0.32^2)+(0.08^2))/2 = 0.1344
        assertEquals(0.1344f, afterConfirmed.meanBrierScore!!, 0.005f)
        assertEquals(40f, afterConfirmed.calibrationGapPct!!, 0.1f)

        // Unrecognized/unverified capture must NEVER corrupt learning or calibration stats.
        val afterUnverified = PredictionPerformanceTracker.evaluateRound(
            priorDecision = preLocked.copy(targetRoundNumber = 13),
            priorPerformance = afterConfirmed,
            recordedRoundNumber = 13,
            actualOutcome = Outcome.TIGER,
            recognitionStatus = RecognitionStatus.INSUFFICIENT_DATA
        )
        assertEquals(afterConfirmed, afterUnverified)
    }
}
