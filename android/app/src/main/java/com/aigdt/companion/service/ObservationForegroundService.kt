package com.aigdt.companion.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.ServiceInfo
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.aigdt.companion.BuildConfig
import com.aigdt.companion.MainActivity
import com.aigdt.companion.model.CompanionObservationState
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.recognition.ResultRecognitionEngine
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
    // Require the result banner to disappear for several frames before another result can be recorded.
    private var resultDetectionArmed = true
    private var consecutiveNoResultFrames = 0
    private var pendingOutcome: Outcome? = null
    private var pendingOutcomeFrames = 0

    private val recognitionEngine = ResultRecognitionEngine()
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
                val backendUrl = intent.getStringExtra(EXTRA_BACKEND_URL) ?: if (BuildConfig.DEBUG) "http://10.0.2.2:3000" else ""

                apiClient.updateBaseUrl(backendUrl)
                updateState { it.copy(activeSessionId = sessionId, backendUrl = backendUrl) }
                lifecycleScope.launch {
                    val connected = apiClient.pingHealth()
                    updateState { it.copy(isConnectedToEngine = connected) }
                }

                ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification("Active — Screen Observation ON"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)

                if (resultCode != 0 && dataIntent != null) {
                    initMediaProjection(resultCode, dataIntent)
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

    private fun initMediaProjection(resultCode: Int, dataIntent: Intent) {
        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, dataIntent)

        mediaProjection?.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() {
                stopObservation()
            }
        }, null)

        val metrics = resources.displayMetrics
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
                    var frameBitmap: Bitmap? = null
                    try {
                        val planes = image.planes
                        val buffer = planes[0].buffer
                        val pixelStride = planes[0].pixelStride
                        val rowStride = planes[0].rowStride
                        val rowPadding = rowStride - pixelStride * image.width

                        val bitmap = Bitmap.createBitmap(
                            image.width + rowPadding / pixelStride,
                            image.height,
                            Bitmap.Config.ARGB_8888
                        )
                        frameBitmap = bitmap
                        bitmap.copyPixelsFromBuffer(buffer)

                        // Analyze frame with ML Kit OCR
                        val observationResult = recognitionEngine.analyzeFrame(bitmap)

                        if (observationResult.status == RecognitionStatus.CONFIRMED && observationResult.outcome != null) {
                            consecutiveNoResultFrames = 0
                            if (pendingOutcome == observationResult.outcome) {
                                pendingOutcomeFrames += 1
                            } else {
                                pendingOutcome = observationResult.outcome
                                pendingOutcomeFrames = 1
                            }
                            // Require the same explicit winner phrase in two consecutive frames.
                            if (resultDetectionArmed && pendingOutcomeFrames >= 2) {
                                resultDetectionArmed = false
                                handleDetectedOutcome(observationResult.outcome, observationResult.confidence)
                            }
                        } else {
                            pendingOutcome = null
                            pendingOutcomeFrames = 0
                            consecutiveNoResultFrames += 1
                            if (consecutiveNoResultFrames >= 3) {
                                resultDetectionArmed = true
                            }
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
                        frameBitmap?.recycle()
                        image.close()
                    }
                }
            }
        }
    }

    private fun handleDetectedOutcome(outcome: Outcome, confidence: Float) {
        val currentState = _observationState.value
        // Avoid duplicate spam if same outcome detected within 4 seconds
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
                learningMode = updatedLearning
            )
        }

        // Send to AI GDT Backend Engine
        lifecycleScope.launch {
            val synced = apiClient.recordRound(
                sessionId = currentState.activeSessionId,
                outcome = outcome,
                source = RecordSource.OBSERVED,
                recognitionStatus = RecognitionStatus.CONFIRMED,
                confidence = confidence
            )
            updateState { it.copy(isConnectedToEngine = synced) }
        }
    }

    private fun stopObservation() {
        observationLoopJob?.cancel()
        observationLoopJob = null

        virtualDisplay?.release()
        virtualDisplay = null

        imageReader?.close()
        imageReader = null

        val projectionToStop = mediaProjection
        mediaProjection = null
        projectionToStop?.stop()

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

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AI GDT Observation Companion")
            .setContentText(statusText)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentIntent(pendingIntent)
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
