package com.aigdt.companion

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.overlay.FloatingOverlayService
import com.aigdt.companion.service.ObservationForegroundService
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private lateinit var projectionManager: MediaProjectionManager
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }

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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        projectionManager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager

        setContent {
            val state by ObservationForegroundService.observationState.collectAsState()
            val coroutineScope = rememberCoroutineScope()

            LaunchedEffect(Unit) {
                val backendSessionId = apiClient.ensureSessionId()
                if (!backendSessionId.isNullOrBlank()) {
                    ObservationForegroundService.updateState { it.copy(activeSessionId = backendSessionId) }
                }
            }
            var selectedTab by remember { mutableStateOf("OBSERVATION") }

            Surface(
                modifier = Modifier.fillMaxSize(),
                color = Color(0xFF070B14)
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    // Header Bar
                    CompanionTopBar(
                        observationStatus = state.observationStatus,
                        sessionId = state.activeSessionId
                    )

                    // Navigation Tabs
                    ScrollableTabRow(
                        selectedTabIndex = when (selectedTab) {
                            "OBSERVATION" -> 0
                            "LEARNING_MODE" -> 1
                            "PERMISSIONS" -> 2
                            "TEST_MODE" -> 3
                            "SETTINGS" -> 4
                            else -> 0
                        },
                        containerColor = Color(0xFF0B1120),
                        contentColor = Color(0xFFF59E0B),
                        edgePadding = 8.dp
                    ) {
                        Tab(
                            selected = selectedTab == "OBSERVATION",
                            onClick = { selectedTab = "OBSERVATION" },
                            text = { Text("Observation") }
                        )
                        Tab(
                            selected = selectedTab == "LEARNING_MODE",
                            onClick = { selectedTab = "LEARNING_MODE" },
                            text = { Text("Learning Mode") }
                        )
                        Tab(
                            selected = selectedTab == "PERMISSIONS",
                            onClick = { selectedTab = "PERMISSIONS" },
                            text = { Text("Permissions") }
                        )
                        Tab(
                            selected = selectedTab == "TEST_MODE",
                            onClick = { selectedTab = "TEST_MODE" },
                            text = { Text("Test Mode") }
                        )
                        Tab(
                            selected = selectedTab == "SETTINGS",
                            onClick = { selectedTab = "SETTINGS" },
                            text = { Text("Settings") }
                        )
                    }

                    // Content Area
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .padding(16.dp)
                    ) {
                        when (selectedTab) {
                            "OBSERVATION" -> ObservationScreen(
                                state = state,
                                onStartObservation = { startObservationWorkflow() },
                                onPauseObservation = { pauseObservationWorkflow() },
                                onResumeObservation = { resumeObservationWorkflow() },
                                onStopObservation = { stopObservationWorkflow() },
                                onToggleOverlay = { toggleOverlayWorkflow() },
                                onManualRecord = { outcome ->
                                    coroutineScope.launch {
                                        ObservationForegroundService.updateState {
                                            it.copy(
                                                analysisStatus = AnalysisStatus.THINKING,
                                                lastAnalysisDurationMs = 0L,
                                                analysisDisclaimer = "Analysing Dragon, Tiger and Tie; comparing all 10 analytical modules."
                                            )
                                        }
                                        val startedAt = System.currentTimeMillis()
                                        val snapshot = apiClient.recordRoundWithAnalysis(
                                            sessionId = state.activeSessionId,
                                            outcome = outcome,
                                            source = RecordSource.MANUAL,
                                            recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                                            confidence = 1.0f,
                                            timeoutMs = 7500L
                                        )
                                        val durationMs = System.currentTimeMillis() - startedAt
                                        ObservationForegroundService.updateState { current ->
                                            if (snapshot != null && durationMs < 8000L) {
                                                current.copy(
                                                    stats = current.stats.copy(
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
                                                current.copy(
                                                    analysisStatus = AnalysisStatus.DELAYED,
                                                    lastAnalysisDurationMs = durationMs,
                                                    analysisDisclaimer = "No fresh analysis result returned within the 7.99-second limit. No new candidate is displayed."
                                                )
                                            }
                                        }
                                        ObservationForegroundService.updateState {
                                            val newRounds = it.totalRoundsObserved + 1
                                            val curStats = it.stats
                                            val newD = curStats.dragonCount + (if (outcome == Outcome.DRAGON) 1 else 0)
                                            val newT = curStats.tigerCount + (if (outcome == Outcome.TIGER) 1 else 0)
                                            val newE = curStats.tieCount + (if (outcome == Outcome.TIE) 1 else 0)
                                            val dPct = if (newRounds > 0) (newD.toFloat() / newRounds) * 100f else 0f
                                            val tPct = if (newRounds > 0) (newT.toFloat() / newRounds) * 100f else 0f
                                            val ePct = if (newRounds > 0) (newE.toFloat() / newRounds) * 100f else 0f
                                            val streakCount = if (curStats.currentStreakOutcome == outcome) curStats.currentStreakCount + 1 else 1

                                            it.copy(
                                                lastDetectedOutcome = outcome,
                                                lastAutoRecordedOutcome = outcome,
                                                lastDetectionStatus = RecognitionStatus.MANUAL_ENTRY,
                                                lastDetectionRawText = "MANUAL: ${outcome.name}",
                                                totalRoundsObserved = newRounds,
                                                learningMode = if (it.learningMode.isEnabled) {
                                                    it.learningMode.copy(
                                                        roundsCollectedDuringLearning = it.learningMode.roundsCollectedDuringLearning + 1
                                                    )
                                                } else it.learningMode,
                                                stats = curStats.copy(
                                                    totalRounds = newRounds,
                                                    dragonCount = newD,
                                                    tigerCount = newT,
                                                    tieCount = newE,
                                                    dragonPct = dPct,
                                                    tigerPct = tPct,
                                                    tiePct = ePct,
                                                    currentStreakOutcome = outcome,
                                                    currentStreakCount = streakCount
                                                )
                                            )
                                        }
                                    }
                                },
                                onUndo = {
                                    coroutineScope.launch {
                                        apiClient.undoLastRound(state.activeSessionId)
                                    }
                                }
                            )
                            "LEARNING_MODE" -> LearningModeScreen(
                                state = state,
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
                            "PERMISSIONS" -> PermissionsScreen(
                                hasOverlay = Settings.canDrawOverlays(this@MainActivity),
                                onRequestOverlay = {
                                    val intent = Intent(
                                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                        Uri.parse("package:$packageName")
                                    )
                                    startActivity(intent)
                                }
                            )
                            "TEST_MODE" -> TestModeScreen(
                                onSimulate = { outcome ->
                                    coroutineScope.launch {
                                        apiClient.recordRound(
                                            sessionId = state.activeSessionId,
                                            outcome = outcome,
                                            source = RecordSource.OBSERVED,
                                            recognitionStatus = RecognitionStatus.CONFIRMED,
                                            confidence = 0.95f
                                        )
                                    }
                                }
                            )
                            "SETTINGS" -> SettingsScreen(
                                currentBackend = state.backendUrl,
                                currentSession = state.activeSessionId,
                                onUpdateSettings = { url, ses ->
                                    ObservationForegroundService.updateState {
                                        it.copy(backendUrl = url, activeSessionId = ses)
                                    }
                                    apiClient.updateBaseUrl(url)
                                    Toast.makeText(this@MainActivity, "Settings updated", Toast.LENGTH_SHORT).show()
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    private fun startObservationWorkflow() {
        val captureIntent = projectionManager.createScreenCaptureIntent()
        mediaProjectionLauncher.launch(captureIntent)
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

    private fun toggleOverlayWorkflow() {
        if (!Settings.canDrawOverlays(this)) {
            Toast.makeText(this, "Please grant Overlay permission in Settings", Toast.LENGTH_LONG).show()
            val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
            startActivity(intent)
            return
        }

        val currentState = ObservationForegroundService.observationState.value
        if (currentState.isOverlayShowing) {
            stopService(Intent(this, FloatingOverlayService::class.java))
        } else {
            startService(Intent(this, FloatingOverlayService::class.java))
        }
    }
}

@Composable
fun CompanionTopBar(observationStatus: ObservationStatus, sessionId: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xFF0F172A))
            .padding(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "AI GDT COMPANION",
                    color = Color(0xFFF59E0B),
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp,
                    fontFamily = FontFamily.Monospace
                )
                Text(
                    text = "Dragon vs Tiger Native Companion",
                    color = Color.LightGray,
                    fontSize = 12.sp
                )
            }
            Surface(
                color = when (observationStatus) {
                    ObservationStatus.OBSERVING -> Color(0x3310B981)
                    ObservationStatus.PAUSED -> Color(0x3338BDF8)
                    ObservationStatus.STOPPED -> Color(0x33EF4444)
                },
                shape = RoundedCornerShape(8.dp),
                border = androidx.compose.foundation.BorderStroke(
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
                        ObservationStatus.PAUSED -> "OBSERVING PAUSED"
                        ObservationStatus.STOPPED -> "OBSERVING OFF"
                    },
                    color = when (observationStatus) {
                        ObservationStatus.OBSERVING -> Color(0xFF34D399)
                        ObservationStatus.PAUSED -> Color(0xFF38BDF8)
                        ObservationStatus.STOPPED -> Color(0xFFF87171)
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

@Composable
fun ObservationScreen(
    state: com.aigdt.companion.model.CompanionObservationState,
    onStartObservation: () -> Unit,
    onPauseObservation: () -> Unit,
    onResumeObservation: () -> Unit,
    onStopObservation: () -> Unit,
    onToggleOverlay: () -> Unit,
    onManualRecord: (Outcome) -> Unit,
    onUndo: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Main Prominent Observation Control Cards
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "OBSERVATION ENGINE CONTROL",
                    color = Color(0xFFF59E0B),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )

                if (state.observationStatus == ObservationStatus.STOPPED) {
                    Button(
                        onClick = onStartObservation,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(
                            text = "START OBSERVATION",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            color = Color.White
                        )
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        if (state.observationStatus == ObservationStatus.OBSERVING) {
                            Button(
                                onClick = onPauseObservation,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0284C7)),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Text("PAUSE", fontWeight = FontWeight.Bold)
                            }
                        } else {
                            Button(
                                onClick = onResumeObservation,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(48.dp),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Text("RESUME", fontWeight = FontWeight.Bold)
                            }
                        }

                        Button(
                            onClick = onStopObservation,
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626)),
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("STOP", fontWeight = FontWeight.Bold)
                        }
                    }
                }

                Button(
                    onClick = onToggleOverlay,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E293B)),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = if (state.isOverlayShowing) "Hide Floating Overlay Panel (~20% Screen)" else "Launch Movable Floating Overlay (~20% Screen)",
                        color = Color(0xFF94A3B8),
                        fontSize = 13.sp
                    )
                }
            }
        }

        // Live Recognition Status Card
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "LATEST DETECTED OUTCOME",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )

                val resultDisplay = when (state.lastDetectionStatus) {
                    RecognitionStatus.CONFIRMED -> state.lastDetectedOutcome?.name ?: "—"
                    RecognitionStatus.INSUFFICIENT_DATA -> "INSUFFICIENT DATA"
                    RecognitionStatus.MANUAL_ENTRY -> "MANUAL ENTRY (${state.lastDetectedOutcome?.name ?: "—"})"
                }

                val resultColor = when (state.lastDetectedOutcome) {
                    Outcome.DRAGON -> Color(0xFF3B82F6)
                    Outcome.TIGER -> Color(0xFFF59E0B)
                    Outcome.TIE -> Color(0xFF10B981)
                    null -> Color.Gray
                }

                Text(
                    text = resultDisplay,
                    color = resultColor,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Total Observed Rounds: ${state.totalRoundsObserved}", color = Color.Gray, fontSize = 12.sp)
                    if (state.lastDetectionConfidence > 0f) {
                        Text("Confidence: ${(state.lastDetectionConfidence * 100).toInt()}%", color = Color.Gray, fontSize = 12.sp)
                    }
                }
            }
        }

        // Manual Correction / Recording Fallback
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "MANUAL ENTRY FALLBACK (NO GUESSING)",
                    color = Color(0xFFF59E0B),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
                Text(
                    text = "If screen recognition produces INSUFFICIENT DATA, record the verified result manually:",
                    color = Color.LightGray,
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
                        Text("DRAGON", color = Color(0xFF93C5FD), fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = { onManualRecord(Outcome.TIE) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF064E3B)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("TIE", color = Color(0xFF6EE7B7), fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = { onManualRecord(Outcome.TIGER) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF78350F)),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("TIGER", color = Color(0xFFFDE68A), fontWeight = FontWeight.Bold)
                    }
                }

                Button(
                    onClick = onUndo,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1E293B)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Undo Last Recorded Round", color = Color.LightGray)
                }
            }
        }
    }
}

@Composable
fun LearningModeScreen(
    state: com.aigdt.companion.model.CompanionObservationState,
    onToggleLearning: (Boolean) -> Unit
) {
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
    val canToggle = !learning.isEnabled || minimumReached

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "LEARNING MODE (MINIMUM 30 MINUTES)",
                    color = Color(0xFFF59E0B),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )

                Text(
                    text = "While Learning Mode is ON, Observation and standard historical analysis continue together. Verified outcomes are collected, and individual card ranks and suits are learned when the supported Yono screen profile is recognized. Historical shares remain descriptive, not calibrated predictions.",
                    color = Color.LightGray,
                    fontSize = 12.sp,
                    lineHeight = 18.sp
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Status: " + if (learning.isEnabled) "ACTIVE" else "INACTIVE", color = Color.White, fontWeight = FontWeight.Bold)
                        Text("Elapsed Time: $elapsedMinutes / 30 mins", color = Color.Gray, fontSize = 12.sp)
                        Text("Rounds Collected: ${learning.roundsCollectedDuringLearning}", color = Color.Gray, fontSize = 12.sp)
                    }

                    Switch(
                        checked = learning.isEnabled,
                        enabled = canToggle,
                        onCheckedChange = onToggleLearning
                    )
                }

                if (learning.isEnabled && !minimumReached) {
                    Text(
                        text = "Minimum learning period in progress. Verified outcomes continue to be collected and evaluated.",
                        color = Color(0xFFF59E0B),
                        fontSize = 11.sp
                    )
                } else if (learning.isEnabled) {
                    Text(
                        text = "30-minute minimum completed. You may now end Learning Mode.",
                        color = Color(0xFF38BDF8),
                        fontSize = 11.sp
                    )
                } else {
                    Text(
                        text = "Start Learning Mode to collect a fresh 30-minute observation sample.",
                        color = Color.Gray,
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
fun PermissionsScreen(hasOverlay: Boolean, onRequestOverlay: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "EXPLICIT PERMISSIONS AUDIT",
                    color = Color(0xFFF59E0B),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )

                Text(
                    text = "1. MediaProjection (Screen Capture)\nRequested upon clicking START OBSERVATION. Standard Android dialog ensures full transparency.",
                    color = Color.LightGray,
                    fontSize = 12.sp
                )

                Text(
                    text = "2. System Alert Window (Floating Overlay)\nStatus: " + if (hasOverlay) "GRANTED" else "NOT GRANTED",
                    color = if (hasOverlay) Color(0xFF10B981) else Color(0xFFEF4444),
                    fontSize = 12.sp
                )

                if (!hasOverlay) {
                    Button(
                        onClick = onRequestOverlay,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB))
                    ) {
                        Text("Grant Overlay Permission in Android Settings")
                    }
                }
            }
        }
    }
}

@Composable
fun TestModeScreen(onSimulate: (Outcome) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "DEMO / TEST MODE",
                    color = Color(0xFFF59E0B),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
                Text(
                    text = "Test optical recognition and backend data transmission without needing an external live game.",
                    color = Color.LightGray,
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
                        Text("Simulate D")
                    }
                    Button(
                        onClick = { onSimulate(Outcome.TIGER) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706))
                    ) {
                        Text("Simulate T")
                    }
                    Button(
                        onClick = { onSimulate(Outcome.TIE) },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                    ) {
                        Text("Simulate Tie")
                    }
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(
    currentBackend: String,
    currentSession: String,
    onUpdateSettings: (String, String) -> Unit
) {
    var backendText by remember { mutableStateOf(currentBackend) }
    var sessionText by remember { mutableStateOf(currentSession) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
            shape = RoundedCornerShape(16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "AI GDT DATA ENGINE CONNECTION",
                    color = Color(0xFFF59E0B),
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )

                OutlinedTextField(
                    value = backendText,
                    onValueChange = { backendText = it },
                    label = { Text("AI GDT Backend URL") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = sessionText,
                    onValueChange = { sessionText = it },
                    label = { Text("Active Session ID") },
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = { onUpdateSettings(backendText, sessionText) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2563EB)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Save Connection Settings")
                }
            }
        }
    }
}
