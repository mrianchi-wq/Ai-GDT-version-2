package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PipelineStage
import com.aigdt.companion.model.SmartOverlayDecision
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmartAiCoordinatorTest {

    private fun sampleAnalysis(
        leadingSignal: String = "DRAGON LEAN",
        dragonShare: Float = 58.4f,
        tigerShare: Float = 34.1f,
        tieShare: Float = 7.5f,
        roundsAnalyzed: Int = 16,
        strength: Float = 62f,
        isConflicted: Boolean = false
    ) = AnalysisSnapshot(
        dragonModelShare = dragonShare,
        tigerModelShare = tigerShare,
        tieModelShare = tieShare,
        leadingSignal = leadingSignal,
        analyticalStrength = strength,
        roundsAnalyzed = roundsAnalyzed,
        isEvidenceLimited = roundsAnalyzed < 8,
        disclaimer = "Statistical allocation only",
        isConflicted = isConflicted,
        consensusSummary = "6 of 10 modules align"
    )

    @Test
    fun selectsDirectionalSignalEarlyButAbstainsWhenSignalsAreBalanced() {
        val noData = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 1,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = null
        )
        assertTrue(noData.isWaiting)
        assertFalse(noData.isLocked)
        assertEquals("WAITING FOR SUFFICIENT DATA", SmartAiCoordinator.formatDisplayLabel(noData))

        val tooFewRounds = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 5,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(roundsAnalyzed = 4)
        )
        assertTrue(tooFewRounds.isLocked)
        assertEquals(Outcome.DRAGON, tooFewRounds.outcome)
        assertTrue((tooFewRounds.evidencePct ?: 0) in 1..85)

        val balanced = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 10,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "BALANCED / NEUTRAL", dragonShare = 46.3f, tigerShare = 46.2f)
        )
        assertTrue(balanced.isWaiting)
        assertFalse(balanced.isLocked)
        assertNull(balanced.outcome)
    }

    @Test
    fun locksPreResultDecisionBeforeCardsAppearAndFormatsWithIcon() {
        val dragonDecision = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 17,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "DRAGON LEAN", dragonShare = 58.4f),
            nowMs = 1000L
        )
        assertFalse(dragonDecision.isWaiting)
        assertTrue(dragonDecision.isLocked)
        assertEquals(17, dragonDecision.targetRoundNumber)
        assertEquals(Outcome.DRAGON, dragonDecision.outcome)
        assertTrue((dragonDecision.evidencePct ?: 0) in 1..85)
        assertTrue(SmartAiCoordinator.formatDisplayLabel(dragonDecision).contains("🐉 D"))

        val tigerDecision = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 18,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "TIGER LEAN", dragonShare = 31f, tigerShare = 61.7f)
        )
        assertTrue(tigerDecision.isLocked)
        assertTrue((tigerDecision.evidencePct ?: 0) in 1..85)

        val tieDecision = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 19,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "TIE ELEVATED", dragonShare = 21f, tigerShare = 21f, tieShare = 58f)
        )
        assertTrue(tieDecision.isLocked)
        assertTrue((tieDecision.evidencePct ?: 0) in 1..85)
    }

    @Test
    fun preservesExistingLockDuringCardsRevealedAndNeverOverwritesMidRound() {
        val preLocked = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 17,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "DRAGON LEAN", dragonShare = 59f),
            nowMs = 5000L
        )
        // Even if cards appear and later snapshots suggest Tiger, lock for R#17 stays unchanged.
        val duringCards = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = preLocked,
            nextRoundNumber = 17,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.CARDS_REVEALED,
            analysis = sampleAnalysis(leadingSignal = "TIGER LEAN", dragonShare = 20f, tigerShare = 72f),
            nowMs = 8000L
        )
        assertEquals(preLocked, duringCards)
        assertEquals(Outcome.DRAGON, duringCards.outcome)
        assertTrue((duringCards.evidencePct ?: 0) in 1..85)
    }

    @Test
    fun refusesNewPredictionIfCardsAreAlreadyVisibleWithoutPriorLock() {
        val refused = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 17,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.CARDS_REVEALED,
            analysis = sampleAnalysis(leadingSignal = "DRAGON LEAN", dragonShare = 68f)
        )
        assertTrue(refused.isWaiting)
        assertFalse(refused.isLocked)
        assertNull(refused.outcome)
        assertEquals("WAITING FOR SUFFICIENT DATA", SmartAiCoordinator.formatDisplayLabel(refused))
    }

    @Test
    fun capsEvidencePercentageBelowHundredPercent() {
        val capped = SmartAiCoordinator.decideOrPreserveLock(
            currentLock = SmartOverlayDecision(),
            nextRoundNumber = 17,
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            analysis = sampleAnalysis(leadingSignal = "DRAGON LEAN", dragonShare = 98f, tigerShare = 1f, tieShare = 1f)
        )
        assertTrue((capped.evidencePct ?: 0) in 1..85)
    }

    @Test
    fun reportsHonestPipelineStagesWithoutInventingPredictions() {
        val analyzing = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            isGameplayScreenDetected = true,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.THINKING,
            decision = SmartOverlayDecision(isWaiting = true, isLocked = false)
        )
        assertEquals(PipelineStage.ANALYSING, analyzing.first)
        assertEquals("Analysing available information", analyzing.second)

        val lockedDecision = SmartOverlayDecision(
            targetRoundNumber = 18,
            isWaiting = false,
            isLocked = true,
            outcome = Outcome.TIGER,
            evidencePct = 57
        )
        val ready = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            isGameplayScreenDetected = true,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.READY_WAITING_FOR_TIMING,
            decision = lockedDecision
        )
        assertEquals(PipelineStage.PREDICTION_READY, ready.first)

        val scanning = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.UNKNOWN,
            isGameplayScreenDetected = false,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.WAITING_FOR_DATA,
            decision = SmartOverlayDecision(isWaiting = true)
        )
        assertEquals(PipelineStage.RECOGNIZING_GAMEPLAY, scanning.first)
        assertEquals("Recognizing gameplay", scanning.second)

        val midRound = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.CARDS_REVEALED,
            isGameplayScreenDetected = true,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.READY_WAITING_FOR_TIMING,
            decision = SmartOverlayDecision(isWaiting = true)
        )
        assertEquals(PipelineStage.WAITING_FOR_NEW_ROUND, midRound.first)
        assertEquals("Waiting for a new round", midRound.second)

        val disconnected = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.PAUSED,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            isGameplayScreenDetected = true,
            isConnectedToEngine = false,
            analysisStatus = AnalysisStatus.DELAYED,
            decision = SmartOverlayDecision(isWaiting = true)
        )
        assertEquals(PipelineStage.PREDICTION_UNAVAILABLE, disconnected.first)
        assertEquals("Prediction unavailable", disconnected.second)

        val insufficient = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.OBSERVING,
            gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
            isGameplayScreenDetected = true,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.READY_WAITING_FOR_TIMING,
            decision = SmartOverlayDecision(isWaiting = true, roundsAnalyzed = 3)
        )
        assertEquals(PipelineStage.INSUFFICIENT_EVIDENCE, insufficient.first)
        assertEquals("Insufficient evidence", insufficient.second)

        val idle = SmartAiCoordinator.computePipelineStage(
            observationStatus = ObservationStatus.STOPPED,
            gameplayPhase = GameplayPhase.UNKNOWN,
            isGameplayScreenDetected = false,
            isConnectedToEngine = true,
            analysisStatus = AnalysisStatus.WAITING_FOR_DATA,
            decision = SmartOverlayDecision(isWaiting = true, roundsAnalyzed = 0)
        )
        assertEquals(PipelineStage.IDLE, idle.first)
    }
}
