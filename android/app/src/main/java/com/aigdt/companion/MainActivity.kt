package com.aigdt.companion

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp as colorLerp
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.aigdt.companion.analysis.PredictionPerformanceStore
import com.aigdt.companion.analysis.PredictionPerformanceTracker
import com.aigdt.companion.analysis.SessionHistoryMapper
import com.aigdt.companion.analysis.SmartAiCoordinator
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.CompanionObservationState
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PipelineStage
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.SmartOverlayDecision
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.network.SessionHydrationResult
import com.aigdt.companion.overlay.FloatingOverlayService
import com.aigdt.companion.overlay.OverlayLayoutPolicy
import com.aigdt.companion.recognition.CardRoundStore
import com.aigdt.companion.service.ObservationForegroundService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

private val GlassCardColor = Color(0xD90D162B)
private val GlassInsetColor = Color(0xBF070D1B)
private val GlassBorderStroke = BorderStroke(1.dp, Color(0x3394A3B8))

class MainActivity : ComponentActivity() {

    companion object {
        const val EXTRA_AUTO_START_OBSERVATION = "EXTRA_AUTO_START_OBSERVATION"
    }

    private lateinit var projectionManager: MediaProjectionManager
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }
    private val performanceStore by lazy { PredictionPerformanceStore(applicationContext) }
    private val cardRoundStore by lazy { CardRoundStore(applicationContext) }

    private var pendingOverlayAfterPermission = false

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        launchScreenCapturePrompt()
    }

    private val mediaProjectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val currentState = ObservationForegroundService.observationState.value
            val serviceIntent = Intent(this, ObservationForegroundService::class.java).apply {
                action = ObservationForegroundService.ACTION_START
                putExtra(ObservationForegroundService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ObservationForegroundService.EXTRA_DATA_INTENT, result.data)
                putExtra(ObservationForegroundService.EXTRA_SESSION_ID, currentState.activeSessionId)
                putExtra(ObservationForegroundService.EXTRA_BACKEND_URL, currentState.backendUrl)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
            Toast.makeText(this, "Screen observation started", Toast.LENGTH_SHORT).show()
        } else {
            Toast.makeText(this, "Observation permission denied by user", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAutoStartIntent(intent)
    }

    private fun handleAutoStartIntent(intent: Intent?) {
        if (intent?.getBooleanExtra(EXTRA_AUTO_START_OBSERVATION, false) == true) {
            intent.removeExtra(EXTRA_AUTO_START_OBSERVATION)
            if (ObservationForegroundService.observationState.value.observationStatus == ObservationStatus.STOPPED) {
                startObservationWorkflow()
            }
        }
    }

    private suspend fun applyHydration(hydration: SessionHydrationResult?, diagnosticLabel: String) {
        if (hydration == null) return
        val perf = withContext(Dispatchers.IO) { performanceStore.read(hydration.sessionId) }
        val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }

        ObservationForegroundService.updateState { cur ->
            val stats = SessionHistoryMapper.toSessionStats(hydration.rounds, hydration.analysis)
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
                backendUrl = apiClient.currentBaseUrl(),
                isConnectedToEngine = true,
                totalRoundsObserved = hydration.rounds.size,
                stats = stats,
                latestAnalysisSnapshot = hydration.analysis,
                smartDecision = initialDecision,
                predictionPerformance = perf,
                cardRoundsRecorded = cardSummary.totalRounds,
                analysisStatus = if (hydration.analysis != null) {
                    AnalysisStatus.READY_WAITING_FOR_TIMING
                } else {
                    AnalysisStatus.WAITING_FOR_DATA
                },
                analysisDisclaimer = hydration.analysis?.disclaimer ?: cur.analysisDisclaimer,
                diagnosticMessage = "$diagnosticLabel (${hydration.rounds.size} rounds); Smart AI armed for R#${hydration.rounds.size + 1}"
            )
        }
    }

    private suspend fun hydrateFromBackend() {
        val seq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
        val hydration = apiClient.fetchSessionSnapshot()
        if (hydration == null || seq != ObservationForegroundService.sharedRequestSeq.get()) return
        applyHydration(hydration, "Hydrated ${hydration.sessionId}")
    }

    private suspend fun recordOutcomeWithSmartAi(
        outcome: Outcome,
        source: RecordSource,
        recognitionStatus: RecognitionStatus,
        confidence: Float
    ) {
        val snapshotState = ObservationForegroundService.observationState.value
        val newRounds = snapshotState.totalRoundsObserved + 1
        val updatedPerf = PredictionPerformanceTracker.evaluateRound(
            priorDecision = snapshotState.smartDecision,
            priorPerformance = snapshotState.predictionPerformance,
            recordedRoundNumber = newRounds,
            actualOutcome = outcome,
            recognitionStatus = recognitionStatus
        )
        val activeSessionId = snapshotState.activeSessionId

        ObservationForegroundService.updateState { cur ->
            val curStats = cur.stats
            val newD = curStats.dragonCount + (if (outcome == Outcome.DRAGON) 1 else 0)
            val newT = curStats.tigerCount + (if (outcome == Outcome.TIGER) 1 else 0)
            val newE = curStats.tieCount + (if (outcome == Outcome.TIE) 1 else 0)
            val dPct = if (newRounds > 0) (newD.toFloat() / newRounds) * 100f else 0f
            val tPct = if (newRounds > 0) (newT.toFloat() / newRounds) * 100f else 0f
            val ePct = if (newRounds > 0) (newE.toFloat() / newRounds) * 100f else 0f
            val streakCount = if (curStats.currentStreakOutcome == outcome) curStats.currentStreakCount + 1 else 1

            cur.copy(
                lastDetectedOutcome = outcome,
                lastAutoRecordedOutcome = outcome,
                lastDetectionStatus = recognitionStatus,
                lastDetectionConfidence = confidence,
                lastDetectionTimestampMs = System.currentTimeMillis(),
                lastDetectionRawText = "${source.name}: ${outcome.name}",
                totalRoundsObserved = newRounds,
                predictionPerformance = updatedPerf,
                learningMode = if (cur.learningMode.isEnabled) {
                    cur.learningMode.copy(
                        roundsCollectedDuringLearning = cur.learningMode.roundsCollectedDuringLearning + 1
                    )
                } else cur.learningMode,
                stats = curStats.copy(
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
                ),
                analysisStatus = AnalysisStatus.THINKING,
                lastAnalysisDurationMs = 0L,
                analysisDisclaimer = "Analysing Dragon, Tiger and Tie for R#${newRounds + 1}."
            )
        }

        val reqSeq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
        withContext(Dispatchers.IO) {
            performanceStore.write(activeSessionId, updatedPerf)
        }

        val startedAt = System.currentTimeMillis()
        val snapshot = apiClient.recordRoundWithAnalysis(
            sessionId = activeSessionId,
            outcome = outcome,
            source = source,
            recognitionStatus = recognitionStatus,
            confidence = confidence
        )
        val durationMs = System.currentTimeMillis() - startedAt
        if (reqSeq != ObservationForegroundService.sharedRequestSeq.get()) return

        val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }
        ObservationForegroundService.updateState { current ->
            if (snapshot != null) {
                val nextDecision = SmartAiCoordinator.decideOrPreserveLock(
                    currentLock = SmartOverlayDecision(targetRoundNumber = newRounds + 1),
                    nextRoundNumber = newRounds + 1,
                    observationStatus = current.observationStatus,
                    gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
                    analysis = snapshot,
                    cardSummary = cardSummary
                )
                current.copy(
                    isConnectedToEngine = true,
                    stats = current.stats.copy(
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
                    diagnosticMessage = "Smart AI locked for R#${newRounds + 1} (${durationMs} ms)"
                )
            } else {
                current.copy(
                    isConnectedToEngine = false,
                    smartDecision = SmartOverlayDecision(
                        targetRoundNumber = newRounds + 1,
                        isWaiting = true,
                        isLocked = false,
                        reason = "WAITING FOR SUFFICIENT DATA"
                    ),
                    analysisStatus = AnalysisStatus.DELAYED,
                    lastAnalysisDurationMs = durationMs,
                    analysisDisclaimer = "No fresh analysis result returned. Waiting for server sync."
                )
            }
        }
    }

    private suspend fun undoOutcomeWithSmartAi() {
        val state = ObservationForegroundService.observationState.value
        val reqSeq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
        val hydration = apiClient.undoLastRoundWithSnapshot(state.activeSessionId)
        if (hydration == null || reqSeq != ObservationForegroundService.sharedRequestSeq.get()) {
            Toast.makeText(this, "Nothing to undo or backend offline", Toast.LENGTH_SHORT).show()
            return
        }
        val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }
        ObservationForegroundService.updateState { cur ->
            val stats = SessionHistoryMapper.toSessionStats(hydration.rounds, hydration.analysis)
            val decision = SmartAiCoordinator.decideOrPreserveLock(
                currentLock = SmartOverlayDecision(targetRoundNumber = hydration.rounds.size + 1),
                nextRoundNumber = hydration.rounds.size + 1,
                observationStatus = cur.observationStatus,
                gameplayPhase = GameplayPhase.BETTING_OR_IDLE,
                analysis = hydration.analysis,
                cardSummary = cardSummary
            )
            val lastRound = hydration.rounds.lastOrNull()
            cur.copy(
                isConnectedToEngine = true,
                totalRoundsObserved = hydration.rounds.size,
                lastDetectedOutcome = lastRound?.outcome,
                lastAutoRecordedOutcome = lastRound?.outcome,
                lastDetectionStatus = lastRound?.recognitionStatus ?: RecognitionStatus.INSUFFICIENT_DATA,
                lastDetectionRawText = lastRound?.let { "R#${it.roundNumber}: ${it.outcome.name}" } ?: "",
                stats = stats,
                latestAnalysisSnapshot = hydration.analysis,
                smartDecision = decision,
                analysisStatus = if (hydration.analysis != null) {
                    AnalysisStatus.READY_WAITING_FOR_TIMING
                } else {
                    AnalysisStatus.WAITING_FOR_DATA
                },
                diagnosticMessage = "Undid last round; ${hydration.rounds.size} remaining"
            )
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        handleAutoStartIntent(intent)

        setContent {
            val state by ObservationForegroundService.observationState.collectAsState()
            val coroutineScope = rememberCoroutineScope()
            val lifecycleOwner = LocalLifecycleOwner.current
            var hasOverlayPermission by remember { mutableStateOf(Settings.canDrawOverlays(this@MainActivity)) }
            var isOwnerAuthenticated by remember { mutableStateOf(apiClient.isOwnerAuthenticated()) }
            var ownerAuthBusy by remember { mutableStateOf(false) }
            var ownerAuthMessage by remember { mutableStateOf<String?>(null) }
            var selectedTab by remember { mutableStateOf("HOME") }

            val backdropTransition = rememberInfiniteTransition(label = "illuminatedBackdrop")
            val cyclePhase by backdropTransition.animateFloat(
                initialValue = 0f,
                targetValue = 5f,
                animationSpec = infiniteRepeatable(
                    animation = tween(durationMillis = 22500, easing = LinearEasing),
                    repeatMode = RepeatMode.Restart
                ),
                label = "cyclePhase"
            )
            val glowPalette = remember {
                listOf(
                    Color(0xFF5B21B6), // Royal Purple
                    Color(0xFF2563EB), // Electric Blue
                    Color(0xFF06B6D4), // Cyan
                    Color(0xFF7C3AED), // Violet
                    Color(0xFFDB2777)  // Magenta
                )
            }
            val colorIndex = (cyclePhase.toInt() % glowPalette.size).coerceAtLeast(0)
            val nextIndex = (colorIndex + 1) % glowPalette.size
            val thirdIndex = (colorIndex + 2) % glowPalette.size
            val fourthIndex = (colorIndex + 3) % glowPalette.size
            val phaseFraction = (cyclePhase - cyclePhase.toInt()).coerceIn(0f, 1f)
            val glowPrimary = colorLerp(glowPalette[colorIndex], glowPalette[nextIndex], phaseFraction)
            val glowSecondary = colorLerp(glowPalette[nextIndex], glowPalette[thirdIndex], phaseFraction)
            val glowAccent = colorLerp(glowPalette[thirdIndex], glowPalette[fourthIndex], phaseFraction)

            DisposableEffect(lifecycleOwner) {
                val observer = LifecycleEventObserver { _, event ->
                    if (event == Lifecycle.Event.ON_RESUME) {
                        val granted = Settings.canDrawOverlays(this@MainActivity)
                        hasOverlayPermission = granted
                        ObservationForegroundService.updateState {
                            it.copy(isOverlayPermissionGranted = granted)
                        }
                        if (granted && pendingOverlayAfterPermission) {
                            pendingOverlayAfterPermission = false
                            if (!ObservationForegroundService.observationState.value.isOverlayShowing) {
                                runCatching {
                                    startService(Intent(this@MainActivity, FloatingOverlayService::class.java))
                                }
                            }
                        } else if (!granted) {
                            pendingOverlayAfterPermission = false
                        }
                    }
                }
                lifecycleOwner.lifecycle.addObserver(observer)
                onDispose {
                    lifecycleOwner.lifecycle.removeObserver(observer)
                }
            }

            LaunchedEffect(Unit) {
                val granted = Settings.canDrawOverlays(this@MainActivity)
                hasOverlayPermission = granted
                ObservationForegroundService.updateState {
                    it.copy(
                        backendUrl = apiClient.currentBaseUrl(),
                        isOverlayPermissionGranted = granted
                    )
                }
                hydrateFromBackend()
            }

            LaunchedEffect(isOwnerAuthenticated) {
                if (!isOwnerAuthenticated && selectedTab == "MASTER_OWNER") {
                    selectedTab = "HOME"
                }
            }

            val tabs = remember(isOwnerAuthenticated) {
                buildList {
                    add("HOME" to "Home")
                    add("ANALYSIS" to "Analysis")
                    add("HISTORY" to "History")
                    add("SETTINGS" to "Settings")
                    if (isOwnerAuthenticated) {
                        add("MASTER_OWNER" to "Owner")
                    }
                }
            }

            val selectedTabIndex = tabs.indexOfFirst { it.first == selectedTab }.let {
                if (it >= 0) it else 0
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color(0xFF060917),
                                glowPrimary.copy(alpha = 0.42f),
                                glowSecondary.copy(alpha = 0.34f),
                                Color(0xFF050814)
                            ),
                            start = Offset(0f, 0f),
                            end = Offset(1100f, 2000f)
                        )
                    )
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    glowPrimary.copy(alpha = 0.56f),
                                    glowSecondary.copy(alpha = 0.24f),
                                    Color.Transparent
                                ),
                                center = Offset(180f, 220f),
                                radius = 840f
                            )
                        )
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    glowSecondary.copy(alpha = 0.48f),
                                    glowAccent.copy(alpha = 0.24f),
                                    Color.Transparent
                                ),
                                center = Offset(920f, 1450f),
                                radius = 900f
                            )
                        )
                )

                Column(modifier = Modifier.fillMaxSize()) {
                    CompanionTopBar(
                        observationStatus = state.observationStatus,
                        sessionId = state.activeSessionId,
                        isOwnerAuthenticated = isOwnerAuthenticated
                    )

                    TabRow(
                        selectedTabIndex = selectedTabIndex,
                        containerColor = Color(0xB3091122),
                        contentColor = Color(0xFF38BDF8)
                    ) {
                        tabs.forEach { (tabId, label) ->
                            Tab(
                                selected = selectedTab == tabId,
                                onClick = { selectedTab = tabId },
                                text = {
                                    Text(
                                        text = label,
                                        fontWeight = if (selectedTab == tabId) FontWeight.Bold else FontWeight.Medium,
                                        color = if (selectedTab == tabId) Color(0xFF7DD3FC) else Color(0xFFCBD5E1),
                                        fontSize = 13.sp
                                    )
                                }
                            )
                        }
                    }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .padding(16.dp)
                    ) {
                        when (selectedTab) {
                            "HOME" -> HomeControlScreen(
                                state = state,
                                hasOverlayPermission = hasOverlayPermission,
                                onStartObservation = { startObservationWorkflow() },
                                onPauseObservation = { pauseObservationWorkflow() },
                                onResumeObservation = { resumeObservationWorkflow() },
                                onStopObservation = { stopObservationWorkflow() },
                                onRequestOverlayPermission = { openOverlayPermissionSettings() },
                                onToggleOverlay = { toggleOverlayWorkflow() },
                                onSetOverlayMinimized = { minimized -> setOverlayMinimized(minimized) },
                                onSetTouchThrough = { enabled -> setOverlayTouchThrough(enabled) },
                                onToggleLearning = { enable ->
                                    if (enable) {
                                        ObservationForegroundService.updateState {
                                            it.copy(
                                                learningMode = it.learningMode.copy(
                                                    isEnabled = true,
                                                    startTimeMs = System.currentTimeMillis(),
                                                    accumulatedDurationMs = 0L,
                                                    roundsCollectedDuringLearning = 0
                                                )
                                            )
                                        }
                                    } else {
                                        val learning = state.learningMode
                                        val elapsed = (System.currentTimeMillis() - learning.startTimeMs).coerceAtLeast(0L)
                                        if (learning.accumulatedDurationMs + elapsed >= learning.targetDurationMs) {
                                            ObservationForegroundService.updateState {
                                                it.copy(
                                                    learningMode = it.learningMode.copy(
                                                        isEnabled = false,
                                                        accumulatedDurationMs = it.learningMode.accumulatedDurationMs +
                                                            (System.currentTimeMillis() - it.learningMode.startTimeMs).coerceAtLeast(0L)
                                                    )
                                                )
                                            }
                                        } else {
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Learning Mode must run for at least 30 minutes.",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                    }
                                }
                            )

                            "ANALYSIS" -> AnalysisScreen(
                                state = state,
                                onManualRecord = { outcome ->
                                    coroutineScope.launch {
                                        recordOutcomeWithSmartAi(
                                            outcome = outcome,
                                            source = RecordSource.MANUAL,
                                            recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                                            confidence = 1.0f
                                        )
                                    }
                                },
                                onUndo = {
                                    coroutineScope.launch {
                                        undoOutcomeWithSmartAi()
                                    }
                                }
                            )

                            "HISTORY" -> HistoryScreen(
                                state = state,
                                onRefreshSnapshot = {
                                    coroutineScope.launch {
                                        hydrateFromBackend()
                                        Toast.makeText(
                                            this@MainActivity,
                                            "Session history refreshed",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                    }
                                }
                            )

                            "SETTINGS" -> SettingsScreen(
                                currentBackend = state.backendUrl,
                                currentSession = state.activeSessionId,
                                hasOverlayPermission = hasOverlayPermission,
                                isOwnerAuthenticated = isOwnerAuthenticated,
                                ownerAuthBusy = ownerAuthBusy,
                                ownerAuthMessage = ownerAuthMessage,
                                onRequestOverlay = { openOverlayPermissionSettings() },
                                onUpdateSettings = { url, ses ->
                                    apiClient.updateBaseUrl(url)
                                    isOwnerAuthenticated = apiClient.isOwnerAuthenticated()
                                    coroutineScope.launch {
                                        val cleanSession = ses.trim()
                                        if (cleanSession.isNotEmpty() && cleanSession != state.activeSessionId) {
                                            val switched = apiClient.switchToSession(cleanSession)
                                            if (switched != null) {
                                                applyHydration(switched, "Switched to ${switched.sessionId}")
                                            } else {
                                                hydrateFromBackend()
                                            }
                                        } else {
                                            ObservationForegroundService.updateState {
                                                it.copy(backendUrl = apiClient.currentBaseUrl())
                                            }
                                            hydrateFromBackend()
                                        }
                                    }
                                    Toast.makeText(this@MainActivity, "Settings updated", Toast.LENGTH_SHORT).show()
                                },
                                onCreateNewSession = {
                                    coroutineScope.launch {
                                        val created = apiClient.createNewSession("Live Companion Session")
                                        if (created != null) {
                                            applyHydration(created, "Created ${created.sessionId}")
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Created ${created.sessionId}",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        } else {
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Backend unreachable; could not create session",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        }
                                    }
                                },
                                onAuthenticateOwner = { email, adminKey ->
                                    coroutineScope.launch {
                                        ownerAuthBusy = true
                                        ownerAuthMessage = null
                                        val result = apiClient.authenticateOwner(email, adminKey)
                                        ownerAuthBusy = false
                                        result.onSuccess { resolvedEmail ->
                                            isOwnerAuthenticated = true
                                            ownerAuthMessage = "Owner authenticated ($resolvedEmail)"
                                            hydrateFromBackend()
                                            selectedTab = "MASTER_OWNER"
                                            Toast.makeText(
                                                this@MainActivity,
                                                "Master Owner access enabled",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                        }.onFailure { err ->
                                            isOwnerAuthenticated = apiClient.isOwnerAuthenticated()
                                            ownerAuthMessage = err.message ?: "Owner verification failed"
                                        }
                                    }
                                },
                                onOpenMasterOwner = {
                                    if (isOwnerAuthenticated) {
                                        selectedTab = "MASTER_OWNER"
                                    }
                                },
                                onLockOwnerMode = {
                                    coroutineScope.launch {
                                        ownerAuthBusy = true
                                        apiClient.lockOwnerMode()
                                        isOwnerAuthenticated = false
                                        ownerAuthBusy = false
                                        ownerAuthMessage = null
                                        selectedTab = "HOME"
                                        hydrateFromBackend()
                                        Toast.makeText(
                                            this@MainActivity,
                                            "Master Owner mode locked",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                    }
                                }
                            )

                            "MASTER_OWNER" -> {
                                if (isOwnerAuthenticated) {
                                    MasterOwnerScreen(
                                        state = state,
                                        onSimulate = { outcome ->
                                            coroutineScope.launch {
                                                recordOutcomeWithSmartAi(
                                                    outcome = outcome,
                                                    source = RecordSource.OBSERVED,
                                                    recognitionStatus = RecognitionStatus.CONFIRMED,
                                                    confidence = 0.95f
                                                )
                                            }
                                        },
                                        onRefreshSnapshot = {
                                            coroutineScope.launch {
                                                hydrateFromBackend()
                                                Toast.makeText(
                                                    this@MainActivity,
                                                    "Session snapshot refreshed",
                                                    Toast.LENGTH_SHORT
                                                ).show()
                                            }
                                        },
                                        onClearSession = {
                                            coroutineScope.launch {
                                                val cleared = apiClient.clearSession(state.activeSessionId)
                                                if (cleared) {
                                                    hydrateFromBackend()
                                                    Toast.makeText(
                                                        this@MainActivity,
                                                        "Active session cleared",
                                                        Toast.LENGTH_SHORT
                                                    ).show()
                                                } else {
                                                    Toast.makeText(
                                                        this@MainActivity,
                                                        "Failed to clear active session",
                                                        Toast.LENGTH_SHORT
                                                    ).show()
                                                }
                                            }
                                        },
                                        onLockOwnerMode = {
                                            coroutineScope.launch {
                                                apiClient.lockOwnerMode()
                                                isOwnerAuthenticated = false
                                                ownerAuthMessage = null
                                                selectedTab = "HOME"
                                                hydrateFromBackend()
                                                Toast.makeText(
                                                    this@MainActivity,
                                                    "Master Owner mode locked",
                                                    Toast.LENGTH_SHORT
                                                ).show()
                                            }
                                        }
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun launchScreenCapturePrompt() {
        val captureIntent = projectionManager.createScreenCaptureIntent()
        mediaProjectionLauncher.launch(captureIntent)
    }

    private fun startObservationWorkflow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        launchScreenCapturePrompt()
    }

    private fun pauseObservationWorkflow() {
        val intent = Intent(this, ObservationForegroundService::class.java).apply {
            action = ObservationForegroundService.ACTION_PAUSE
        }
        startService(intent)
        Toast.makeText(this, "Observation paused", Toast.LENGTH_SHORT).show()
    }

    private fun resumeObservationWorkflow() {
        val intent = Intent(this, ObservationForegroundService::class.java).apply {
            action = ObservationForegroundService.ACTION_RESUME
        }
        startService(intent)
        Toast.makeText(this, "Observation resumed", Toast.LENGTH_SHORT).show()
    }

    private fun stopObservationWorkflow() {
        val stopIntent = Intent(this, ObservationForegroundService::class.java).apply {
            action = ObservationForegroundService.ACTION_STOP
        }
        startService(stopIntent)
        Toast.makeText(this, "Screen observation stopped", Toast.LENGTH_SHORT).show()
    }

    private fun openOverlayPermissionSettings() {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:$packageName")
        )
        startActivity(intent)
    }

    private fun toggleOverlayWorkflow() {
        if (!Settings.canDrawOverlays(this)) {
            pendingOverlayAfterPermission = true
            Toast.makeText(this, "Please grant Overlay permission in Settings", Toast.LENGTH_LONG).show()
            openOverlayPermissionSettings()
            return
        }

        val currentState = ObservationForegroundService.observationState.value
        if (currentState.isOverlayShowing) {
            stopService(Intent(this, FloatingOverlayService::class.java))
        } else {
            runCatching {
                startService(Intent(this, FloatingOverlayService::class.java))
            }.onFailure {
                Toast.makeText(this, "Unable to start floating overlay service", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun setOverlayMinimized(minimized: Boolean) {
        if (!ObservationForegroundService.observationState.value.isOverlayShowing) {
            ObservationForegroundService.updateState { it.copy(isOverlayMinimized = minimized) }
            return
        }
        startService(
            Intent(this, FloatingOverlayService::class.java).apply {
                action = FloatingOverlayService.ACTION_SET_MINIMIZED
                putExtra(FloatingOverlayService.EXTRA_MINIMIZED, minimized)
            }
        )
    }

    private fun setOverlayTouchThrough(enabled: Boolean) {
        if (!ObservationForegroundService.observationState.value.isOverlayShowing) {
            ObservationForegroundService.updateState { it.copy(isTouchThroughEnabled = enabled) }
            return
        }
        startService(
            Intent(this, FloatingOverlayService::class.java).apply {
                action = FloatingOverlayService.ACTION_SET_TOUCH_THROUGH
                putExtra(FloatingOverlayService.EXTRA_TOUCH_THROUGH_ENABLED, enabled)
            }
        )
    }
}

@Composable
fun CompanionTopBar(
    observationStatus: ObservationStatus,
    sessionId: String,
    isOwnerAuthenticated: Boolean
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xCC091122))
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "AI GDT",
                    color = Color(0xFFFBBF24),
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                    fontFamily = FontFamily.Monospace
                )
                Text(
                    text = "Session: $sessionId",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (isOwnerAuthenticated) {
                    Surface(
                        color = Color(0x33F59E0B),
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, Color(0xFFF59E0B))
                    ) {
                        Text(
                            text = "OWNER",
                            color = Color(0xFFFCD34D),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Surface(
                    color = when (observationStatus) {
                        ObservationStatus.OBSERVING -> Color(0x3310B981)
                        ObservationStatus.PAUSED -> Color(0x3338BDF8)
                        ObservationStatus.STOPPED -> Color(0x33EF4444)
                    },
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(
                        1.dp,
                        when (observationStatus) {
                            ObservationStatus.OBSERVING -> Color(0xFF10B981)
                            ObservationStatus.PAUSED -> Color(0xFF38BDF8)
                            ObservationStatus.STOPPED -> Color(0xFFEF4444)
                        }
                    )
                ) {
                    Text(
                        text = when (observationStatus) {
                            ObservationStatus.OBSERVING -> "OBSERVING ON"
                            ObservationStatus.PAUSED -> "PAUSED"
                            ObservationStatus.STOPPED -> "OBSERVING OFF"
                        },
                        color = when (observationStatus) {
                            ObservationStatus.OBSERVING -> Color(0xFF6EE7B7)
                            ObservationStatus.PAUSED -> Color(0xFF7DD3FC)
                            ObservationStatus.STOPPED -> Color(0xFFFCA5A5)
                        },
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}

@Composable
fun HomeControlScreen(
    state: CompanionObservationState,
    hasOverlayPermission: Boolean,
    onStartObservation: () -> Unit,
    onPauseObservation: () -> Unit,
    onResumeObservation: () -> Unit,
    onStopObservation: () -> Unit,
    onRequestOverlayPermission: () -> Unit,
    onToggleOverlay: () -> Unit,
    onSetOverlayMinimized: (Boolean) -> Unit,
    onSetTouchThrough: (Boolean) -> Unit,
    onToggleLearning: (Boolean) -> Unit
) {
    val decision = state.smartDecision
    val learning = state.learningMode

    var clockNow by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(learning.isEnabled, learning.startTimeMs) {
        while (learning.isEnabled) {
            clockNow = System.currentTimeMillis()
            delay(1000L)
        }
    }

    val elapsedMillis = learning.accumulatedDurationMs +
        if (learning.isEnabled) (clockNow - learning.startTimeMs).coerceAtLeast(0L) else 0L
    val elapsedMinutes = (elapsedMillis / 60000L).toInt()
    val minimumReached = elapsedMillis >= learning.targetDurationMs
    val canToggleLearning = !learning.isEnabled || minimumReached
    val hasValidPrediction = !decision.isWaiting &&
        decision.isLocked &&
        decision.outcome != null &&
        decision.evidencePct != null
    val (predictedOutcome, _) = OverlayLayoutPolicy.formatCompactPrediction(decision)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // 1. MINIMAL SMART AI LIVE OUTPUT
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = SmartAiCoordinator.formatStatusHeader(
                        decision = decision,
                        isLearningEnabled = learning.isEnabled,
                        learningMinutes = elapsedMinutes
                    ),
                    color = Color(0xFF7DD3FC),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )

                val iconRes = when (predictedOutcome) {
                    Outcome.DRAGON -> R.drawable.ic_dragon_badge
                    Outcome.TIGER -> R.drawable.ic_tiger_badge
                    Outcome.TIE -> R.drawable.ic_tie_badge
                    null -> R.drawable.ic_ai_waiting
                }
                val lockColor = when (predictedOutcome) {
                    Outcome.DRAGON -> Color(0xFF60A5FA)
                    Outcome.TIGER -> Color(0xFFFBBF24)
                    Outcome.TIE -> Color(0xFF34D399)
                    null -> Color(0xFFE2E8F0)
                }

                val isScreenUnreadable = state.observationStatus == ObservationStatus.OBSERVING &&
                    !state.isGameplayScreenDetected &&
                    (state.lastDetectionRawText == "GAME_NOT_RECOGNIZED" ||
                        state.lastDetectionRawText == "OCR processing failed")

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Image(
                        painter = painterResource(id = iconRes),
                        contentDescription = "Smart AI prediction emblem",
                        modifier = Modifier.size(34.dp)
                    )
                    Text(
                        text = when {
                            hasValidPrediction -> SmartAiCoordinator.formatDisplayLabel(decision)
                            isScreenUnreadable -> "Insufficient recognition"
                            else -> "Insufficient evidence"
                        },
                        color = if (!hasValidPrediction && isScreenUnreadable) Color(0xFFFCA5A5) else lockColor,
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                Text(
                    text = when {
                        hasValidPrediction -> "Synced with Floating Smart AI Overlay · R#${decision.targetRoundNumber}"
                        isScreenUnreadable -> "Screen cannot be read — open Dragon vs Tiger table"
                        else -> "WAITING FOR SUFFICIENT DATA"
                    },
                    color = if (!hasValidPrediction && isScreenUnreadable) Color(0xFFFCA5A5) else Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )
            }
        }

        // 2. PRIMARY CONTROL: FLOATING OVERLAY ON / OFF
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = BorderStroke(
                width = if (state.isOverlayShowing) 1.5.dp else 1.dp,
                color = if (state.isOverlayShowing) Color(0xFF22D3EE) else Color(0x557C3AED)
            ),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(
                            text = "FLOATING OVERLAY",
                            color = Color(0xFF6EE7B7),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = if (state.isOverlayShowing) {
                                "ON · Live Smart AI floating panel active"
                            } else {
                                "OFF · Activate movable live prediction overlay"
                            },
                            color = Color(0xFFE2E8F0),
                            fontSize = 12.sp
                        )
                    }

                    Switch(
                        checked = state.isOverlayShowing,
                        onCheckedChange = { onToggleOverlay() }
                    )
                }

                if (!hasOverlayPermission) {
                    Button(
                        onClick = onRequestOverlayPermission,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text("Grant Overlay Permission", color = Color.White, fontWeight = FontWeight.SemiBold)
                    }
                } else if (state.isOverlayShowing) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(
                            onClick = { onSetTouchThrough(!state.isTouchThroughEnabled) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, Color(0xFF38BDF8))
                        ) {
                            Text(
                                text = if (state.isTouchThroughEnabled) "Unlock Panel" else "Touch-Through",
                                color = Color(0xFFE2E8F0),
                                fontSize = 12.sp
                            )
                        }
                        OutlinedButton(
                            onClick = { onSetOverlayMinimized(!state.isOverlayMinimized) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, Color(0xFF64748B))
                        ) {
                            Text(
                                text = if (state.isOverlayMinimized) "Expand" else "Minimize",
                                color = Color(0xFFE2E8F0),
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }
        }

        // 3. OBSERVATION MODE ON / OFF
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(
                            text = "OBSERVATION MODE",
                            color = Color(0xFF7DD3FC),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = when (state.observationStatus) {
                                ObservationStatus.OBSERVING -> "ON · Live gameplay observation active"
                                ObservationStatus.PAUSED -> "PAUSED · Screen capture paused"
                                ObservationStatus.STOPPED -> "OFF · Start live gameplay observation"
                            },
                            color = Color(0xFFE2E8F0),
                            fontSize = 12.sp
                        )
                    }

                    Switch(
                        checked = state.observationStatus != ObservationStatus.STOPPED,
                        onCheckedChange = { enable ->
                            if (enable) {
                                onStartObservation()
                            } else {
                                onStopObservation()
                            }
                        }
                    )
                }

                if (state.observationStatus != ObservationStatus.STOPPED) {
                    OutlinedButton(
                        onClick = {
                            if (state.observationStatus == ObservationStatus.OBSERVING) {
                                onPauseObservation()
                            } else {
                                onResumeObservation()
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, Color(0xFF38BDF8))
                    ) {
                        Text(
                            text = if (state.observationStatus == ObservationStatus.OBSERVING) "Pause Observation" else "Resume Observation",
                            color = Color(0xFFE2E8F0),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        // 4. LEARNING MODE ON / OFF
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(
                            text = "LEARNING MODE",
                            color = Color(0xFFFBBF24),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = if (learning.isEnabled) {
                                "LEARN: ON ($elapsedMinutes / 30m)"
                            } else {
                                "LEARN: OFF (Independent)"
                            },
                            color = if (learning.isEnabled) Color(0xFF38BDF8) else Color(0xFFE2E8F0),
                            fontSize = 12.sp
                        )
                    }

                    Switch(
                        checked = learning.isEnabled,
                        enabled = canToggleLearning,
                        onCheckedChange = onToggleLearning
                    )
                }

                if (learning.isEnabled && !minimumReached) {
                    Text(
                        text = "Minimum 30-minute learning session in progress before turning OFF.",
                        color = Color(0xFFFBBF24),
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
fun AnalysisScreen(
    state: CompanionObservationState,
    onManualRecord: (Outcome) -> Unit,
    onUndo: () -> Unit
) {
    var showDetails by remember { mutableStateOf(false) }
    val decision = state.smartDecision
    val perf = state.predictionPerformance
    val hasPrediction = !decision.isWaiting &&
        decision.isLocked &&
        decision.outcome != null &&
        decision.evidencePct != null

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "ANALYSIS SUMMARY",
                    color = Color(0xFF7DD3FC),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )

                Text(
                    text = if (hasPrediction) {
                        SmartAiCoordinator.formatDisplayLabel(decision)
                    } else {
                        "Insufficient evidence · WAITING FOR SUFFICIENT DATA"
                    },
                    color = if (hasPrediction) Color(0xFF6EE7B7) else Color(0xFFE2E8F0),
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )

                Text(
                    text = "Rounds: ${state.totalRoundsObserved} · Dragon ${state.stats.dragonCount} · Tie ${state.stats.tieCount} · Tiger ${state.stats.tigerCount}",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { onManualRecord(Outcome.DRAGON) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E3A8A)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("+ Dragon", color = Color(0xFFDBEAFE), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                    Button(
                        onClick = { onManualRecord(Outcome.TIE) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF065F46)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("+ Tie", color = Color(0xFFD1FAE5), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                    Button(
                        onClick = { onManualRecord(Outcome.TIGER) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF92400E)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("+ Tiger", color = Color(0xFFFEF3C7), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = { showDetails = !showDetails }) {
                        Text(
                            text = if (showDetails) "Hide Detailed Analysis" else "Show Detailed Analysis",
                            color = Color(0xFF7DD3FC),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    TextButton(onClick = onUndo) {
                        Text("Undo Last Round", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                    }
                }
            }
        }

        if (showDetails) {
            Card(
                colors = CardDefaults.cardColors(containerColor = GlassInsetColor),
                border = GlassBorderStroke,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "DETAILED ANALYTICAL SUMMARY",
                        color = Color(0xFFFBBF24),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = "Analytical Strength: ${decision.analyticalStrength.roundToInt()}% · Evaluated Rounds: ${perf.totalPredictions} (Abstained: ${perf.abstainedRounds})",
                        color = Color(0xFFE2E8F0),
                        fontSize = 12.sp
                    )
                    val snapshot = state.latestAnalysisSnapshot
                    if (snapshot != null && snapshot.consensusSummary.isNotBlank()) {
                        Text(
                            text = "Consensus: ${snapshot.consensusSummary}",
                            color = Color(0xFFCBD5E1),
                            fontSize = 12.sp
                        )
                    }
                    Text(
                        text = decision.reason,
                        color = Color(0xFF94A3B8),
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
fun HistoryScreen(
    state: CompanionObservationState,
    onRefreshSnapshot: () -> Unit
) {
    var showSessionDetails by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "SESSION HISTORY",
                        color = Color(0xFF7DD3FC),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = state.activeSessionId,
                        color = Color(0xFFCBD5E1),
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }

                Text(
                    text = "Total Rounds: ${state.stats.totalRounds}",
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )

                Text(
                    text = "Dragon ${state.stats.dragonCount} (${state.stats.dragonPct.roundToInt()}%) · Tie ${state.stats.tieCount} (${state.stats.tiePct.roundToInt()}%) · Tiger ${state.stats.tigerCount} (${state.stats.tigerPct.roundToInt()}%)",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = { showSessionDetails = !showSessionDetails }) {
                        Text(
                            text = if (showSessionDetails) "Hide Session Details" else "Show Session Details",
                            color = Color(0xFF7DD3FC),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    OutlinedButton(
                        onClick = onRefreshSnapshot,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, Color(0xFF64748B))
                    ) {
                        Text("Refresh", color = Color(0xFFE2E8F0), fontSize = 12.sp)
                    }
                }
            }
        }

        if (showSessionDetails) {
            Card(
                colors = CardDefaults.cardColors(containerColor = GlassInsetColor),
                border = GlassBorderStroke,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "SESSION DETAILS",
                        color = Color(0xFFFBBF24),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = "Current Streak: ${state.stats.currentStreakOutcome?.name ?: "—"} x${state.stats.currentStreakCount}",
                        color = Color(0xFFE2E8F0),
                        fontSize = 12.sp
                    )
                    Text(
                        text = "Longest Streaks · Dragon: ${state.stats.longestDragonStreak} · Tiger: ${state.stats.longestTigerStreak}",
                        color = Color(0xFFCBD5E1),
                        fontSize = 12.sp
                    )
                    Text(
                        text = "Last Cards · D=${state.lastDragonCardLabel ?: "—"} · T=${state.lastTigerCardLabel ?: "—"} · Card Rounds: ${state.cardRoundsRecorded}",
                        color = Color(0xFF94A3B8),
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(
    currentBackend: String,
    currentSession: String,
    hasOverlayPermission: Boolean,
    isOwnerAuthenticated: Boolean,
    ownerAuthBusy: Boolean,
    ownerAuthMessage: String?,
    onRequestOverlay: () -> Unit,
    onUpdateSettings: (String, String) -> Unit,
    onCreateNewSession: () -> Unit,
    onAuthenticateOwner: (String, String) -> Unit,
    onOpenMasterOwner: () -> Unit,
    onLockOwnerMode: () -> Unit
) {
    var backendText by remember(currentBackend) { mutableStateOf(currentBackend) }
    var sessionText by remember(currentSession) { mutableStateOf(currentSession) }
    var showOwnerLogin by remember { mutableStateOf(false) }
    var ownerEmail by remember { mutableStateOf("") }
    var ownerKey by remember { mutableStateOf("") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedTextColor = Color.White,
        unfocusedTextColor = Color(0xFFE2E8F0),
        focusedBorderColor = Color(0xFFF59E0B),
        unfocusedBorderColor = Color(0xFF475569),
        focusedLabelColor = Color(0xFFFBBF24),
        unfocusedLabelColor = Color(0xFF94A3B8),
        cursorColor = Color(0xFFFBBF24)
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "DISPLAY OVERLAY PERMISSION",
                    color = Color(0xFFFBBF24),
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                    fontFamily = FontFamily.Monospace
                )

                Text(
                    text = "Floating Overlay Status: " + if (hasOverlayPermission) "GRANTED" else "NOT GRANTED",
                    color = if (hasOverlayPermission) Color(0xFF34D399) else Color(0xFFF87171),
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp
                )

                Text(
                    text = "Screen capture permission is requested automatically when you tap Start Observation.",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )

                if (!hasOverlayPermission) {
                    Button(
                        onClick = onRequestOverlay,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Grant Overlay Permission", color = Color.White)
                    }
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "DATA ENGINE CONNECTION",
                    color = Color(0xFFFBBF24),
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                    fontFamily = FontFamily.Monospace
                )

                OutlinedTextField(
                    value = backendText,
                    onValueChange = { backendText = it },
                    label = { Text("AI GDT Backend URL") },
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = sessionText,
                    onValueChange = { sessionText = it },
                    label = { Text("Active Session ID") },
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { onUpdateSettings(backendText, sessionText) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Save & Connect", color = Color.White, fontSize = 12.sp)
                    }
                    Button(
                        onClick = onCreateNewSession,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("New Session", color = Color.White, fontSize = 12.sp)
                    }
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = GlassInsetColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (isOwnerAuthenticated) "Master Owner Access (Active)" else "Owner Access",
                        color = if (isOwnerAuthenticated) Color(0xFFFBBF24) else Color(0xFF94A3B8),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace
                    )
                    TextButton(onClick = { showOwnerLogin = !showOwnerLogin }) {
                        Text(
                            text = if (showOwnerLogin) "Hide" else if (isOwnerAuthenticated) "Manage" else "Sign In",
                            color = Color(0xFFFBBF24),
                            fontSize = 12.sp
                        )
                    }
                }

                if (showOwnerLogin) {
                    if (isOwnerAuthenticated) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Button(
                                onClick = onOpenMasterOwner,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Open Owner Tab", color = Color.White, fontSize = 12.sp)
                            }
                            Button(
                                onClick = onLockOwnerMode,
                                enabled = !ownerAuthBusy,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF334155)),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Lock Owner", color = Color.White, fontSize = 12.sp)
                            }
                        }
                    } else {
                        OutlinedTextField(
                            value = ownerEmail,
                            onValueChange = { ownerEmail = it },
                            label = { Text("Owner Email") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            colors = fieldColors,
                            modifier = Modifier.fillMaxWidth()
                        )

                        OutlinedTextField(
                            value = ownerKey,
                            onValueChange = { ownerKey = it },
                            label = { Text("Owner Access Key") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            colors = fieldColors,
                            modifier = Modifier.fillMaxWidth()
                        )

                        if (!ownerAuthMessage.isNullOrBlank()) {
                            Text(
                                text = ownerAuthMessage,
                                color = Color(0xFFFCA5A5),
                                fontSize = 12.sp
                            )
                        }

                        Button(
                            onClick = {
                                val enteredKey = ownerKey
                                ownerKey = ""
                                onAuthenticateOwner(ownerEmail, enteredKey)
                            },
                            enabled = !ownerAuthBusy && ownerEmail.isNotBlank() && ownerKey.isNotBlank(),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = if (ownerAuthBusy) "Verifying..." else "Authenticate Owner",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun MasterOwnerScreen(
    state: CompanionObservationState,
    onSimulate: (Outcome) -> Unit,
    onRefreshSnapshot: () -> Unit,
    onClearSession: () -> Unit,
    onLockOwnerMode: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "MASTER OWNER · OCR TEST MODE SIMULATOR",
                    color = Color(0xFFFBBF24),
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace
                )
                Text(
                    text = "Simulate verified round detection to validate Smart AI locking and backend recording without a live table.",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = { onSimulate(Outcome.DRAGON) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                    ) {
                        Text("Simulate D", color = Color.White)
                    }
                    Button(
                        onClick = { onSimulate(Outcome.TIGER) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706))
                    ) {
                        Text("Simulate T", color = Color.White)
                    }
                    Button(
                        onClick = { onSimulate(Outcome.TIE) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                    ) {
                        Text("Simulate Tie", color = Color.White)
                    }
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "RAW RECOGNITION & ENGINE DIAGNOSTICS",
                    color = Color(0xFF7DD3FC),
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace
                )
                Text("Pipeline: ${state.pipelineStage.name} · ${state.pipelineStatusMessage}", color = Color(0xFFE2E8F0), fontSize = 12.sp)
                Text("Phase: ${state.gameplayPhase.name}", color = Color(0xFFE2E8F0), fontSize = 12.sp)
                Text(
                    text = "Screen Detected: ${state.isGameplayScreenDetected} · Analysis Status: ${state.analysisStatus.name}",
                    color = Color(0xFFE2E8F0),
                    fontSize = 12.sp
                )
                Text(
                    text = "Analysis Latency: ${state.lastAnalysisDurationMs} ms · Connected: ${state.isConnectedToEngine}",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp
                )
                Text(
                    text = "Diagnostic: ${state.diagnosticMessage}",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.sp
                )
                if (state.lastDetectionRawText.isNotBlank()) {
                    Text(
                        text = "Last OCR Text: ${state.lastDetectionRawText}",
                        color = Color(0xFF94A3B8),
                        fontSize = 11.sp
                    )
                }
                Text(
                    text = "Card OCR: ${state.cardRecognitionMessage}",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.sp
                )
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = GlassCardColor),
            border = GlassBorderStroke,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "OWNER SESSION & SECURITY CONTROLS",
                    color = Color(0xFFFBBF24),
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Button(
                        onClick = onRefreshSnapshot,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E293B)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Refresh Snapshot", color = Color(0xFFE2E8F0), fontSize = 12.sp)
                    }
                    Button(
                        onClick = onClearSession,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF7F1D1D)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Clear Session", color = Color(0xFFFECACA), fontSize = 12.sp)
                    }
                }

                Button(
                    onClick = onLockOwnerMode,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF334155)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Lock Master Owner Mode", color = Color.White, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
