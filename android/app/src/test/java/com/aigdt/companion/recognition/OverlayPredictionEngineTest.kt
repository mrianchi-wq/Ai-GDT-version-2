package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class OverlayPredictionEngineTest {
    @Test
    fun withholdsDirectionalSignalBeforeThirtyRounds() {
        val result = OverlayPredictionEngine.evaluate(
            List(29) { if (it % 2 == 0) Outcome.DRAGON else Outcome.TIGER }
        )
        assertEquals("COLLECTING", result.status)
        assertNull(result.suggestedOutcome)
        assertEquals(29, result.sampleSize)
    }

    @Test
    fun exposesLeanOnlyWhenTransitionEvidenceIsStrongEnough() {
        val history = List(30) { if (it % 2 == 0) Outcome.DRAGON else Outcome.TIGER }
        val result = OverlayPredictionEngine.evaluate(history)
        assertEquals("LEAN", result.status)
        assertEquals(Outcome.DRAGON, result.suggestedOutcome)
        assertNotNull(result.explanation)
        assertEquals(30, result.sampleSize)
    }
}
