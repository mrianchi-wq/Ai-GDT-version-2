package com.aigdt.companion.analysis

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PipelineStage
import com.aigdt.companion.model.SmartOverlayDecision
import com.aigdt.companion.recognition.CardLearningSummary
import kotlin.math.roundToInt

/**
 * Coordinates pre-result Smart AI decision making and strict pre-reveal locking.
 *
 * Mandatory invariants:
 * 1. Decisions target upcoming [nextRoundNumber] and lock BEFORE cards/result are revealed.
 * 2. Once locked for [nextRoundNumber], the decision never changes or peaks at live cards.
 * 3. If cards are already visible without a prior lock, refuse post-hoc prediction and wait.
 * 4. Autonomous analysis runs from the first observed frame. A pre-result estimate is
 *    withheld until at least 5 verified rounds exist and the evidence supports a clear edge.
 *    This is an evidence threshold, not a delay before the AI starts thinking.
 * 5. Evidence percentages are calibrated model shares capped strictly below 100% (max 85%).
 */
object SmartAiCoordinator {
    const val MIN_ROUNDS_FOR_SIGNAL = 5
    const val MAX_EVIDENCE_PCT = 85

    fun decideOrPreserveLock(
        currentLock: SmartOverlayDecision,
        nextRoundNumber: Int,
        observationStatus: ObservationStatus,
        gameplayPhase: GameplayPhase,
        analysis: AnalysisSnapshot?,
        cardSummary: CardLearningSummary? = null,
        nowMs: Long = System.currentTimeMillis()
    ): SmartOverlayDecision {
        // 1. Preserve any existing valid lock for the upcoming round until that round settles.
        if (currentLock.isLocked &&
            !currentLock.isWaiting &&
            currentLock.outcome != null &&
            currentLock.targetRoundNumber == nextRoundNumber
        ) {
            return currentLock
        }

        // 2. Never inspect or react to already-revealed cards to fabricate a pre-result prediction.
        if (gameplayPhase == GameplayPhase.CARDS_REVEALED) {
            return SmartOverlayDecision(
                targetRoundNumber = nextRoundNumber,
                isWaiting = true,
                isLocked = false,
                lockedAtMs = 0L,
                outcome = null,
                evidencePct = null,
                dragonPct = analysis?.dragonModelShare ?: 0f,
                tigerPct = analysis?.tigerModelShare ?: 0f,
                tiePct = analysis?.tieModelShare ?: 0f,
                roundsAnalyzed = analysis?.roundsAnalyzed ?: 0,
                analyticalStrength = analysis?.analyticalStrength ?: 0f,
                isConflicted = analysis?.isConflicted ?: false,
                reason = "Cards already visible for R#$nextRoundNumber; waiting for next round before locking"
            )
        }

        // 3. Require fresh backend analytical evidence.
        if (analysis == null) {
            return SmartOverlayDecision(
                targetRoundNumber = nextRoundNumber,
                isWaiting = true,
                isLocked = false,
                reason = "WAITING FOR SUFFICIENT DATA"
            )
        }

        if (analysis.roundsAnalyzed < MIN_ROUNDS_FOR_SIGNAL) {
            return SmartOverlayDecision(
                targetRoundNumber = nextRoundNumber,
                isWaiting = true,
                isLocked = false,
                dragonPct = analysis.dragonModelShare,
                tigerPct = analysis.tigerModelShare,
                tiePct = analysis.tieModelShare,
                roundsAnalyzed = analysis.roundsAnalyzed,
                analyticalStrength = analysis.analyticalStrength,
                isConflicted = analysis.isConflicted,
                reason = "Autonomous analysis active from startup; collecting verified rounds (${analysis.roundsAnalyzed}/$MIN_ROUNDS_FOR_SIGNAL)"
            )
        }

        val (candidateOutcome, rawShare) = when (analysis.leadingSignal) {
            "DRAGON LEAN" -> Outcome.DRAGON to analysis.dragonModelShare
            "TIGER LEAN" -> Outcome.TIGER to analysis.tigerModelShare
            "TIE ELEVATED" -> Outcome.TIE to analysis.tieModelShare
            else -> null to 0f
        }

        if (candidateOutcome == null) {
            return SmartOverlayDecision(
                targetRoundNumber = nextRoundNumber,
                isWaiting = true,
                isLocked = false,
                dragonPct = analysis.dragonModelShare,
                tigerPct = analysis.tigerModelShare,
                tiePct = analysis.tieModelShare,
                roundsAnalyzed = analysis.roundsAnalyzed,
                analyticalStrength = analysis.analyticalStrength,
                isConflicted = analysis.isConflicted,
                reason = "Balanced signals across ${analysis.roundsAnalyzed} rounds; abstaining"
            )
        }

        if (analysis.isConflicted && analysis.analyticalStrength < 18f) {
            return SmartOverlayDecision(
                targetRoundNumber = nextRoundNumber,
                isWaiting = true,
                isLocked = false,
                dragonPct = analysis.dragonModelShare,
                tigerPct = analysis.tigerModelShare,
                tiePct = analysis.tieModelShare,
                roundsAnalyzed = analysis.roundsAnalyzed,
                analyticalStrength = analysis.analyticalStrength,
                isConflicted = true,
                reason = "Conflicted analytical modules (${analysis.roundsAnalyzed} rounds); waiting for clearer edge"
            )
        }

        val calibratedPct = rawShare.roundToInt().coerceIn(1, MAX_EVIDENCE_PCT)
        val statusTag = if (observationStatus == ObservationStatus.OBSERVING) "Live" else "Session"
        val cardNote = if (cardSummary != null && cardSummary.totalRounds >= MIN_ROUNDS_FOR_SIGNAL) {
            " · Cards: ${cardSummary.totalRounds}r"
        } else {
            ""
        }
        val conflictNote = if (analysis.isConflicted) " · Conflicted" else ""
        val reason = buildString {
            append("$statusTag ${analysis.roundsAnalyzed}r · Str ${analysis.analyticalStrength.roundToInt()}%")
            append(cardNote)
            append(conflictNote)
            if (analysis.consensusSummary.isNotBlank()) {
                append(" · ${analysis.consensusSummary}")
            }
        }

        return SmartOverlayDecision(
            targetRoundNumber = nextRoundNumber,
            isWaiting = false,
            isLocked = true,
            lockedAtMs = nowMs,
            outcome = candidateOutcome,
            evidencePct = calibratedPct,
            dragonPct = analysis.dragonModelShare,
            tigerPct = analysis.tigerModelShare,
            tiePct = analysis.tieModelShare,
            roundsAnalyzed = analysis.roundsAnalyzed,
            analyticalStrength = analysis.analyticalStrength,
            isConflicted = analysis.isConflicted,
            reason = reason
        )
    }

    fun computePipelineStage(
        observationStatus: ObservationStatus,
        gameplayPhase: GameplayPhase,
        isGameplayScreenDetected: Boolean,
        isConnectedToEngine: Boolean,
        analysisStatus: AnalysisStatus,
        decision: SmartOverlayDecision
    ): Pair<PipelineStage, String> {
        if (analysisStatus == AnalysisStatus.THINKING) {
            return PipelineStage.ANALYSING to "Analysing available information"
        }
        if (decision.isLocked && !decision.isWaiting && decision.outcome != null && decision.evidencePct != null) {
            return PipelineStage.PREDICTION_READY to "Prediction ready for R#${decision.targetRoundNumber}"
        }
        if (observationStatus == ObservationStatus.OBSERVING && !isGameplayScreenDetected) {
            return PipelineStage.RECOGNIZING_GAMEPLAY to "Recognizing gameplay"
        }
        if (gameplayPhase == GameplayPhase.CARDS_REVEALED || gameplayPhase == GameplayPhase.ROUND_SETTLED) {
            return PipelineStage.WAITING_FOR_NEW_ROUND to "Waiting for a new round"
        }
        if (!isConnectedToEngine || analysisStatus == AnalysisStatus.DELAYED) {
            return PipelineStage.PREDICTION_UNAVAILABLE to "Prediction unavailable"
        }
        if (observationStatus == ObservationStatus.STOPPED && decision.roundsAnalyzed == 0) {
            return PipelineStage.IDLE to "Start observation or record rounds"
        }
        return PipelineStage.INSUFFICIENT_EVIDENCE to "Insufficient evidence"
    }

    fun formatDisplayLabel(decision: SmartOverlayDecision): String {
        if (decision.isWaiting || !decision.isLocked || decision.outcome == null || decision.evidencePct == null) {
            return "WAITING FOR SUFFICIENT DATA"
        }
        return when (decision.outcome) {
            Outcome.DRAGON -> "🐉 DRAGON · ${decision.evidencePct}%"
            Outcome.TIGER -> "🐅 TIGER · ${decision.evidencePct}%"
            Outcome.TIE -> "🟰 TIE · ${decision.evidencePct}%"
        }
    }

    fun formatStatusHeader(
        decision: SmartOverlayDecision,
        isLearningEnabled: Boolean,
        learningMinutes: Int
    ): String {
        val base = if (!decision.isWaiting && decision.isLocked && decision.outcome != null) {
            "PRE-RESULT LOCK · R#${decision.targetRoundNumber}"
        } else {
            "SMART AI · R#${decision.targetRoundNumber}"
        }
        return if (isLearningEnabled) "$base · LEARN ${learningMinutes}/30m" else base
    }
}
