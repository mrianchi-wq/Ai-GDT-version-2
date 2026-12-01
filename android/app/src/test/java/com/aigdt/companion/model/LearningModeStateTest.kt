package com.aigdt.companion.model

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LearningModeStateTest {
    private val start = 1_000_000L

    @Test
    fun minimumIsNotMetBeforeThirtyMinutes() {
        val state = LearningModeState(isEnabled = true, startTimeMs = start)
        assertFalse(state.hasMetTargetAt(start + 29 * 60 * 1000L + 59_000L))
    }

    @Test
    fun minimumIsMetAtThirtyMinutes() {
        val state = LearningModeState(isEnabled = true, startTimeMs = start)
        assertTrue(state.hasMetTargetAt(start + 30 * 60 * 1000L))
    }

    @Test
    fun completedElapsedTimeRemainsMetAfterStopping() {
        val state = LearningModeState(
            isEnabled = false,
            accumulatedDurationMs = 30 * 60 * 1000L
        )
        assertTrue(state.hasMetTargetAt(start))
    }

    @Test
    fun freshLearningSessionStartsWithZeroAccumulatedTime() {
        val state = LearningModeState(isEnabled = true, startTimeMs = start)
        assertFalse(state.hasMetTargetAt(start))
    }
}
