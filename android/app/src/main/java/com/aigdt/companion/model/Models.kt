package com.aigdt.companion.model

import kotlin.math.abs

enum class Outcome {
    DRAGON,
    TIGER,
    TIE
}

enum class RecordSource {
    OBSERVED,
    MANUAL
}

enum class RecognitionStatus {
    CONFIRMED,
    INSUFFICIENT_DATA,
    MANUAL_ENTRY
}

enum class ObservationStatus {
    STOPPED,
    OBSERVING,
    PAUSED
}

enum class GameplayPhase {
    UNKNOWN,
    BETTING_OR_IDLE,
    CARDS_REVEALED,
    ROUND_SETTLED
}

enum class PipelineStage {
    IDLE,
    RECOGNIZING_GAMEPLAY,
    WAITING_FOR_NEW_ROUND,
    ANALYSING,
    PREDICTION_READY,
    INSUFFICIENT_EVIDENCE,
    PREDICTION_UNAVAILABLE
}

data class ObservationResult(
    val outcome: Outcome?,
    val rawText: String,
    val confidence: Float,
    val status: RecognitionStatus,
    val timestampMs: Long = System.currentTimeMillis(),
    val cardProfileId: String? = null,
    val historyTokens: List<String> = emptyList(),
    val gameplayPhase: GameplayPhase = GameplayPhase.UNKNOWN,
    val bannerOutcome: Outcome? = null
)

data class RoundRecordPayload(
    val sessionId: String,
    val roundNumber: Int,
    val result: Outcome,
    val timestamp: String,
    val source: RecordSource,
    val recognitionStatus: RecognitionStatus,
    val confidenceScore: Float?
)

data class StoredRound(
    val roundNumber: Int,
    val outcome: Outcome,
    val source: RecordSource = RecordSource.MANUAL,
    val recognitionStatus: RecognitionStatus = RecognitionStatus.MANUAL_ENTRY,
    val confidence: Float = 0f,
    val dragonCard: String? = null,
    val tigerCard: String? = null
)

/**
 * Historical statistics snapshot for Floating Overlay and Main UI
 */
data class CompanionSessionStats(
    val totalRounds: Int = 0,
    val dragonCount: Int = 0,
    val tigerCount: Int = 0,
    val tieCount: Int = 0,
    val dragonPct: Float = 0f,
    val tigerPct: Float = 0f,
    val tiePct: Float = 0f,
    val currentStreakOutcome: Outcome? = null,
    val currentStreakCount: Int = 0,
    val longestDragonStreak: Int = 0,
    val longestTigerStreak: Int = 0,
    val experimentalDragonEstimate: Float? = null,
    val experimentalTigerEstimate: Float? = null,
    val experimentalTieEstimate: Float? = null,
    val estimateSampleExplanation: String = "Awaiting sufficient empirical sample",
    val isEvidenceLimited: Boolean = true
)

/**
 * Learning Mode State:
 * - Minimum duration: 30 minutes (1,800,000 ms)
 * - Historical observation and analysis continue while active.
 */
data class LearningModeState(
    val isEnabled: Boolean = false,
    val startTimeMs: Long = 0L,
    val targetDurationMs: Long = 30 * 60 * 1000L, // 30 minutes minimum
    val accumulatedDurationMs: Long = 0L,
    val roundsCollectedDuringLearning: Int = 0
) {
    fun hasMetTargetAt(nowMs: Long): Boolean {
        val activeElapsed = if (isEnabled) (nowMs - startTimeMs).coerceAtLeast(0L) else 0L
        return accumulatedDurationMs + activeElapsed >= targetDurationMs
    }

    val isTargetDurationMet: Boolean
        get() = hasMetTargetAt(System.currentTimeMillis())

    val totalElapsedMinutes: Int
        get() {
            val activeElapsed = if (isEnabled) (System.currentTimeMillis() - startTimeMs).coerceAtLeast(0L) else 0L
            return ((accumulatedDurationMs + activeElapsed) / 60000L).toInt()
        }
}

enum class AnalysisStatus {
    WAITING_FOR_DATA,
    THINKING,
    READY_WAITING_FOR_TIMING,
    DELAYED
}

data class AnalysisSnapshot(
    val dragonModelShare: Float,
    val tigerModelShare: Float,
    val tieModelShare: Float,
    val leadingSignal: String,
    val analyticalStrength: Float,
    val roundsAnalyzed: Int,
    val isEvidenceLimited: Boolean,
    val disclaimer: String,
    val isConflicted: Boolean = false,
    val evidenceLimitationNote: String = "",
    val mainFactors: List<String> = emptyList(),
    val consensusSummary: String = ""
)

data class SmartOverlayDecision(
    val targetRoundNumber: Int = 1,
    val isWaiting: Boolean = true,
    val isLocked: Boolean = false,
    val lockedAtMs: Long = 0L,
    val outcome: Outcome? = null,
    val evidencePct: Int? = null,
    val dragonPct: Float = 0f,
    val tigerPct: Float = 0f,
    val tiePct: Float = 0f,
    val roundsAnalyzed: Int = 0,
    val analyticalStrength: Float = 0f,
    val isConflicted: Boolean = false,
    val reason: String = "WAITING FOR SUFFICIENT DATA"
)

data class PredictionPerformance(
    val totalPredictions: Int = 0,
    val correctPredictions: Int = 0,
    val incorrectPredictions: Int = 0,
    val abstainedRounds: Int = 0,
    val lastPrediction: Outcome? = null,
    val lastPredictionPct: Int? = null,
    val lastActualOutcome: Outcome? = null,
    val lastWasCorrect: Boolean? = null,
    val lastEvaluatedRoundNumber: Int = 0,
    val cumulativePredictedProb: Double = 0.0,
    val brierScoreSum: Double = 0.0
) {
    val accuracyPct: Float?
        get() = if (totalPredictions > 0) {
            (correctPredictions.toFloat() / totalPredictions.toFloat()) * 100f
        } else {
            null
        }

    val meanPredictedConfidencePct: Float?
        get() = if (totalPredictions > 0 && cumulativePredictedProb > 0.0) {
            ((cumulativePredictedProb / totalPredictions.toDouble()) * 100.0).toFloat()
        } else {
            null
        }

    val meanBrierScore: Float?
        get() = if (totalPredictions > 0 && brierScoreSum >= 0.0) {
            (brierScoreSum / totalPredictions.toDouble()).toFloat()
        } else {
            null
        }

    val calibrationGapPct: Float?
        get() {
            val acc = accuracyPct ?: return null
            val meanPred = meanPredictedConfidencePct ?: return null
            return abs(acc - meanPred)
        }
}

/**
 * Full state tracked by Companion foreground service and overlay
 */
data class CompanionObservationState(
    val observationStatus: ObservationStatus = ObservationStatus.STOPPED,
    val isMediaProjectionGranted: Boolean = false,
    val isOverlayPermissionGranted: Boolean = false,
    val isOverlayShowing: Boolean = false,
    val isOverlayMinimized: Boolean = false,
    val isTouchThroughEnabled: Boolean = false,
    val isTestMode: Boolean = false,
    val observationStartTimeMs: Long = 0L,
    val lastDetectedOutcome: Outcome? = null,
    val lastAutoRecordedOutcome: Outcome? = null,
    val lastAutoHistorySignature: String? = null,
    val lastDetectionConfidence: Float = 0f,
    val lastDetectionRawText: String = "",
    val lastDetectionStatus: RecognitionStatus = RecognitionStatus.INSUFFICIENT_DATA,
    val lastDetectionTimestampMs: Long = 0L,
    val totalRoundsObserved: Int = 0,
    val activeSessionId: String = "GDT-SES-1001",
    val backendUrl: String = "http://10.0.2.2:3000",
    val isConnectedToEngine: Boolean = false,
    val stats: CompanionSessionStats = CompanionSessionStats(),
    val learningMode: LearningModeState = LearningModeState(),
    val analysisStatus: AnalysisStatus = AnalysisStatus.WAITING_FOR_DATA,
    val lastAnalysisDurationMs: Long = 0L,
    val analysisDisclaimer: String = "Waiting for verified round data",
    val lastDragonCardLabel: String? = null,
    val lastTigerCardLabel: String? = null,
    val cardRoundsRecorded: Int = 0,
    val cardRecognitionMessage: String = "Waiting for both cards to be recognized",
    val cardHistoryDragonPct: Float = 0f,
    val cardHistoryTigerPct: Float = 0f,
    val cardHistoryTiePct: Float = 0f,
    val gameplayPhase: GameplayPhase = GameplayPhase.UNKNOWN,
    val isGameplayScreenDetected: Boolean = false,
    val latestAnalysisSnapshot: AnalysisSnapshot? = null,
    val smartDecision: SmartOverlayDecision = SmartOverlayDecision(),
    val predictionPerformance: PredictionPerformance = PredictionPerformance(),
    val pipelineStage: PipelineStage = PipelineStage.IDLE,
    val pipelineStatusMessage: String = "Start observation or record rounds to activate Smart AI",
    val diagnosticMessage: String = "Ready for screen observation"
) {
    val isObserving: Boolean
        get() = observationStatus == ObservationStatus.OBSERVING

    val isPaused: Boolean
        get() = observationStatus == ObservationStatus.PAUSED
}
