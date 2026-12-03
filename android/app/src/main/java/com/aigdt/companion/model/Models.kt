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
    val timestampMs: Long = System.currentTimeMillis()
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

/** Conservative next-round signal shown by the floating companion. */
data class NextRoundSignal(
    val suggestedOutcome: Outcome? = null,
    val dragonPct: Float = 0f,
    val tigerPct: Float = 0f,
    val tiePct: Float = 0f,
    val sampleSize: Int = 0,
    val transitionSampleSize: Int = 0,
    val status: String = "COLLECTING",
    val explanation: String = "Awaiting verified rounds"
)

/**
 * Learning Mode State:
 * - Minimum duration: 30 minutes (1,800,000 ms)
 * - Directional suggestions are strictly suppressed while active.
 */
data class LearningModeState(
    val isEnabled: Boolean = false,
    val startTimeMs: Long = 0L,
    val targetDurationMs: Long = 30 * 60 * 1000L, // 30 minutes minimum
    val accumulatedDurationMs: Long = 0L,
    val roundsCollectedDuringLearning: Int = 0
) {
    val isTargetDurationMet: Boolean
        get() = (accumulatedDurationMs + if (isEnabled) (System.currentTimeMillis() - startTimeMs) else 0L) >= targetDurationMs

    val totalElapsedMinutes: Int
        get() = (((accumulatedDurationMs + if (isEnabled) (System.currentTimeMillis() - startTimeMs) else 0L)) / 60000L).toInt()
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
    val isTestMode: Boolean = false,
    val observationStartTimeMs: Long = 0L,
    val lastDetectedOutcome: Outcome? = null,
    val lastDetectionConfidence: Float = 0f,
    val lastDetectionStatus: RecognitionStatus = RecognitionStatus.INSUFFICIENT_DATA,
    val lastDetectionTimestampMs: Long = 0L,
    val totalRoundsObserved: Int = 0,
    val activeSessionId: String = "GDT-SES-1001",
    val backendUrl: String = "http://10.0.2.2:3000",
    val isConnectedToEngine: Boolean = false,
    val stats: CompanionSessionStats = CompanionSessionStats(),
    val recentOutcomes: List<Outcome> = emptyList(),
    val nextRoundSignal: NextRoundSignal = NextRoundSignal(),
    val learningMode: LearningModeState = LearningModeState()
) {
    val isObserving: Boolean
        get() = observationStatus == ObservationStatus.OBSERVING

    val isPaused: Boolean
        get() = observationStatus == ObservationStatus.PAUSED
}
