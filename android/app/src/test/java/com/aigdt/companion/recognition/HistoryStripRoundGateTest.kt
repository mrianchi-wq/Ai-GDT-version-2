package com.aigdt.companion.recognition

import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HistoryStripRoundGateTest {
    @Test
    fun unchangedHistorySignatureIsNotRecordedTwice() {
        assertFalse(
            HistoryStripRoundGate.shouldRecord(
                "HISTORY:D T E D", "HISTORY:D T E D",
                Outcome.DRAGON, Outcome.DRAGON
            )
        )
    }

    @Test
    fun changedHistorySignatureAllowsConsecutiveSameOutcomes() {
        assertTrue(
            HistoryStripRoundGate.shouldRecord(
                "HISTORY:D T E", "HISTORY:T E D",
                Outcome.DRAGON, Outcome.DRAGON
            )
        )
    }

    @Test
    fun wholeWordFallbackOnlyRecordsChangedOutcome() {
        assertFalse(HistoryStripRoundGate.shouldRecord(null, null, Outcome.TIGER, Outcome.TIGER))
        assertTrue(HistoryStripRoundGate.shouldRecord(null, null, Outcome.TIGER, Outcome.TIE))
    }

    @Test
    fun liveRoundDetectorSeedsInitialBaselineAndRequiresTwoStableFrames() {
        val detector = LiveRoundDetector()
        val initialIdle = ObservationResult(
            outcome = Outcome.DRAGON,
            rawText = "HISTORY:T D T D",
            confidence = 0.75f,
            status = RecognitionStatus.CONFIRMED,
            historyTokens = listOf("T", "D", "T", "D"),
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE
        )
        // First frame seeds baseline without emitting an already-settled old round
        assertNull(detector.onFrame(initialIdle))

        // 1 jitter frame of a new outcome is not committed yet
        val nextNew1 = initialIdle.copy(
            outcome = Outcome.TIGER,
            rawText = "HISTORY:D T D T",
            historyTokens = listOf("D", "T", "D", "T"),
            gameplayPhase = GameplayPhase.ROUND_SETTLED
        )
        assertNull(detector.onFrame(nextNew1))

        // 2nd agreeing frame commits the new completed round
        val committed = detector.onFrame(nextNew1)
        assertNotNull(committed)
        assertEquals(Outcome.TIGER, committed?.outcome)
        assertEquals("HISTORY:D T D T", committed?.historySignature)
    }

    @Test
    fun liveRoundDetectorHandlesHomogeneousStripAcrossBettingCycleAndShortBanner() {
        val detector = LiveRoundDetector()
        val fullD = ObservationResult(
            outcome = Outcome.DRAGON,
            rawText = "HISTORY:D D D D",
            confidence = 0.75f,
            status = RecognitionStatus.CONFIRMED,
            historyTokens = listOf("D", "D", "D", "D"),
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE
        )
        assertNull(detector.onFrame(fullD))

        // Next round settles on DRAGON again with identical 4-token strip window via banner
        val settledD = fullD.copy(
            gameplayPhase = GameplayPhase.ROUND_SETTLED,
            bannerOutcome = Outcome.DRAGON
        )
        assertNull(detector.onFrame(settledD))
        val secondConfirm = detector.onFrame(settledD)
        assertNotNull(secondConfirm)
        assertEquals(Outcome.DRAGON, secondConfirm?.outcome)

        // Repeated settled frames for same round do not double record
        assertNull(detector.onFrame(settledD))
    }

    @Test
    fun resetClearsBaselineSoReusedTableReSeedsCleanly() {
        val detector = LiveRoundDetector()
        val bettingFrame = ObservationResult(
            outcome = Outcome.DRAGON,
            rawText = "HISTORY:D T",
            confidence = 0.75f,
            status = RecognitionStatus.CONFIRMED,
            historyTokens = listOf("D", "T"),
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE
        )
        assertNull(detector.onFrame(bettingFrame))

        // Mid-round card reveal during the same round does not emit yet
        val revealedFrame = bettingFrame.copy(gameplayPhase = GameplayPhase.CARDS_REVEALED)
        assertNull(detector.onFrame(revealedFrame))

        // Round settles with Tie across two frames -> committed once
        val settledFrame = ObservationResult(
            outcome = Outcome.TIE,
            rawText = "HISTORY:D T E",
            confidence = 0.85f,
            status = RecognitionStatus.CONFIRMED,
            historyTokens = listOf("D", "T", "E"),
            gameplayPhase = GameplayPhase.ROUND_SETTLED,
            bannerOutcome = Outcome.TIE
        )
        assertNull(detector.onFrame(settledFrame))
        val committed = detector.onFrame(settledFrame)
        assertNotNull(committed)
        assertEquals(Outcome.TIE, committed?.outcome)

        // Resetting allows cleanly re-seeding on a fresh table
        detector.reset()
        assertNull(detector.onFrame(settledFrame))
    }
}
