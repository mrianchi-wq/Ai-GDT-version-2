package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HistoryStripRoundGateTest {
    @Test
    fun ignoresRepeatedCaptureOfSameHistoryStrip() {
        assertFalse(
            HistoryStripRoundGate.shouldRecord(
                previousSignature = "HISTORY:T T D T",
                nextSignature = "HISTORY:T T D T",
                previousOutcome = Outcome.TIGER,
                nextOutcome = Outcome.TIGER
            )
        )
    }

    @Test
    fun recordsConsecutiveSameOutcomeWhenHistoryAdvances() {
        assertTrue(
            HistoryStripRoundGate.shouldRecord(
                previousSignature = "HISTORY:T T D T",
                nextSignature = "HISTORY:T D T T",
                previousOutcome = Outcome.TIGER,
                nextOutcome = Outcome.TIGER
            )
        )
    }

    @Test
    fun fallsBackToDistinctOutcomeForFullWordOcr() {
        assertFalse(HistoryStripRoundGate.shouldRecord(null, null, Outcome.DRAGON, Outcome.DRAGON))
        assertTrue(HistoryStripRoundGate.shouldRecord(null, null, Outcome.DRAGON, Outcome.TIGER))
    }
}
