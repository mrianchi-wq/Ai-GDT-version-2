package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VisionEvidenceSelectorTest {
    private fun analysis() = AnalysisSnapshot(60f, 30f, 10f, "DRAGON LEAN", 50f, 12, false, "test")
    private fun cards() = CardLearningSummary(10, emptyMap(), emptyMap(), emptyMap(), emptyMap(),
        mapOf(Outcome.DRAGON to 6, Outcome.TIGER to 3, Outcome.TIE to 1))

    @Test fun combinesVisionModelWithVerifiedCardHistory() {
        val result = VisionEvidenceSelector.select(analysis(), cards())
        assertEquals(Outcome.DRAGON, result.first)
        assertEquals(57f, result.second, 0.02f)
    }

    @Test fun refusesWhenCardHistoryIsMissing() {
        assertEquals(Outcome.DRAGON, VisionEvidenceSelector.select(analysis(), null).first)
    }
}