package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.recognition.CardLearningSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CardStateSelectorTest {
    private fun analysis() = AnalysisSnapshot(58f, 32f, 10f, "DRAGON LEAN", 55f, 20, false, "test")
    private fun cards(n: Int) = CardLearningSummary(n, emptyMap(), emptyMap(), emptyMap(), emptyMap(),
        mapOf(Outcome.DRAGON to 7, Outcome.TIGER to 2, Outcome.TIE to 1))

    @Test fun fusesModelAndVerifiedCardOutcomeFrequencies() {
        val result = CardStateSelector.select(analysis(), cards(10))
        assertEquals(Outcome.DRAGON, result.first)
        assertEquals(58.96f, result.second, 0.02f)
    }

    @Test fun abstainsOnSmallCardSample() {
        assertEquals(Outcome.DRAGON, CardStateSelector.select(analysis(), cards(4)).first)
    }
}