package com.aigdt.companion.recognition

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Test
import com.aigdt.companion.model.Outcome

class YonoHistoryColorParserTest {
    @Test
    fun recognizesDragonBlueTile() {
        assertEquals("D", YonoHistoryColorParser.classifyRgb(45, 75, 170))
    }

    @Test
    fun recognizesTigerOrangeTile() {
        assertEquals("T", YonoHistoryColorParser.classifyRgb(210, 105, 25))
    }

    @Test
    fun recognizesTieGreenTile() {
        assertEquals("TIE", YonoHistoryColorParser.classifyRgb(25, 145, 75))
    }

    @Test
    fun convertsRecognizedColourTokensIntoLatestDragonOutcome() {
        val result = OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "TIE", "D"))
        assertNotNull(result)
        assertEquals(Outcome.DRAGON, result?.outcome)
        assertEquals("HISTORY:D T TIE D", result?.rawText)
    }

    @Test
    fun convertsTieAndTigerTokensWithoutConfusingTheirLetters() {
        val tie = OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "TIE", "TIE"))
        val tiger = OutcomeHistoryStripParser.parseTokens(listOf("D", "TIE", "D", "T"))
        assertEquals(Outcome.TIE, tie?.outcome)
        assertEquals(Outcome.TIGER, tiger?.outcome)
    }

    @Test
    fun rejectsShortOrUnknownHistorySequences() {
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("D", "T", "TIE")))
        assertNull(OutcomeHistoryStripParser.parseTokens(listOf("D", "?", "TIE", "T")))
    }

    @Test
    fun ignoresUnclassifiedBackgroundAndPurpleControls() {
        assertNull(YonoHistoryColorParser.classifyRgb(15, 25, 55))
        assertNull(YonoHistoryColorParser.classifyRgb(120, 75, 180))
    }
}
