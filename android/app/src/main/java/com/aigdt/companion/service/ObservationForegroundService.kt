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
import com.aigdt.companion.analysis.PredictionPerformanceStore
import com.aigdt.companion.analysis.PredictionPerformanceTracker
import com.aigdt.companion.analysis.SessionHistoryMapper
import com.aigdt.companion.analysis.SmartAiCoordinator
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.CompanionObservationState
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.SmartOverlayDecision
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.recognition.CardRecognitionEngine
import com.aigdt.companion.recognition.CardRoundRecord
import com.aigdt.companion.recognition.CardRoundStore
import com.aigdt.companion.recognition.GameCardCropper
import com.aigdt.companion.recognition.LiveRoundDetector
import com.aigdt.companion.recognition.PlayingCard
import com.aigdt.companion.recognition.ResultRecognitionEngine
import com.aigdt.companion.recognition.YonoDragonTigerPortraitProfile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicLong

/**
 * Foreground Service for Active Screen Observation.
 *
 * Continuously captures approved screen frames on background dispatchers, classifies
 * Dragon vs Tiger table phase, locks Smart AI pre-result predictions strictly BEFORE
 * cards/outcomes are revealed, detects verified completed rounds, scores prior
 * locked predictions, and syncs rounds + card telemetry to the backend engine.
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

        val sharedRequestSeq = AtomicLong(0L)

        private val _observationState = MutableStateFlow(CompanionObservationState())
        val observationState: StateFlow<CompanionObservationState> = _observationState.asStateFlow()

        fun updateState(transform: (CompanionObservationState) -> CompanionObservationState) {
            val updated = transform(_observationState.value)
            val (stage, stageMessage) = SmartAiCoordinator.computePipelineStage(
                observationStatus = updated.observationStatus,
                gameplayPhase = updated.gameplayPhase,
                isGameplayScreenDetected = updated.isGameplayScreenDetected,
                isConnectedToEngine = updated.isConnectedToEngine,
                analysisStatus = updated.analysisStatus,
                decision = updated.smartDecision
            )
            _observationState.value = updated.copy(
                pipelineStage = stage,
                pipelineStatusMessage = stageMessage
            )
        }
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureWidth: Int = 0
    private var captureHeight: Int = 0
    private var observationLoopJob: Job? = null
    @Volatile
    private var isStopping: Boolean = false

    private val recognitionEngine = ResultRecognitionEngine()
    private val cardRecognitionEngine = CardRecognitionEngine()
    private val liveRoundDetector = LiveRoundDetector()
    private val cardRoundStore by lazy { CardRoundStore(applicationContext) }
    private val performanceStore by lazy { PredictionPerformanceStore(applicationContext) }
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)

        when (intent?.action) {
            ACTION_START -> {
                isStopping = false
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
                @Suppress("DEPRECATION")
                val dataIntent = intent.getParcelableExtra<Intent>(EXTRA_DATA_INTENT)
                val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: "GDT-SES-1001"
                val backendUrl = intent.getStringExtra(EXTRA_BACKEND_URL) ?: apiClient.currentBaseUrl()

                apiClient.updateBaseUrl(backendUrl)
                liveRoundDetector.reset()
                updateState {
                    it.copy(
                        activeSessionId = sessionId,
                        backendUrl = apiClient.currentBaseUrl(),
                        isConnectedToEngine = false,
                        lastDetectedOutcome = null,
                        lastAutoRecordedOutcome = null,
                        lastAutoHistorySignature = null,
                        lastDetectionRawText = "",
                        lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                        lastDetectionTimestampMs = 0L,
                        gameplayPhase = GameplayPhase.UNKNOWN,
                        isGameplayScreenDetected = false,
                        diagnosticMessage = "Syncing session & Smart AI..."
                    )
                }

                startForeground(NOTIFICATION_ID, buildNotification("Active — Screen Observation ON"))

                val hydrateSeq = sharedRequestSeq.incrementAndGet()
                lifecycleScope.launch {
                    val hydration = apiClient.fetchSessionSnapshot()
                    if (hydration != null && hydrateSeq == sharedRequestSeq.get()) {
                        val perf = performanceStore.read(hydration.sessionId)
                        val cardSummary = cardRoundStore.summary()
                        updateState { cur ->
                            val mappedStats = SessionHistoryMapper.toSessionStats(
                                rounds = hydration.rounds,
                                analysis = hydration.analysis
                            )
                            val initialDecision = SmartAiCoordinator.decideOrPreserveLock(
                                currentLock = SmartOverlayDecision(targetRoundNumber = hydration.rounds.size + 1),
                                nextRoundNumber = hydration.rounds.size + 1,
                                observationStatus = cur.observationStatus,
                                gameplayPhase = cur.gameplayPhase,
                                analysis = hydration.analysis,
                                cardSummary = cardSummary
                            )
                            cur.copy(
                                activeSessionId = hydration.sessionId,
                                isConnectedToEngine = true,
                                totalRoundsObserved = hydration.rounds.size,
                                stats = mappedStats,
                                latestAnalysisSnapshot = hydration.analysis,
                                smartDecision = initialDecision,
                                predictionPerformance = perf,
                                analysisStatus = if (hydration.analysis != null) {
                                    AnalysisStatus.READY_WAITING_FOR_TIMING
                                } else {
                                    AnalysisStatus.WAITING_FOR_DATA
                                },
                                analysisDisclaimer = hydration.analysis?.disclaimer ?: cur.analysisDisclaimer,
                                cardRoundsRecorded = cardSummary.totalRounds,
                                diagnosticMessage = "Synced ${hydration.rounds.size} rounds; Smart AI armed for R#${hydration.rounds.size + 1}"
                            )
                        }
                    } else if (hydration == null && hydrateSeq == sharedRequestSeq.get()) {
                        updateState {
                            it.copy(
                                isConnectedToEngine = false,
                                diagnosticMessage = "Engine unreachable at ${apiClient.currentBaseUrl()}; retrying on next round"
                            )
                        }
                    }
                }

                if (resultCode != 0 && dataIntent != null) {
                    initMediaProjection(resultCode, dataIntent)
                }
            }
            ACTION_PAUSE -> {
                updateState {
                    it.copy(
                        observationStatus = ObservationStatus.PAUSED,
                        diagnosticMessage = "Observation paused"
                    )
                }
                updateNotification("Paused — Screen Observation Suspended")
            }
            ACTION_RESUME -> {
                updateState {
                    it.copy(
                        observationStatus = ObservationStatus.OBSERVING,
                        diagnosticMessage = "Resumed screen observation"
                    )
                }
                updateNotification("Active — Screen Observation ON")
            }
            ACTION_STOP -> {
                stopObservation()
            }
        }

        return START_NOT_STICKY
    }

    private fun computeTargetCaptureBounds(): Triple<Int, Int, Int> {
        val metrics = resources.displayMetrics
        val maxDimension = maxOf(metrics.widthPixels, metrics.heightPixels).coerceAtLeast(1)
        val scale = minOf(1f, 1280f / maxDimension.toFloat())
        val width = (metrics.widthPixels * scale).toInt().coerceAtLeast(1)
        val height = (metrics.heightPixels * scale).toInt().coerceAtLeast(1)
        return Triple(width, height, metrics.densityDpi)
    }

    private fun initMediaProjection(resultCode: Int, dataIntent: Intent) {
        val projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjection = projectionManager.getMediaProjection(resultCode, dataIntent)

        mediaProjection?.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() {
                stopObservation()
            }
        }, null)

        val (width, height, density) = computeTargetCaptureBounds()
        captureWidth = width
        captureHeight = height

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

    private fun refreshCaptureSurfaceIfOrientationChanged() {
        val (width, height, density) = computeTargetCaptureBounds()
        if (width == captureWidth && height == captureHeight) return
        val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        val oldReader = imageReader
        imageReader = reader
        captureWidth = width
        captureHeight = height
        virtualDisplay?.resize(width, height, density)
        virtualDisplay?.surface = reader.surface
        oldReader?.close()
    }

    private fun startCaptureLoop() {
        observationLoopJob?.cancel()
        observationLoopJob = lifecycleScope.launch {
            var loopTick = 0
            while (isActive && _observationState.value.observationStatus != ObservationStatus.STOPPED) {
                if (_observationState.value.observationStatus == ObservationStatus.PAUSED) {
                    delay(800L)
                    continue
                }

                delay(900L)
                loopTick++
                refreshCaptureSurfaceIfOrientationChanged()

                if (!_observationState.value.isConnectedToEngine && loopTick % 10 == 1) {
                    val reconnectSnap = apiClient.fetchSessionSnapshot()
                    if (reconnectSnap != null) {
                        val perf = withContext(Dispatchers.IO) { performanceStore.read(reconnectSnap.sessionId) }
                        val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }
                        updateState { cur ->
                            val mappedStats = SessionHistoryMapper.toSessionStats(
                                rounds = reconnectSnap.rounds,
                                analysis = reconnectSnap.analysis
                            )
                            val armedDecision = SmartAiCoordinator.decideOrPreserveLock(
                                currentLock = cur.smartDecision,
                                nextRoundNumber = reconnectSnap.rounds.size + 1,
                                observationStatus = cur.observationStatus,
                                gameplayPhase = cur.gameplayPhase,
                                analysis = reconnectSnap.analysis,
                                cardSummary = cardSummary
                            )
                            cur.copy(
                                activeSessionId = reconnectSnap.sessionId,
                                isConnectedToEngine = true,
                                totalRoundsObserved = reconnectSnap.rounds.size,
                                stats = mappedStats,
                                latestAnalysisSnapshot = reconnectSnap.analysis,
                                smartDecision = armedDecision,
                                predictionPerformance = perf,
                                cardRoundsRecorded = cardSummary.totalRounds,
                                analysisStatus = if (reconnectSnap.analysis != null) {
                                    AnalysisStatus.READY_WAITING_FOR_TIMING
                                } else {
                                    AnalysisStatus.WAITING_FOR_DATA
                                },
                                analysisDisclaimer = reconnectSnap.analysis?.disclaimer ?: cur.analysisDisclaimer
                            )
                        }
                    }
                }

                val capturedBitmap = withContext(Dispatchers.Default) {
                    acquireLatestFrameBitmap()
                } ?: continue

                try {
                    // Smart AI begins autonomous reasoning on the very first captured frame.
                    // THINKING is a live pipeline state, not a timer or a prediction guarantee.
                    updateState { cur ->
                        cur.copy(
                            analysisStatus = AnalysisStatus.THINKING,
                            diagnosticMessage = "Autonomous Smart AI inspecting live gameplay..."
                        )
                    }

                    val observationResult = withContext(Dispatchers.Default) {
                        recognitionEngine.analyzeFrame(capturedBitmap)
                    }

                    // OCR failure is not proof that a game is visible. Only a successfully
                    // classified gameplay phase may arm the prediction pipeline.
                    val isGameScreen = observationResult.rawText != "GAME_NOT_RECOGNIZED" &&
                        observationResult.rawText != "OCR processing failed" &&
                        observationResult.gameplayPhase != GameplayPhase.UNKNOWN
                    val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }

                    updateState { cur ->
                        val nextDecision = SmartAiCoordinator.decideOrPreserveLock(
                            currentLock = cur.smartDecision,
                            nextRoundNumber = cur.totalRoundsObserved + 1,
                            observationStatus = cur.observationStatus,
                            gameplayPhase = observationResult.gameplayPhase,
                            analysis = cur.latestAnalysisSnapshot,
                            cardSummary = cardSummary
                        )
                        val diag = when {
                            !isGameScreen -> "Waiting for live Dragon vs Tiger table"
                            observationResult.gameplayPhase == GameplayPhase.CARDS_REVEALED ->
                                "Cards exposed — pre-result lock frozen for R#${nextDecision.targetRoundNumber}"
                            observationResult.gameplayPhase == GameplayPhase.ROUND_SETTLED ->
                                "Round settled banner detected; verifying strip"
                            else -> "Live table ready · Strip tokens=${observationResult.historyTokens.size}"
                        }
                        cur.copy(
                            gameplayPhase = observationResult.gameplayPhase,
                            isGameplayScreenDetected = isGameScreen,
                            lastDetectionRawText = observationResult.rawText,
                            lastDetectionTimestampMs = System.currentTimeMillis(),
                            smartDecision = nextDecision,
                            // Keep analysing from startup; only the strength of a displayed
                            // pre-result estimate is gated by verified evidence.
                            analysisStatus = if (isGameScreen && cur.latestAnalysisSnapshot != null) {
                                AnalysisStatus.READY_WAITING_FOR_TIMING
                            } else {
                                AnalysisStatus.WAITING_FOR_DATA
                            },
                            diagnosticMessage = if (isGameScreen && nextDecision.isWaiting) {
                                "Autonomous analysis active · " + observationResult.historyTokens.size +
                                    " visible history tokens · gathering verified evidence"
                            } else {
                                diag
                            }
                        )
                    }

                    if (isGameScreen) {
                        val roundEvent = liveRoundDetector.onFrame(observationResult)
                        if (roundEvent != null) {
                            handleDetectedOutcome(
                                outcome = roundEvent.outcome,
                                confidence = roundEvent.confidence,
                                historySignature = roundEvent.historySignature,
                                cardProfileId = observationResult.cardProfileId,
                                frameBitmap = capturedBitmap
                            )
                        }
                    }
                } catch (error: Exception) {
                    // Keep the observer alive, but expose transient failures instead of
                    // silently leaving an old "game detected" state on the overlay.
                    updateState { cur ->
                        cur.copy(
                            isGameplayScreenDetected = false,
                            lastDetectionStatus = RecognitionStatus.INSUFFICIENT_DATA,
                            lastDetectionRawText = "FRAME_ANALYSIS_ERROR",
                            diagnosticMessage = "Frame analysis failed (${error.javaClass.simpleName}); retrying"
                        )
                    }
                } finally {
                    capturedBitmap.recycle()
                }
            }
        }
    }

    private fun acquireLatestFrameBitmap(): Bitmap? {
        val image = imageReader?.acquireLatestImage() ?: return null
        return try {
            val planes = image.planes
            if (planes.isEmpty()) return null
            val buffer = planes[0].buffer
            val pixelStride = planes[0].pixelStride
            val rowStride = planes[0].rowStride
            val rowPadding = rowStride - pixelStride * image.width

            if (rowPadding <= 0) {
                val direct = Bitmap.createBitmap(image.width, image.height, Bitmap.Config.ARGB_8888)
                direct.copyPixelsFromBuffer(buffer)
                direct
            } else {
                val padded = Bitmap.createBitmap(
                    image.width + rowPadding / pixelStride,
                    image.height,
                    Bitmap.Config.ARGB_8888
                )
                try {
                    padded.copyPixelsFromBuffer(buffer)
                    Bitmap.createBitmap(padded, 0, 0, image.width, image.height)
                } finally {
                    padded.recycle()
                }
            }
        } catch (_: Exception) {
            null
        } finally {
            image.close()
        }
    }

    private suspend fun handleDetectedOutcome(
        outcome: Outcome,
        confidence: Float,
        historySignature: String?,
        cardProfileId: String?,
        frameBitmap: Bitmap
    ) {
        val recognizedCards = withContext(Dispatchers.Default) {
            if (cardProfileId == YonoDragonTigerPortraitProfile.PROFILE_ID) {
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
                    val dCard = try {
                        cardRecognitionEngine.recognizeCardCrop(dragonCrop).card
                    } catch (_: Exception) {
                        null
                    } finally {
                        dragonCrop.recycle()
                    }
                    val tCard = try {
                        cardRecognitionEngine.recognizeCardCrop(tigerCrop).card
                    } catch (_: Exception) {
                        null
                    } finally {
                        tigerCrop.recycle()
                    }
                    dCard to tCard
                }
            } else {
                null to null
            }
        }

        val currentState = _observationState.value
        val newRounds = currentState.totalRoundsObserved + 1
        val dragonCard = recognizedCards.first
        val tigerCard = recognizedCards.second
        val cardRoundId = historySignature ?: "${currentState.activeSessionId}-round-$newRounds"

        val verifiedCardRecord = if (dragonCard != null && tigerCard != null) {
            CardRoundRecord(
                roundId = cardRoundId,
                dragonCard = dragonCard,
                tigerCard = tigerCard,
                timestampMs = System.currentTimeMillis(),
                source = RecordSource.OBSERVED
            ).takeIf { it.outcome == outcome }
        } else null

        val cardHistorySummary = withContext(Dispatchers.IO) {
            verifiedCardRecord?.let { cardRoundStore.addIfAbsent(it) }
            cardRoundStore.summary()
        }

        val cardStatusMessage = when {
            cardProfileId != YonoDragonTigerPortraitProfile.PROFILE_ID ->
                "Card layout not verified for this game screen"
            dragonCard == null || tigerCard == null ->
                "Card OCR incomplete; outcome recorded without card details"
            verifiedCardRecord == null ->
                "Card ranks disagree with history result; card round not saved"
            else -> "Both cards verified against history result"
        }

        val cardRoundsCount = cardHistorySummary.totalRounds
        val cardHistoryTotal = cardRoundsCount.coerceAtLeast(1)
        val cardHistoryDragonPct =
            ((cardHistorySummary.outcomeCounts[Outcome.DRAGON] ?: 0).toFloat() / cardHistoryTotal) * 100f
        val cardHistoryTigerPct =
            ((cardHistorySummary.outcomeCounts[Outcome.TIGER] ?: 0).toFloat() / cardHistoryTotal) * 100f
        val cardHistoryTiePct =
            ((cardHistorySummary.outcomeCounts[Outcome.TIE] ?: 0).toFloat() / cardHistoryTotal) * 100f

        val updatedPerformance = PredictionPerformanceTracker.evaluateRound(
            priorDecision = currentState.smartDecision,
            priorPerformance = currentState.predictionPerformance,
            recordedRoundNumber = newRounds,
            actualOutcome = outcome,
            recognitionStatus = RecognitionStatus.CONFIRMED
        )
        withContext(Dispatchers.IO) {
            performanceStore.write(currentState.activeSessionId, updatedPerformance)
        }

        val dragonCardLabel = dragonCard?.let(::formatCardLabel)
        val tigerCardLabel = tigerCard?.let(::formatCardLabel)

        updateState { cur ->
            val curStats = cur.stats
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
            val updatedLearning = if (cur.learningMode.isEnabled) {
                cur.learningMode.copy(
                    roundsCollectedDuringLearning = cur.learningMode.roundsCollectedDuringLearning + 1
                )
            } else cur.learningMode

            cur.copy(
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
                predictionPerformance = updatedPerformance,
                lastDragonCardLabel = dragonCardLabel,
                lastTigerCardLabel = tigerCardLabel,
                cardRoundsRecorded = cardRoundsCount,
                cardRecognitionMessage = cardStatusMessage,
                cardHistoryDragonPct = cardHistoryDragonPct,
                cardHistoryTigerPct = cardHistoryTigerPct,
                cardHistoryTiePct = cardHistoryTiePct,
                analysisStatus = AnalysisStatus.THINKING,
                lastAnalysisDurationMs = 0L,
                analysisDisclaimer = "Analysing Dragon, Tiger and Tie; updating Smart AI lock for R#${newRounds + 1}.",
                diagnosticMessage = "Recorded R#$newRounds (${outcome.name}); fetching updated analysis"
            )
        }

        val reqSeq = sharedRequestSeq.incrementAndGet()
        lifecycleScope.launch {
            val analysisStartedAt = System.currentTimeMillis()
            val snapshot = apiClient.recordRoundWithAnalysis(
                sessionId = currentState.activeSessionId,
                outcome = outcome,
                source = RecordSource.OBSERVED,
                recognitionStatus = RecognitionStatus.CONFIRMED,
                confidence = confidence,
                dragonCard = verifiedCardRecord?.let { formatCardLabel(it.dragonCard) },
                tigerCard = verifiedCardRecord?.let { formatCardLabel(it.tigerCard) }
            )
            val durationMs = System.currentTimeMillis() - analysisStartedAt
            if (reqSeq != sharedRequestSeq.get()) return@launch

            updateState { state ->
                if (snapshot != null) {
                    // Lock the pre-result Smart AI decision for the NEXT round (newRounds + 1)
                    // before its cards are dealt.
                    val nextDecision = SmartAiCoordinator.decideOrPreserveLock(
                        currentLock = SmartOverlayDecision(targetRoundNumber = newRounds + 1),
                        nextRoundNumber = newRounds + 1,
                        observationStatus = state.observationStatus,
                        gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
                        analysis = snapshot,
                        cardSummary = cardHistorySummary
                    )
                    state.copy(
                        isConnectedToEngine = true,
                        stats = state.stats.copy(
                            experimentalDragonEstimate = snapshot.dragonModelShare,
                            experimentalTigerEstimate = snapshot.tigerModelShare,
                            experimentalTieEstimate = snapshot.tieModelShare,
                            estimateSampleExplanation = snapshot.disclaimer,
                            isEvidenceLimited = snapshot.isEvidenceLimited
                        ),
                        latestAnalysisSnapshot = snapshot,
                        smartDecision = nextDecision,
                        analysisStatus = AnalysisStatus.READY_WAITING_FOR_TIMING,
                        lastAnalysisDurationMs = durationMs,
                        analysisDisclaimer = "${snapshot.disclaimer} Completed in ${durationMs} ms.",
                        diagnosticMessage = "Smart AI updated in ${durationMs} ms for R#${newRounds + 1}"
                    )
                } else {
                    state.copy(
                        isConnectedToEngine = false,
                        smartDecision = SmartOverlayDecision(
                            targetRoundNumber = newRounds + 1,
                            isWaiting = true,
                            isLocked = false,
                            reason = "WAITING FOR SUFFICIENT DATA"
                        ),
                        analysisStatus = AnalysisStatus.DELAYED,
                        lastAnalysisDurationMs = durationMs,
                        analysisDisclaimer = "No fresh analysis result returned. Waiting for server sync.",
                        diagnosticMessage = "Backend sync delayed; waiting for fresh analysis"
                    )
                }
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

    private fun stopObservation(fromDestroy: Boolean = false) {
        if (isStopping) return
        isStopping = true

        observationLoopJob?.cancel()
        observationLoopJob = null

        virtualDisplay?.release()
        virtualDisplay = null

        imageReader?.close()
        imageReader = null

        mediaProjection?.stop()
        mediaProjection = null

        captureWidth = 0
        captureHeight = 0
        liveRoundDetector.reset()

        updateState {
            it.copy(
                observationStatus = ObservationStatus.STOPPED,
                isMediaProjectionGranted = false,
                gameplayPhase = GameplayPhase.UNKNOWN,
                isGameplayScreenDetected = false,
                diagnosticMessage = "Observation stopped"
            )
        }

        if (!fromDestroy) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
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
        stopObservation(fromDestroy = true)
        recognitionEngine.release()
        cardRecognitionEngine.release()
        super.onDestroy()
    }
}
