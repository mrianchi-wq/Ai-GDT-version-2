package com.aigdt.companion.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.util.DisplayMetrics
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.aigdt.companion.MainActivity
import com.aigdt.companion.overlay.FloatingOverlayService
import com.aigdt.companion.model.CompanionObservationState
import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.PredictionPerformance
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.analysis.PredictionPerformanceTracker
import com.aigdt.companion.analysis.SmartAiCoordinator
import com.aigdt.companion.analysis.SessionHistoryMapper
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.recognition.ResultRecognitionEngine
import com.aigdt.companion.recognition.OutcomeRoundTransitionGate
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground Service for Active Screen Observation
 * Manages MediaProjection lifecycle with transparent permission controls.
 * Halts and frees resources immediately upon STOP request.
 * Supports Pause and Resume states.
 */
class ObservationForegroundService : LifecycleService() {

    companion object {
        const val ACTION_START = "ACTION_START_OBSERVATION"
        const val ACTION_STOP = "ACTION_STOP_OBSERVATION"
        const val ACTION_PAUSE = "ACTION_PAUSE_OBSERVATION"
        const val ACTION_RESUME = "ACTION_RESUME_OBSERVATION"
        const val EXTRA_RESULT_CODE = "EXTRA_RESULT_CODE"
        const val EXTRA_DATA_INTENT = "EXTRA_DATA_INTENT"
        const val EXTRA_SESSION_ID = "EXTRA_SESSION_ID"
        const val EXTRA_BACKEND_URL = "EXTRA_BACKEND_URL"

        private const val NOTIFICATION_ID = 4040
        private const val CHANNEL_ID = "ai_gdt_observation_channel"

        private val _observationState = MutableStateFlow(CompanionObservationState())
        val observationState: StateFlow<CompanionObservationState> = _observationState.asStateFlow()

        fun updateState(transform: (CompanionObservationState) -> CompanionObservationState) {
            _observationState.value = transform(_observationState.value)
        }
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var observationLoopJob: Job? = null

    private val recognitionEngine = ResultRecognitionEngine()
    private val roundTransitionGate = OutcomeRoundTransitionGate()
    private val apiClient = AiGdtDataEngineClient()

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)

        when (intent?.action) {
            ACTION_START -> {
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
                val dataIntent = intent.getParcelableExtra<Intent>(EXTRA_DATA_INTENT)
                val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: "GDT-SES-1001"
                val backendUrl = intent.getStringExtra(EXTRA_BACKEND_URL) ?: "http://10.0.2.2:3000"

                apiClient.updateBaseUrl(backendUrl)
                updateState { current ->
                    val changedSession = current.activeSessionId != sessionId
                    if (changedSession) {
                        current.copy(
                            activeSessionId = sessionId,
                            backendUrl = backendUrl,
                            totalRoundsObserved = 0,
                            stats = CompanionSessionStats(),
                            nextRoundAnalysis = null,
                            predictionPerformance = PredictionPerformance(),
                            lastDetectedOutcome = null,
                            lastDetectionConfidence = 0f,
                            lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                            lastDetectionTimestampMs = 0L,
                            lastRecognizedCards = emptyList()
                        )
                    } else {
                        current.copy(activeSessionId = sessionId, backendUrl = backendUrl)
                    }
                }
                startForeground(NOTIFICATION_ID, buildNotification("Active — Restoring Session History"))

                // Restore before starting OCR so the still-visible last result
                // cannot be mistaken for a brand-new round after a restart.
                roundTransitionGate.seedLastAcceptedOutcome(_observationState.value.lastDetectedOutcome)
                lifecycleScope.launch {
                    restoreSessionHistory(sessionId)
                    if (resultCode != 0 && dataIntent != null) {
                        initMediaProjection(resultCode, dataIntent)
                    } else {
                        updateNotification("Ready — Session History Restored")
                    }
                }
            }
            ACTION_PAUSE -> {
                updateState { it.copy(observationStatus = ObservationStatus.PAUSED) }
                updateNotification("Paused — Screen Observation Suspended")
            }
            ACTION_RESUME -> {
                updateState { it.copy(observationStatus = ObservationStatus.OBSERVING) }
                updateNotification("Active — Screen Observation ON")
            }
            ACTION_STOP -> {
                stopObservation()
            }
        }

        return START_NOT_STICKY
    }

    /**
     * Rehydrate the Android overlay from the selected backend session.
     * This is the missing bridge that previously left Smart AI at zero rounds
     * after an app/service restart even though the backend retained the history.
     */
    private suspend fun restoreSessionHistory(sessionId: String) {
        val sessionSnapshot = apiClient.fetchSessionSnapshot(sessionId) ?: return
        val summary = SessionHistoryMapper.summarize(sessionSnapshot.rounds)
        var restored = false
        updateState { current ->
            if (current.activeSessionId != sessionId) {
                current
            } else {
                val shouldRestoreCounters = current.totalRoundsObserved == 0
                restored = shouldRestoreCounters
                val effectiveRoundCount = if (shouldRestoreCounters) summary.totalRounds else current.totalRoundsObserved
                val incomingAnalysis = sessionSnapshot.nextRoundAnalysis
                val currentAnalysisRounds = current.nextRoundAnalysis?.roundsAnalyzed ?: -1
                val analysisIsCurrent = incomingAnalysis != null &&
                    incomingAnalysis.roundsAnalyzed >= effectiveRoundCount &&
                    incomingAnalysis.roundsAnalyzed >= currentAnalysisRounds
                current.copy(
                    totalRoundsObserved = effectiveRoundCount,
                    stats = if (shouldRestoreCounters) summary.stats else current.stats,
                    nextRoundAnalysis = if (analysisIsCurrent) incomingAnalysis else current.nextRoundAnalysis,
                    lastDetectedOutcome = if (shouldRestoreCounters) summary.lastOutcome else current.lastDetectedOutcome,
                    lastDetectionStatus = if (shouldRestoreCounters) summary.lastRecognitionStatus else current.lastDetectionStatus,
                    lastDetectionConfidence = if (shouldRestoreCounters) summary.lastConfidence else current.lastDetectionConfidence,
                    lastDetectionTimestampMs = if (shouldRestoreCounters && summary.lastOutcome != null) System.currentTimeMillis() else current.lastDetectionTimestampMs
                )
            }
        }
        if (restored) {
            // Ignore the already-recorded result banner on the first captured frame.
            roundTransitionGate.seedLastAcceptedOutcome(summary.lastOutcome)
        }
    }

    private fun initMediaProjection(resultCode: Int, dataIntent: Intent) {
        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, dataIntent)

        mediaProjection?.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() {
                stopObservation()
            }
        }, null)

        // Capture at the device's real display resolution. A fixed 720x1280
        // virtual display can crop or distort gameplay on other phone sizes.
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        (getSystemService(Context.WINDOW_SERVICE) as android.view.WindowManager)
            .defaultDisplay.getRealMetrics(metrics)
        val width = metrics.widthPixels.coerceAtLeast(1)
        val height = metrics.heightPixels.coerceAtLeast(1)
        val density = metrics.densityDpi

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        virtualDisplay = mediaProjection?.createVirtualDisplay(
            "AI-GDT-Display",
            width,
            height,
            density,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader?.surface,
            null,
            null
        )

        updateState {
            it.copy(
                observationStatus = ObservationStatus.OBSERVING,
                isMediaProjectionGranted = true,
                observationStartTimeMs = System.currentTimeMillis()
            )
        }
        updateNotification("Active — Screen Observation ON")

        startCaptureLoop()
    }

    private fun startCaptureLoop() {
        observationLoopJob?.cancel()
        observationLoopJob = lifecycleScope.launch {
            while (isActive && _observationState.value.observationStatus != ObservationStatus.STOPPED) {
                // If paused, skip optical recognition iterations
                if (_observationState.value.observationStatus == ObservationStatus.PAUSED) {
                    delay(1000L)
                    continue
                }

                delay(1200L) // Sampling interval for optical reading

                val image = imageReader?.acquireLatestImage()
                if (image != null) {
                    try {
                        val planes = image.planes
                        val buffer = planes[0].buffer
                        val pixelStride = planes[0].pixelStride
                        val rowStride = planes[0].rowStride
                        val rowPadding = rowStride - pixelStride * image.width

                        val paddedBitmap = Bitmap.createBitmap(
                            image.width + rowPadding / pixelStride,
                            image.height,
                            Bitmap.Config.ARGB_8888
                        )
                        paddedBitmap.copyPixelsFromBuffer(buffer)
                        // Remove ImageReader row padding before OCR so all
                        // recognition coordinates match the real captured frame.
                        val bitmap = Bitmap.createBitmap(paddedBitmap, 0, 0, image.width, image.height)
                        paddedBitmap.recycle()

                        // Analyze the exact visible frame with on-device ML Kit OCR.
                        val observationResult = recognitionEngine.analyzeFrame(bitmap)
                        bitmap.recycle()
                        updateState { it.copy(lastRecognizedCards = observationResult.recognizedCards) }

                        val candidate = if (
                            observationResult.status == RecognitionStatus.CONFIRMED
                        ) observationResult.outcome else null
                        val acceptedRound = roundTransitionGate.onFrame(candidate)
                        if (acceptedRound != null) {
                            handleDetectedOutcome(acceptedRound, observationResult.confidence)
                        } else if (candidate == null) {
                            updateState {
                                it.copy(
                                    lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                                    lastDetectionTimestampMs = System.currentTimeMillis()
                                )
                            }
                        }
                    } catch (e: Exception) {
                        // Safe skip on frame drops
                    } finally {
                        image.close()
                    }
                }
            }
        }
    }

    private fun handleDetectedOutcome(outcome: Outcome, confidence: Float) {
        val currentState = _observationState.value
        val priorDecision = SmartAiCoordinator.decide(
            currentState.observationStatus,
            currentState.learningMode.isEnabled,
            currentState.nextRoundAnalysis
        )
        // Duplicate/persistent banners are filtered by OutcomeRoundTransitionGate
        // before this method is called. No time-only heuristic is used here.
        val newRounds = currentState.totalRoundsObserved + 1
        val curStats = currentState.stats
        val newD = curStats.dragonCount + (if (outcome == Outcome.DRAGON) 1 else 0)
        val newT = curStats.tigerCount + (if (outcome == Outcome.TIGER) 1 else 0)
        val newE = curStats.tieCount + (if (outcome == Outcome.TIE) 1 else 0)
        val dPct = if (newRounds > 0) (newD.toFloat() / newRounds) * 100f else 0f
        val tPct = if (newRounds > 0) (newT.toFloat() / newRounds) * 100f else 0f
        val ePct = if (newRounds > 0) (newE.toFloat() / newRounds) * 100f else 0f

        val streakCount = if (curStats.currentStreakOutcome == outcome) curStats.currentStreakCount + 1 else 1
        val updatedStats = curStats.copy(
            totalRounds = newRounds,
            dragonCount = newD,
            tigerCount = newT,
            tieCount = newE,
            dragonPct = dPct,
            tigerPct = tPct,
            tiePct = ePct,
            currentStreakOutcome = outcome,
            currentStreakCount = streakCount,
            longestDragonStreak = if (outcome == Outcome.DRAGON) maxOf(curStats.longestDragonStreak, streakCount) else curStats.longestDragonStreak,
            longestTigerStreak = if (outcome == Outcome.TIGER) maxOf(curStats.longestTigerStreak, streakCount) else curStats.longestTigerStreak
        )

        // If in learning mode, increment learning counter
        val updatedLearning = if (currentState.learningMode.isEnabled) {
            currentState.learningMode.copy(
                roundsCollectedDuringLearning = currentState.learningMode.roundsCollectedDuringLearning + 1
            )
        } else {
            currentState.learningMode
        }

        updateState {
            it.copy(
                lastDetectedOutcome = outcome,
                lastDetectionConfidence = confidence,
                lastDetectionStatus = RecognitionStatus.CONFIRMED,
                lastDetectionTimestampMs = System.currentTimeMillis(),
                totalRoundsObserved = newRounds,
                stats = updatedStats,
                predictionPerformance = PredictionPerformanceTracker.evaluatePriorPrediction(
                    priorDecision, currentState.predictionPerformance, outcome
                ),
                nextRoundAnalysis = null,
                learningMode = updatedLearning
            )
        }

        // Send to AI GDT Backend Engine
        lifecycleScope.launch {
            val nextAnalysis = apiClient.recordRoundAndFetchNextAnalysis(
                sessionId = currentState.activeSessionId,
                outcome = outcome,
                source = RecordSource.OBSERVED,
                recognitionStatus = RecognitionStatus.CONFIRMED,
                confidence = confidence
            )
            if (nextAnalysis != null) {
                updateState { state ->
                    if (state.activeSessionId == currentState.activeSessionId &&
                        nextAnalysis.roundsAnalyzed >= state.totalRoundsObserved) {
                        state.copy(nextRoundAnalysis = nextAnalysis)
                    } else state
                }
            }
        }
    }

    private fun stopObservation() {
        observationLoopJob?.cancel()
        observationLoopJob = null

        virtualDisplay?.release()
        virtualDisplay = null

        imageReader?.close()
        imageReader = null

        mediaProjection?.stop()
        mediaProjection = null

        updateState {
            it.copy(
                observationStatus = ObservationStatus.STOPPED,
                isMediaProjectionGranted = false
            )
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "AI GDT Observation Channel",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows live observation status"
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(statusText: String) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification(statusText))
    }

    private fun buildNotification(statusText: String): Notification {
        val launchIntent = Intent(this, MainActivity::class.java)
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val stopIntent = Intent(this, ObservationForegroundService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        // These notification actions remain reachable even while the overlay
        // window is touch-through and cannot receive taps.
        val touchThroughIntent = Intent(this, FloatingOverlayService::class.java).apply {
            action = FloatingOverlayService.ACTION_ENABLE_TOUCH_THROUGH
        }
        val touchThroughPending = PendingIntent.getService(
            this, 2, touchThroughIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val restoreControlsIntent = Intent(this, FloatingOverlayService::class.java).apply {
            action = FloatingOverlayService.ACTION_RESTORE_OVERLAY_CONTROLS
        }
        val restoreControlsPending = PendingIntent.getService(
            this, 3, restoreControlsIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AI GDT Observation Companion")
            .setContentText(statusText)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentIntent(pendingIntent)
            .addAction(android.R.drawable.ic_menu_view, "Game touch", touchThroughPending)
            .addAction(android.R.drawable.ic_menu_manage, "Overlay controls", restoreControlsPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPending)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    override fun onDestroy() {
        stopObservation()
        recognitionEngine.release()
        super.onDestroy()
    }
}
