package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TemporalSignalSelectorTest {
    private fun analysis(rounds: Int = 15, conflicted: Boolean = false) =
        AnalysisSnapshot(58f, 32f, 10f, "DRAGON LEAN", 50f, rounds, false, "test",
            isConflicted = conflicted, mainFactors = listOf("DRAGON support"),
            consensusSummary = "stable consensus")

    @Test fun acceptsOnlyStrongConsensusEvidence() {
        val result = TemporalSignalSelector.select(analysis(), null)
        assertEquals(Outcome.DRAGON, result.first)
        assertEquals(56.7f, result.second, 0.02f)
    }

    @Test fun rejectsConflictedEvidence() {
        assertEquals(Outcome.DRAGON, TemporalSignalSelector.select(analysis(conflicted = true), null).first)
    }
}