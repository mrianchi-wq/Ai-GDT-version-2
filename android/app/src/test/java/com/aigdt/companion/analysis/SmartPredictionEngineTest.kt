package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Test

class SmartPredictionEngineTest {
    @Test fun noHistoryDoesNotInventPrediction() {
        val result = SmartPredictionEngine.estimate(CompanionSessionStats())
        assertFalse(result.isEvidenceSufficient)
        assertEquals(null, result.strongest)
        assertEquals(0, result.sampleSize)
    }

    @Test fun probabilitiesSumToOneHundred() {
        val result = SmartPredictionEngine.estimate(
            CompanionSessionStats(dragonCount = 20, tigerCount = 15, tieCount = 5)
        )
        assertEquals(100, result.dragonPercent + result.tigerPercent + result.tiePercent)
        assertNotNull(result.strongest)
    }

    @Test fun fewerThanThirtyRoundsAreNotPresentedAsDirectionalPrediction() {
        val result = SmartPredictionEngine.estimate(
            CompanionSessionStats(dragonCount = 10, tigerCount = 9, tieCount = 5)
        )
        assertFalse(result.isEvidenceSufficient)
        assertEquals(null, result.strongest)
    }
}
