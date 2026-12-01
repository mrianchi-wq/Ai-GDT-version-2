package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ResultRecognitionEngineTest {
    @Test fun confirmsExplicitDragonWinnerLine() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("ROUND RESULT: DRAGON")
        assertEquals(Outcome.DRAGON, result.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result.status)
        assertEquals(0f, result.confidence)
    }

    @Test fun confirmsExplicitTigerWinsLine() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("TIGER WINS")
        assertEquals(Outcome.TIGER, result.outcome)
        assertEquals(RecognitionStatus.CONFIRMED, result.status)
    }

    @Test fun mapsDrawToTie() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("WINNER: DRAW")
        assertEquals(Outcome.TIE, result.outcome)
    }

    @Test fun rejectsBareLabelsAndLooseSubstrings() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("DRAGON  TIGER  TIE\nHU\nHE\nLONG")
        assertNull(result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
    }

    @Test fun rejectsConflictingExplicitResults() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("RESULT: DRAGON\nWINNER: TIGER")
        assertNull(result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
    }

    @Test fun rejectsConflictingResultsOnTheSameLine() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("RESULT: DRAGON; WINNER: TIGER")
        assertNull(result.outcome)
        assertEquals(RecognitionStatus.INSUFFICIENT_DATA, result.status)
    }

    @Test fun acceptsRepeatedEquivalentTieLabelsWithoutInventingConfidence() {
        val result = ResultRecognitionEngine.parseOutcomeFromText("RESULT: TIE\nWINNER: DRAW")
        assertEquals(Outcome.TIE, result.outcome)
        assertEquals(0f, result.confidence)
    }
}
