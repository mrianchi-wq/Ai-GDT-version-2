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

    @Test fun dragonLabelCanCoexistWithCardText() {
        val result = OutcomeTextRecognitionEngine.parse("DRAGON ACE OF HEARTS")
        assertEquals(Outcome.DRAGON, result.outcome)
        assertEquals(CardSuit.HEARTS, result.recognizedCards.single().suit)
    }

    @Test fun tigerAndTieRequireWholeWords() {
        assertEquals(Outcome.TIGER, OutcomeTextRecognitionEngine.parse("TIGER K♠").outcome)
        assertEquals(Outcome.TIE, OutcomeTextRecognitionEngine.parse("TIE").outcome)
        assertEquals(null, OutcomeTextRecognitionEngine.parse("HEARTS").outcome)
        assertEquals(null, OutcomeTextRecognitionEngine.parse("HU").outcome)
    }

    @Test fun conflictingOutcomeLabelsAreNotConfirmed() {
        val result = OutcomeTextRecognitionEngine.parse("DRAGON TIGER")
        assertEquals(null, result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
        assertTrue(result.confidence < 0.5f)
    }
}
