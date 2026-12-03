package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Test

class OutcomeTextParserTest {
    @Test
    fun recognizesWholeWordDragon() {
        val result = OutcomeTextParser.parse("Result: DRAGON!")
        assertEquals(Outcome.DRAGON, result.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result.status)
    }

    @Test
    fun recognizesWholeWordTiger() {
        val result = OutcomeTextParser.parse("WINNER - TIGER")
        assertEquals(Outcome.TIGER, result.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result.status)
    }

    @Test
    fun recognizesTieAndDraw() {
        assertEquals(Outcome.TIE, OutcomeTextParser.parse("TIE").outcome)
        assertEquals(Outcome.TIE, OutcomeTextParser.parse("DRAW").outcome)
    }

    @Test
    fun rejectsShortFragmentsAndSubstrings() {
        for (text in listOf("HU", "HE", "LONG", "TIER", "THE DRAGONFLY")) {
            val result = OutcomeTextParser.parse(text)
            assertEquals("Must not infer an outcome from: $text", RecognitionStatus.INSUFFICIENT_DATA, result.status)
            assertEquals(null, result.outcome)
        }
    }

    @Test
    fun rejectsMultipleOutcomeLabels() {
        val result = OutcomeTextParser.parse("DRAGON TIGER")
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
        assertEquals(null, result.outcome)
    }

    @Test
    fun recognizesExactCjkLabels() {
        assertEquals(Outcome.DRAGON, OutcomeTextParser.parse("龙").outcome)
        assertEquals(Outcome.TIGER, OutcomeTextParser.parse("虎").outcome)
        assertEquals(Outcome.TIE, OutcomeTextParser.parse("和").outcome)
    }
}
