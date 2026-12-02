package com.aigdt.companion.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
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
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.aigdt.companion.MainActivity
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.CompanionObservationState
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.recognition.ResultRecognitionEngine
import com.aigdt.companion.recognition.CardRecognitionEngine
import com.aigdt.companion.recognition.CardRoundRecord
import com.aigdt.companion.recognition.CardRoundStore
import com.aigdt.companion.recognition.GameCardCropper
import com.aigdt.companion.recognition.PlayingCard
import com.aigdt.companion.recognition.YonoDragonTigerPortraitProfile
import com.aigdt.companion.recognition.HistoryStripRoundGate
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
    private val cardRecognitionEngine = CardRecognitionEngine()
    private val cardRoundStore by lazy { CardRoundStore(applicationContext) }
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }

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
                updateState {
                    it.copy(
                        activeSessionId = sessionId,
                        backendUrl = backendUrl,
                        lastDetectedOutcome = null,
                        lastAutoRecordedOutcome = null,
                        lastAutoHistorySignature = null,
                        lastDetectionRawText = "",
                        lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                        lastDetectionTimestampMs = 0L
                    )
                }

                startForeground(NOTIFICATION_ID, buildNotification("Active — Screen Observation ON"))

                lifecycleScope.launch {
                    val backendSessionId = apiClient.ensureSessionId()
                    if (!backendSessionId.isNullOrBlank()) {
                        updateState { it.copy(activeSessionId = backendSessionId) }
                    }
                }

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
        // Preserve the device's aspect ratio while bounding OCR memory use.
        val maxDimension = maxOf(metrics.widthPixels, metrics.heightPixels).coerceAtLeast(1)
        val scale = minOf(1f, 1280f / maxDimension.toFloat())
        val width = (metrics.widthPixels * scale).toInt().coerceAtLeast(1)
        val height = (metrics.heightPixels * scale).toInt().coerceAtLeast(1)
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
                        try {
                            bitmap.copyPixelsFromBuffer(buffer)

                            // Exclude ImageReader row padding before applying normalized
                            // screen coordinates; OCR must see only actual visible pixels.
                            val frameBitmap = Bitmap.createBitmap(bitmap, 0, 0, image.width, image.height)
                            try {
                                val observationResult = recognitionEngine.analyzeFrame(frameBitmap)
                                if (observationResult.status == RecognitionStatus.CONFIRMED && observationResult.outcome != null) {
                                    handleDetectedOutcome(
                                        observationResult.outcome,
                                        observationResult.confidence,
                                        observationResult.rawText.takeIf { it.startsWith("HISTORY:") },
                                        observationResult.cardProfileId,
                                        frameBitmap
                                    )
                                } else {
                                    updateState {
                                        it.copy(
                                            lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                                            lastDetectionRawText = observationResult.rawText,
                                            lastDetectionTimestampMs = System.currentTimeMillis()
                                        )
                                    }
                                }
                            } finally {
                                frameBitmap.recycle()
                            }
                        } finally {
                            bitmap.recycle()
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

    private suspend fun handleDetectedOutcome(
        outcome: Outcome,
        confidence: Float,
        historySignature: String?,
        cardProfileId: String?,
        frameBitmap: Bitmap
    ) {
        val currentState = _observationState.value
        // A changed visible history signature identifies a new round even when
        // two consecutive outcomes match. If the history strip is unavailable,
        // retain the conservative distinct-outcome fallback.
        if (!HistoryStripRoundGate.shouldRecord(
                previousSignature = currentState.lastAutoHistorySignature,
                nextSignature = historySignature,
                previousOutcome = currentState.lastAutoRecordedOutcome,
                nextOutcome = outcome
            )
        ) return

        // On first attachment, seed the session from every visible history tile.
        // On later frames, add only the suffix not already present (including a
        // one-position sliding-window overlap when the strip is full).
        val visibleHistory = parseHistoryOutcomes(historySignature).ifEmpty { listOf(outcome) }
        val previousHistory = parseHistoryOutcomes(currentState.lastAutoHistorySignature)
        val newlyObserved = when {
            previousHistory.isEmpty() -> visibleHistory
            visibleHistory.size > previousHistory.size &&
                visibleHistory.take(previousHistory.size) == previousHistory ->
                visibleHistory.drop(previousHistory.size)
            else -> {
                val overlap = (minOf(previousHistory.size, visibleHistory.size) downTo 1)
                    .firstOrNull { size ->
                        previousHistory.takeLast(size) == visibleHistory.take(size)
                    } ?: 0
                visibleHistory.drop(overlap)
            }
        }.ifEmpty { listOf(outcome) }

        val newRounds = currentState.totalRoundsObserved + newlyObserved.size

        // Card OCR is limited to the known Yono portrait card-face regions.
        // Save only when both cards parse and their rank-derived result matches
        // the independently recognized visible history outcome.
        val recognizedCards = if (cardProfileId == YonoDragonTigerPortraitProfile.PROFILE_ID) {
            val dragonCrop = runCatching {
                GameCardCropper.crop(frameBitmap, YonoDragonTigerPortraitProfile.dragonCard)
            }.getOrNull()
            val tigerCrop = runCatching {
                GameCardCropper.crop(frameBitmap, YonoDragonTigerPortraitProfile.tigerCard)
            }.getOrNull()
            if (dragonCrop == null || tigerCrop == null) {
                dragonCrop?.recycle()
                tigerCrop?.recycle()
                null to null
            } else {
                val dragonCard = try {
                    cardRecognitionEngine.recognizeCardCrop(dragonCrop).card
                } catch (_: Exception) {
                    null
                } finally {
                    dragonCrop.recycle()
                }
                val tigerCard = try {
                    cardRecognitionEngine.recognizeCardCrop(tigerCrop).card
                } catch (_: Exception) {
                    null
                } finally {
                    tigerCrop.recycle()
                }
                dragonCard to tigerCard
            }
        } else {
            null to null
        }
        val dragonCard = recognizedCards.first
        val tigerCard = recognizedCards.second
        val cardRoundId = historySignature ?: "${currentState.activeSessionId}-round-${newRounds}"
        val verifiedCardRecord = if (dragonCard != null && tigerCard != null) {
            CardRoundRecord(
                roundId = cardRoundId,
                dragonCard = dragonCard,
                tigerCard = tigerCard,
                timestampMs = System.currentTimeMillis(),
                source = RecordSource.OBSERVED
            ).takeIf { it.outcome == outcome }
        } else null
        verifiedCardRecord?.let { cardRoundStore.addIfAbsent(it) }

        val cardStatusMessage = when {
            cardProfileId != YonoDragonTigerPortraitProfile.PROFILE_ID ->
                "Card layout not verified for this game screen"
            dragonCard == null || tigerCard == null ->
                "Card OCR incomplete; outcome recorded without card details"
            verifiedCardRecord == null ->
                "Card ranks disagree with history result; card round not saved"
            else -> "Both cards verified against history result"
        }
        val cardHistorySummary = cardRoundStore.summary()
        val cardRoundsCount = cardHistorySummary.totalRounds
        val cardHistoryTotal = cardRoundsCount.coerceAtLeast(1)
        val cardHistoryDragonPct =
            ((cardHistorySummary.outcomeCounts[Outcome.DRAGON] ?: 0).toFloat() / cardHistoryTotal) * 100f
        val cardHistoryTigerPct =
            ((cardHistorySummary.outcomeCounts[Outcome.TIGER] ?: 0).toFloat() / cardHistoryTotal) * 100f
        val cardHistoryTiePct =
            ((cardHistorySummary.outcomeCounts[Outcome.TIE] ?: 0).toFloat() / cardHistoryTotal) * 100f
        val curStats = currentState.stats
        val newD = curStats.dragonCount + newlyObserved.count { it == Outcome.DRAGON }
        val newT = curStats.tigerCount + newlyObserved.count { it == Outcome.TIGER }
        val newE = curStats.tieCount + newlyObserved.count { it == Outcome.TIE }
        val dPct = if (newRounds > 0) (newD.toFloat() / newRounds) * 100f else 0f
        val tPct = if (newRounds > 0) (newT.toFloat() / newRounds) * 100f else 0f
        val ePct = if (newRounds > 0) (newE.toFloat() / newRounds) * 100f else 0f

        val streakState = newlyObserved.fold(
            Pair(
                Pair(curStats.currentStreakOutcome, curStats.currentStreakCount),
                Pair(curStats.longestDragonStreak, curStats.longestTigerStreak)
            )
        ) { acc, next ->
            val count = if (acc.first.first == next) acc.first.second + 1 else 1
            Pair(
                Pair(next, count),
                Pair(
                    maxOf(acc.second.first, if (next == Outcome.DRAGON) count else 0),
                    maxOf(acc.second.second, if (next == Outcome.TIGER) count else 0)
                )
            )
        }
        val streakCount = streakState.first.second
        val updatedStats = curStats.copy(
            totalRounds = newRounds,
            dragonCount = newD,
            tigerCount = newT,
            tieCount = newE,
            dragonPct = dPct,
            tigerPct = tPct,
            tiePct = ePct,
            currentStreakOutcome = streakState.first.first,
            currentStreakCount = streakCount,
            longestDragonStreak = streakState.second.first,
            longestTigerStreak = streakState.second.second
        )

        // If in learning mode, increment learning counter
        val updatedLearning = if (currentState.learningMode.isEnabled) {
            currentState.learningMode.copy(
                roundsCollectedDuringLearning = currentState.learningMode.roundsCollectedDuringLearning + newlyObserved.size
            )
        } else {
            currentState.learningMode
        }

        updateState {
            it.copy(
                lastDetectedOutcome = outcome,
                lastAutoRecordedOutcome = outcome,
                lastAutoHistorySignature = historySignature,
                lastDetectionConfidence = confidence,
                lastDetectionRawText = historySignature ?: outcome.name,
                lastDetectionStatus = RecognitionStatus.CONFIRMED,
                lastDetectionTimestampMs = System.currentTimeMillis(),
                totalRoundsObserved = newRounds,
                stats = updatedStats,
                learningMode = updatedLearning,
                lastDragonCardLabel = dragonCard?.let(::formatCardLabel),
                lastTigerCardLabel = tigerCard?.let(::formatCardLabel),
                cardRoundsRecorded = cardRoundsCount,
                cardRecognitionMessage = cardStatusMessage,
                cardHistoryDragonPct = cardHistoryDragonPct,
                cardHistoryTigerPct = cardHistoryTigerPct,
                cardHistoryTiePct = cardHistoryTiePct,
                analysisStatus = AnalysisStatus.THINKING,
                lastAnalysisDurationMs = 0L,
                analysisDisclaimer = "Analysing Dragon, Tiger and Tie; comparing all 10 analytical modules."
            )
        }

        // The backend runs the ten-module coordinator and returns a fresh
        // three-way model allocation. Wait for the response without a prediction deadline.
        lifecycleScope.launch {
            val analysisStartedAt = System.currentTimeMillis()
            newlyObserved.dropLast(1).forEach { historicalOutcome ->
                apiClient.recordRound(
                    sessionId = currentState.activeSessionId,
                    outcome = historicalOutcome,
                    source = RecordSource.OBSERVED,
                    recognitionStatus = RecognitionStatus.CONFIRMED,
                    confidence = confidence
                )
            }
            val snapshot = apiClient.recordRoundWithAnalysis(
                sessionId = currentState.activeSessionId,
                outcome = newlyObserved.last(),
                source = RecordSource.OBSERVED,
                recognitionStatus = RecognitionStatus.CONFIRMED,
                confidence = confidence
            )
            val durationMs = System.currentTimeMillis() - analysisStartedAt
            updateState { state ->
                if (snapshot != null) {
                    state.copy(
                        stats = state.stats.copy(
                            experimentalDragonEstimate = snapshot.dragonModelShare,
                            experimentalTigerEstimate = snapshot.tigerModelShare,
                            experimentalTieEstimate = snapshot.tieModelShare,
                            estimateSampleExplanation = snapshot.disclaimer,
                            isEvidenceLimited = snapshot.isEvidenceLimited
                        ),
                        analysisStatus = AnalysisStatus.READY_WAITING_FOR_TIMING,
                        lastAnalysisDurationMs = durationMs,
                        analysisDisclaimer = "${snapshot.disclaimer} Completed in ${durationMs} ms. Waiting for a reliable game countdown; this is not a timed final prediction."
                    )
                } else {
                    state.copy(
                        analysisStatus = AnalysisStatus.DELAYED,
                        lastAnalysisDurationMs = durationMs,
                        analysisDisclaimer = "No fresh analysis result returned. No new candidate is displayed."
                    )
                }
            }
        }
    }

    private fun parseHistoryOutcomes(signature: String?): List<Outcome> {
        if (signature.isNullOrBlank() || !signature.startsWith("HISTORY:")) return emptyList()
        return signature.removePrefix("HISTORY:").split(Regex("\\s+")).mapNotNull { token ->
            when (token.uppercase()) {
                "D", "DRAGON" -> Outcome.DRAGON
                "T", "TIGER" -> Outcome.TIGER
                "E", "TIE", "DRAW" -> Outcome.TIE
                else -> null
            }
        }
    }

    private fun formatCardLabel(card: PlayingCard): String {
        val rank = when (card.rank.name) {
            "ACE" -> "A"
            "JACK" -> "J"
            "QUEEN" -> "Q"
            "KING" -> "K"
            else -> card.rank.strength.toString()
        }
        val suit = when (card.suit.name) {
            "SPADES" -> "♠"
            "HEARTS" -> "♥"
            "DIAMONDS" -> "♦"
            else -> "♣"
        }
        return rank + suit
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
        cardRecognitionEngine.release()
        super.onDestroy()
    }
}
