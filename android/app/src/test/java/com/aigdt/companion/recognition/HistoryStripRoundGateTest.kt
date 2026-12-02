package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertFalse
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
    fun stabilityGateRequiresTwoMatchingFramesAndEmitsOnlyOnce() {
        val gate = HistoryStripRoundGate.StabilityGate(requiredStableFrames = 2)
        assertFalse(gate.observe("HISTORY:D T D"))
        assertTrue(gate.observe("HISTORY:D T D"))
        assertFalse(gate.observe("HISTORY:D T D"))
        assertFalse(gate.observe("HISTORY:D T"))
        assertFalse(gate.observe("HISTORY:D T D"))
        assertFalse(gate.observe("HISTORY:D T D E"))
        assertTrue(gate.observe("HISTORY:D T D E"))
        assertFalse(gate.observe("HISTORY:D T D E"))
    }

    @Test
    fun stabilityGateResetsCandidateAfterMissingFrame() {
        val gate = HistoryStripRoundGate.StabilityGate(requiredStableFrames = 2)
        assertFalse(gate.observe("HISTORY:D"))
        assertFalse(gate.observe(null))
        assertFalse(gate.observe("HISTORY:D"))
        assertTrue(gate.observe("HISTORY:D"))
    }

    @Test
    fun wholeWordFallbackOnlyRecordsChangedOutcome() {
        assertFalse(HistoryStripRoundGate.shouldRecord(null, null, Outcome.TIGER, Outcome.TIGER))
        assertTrue(HistoryStripRoundGate.shouldRecord(null, null, Outcome.TIGER, Outcome.TIE))
    }
}
