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
    fun acceptsShortHistoryAtShoeStart() {
        assertEquals(Outcome.DRAGON, OutcomeHistoryStripParser.parseTokens(listOf("D"))?.outcome)
        assertEquals(Outcome.TIGER, OutcomeHistoryStripParser.parseTokens(listOf("D", "T"))?.outcome)
        assertEquals(Outcome.TIE, OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "E"))?.outcome)
    }

    @Test
    fun rejectsRowsWithoutRecognizedTokens() {
        assertNull(OutcomeHistoryStripParser.parseTokens(emptyList()))
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("UNKNOWN", "BET")))
    }
}
