package com.aigdt.companion.analysis

import com.aigdt.companion.model.NextRoundAnalysisSnapshot
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartAiCoordinatorTest {
    private fun analysis(
        leadingSignal: String = "DRAGON LEAN",
        rounds: Int = 30,
        limited: Boolean = false,
        conflicted: Boolean = false
    ) = NextRoundAnalysisSnapshot(
        dragonSignalPct = 53.2f,
        tigerSignalPct = 39.1f,
        tieSignalPct = 7.7f,
        leadingSignal = leadingSignal,
        confidenceScore = 64.8f,
        confidenceLabel = "MODERATE CONFIDENCE",
        roundsAnalyzed = rounds,
        isEvidenceLimited = limited,
        evidenceLimitationNote = if (limited) "Backend evidence remains limited." else "",
        isConflicted = conflicted,
        conflictPenaltyApplied = if (conflicted) 8f else 0f,
        mainFactors = listOf("Sequence module supports Dragon", "Rolling window leans Dragon"),
        consensusLevel = if (conflicted) "SPLIT / CONFLICTED" else "MODERATE CONSENSUS",
        consensusSummary = "Test consensus summary"
    )

    @Test fun waitsWhenObservationIsStoppedOrPaused() {
        val snapshot = analysis()
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.STOPPED, false, snapshot).isWaiting)
        assertTrue(SmartAiCoordinator.decide(ObservationStatus.PAUSED, false, snapshot).isWaiting)
    }

    @Test fun waitsDuringStandardLearning() {
        val result = SmartAiCoordinator.decide(ObservationStatus.OBSERVING, true, analysis())
        assertTrue(result.isWaiting)
        assertNull(result.outcome)
    }

    @Test fun waitsUntilThirtyRoundsAndBackendEvidenceAreReady() {
        val underThirty = SmartAiCoordinator.decide(
            ObservationStatus.OBSERVING, false, analysis(rounds = 29)
        )
        assertTrue(underThirty.isWaiting)
        assertEquals(29, underThirty.roundsAnalyzed)

        val limited = SmartAiCoordinator.decide(
            ObservationStatus.OBSERVING, false, analysis(limited = true)
        )
        assertTrue(limited.isWaiting)
    }

    @Test fun displaysTheBackendTenModuleNextRoundSignal() {
        val result = SmartAiCoordinator.decide(
            ObservationStatus.OBSERVING, false, analysis(leadingSignal = "TIGER LEAN")
        )
        assertFalse(result.isWaiting)
        assertEquals(Outcome.TIGER, result.outcome)
        assertEquals(65, result.modelScore)
        assertEquals("MODERATE CONFIDENCE", result.confidenceLabel)
        assertTrue(result.reason.contains("ten-module"))
    }

    @Test fun preservesConflictedSignalAsCautionInsteadOfHidingIt() {
        val result = SmartAiCoordinator.decide(
            ObservationStatus.OBSERVING, false, analysis(conflicted = true)
        )
        assertFalse(result.isWaiting)
        assertEquals(Outcome.DRAGON, result.outcome)
        assertTrue(result.isConflicted)
        assertTrue(result.reason.contains("CAUTION"))
    }

    @Test fun waitsWhenBackendReportsBalancedSignal() {
        val result = SmartAiCoordinator.decide(
            ObservationStatus.OBSERVING, false, analysis(leadingSignal = "BALANCED / NEUTRAL")
        )
        assertTrue(result.isWaiting)
        assertNull(result.outcome)
    }
}
