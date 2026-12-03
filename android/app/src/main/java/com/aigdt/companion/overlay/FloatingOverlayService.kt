package com.aigdt.companion.overlay

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.aigdt.companion.R
import com.aigdt.companion.analysis.PredictionPerformanceTracker
import com.aigdt.companion.analysis.SmartAiCoordinator
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.service.ObservationForegroundService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * Movable, Clearly Visible Floating AI GDT Companion Panel
 * Occupies approximately 20% of usable phone screen.
 * Keeps underlying Dragon vs Tiger / Tie game visible behind it.
 *
 * Capabilities:
 * - Movable / Draggable across screen via touch header
 * - Minimize / Expand toggle
 * - Close / Dismiss button
 * - Start / Pause / Resume / Stop Observation controls
 * - Dragon / Tiger / Tie counts & historical percentages
 * - Experimental, clearly labeled estimates (suppressed during Learning Mode)
 * - Anti-duplicate entry safeguard
 */
class FloatingOverlayService : Service() {

    companion object {
        const val ACTION_ENABLE_TOUCH_THROUGH = "com.aigdt.companion.overlay.ENABLE_TOUCH_THROUGH"
        const val ACTION_RESTORE_OVERLAY_CONTROLS = "com.aigdt.companion.overlay.RESTORE_OVERLAY_CONTROLS"
    }

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var windowParams: WindowManager.LayoutParams? = null
    private var touchThroughEnabled = false
    private val scope = CoroutineScope(Dispatchers.Main + Job())
    private var stateCollectJob: Job? = null
    private val apiClient = AiGdtDataEngineClient()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_ENABLE_TOUCH_THROUGH -> setTouchThrough(true)
            ACTION_RESTORE_OVERLAY_CONTROLS -> setTouchThrough(false)
        }
        return START_STICKY
    }

    private fun setTouchThrough(enabled: Boolean) {
        val params = windowParams ?: return
        val view = overlayView ?: return
        if (touchThroughEnabled == enabled) return
        touchThroughEnabled = enabled
        params.flags = if (enabled) {
            params.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        } else {
            params.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
        }
        try {
            windowManager?.updateViewLayout(view, params)
        } catch (_: IllegalArgumentException) {
            touchThroughEnabled = false
            return
        }
        overlayView?.findViewById<Button>(R.id.btn_overlay_touch_mode)?.text =
            if (enabled) "GAME TOUCH: ON" else "GAME TOUCH: OFF"
    }

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        setupOverlayView()
        observeCompanionState()
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = true) }
    }

    private fun setupOverlayView() {
        val layoutInflater = LayoutInflater.from(this)
        overlayView = layoutInflater.inflate(R.layout.layout_floating_companion, null)

        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        // Target approximately 20% screen area footprint:
        // Width ~ 220dp, height wraps compact content (~ 220-280dp)
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 24
            y = 120
        }

        windowParams = params
        overlayView?.alpha = 0.65f // Stay below Android 12+ obscuring-opacity limits so touch-through can reach the game.

        // Enable Drag / Repositioning via top header and icon handle
        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f

        val dragListener = View.OnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - initialTouchX).toInt()
                    params.y = initialY + (event.rawY - initialTouchY).toInt()
                    windowManager?.updateViewLayout(overlayView, params)
                    true
                }
                else -> false
            }
        }

        overlayView?.findViewById<View>(R.id.ll_overlay_header)?.setOnTouchListener(dragListener)
        overlayView?.findViewById<ImageView>(R.id.iv_move_handle)?.setOnTouchListener(dragListener)

        // Close / Dismiss Overlay Button
        overlayView?.findViewById<ImageButton>(R.id.btn_close_overlay)?.setOnClickListener {
            stopSelf()
        }

        // Minimize / Expand Toggle
        val contentContainer = overlayView?.findViewById<LinearLayout>(R.id.ll_overlay_content)
        val miniBar = overlayView?.findViewById<LinearLayout>(R.id.ll_overlay_minimized_bar)

        overlayView?.findViewById<ImageButton>(R.id.btn_minimize_overlay)?.setOnClickListener {
            contentContainer?.visibility = View.GONE
            miniBar?.visibility = View.VISIBLE
            ObservationForegroundService.updateState { it.copy(isOverlayMinimized = true) }
        }

        overlayView?.findViewById<ImageButton>(R.id.btn_expand_overlay)?.setOnClickListener {
            contentContainer?.visibility = View.VISIBLE
            miniBar?.visibility = View.GONE
            ObservationForegroundService.updateState { it.copy(isOverlayMinimized = false) }
        }

        overlayView?.findViewById<Button>(R.id.btn_overlay_touch_mode)?.setOnClickListener {
            setTouchThrough(true)
        }

        // Manual Result Recording from Overlay (with duplicate suppression)
        fun recordManualOutcome(outcome: Outcome) {
            val state = ObservationForegroundService.observationState.value
            apiClient.updateBaseUrl(state.backendUrl)
            val priorDecision = SmartAiCoordinator.decide(
                state.observationStatus,
                state.learningMode.isEnabled,
                state.nextRoundAnalysis
            )
            // Prevent accidental double clicks within 1500ms
            if (System.currentTimeMillis() - state.lastDetectionTimestampMs < 1500L && state.lastDetectedOutcome == outcome) {
                return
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

                it.copy(
                    lastDetectedOutcome = outcome,
                    lastDetectionStatus = RecognitionStatus.MANUAL_ENTRY,
                    lastDetectionConfidence = 1.0f,
                    lastDetectionTimestampMs = System.currentTimeMillis(),
                    totalRoundsObserved = newRounds,
                    stats = updatedStats,
                    predictionPerformance = PredictionPerformanceTracker.evaluatePriorPrediction(
                        priorDecision, it.predictionPerformance, outcome
                    ),
                    nextRoundAnalysis = null
                )
            }

            scope.launch {
                val nextAnalysis = apiClient.recordRoundAndFetchNextAnalysis(
                    sessionId = state.activeSessionId,
                    outcome = outcome,
                    source = RecordSource.MANUAL,
                    recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                    confidence = 1.0f
                )
                if (nextAnalysis != null) {
                    ObservationForegroundService.updateState { current ->
                        if (current.activeSessionId == state.activeSessionId &&
                            nextAnalysis.roundsAnalyzed >= current.totalRoundsObserved) {
                            current.copy(nextRoundAnalysis = nextAnalysis)
                        } else current
                    }
                }
            }
        }

        overlayView?.findViewById<Button>(R.id.btn_overlay_d)?.setOnClickListener {
            recordManualOutcome(Outcome.DRAGON)
        }
        overlayView?.findViewById<Button>(R.id.btn_overlay_t)?.setOnClickListener {
            recordManualOutcome(Outcome.TIGER)
        }
        overlayView?.findViewById<Button>(R.id.btn_overlay_e)?.setOnClickListener {
            recordManualOutcome(Outcome.TIE)
        }

        // Pause / Resume Observation
        overlayView?.findViewById<Button>(R.id.btn_overlay_pause_resume)?.setOnClickListener {
            val state = ObservationForegroundService.observationState.value
            when (state.observationStatus) {
                ObservationStatus.OBSERVING -> {
                    ObservationForegroundService.updateState { it.copy(observationStatus = ObservationStatus.PAUSED) }
                }
                ObservationStatus.PAUSED -> {
                    ObservationForegroundService.updateState { it.copy(observationStatus = ObservationStatus.OBSERVING) }
                }
                ObservationStatus.STOPPED -> {
                    // Requires media projection start from Activity if not running
                }
            }
        }

        // Undo Last Entry
        overlayView?.findViewById<Button>(R.id.btn_overlay_undo)?.setOnClickListener {
            val state = ObservationForegroundService.observationState.value
            scope.launch {
                apiClient.undoLastRound(state.activeSessionId)
            }
        }

        // Stop Observation
        overlayView?.findViewById<Button>(R.id.btn_overlay_stop)?.setOnClickListener {
            val stopIntent = Intent(this, ObservationForegroundService::class.java).apply {
                action = ObservationForegroundService.ACTION_STOP
            }
            startService(stopIntent)
        }

        windowManager?.addView(overlayView, params)
    }

    private fun observeCompanionState() {
        stateCollectJob = scope.launch {
            ObservationForegroundService.observationState.collectLatest { state ->
                overlayView?.let { view ->
                    val statusText = view.findViewById<TextView>(R.id.tv_overlay_status)
                    val learningBadge = view.findViewById<TextView>(R.id.tv_overlay_learning_badge)
                    val roundText = view.findViewById<TextView>(R.id.tv_overlay_round)
                    val countsText = view.findViewById<TextView>(R.id.tv_overlay_counts)
                    val streakText = view.findViewById<TextView>(R.id.tv_overlay_streak)
                    val resultText = view.findViewById<TextView>(R.id.tv_overlay_last_result)
                    val pauseResumeBtn = view.findViewById<Button>(R.id.btn_overlay_pause_resume)
                    val miniSummary = view.findViewById<TextView>(R.id.tv_overlay_mini_summary)

                    // Live Smart AI probability panel (verified-history estimate only)
                    val smartStatus = view.findViewById<TextView>(R.id.tv_smart_ai_status)
                    val smartDragon = view.findViewById<TextView>(R.id.tv_smart_ai_dragon)
                    val smartTiger = view.findViewById<TextView>(R.id.tv_smart_ai_tiger)
                    val smartTie = view.findViewById<TextView>(R.id.tv_smart_ai_tie)
                    val smartReason = view.findViewById<TextView>(R.id.tv_smart_ai_reason)
                    val decision = SmartAiCoordinator.decide(
                        observationStatus = state.observationStatus,
                        learningModeActive = state.learningMode.isEnabled,
                        analysis = state.nextRoundAnalysis
                    )
                    smartStatus.text = when {
                        decision.isWaiting -> "SMART AI • ANALYZING"
                        decision.isConflicted -> "NEXT ROUND • LOW AGREEMENT"
                        else -> "NEXT ROUND SUGGESTION"
                    }
                    // All three values are backend model signal shares, not calibrated probabilities.
                    val analysis = state.nextRoundAnalysis
                    val hasLiveSignal = !decision.isWaiting && analysis != null
                    val dragonSignal = analysis?.dragonSignalPct?.coerceIn(0f, 100f)
                    val tigerSignal = analysis?.tigerSignalPct?.coerceIn(0f, 100f)
                    val tieSignal = analysis?.tieSignalPct?.coerceIn(0f, 100f)
                    smartDragon.text = if (hasLiveSignal) "🐉 DRAGON\\n" + (dragonSignal?.toInt() ?: 0) + "%" else "🐉 DRAGON\\n--%"
                    smartTiger.text = if (hasLiveSignal) "🐅 TIGER\\n" + (tigerSignal?.toInt() ?: 0) + "%" else "🐅 TIGER\\n--%"
                    smartTie.text = if (hasLiveSignal) "T • TIE\\n" + (tieSignal?.toInt() ?: 0) + "%" else "T • TIE\\n--%"
                    val highlight = when (decision.outcome) {
                        Outcome.DRAGON -> smartDragon
                        Outcome.TIGER -> smartTiger
                        Outcome.TIE -> smartTie
                        null -> null
                    }
                    listOf(smartDragon, smartTiger, smartTie).forEach { candidate ->
                        candidate.visibility = View.VISIBLE
                        candidate.setBackgroundColor(if (hasLiveSignal && candidate == highlight) 0x5538BDF8 else 0x00000000)
                    }
                    val performance = state.predictionPerformance
                    val accuracy = performance.accuracyPercent
                    val scoreText = if (accuracy == null) {
                        "No scored predictions yet."
                    } else {
                        "Pre-result score: ${performance.correctPredictions}/${performance.totalPredictions} correct (${accuracy}%)."
                    }
                    val roundsAnalyzed = state.nextRoundAnalysis?.roundsAnalyzed ?: state.totalRoundsObserved
                    // Keep implementation diagnostics and internal failure details out of
                    // the normal overlay. They remain in app state/logging for debugging.
                    smartReason.text = if (decision.isWaiting) {
                        "Studying the game and updating its history."
                    } else {
                        "Based on $roundsAnalyzed recorded rounds. Past results cannot guarantee the next result."
                    } + " " + scoreText

                    // The legacy three-way estimate panel duplicates competing
                    // Dragon/Tiger/Tie values. The central coordinator owns the
                    // only visible Smart AI candidate, so keep this old panel hidden.
                    view.findViewById<LinearLayout>(R.id.ll_overlay_estimate_container).visibility = View.GONE

                    // Keep the legacy values maintained internally for compatibility.
                    val estimateHeader = view.findViewById<TextView>(R.id.tv_overlay_estimate_header)
                    val estimateText = view.findViewById<TextView>(R.id.tv_overlay_estimate_text)
                    val estimateDisclaimer = view.findViewById<TextView>(R.id.tv_overlay_estimate_disclaimer)

                    // 1. Observation Status
                    statusText.text = when (state.observationStatus) {
                        ObservationStatus.OBSERVING -> "OBSERVING: ON"
                        ObservationStatus.PAUSED -> "OBSERVING: PAUSED"
                        ObservationStatus.STOPPED -> "OBSERVING: OFF"
                    }
                    pauseResumeBtn.text = if (state.observationStatus == ObservationStatus.PAUSED) "RESUME" else "PAUSE"

                    // 2. Learning Mode State
                    if (state.learningMode.isEnabled) {
                        learningBadge.text = "LEARN: ON (${state.learningMode.totalElapsedMinutes}/30m)"
                        learningBadge.setTextColor(0xFF38BDF8.toInt())
                    } else {
                        learningBadge.text = "LEARN: OFF"
                        learningBadge.setTextColor(0xFF94A3B8.toInt())
                    }

                    // 3. Round Counts & Percentages
                    val stats = state.stats
                    val rounds = state.totalRoundsObserved
                    roundText.text = "Round #${rounds} | D:${stats.dragonCount} T:${stats.tigerCount} E:${stats.tieCount}"
                    countsText.text = "D: ${stats.dragonPct.toInt()}%  T: ${stats.tigerPct.toInt()}%  E: ${stats.tiePct.toInt()}%"

                    val streakOutcome = stats.currentStreakOutcome?.name?.take(1) ?: "—"
                    streakText.text = "Streak: $streakOutcome × ${stats.currentStreakCount}"

                    // 4. Last Detected Outcome
                    resultText.text = when (state.lastDetectionStatus) {
                        RecognitionStatus.CONFIRMED -> state.lastDetectedOutcome?.name ?: "—"
                        RecognitionStatus.INSUFFICIENT_DATA -> "SCANNING GAME"
                        RecognitionStatus.MANUAL_ENTRY -> "MANUAL: ${state.lastDetectedOutcome?.name ?: "—"}"
                    }

                    // 5. Smart Estimates (Strictly Suppressed During Learning Mode)
                    if (state.learningMode.isEnabled) {
                        estimateHeader.text = "LEARNING MODE ACTIVE"
                        estimateText.text = "Directional suggestions suppressed (${state.learningMode.totalElapsedMinutes}m elapsed)"
                        estimateText.setTextColor(0xFF94A3B8.toInt())
                        estimateDisclaimer.text = "Analysis runs silently. Minimum learning duration: 30 minutes."
                    } else {
                        estimateHeader.text = "EXPERIMENTAL ESTIMATE (UNCERTAIN)"
                        if (rounds < 5) {
                            estimateText.text = "INSUFFICIENT DATA (< 5 rounds)"
                            estimateText.setTextColor(0xFF94A3B8.toInt())
                            estimateDisclaimer.text = "Sample size too small. Past sequences cannot guarantee future outcomes."
                        } else {
                            val dEst = stats.experimentalDragonEstimate ?: stats.dragonPct
                            val tEst = stats.experimentalTigerEstimate ?: stats.tigerPct
                            val eEst = stats.experimentalTieEstimate ?: stats.tiePct
                            estimateText.text = "D: ${dEst.toInt()}% | T: ${tEst.toInt()}% | Tie: ${eEst.toInt()}%"
                            estimateText.setTextColor(0xFF38BDF8.toInt())
                            estimateDisclaimer.text = "Empirical signal only. Historical frequencies cannot guarantee future outcomes."
                        }
                    }

                    // 6. Minimized summary
                    val miniSignal = if (decision.isWaiting) "WAIT" else "NEXT ${decision.outcome?.name ?: "WAIT"}"
                    miniSummary.text = "AI GDT · R#$rounds · $miniSignal"
                }
            }
        }
    }

    override fun onDestroy() {
        stateCollectJob?.cancel()
        if (overlayView != null) {
            windowManager?.removeView(overlayView)
            overlayView = null
        }
        windowParams = null
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = false) }
        super.onDestroy()
    }
}
