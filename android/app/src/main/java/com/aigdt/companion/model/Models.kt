package com.aigdt.companion.model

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

data class ObservationResult(
    val outcome: Outcome?,
    val rawText: String,
    val confidence: Float,
    val status: RecognitionStatus,
    val timestampMs: Long = System.currentTimeMillis(),
    val cardProfileId: String? = null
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
    val disclaimer: String
)

/**
 * Full state tracked by Companion foreground service and overlay
 */
data class CompanionObservationState(
    val observationStatus: ObservationStatus = ObservationStatus.STOPPED,
    val isMediaProjectionGranted: Boolean = false,
    val isOverlayPermissionGranted: Boolean = false,
    val isOverlayShowing: Boolean = false,
    val isOverlayMinimized: Boolean = false,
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
    val cardHistoryTiePct: Float = 0f
) {
    val isObserving: Boolean
        get() = observationStatus == ObservationStatus.OBSERVING

    val isPaused: Boolean
        get() = observationStatus == ObservationStatus.PAUSED
}
