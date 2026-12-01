package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OutcomeHistoryStripParserTest {
    @Test
    fun parsesLatestVisibleHistoryTokenAndRetainsSignature() {
        val result = OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "E", "D"))
        assertEquals(Outcome.DRAGON, result?.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result?.status)
        assertEquals("HISTORY:D T E D", result?.rawText)
    }

    @Test
    fun rejectsShortOrUnrecognizedHistoryRows() {
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "E")))
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "E", "UNKNOWN")))
    }
}
