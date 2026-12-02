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
    fun missingHistorySignatureNeverCreatesAutomaticRound() {
        assertFalse(
            HistoryStripRoundGate.shouldRecord(
                null, null, Outcome.TIGER, Outcome.DRAGON
            )
        )
        assertFalse(
            HistoryStripRoundGate.shouldRecord(
                "HISTORY:D T E", null, Outcome.TIGER, Outcome.TIE
            )
        )
    }

    @Test
    fun firstVisibleHistorySignatureSeedsTheSession() {
        assertTrue(
            HistoryStripRoundGate.shouldRecord(
                null, "HISTORY:D T E D",
                null, Outcome.DRAGON
            )
        )
    }
}
