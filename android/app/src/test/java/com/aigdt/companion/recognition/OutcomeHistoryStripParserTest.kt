package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OutcomeHistoryStripParserTest {
    @Test
    fun readsLatestTigerFromCompactHistoryStrip() {
        val result = OutcomeHistoryStripParser.parse("T T D T T D D T")
        assertEquals(Outcome.TIGER, result?.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result?.status)
    }

    @Test
    fun combinesSeparateOcrTileElementsInVisualOrder() {
        val result = OutcomeHistoryStripParser.parseTokens(listOf("T", "T", "D", "T", "T", "D", "D", "T"))
        assertEquals(Outcome.TIGER, result?.outcome)
        assertEquals("HISTORY:T T D T T D D T", result?.rawText)
    }

    @Test
    fun ignoresNonOutcomeLabelsFromNearbyUi() {
        val result = OutcomeHistoryStripParser.parseTokens(listOf("T", "T", "D", "T", "new", "T"))
        assertEquals(Outcome.TIGER, result?.outcome)
    }

    @Test
    fun readsDragonAndTieTokens() {
        assertEquals(Outcome.DRAGON, OutcomeHistoryStripParser.parse("T D T D")?.outcome)
        assertEquals(Outcome.TIE, OutcomeHistoryStripParser.parse("D T D E")?.outcome)
        assertEquals(Outcome.TIE, OutcomeHistoryStripParser.parse("DRAGON TIGER DRAW TIE")?.outcome)
    }

    @Test
    fun rejectsTooFewTokensAndOrdinaryText() {
        assertNull(OutcomeHistoryStripParser.parse("D T D"))
        assertNull(OutcomeHistoryStripParser.parse("Dragon vs Tiger game history"))
        assertNull(OutcomeHistoryStripParser.parse("TODAY THE TIGER WON"))
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("T", "D", "T")))
    }

    @Test
    fun rejectsSingleLettersEmbeddedInsideWords() {
        assertNull(OutcomeHistoryStripParser.parse("TIER TIGER DRAGON"))
    }
}
