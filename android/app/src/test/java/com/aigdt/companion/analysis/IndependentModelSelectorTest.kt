package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Test

class IndependentModelSelectorTest {
    private fun analysis() = AnalysisSnapshot(65f, 25f, 10f, "DRAGON LEAN", 45f, 20, false, "test")

    @Test fun scoresIndependentEvidenceAndCanAbstainWithoutCardSample() {
        val result = IndependentModelSelector.select(analysis(), null)
        assertEquals(Outcome.DRAGON, result.first)
        assertEquals(58.5f, result.second, 0.01f)
    }
}