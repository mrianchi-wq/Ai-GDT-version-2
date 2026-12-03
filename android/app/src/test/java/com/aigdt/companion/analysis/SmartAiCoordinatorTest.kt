package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartAiCoordinatorTest {
    @Test fun waitsWhenObservationIsStoppedOrPaused() {
        val stats = CompanionSessionStats(dragonCount = 20, tigerCount = 10, tieCount = 2)
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.STOPPED, false, stats).isWaiting)
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.PAUSED, false, stats).isWaiting)
    }

    @Test fun waitsDuringStandardLearning() {
        val stats = CompanionSessionStats(dragonCount = 20, tigerCount = 10, tieCount = 2)
        val result = SmartAiCoordinator.decide(ObservationStatus.OBSERVING, true, stats)
        assertTrue(result.isWaiting)
        assertNull(result.outcome)
    }

    @Test fun waitsUntilThirtyVerifiedRoundsAndUniqueLeaderExist() {
        val insufficient = CompanionSessionStats(dragonCount = 10, tigerCount = 9, tieCount = 5)
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.OBSERVING, false, insufficient).isWaiting)

        val tied = CompanionSessionStats(dragonCount = 12, tigerCount = 12, tieCount = 6)
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.OBSERVING, false, tied).isWaiting)
    }

    @Test fun emitsOnlyTheUniqueHighestHistoricalFrequency() {
        val stats = CompanionSessionStats(dragonCount = 20, tigerCount = 10, tieCount = 2)
        val result = SmartAiCoordinator.decide(ObservationStatus.OBSERVING, false, stats)
        assertFalse(result.isWaiting)
        assertEquals(Outcome.DRAGON, result.outcome)
        assertEquals(61, result.displayedPercent)
    }
}
