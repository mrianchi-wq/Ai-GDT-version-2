package com.aigdt.companion.recognition

import com.aigdt.companion.model.CardSuit
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OutcomeTextRecognitionEngineTest {
    @Test fun cardSuitNameDoesNotBecomeTieOutcome() {
        val result = OutcomeTextRecognitionEngine.parse("ACE OF HEARTS")
        assertEquals(null, result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
        assertEquals(CardSuit.HEARTS, result.recognizedCards.single().suit)
    }

    @Test fun staticDragonAndTigerTableLabelsAreNotTreatedAsResults() {
        val both = OutcomeTextRecognitionEngine.parse("DRAGON ACE OF HEARTS TIGER K SPADES")
        assertEquals(null, both.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, both.status)

        val single = OutcomeTextRecognitionEngine.parse("DRAGON ACE OF HEARTS")
        assertEquals(null, single.outcome)
        assertEquals(CardSuit.HEARTS, single.recognizedCards.single().suit)
    }

    @Test fun explicitWinnerPhrasesAreRecognized() {
        assertEquals(Outcome.DRAGON, OutcomeTextRecognitionEngine.parse("DRAGON WINS").outcome)
        assertEquals(Outcome.DRAGON, OutcomeTextRecognitionEngine.parse("WINNER: DRAGON").outcome)
        assertEquals(Outcome.TIGER, OutcomeTextRecognitionEngine.parse("TIGER WON").outcome)
        assertEquals(Outcome.TIGER, OutcomeTextRecognitionEngine.parse("TIGER - WIN").outcome)
    }

    @Test fun tieAndDrawResultWordsAreRecognizedWithoutCardSuitFalsePositive() {
        assertEquals(Outcome.TIE, OutcomeTextRecognitionEngine.parse("TIE").outcome)
        assertEquals(Outcome.TIE, OutcomeTextRecognitionEngine.parse("DRAW RESULT").outcome)
        assertEquals(null, OutcomeTextRecognitionEngine.parse("HEARTS").outcome)
        assertEquals(null, OutcomeTextRecognitionEngine.parse("HU").outcome)
    }

    @Test fun conflictingWinnerPhrasesAreNotConfirmed() {
        val result = OutcomeTextRecognitionEngine.parse("DRAGON WINS TIGER WINS")
        assertEquals(null, result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
        assertTrue(result.confidence < 0.5f)
    }
}
