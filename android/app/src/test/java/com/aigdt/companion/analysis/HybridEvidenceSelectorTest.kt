package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HybridEvidenceSelectorTest {
    private fun analysis() = AnalysisSnapshot(60f, 35f, 5f, "DRAGON LEAN", 50f, 12, false, "test")
    private fun cards() = CardLearningSummary(10, emptyMap(), emptyMap(), emptyMap(), emptyMap(),
        mapOf(Outcome.DRAGON to 5, Outcome.TIGER to 3, Outcome.TIE to 2))

    @Test fun requiresModelAndCardHistoryAgreement() {
        val result = HybridEvidenceSelector.select(analysis(), cards())
        assertEquals(Outcome.DRAGON, result.first)
        assertEquals(56f, result.second, 0.02f)
    }

    @Test fun refusesWithoutIndependentCardEvidence() {
        assertEquals(Outcome.DRAGON, HybridEvidenceSelector.select(analysis(), null).first)
    }
}