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
import android.widget.ProgressBar
import android.widget.TextView
import com.aigdt.companion.R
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

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private val scope = CoroutineScope(Dispatchers.Main + Job())
    private var stateCollectJob: Job? = null
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }

    override fun onBind(intent: Intent?): IBinder? = null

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
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
        ).apply {
            // Start near the top-right, leaving the game visible underneath.
            gravity = Gravity.TOP or Gravity.END
            x = (16 * resources.displayMetrics.density).toInt()
            y = (80 * resources.displayMetrics.density).toInt()
        }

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
                    // With END gravity, moving right decreases the right-side offset.
                    val metrics = resources.displayMetrics
                    val maxX = (metrics.widthPixels - (overlayView?.width ?: 0)).coerceAtLeast(0)
                    val maxY = (metrics.heightPixels - (overlayView?.height ?: 0)).coerceAtLeast(0)
                    params.x = (initialX - (event.rawX - initialTouchX).toInt()).coerceIn(0, maxX)
                    params.y = (initialY + (event.rawY - initialTouchY).toInt()).coerceIn(0, maxY)
                    try {
                        windowManager?.updateViewLayout(overlayView, params)
                    } catch (_: IllegalArgumentException) {
                        // The overlay may have been dismissed while a drag event was in flight.
                    }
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

        // Manual Result Recording from Overlay (with duplicate suppression)
        fun recordManualOutcome(outcome: Outcome) {
            val state = ObservationForegroundService.observationState.value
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
                    lastAutoRecordedOutcome = outcome,
                    lastDetectionStatus = RecognitionStatus.MANUAL_ENTRY,
                    lastDetectionConfidence = 1.0f,
                    lastDetectionTimestampMs = System.currentTimeMillis(),
                    totalRoundsObserved = newRounds,
                    stats = updatedStats
                )
            }

            scope.launch {
                apiClient.updateBaseUrl(state.backendUrl)
                apiClient.recordRound(
                    sessionId = state.activeSessionId,
                    outcome = outcome,
                    source = RecordSource.MANUAL,
                    recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                    confidence = 1.0f
                )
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

        try {
            windowManager?.addView(overlayView, params)
        } catch (_: SecurityException) {
            // Permission may have been revoked between the Activity check and addView.
            stopSelf()
            return
        } catch (_: WindowManager.BadTokenException) {
            stopSelf()
            return
        }
    }

    private fun observeCompanionState() {
        val recentOutcomes = ArrayDeque<Outcome>()
        // Do not mislabel the last pre-existing result as a new result when the
        // overlay starts; only append outcomes observed after this overlay opens.
        var lastRenderedRound = ObservationForegroundService.observationState.value.totalRoundsObserved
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
                    val dragonPctText = view.findViewById<TextView>(R.id.tv_overlay_dragon_pct)
                    val tigerPctText = view.findViewById<TextView>(R.id.tv_overlay_tiger_pct)
                    val dragonBar = view.findViewById<ProgressBar>(R.id.pb_overlay_dragon)
                    val tigerBar = view.findViewById<ProgressBar>(R.id.pb_overlay_tiger)
                    val recentPattern = view.findViewById<TextView>(R.id.tv_overlay_recent_pattern)
                    val leaderIcon = view.findViewById<TextView>(R.id.tv_overlay_leader_icon)
                    val leaderLabel = view.findViewById<TextView>(R.id.tv_overlay_leader_label)
                    val leaderPct = view.findViewById<TextView>(R.id.tv_overlay_leader_pct)
                    val cardPairText = view.findViewById<TextView>(R.id.tv_overlay_card_pair)

                    // Add one chip only when the observed round count advances.
                    if (state.totalRoundsObserved > lastRenderedRound) {
                        state.lastDetectedOutcome?.let { outcome ->
                            recentOutcomes.addLast(outcome)
                            while (recentOutcomes.size > 10) recentOutcomes.removeFirst()
                        }
                        lastRenderedRound = state.totalRoundsObserved
                    }
                    recentPattern.text = if (recentOutcomes.isEmpty()) {
                        "—  —  —  —  —  —  —  —  —  —"
                    } else {
                        recentOutcomes.joinToString("   ") { outcome ->
                            when (outcome) {
                                Outcome.DRAGON -> "🔵D"
                                Outcome.TIGER -> "🟠T"
                                Outcome.TIE -> "🟢Tie"
                            }
                        }
                    }

                    // Estimate fields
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

                    // These bars show observed historical frequency, not win probability.
                    dragonPctText.text = "${stats.dragonPct.toInt()}%"
                    tigerPctText.text = "${stats.tigerPct.toInt()}%"
                    dragonBar.progress = stats.dragonPct.toInt().coerceIn(0, 100)
                    tigerBar.progress = stats.tigerPct.toInt().coerceIn(0, 100)

                    // The compact overlay displays one strongest historical frequency only.
                    val leaders = listOf(
                        Triple(Outcome.DRAGON, stats.dragonPct, "🐉"),
                        Triple(Outcome.TIGER, stats.tigerPct, "🐅"),
                        Triple(Outcome.TIE, stats.tiePct, "⚖️")
                    ).sortedByDescending { it.second }
                    if (rounds > 0) {
                        val leader = leaders.first()
                        leaderIcon.text = leader.third
                        leaderLabel.text = when (leader.first) {
                            Outcome.DRAGON -> "DRAGON"
                            Outcome.TIGER -> "TIGER"
                            Outcome.TIE -> "TIE"
                        }
                        leaderPct.text = "${leader.second.toInt()}%"
                    } else {
                        leaderIcon.text = "🎴"
                        leaderLabel.text = "WAITING FOR RESULTS"
                        leaderPct.text = "—%"
                    }
                    val dragonCard = state.lastDragonCardLabel ?: "—"
                    val tigerCard = state.lastTigerCardLabel ?: "—"
                    cardPairText.text = "Cards  D: $dragonCard  ·  T: $tigerCard"

                    val streakOutcome = stats.currentStreakOutcome?.name?.take(1) ?: "—"
                    streakText.text = "Streak: $streakOutcome × ${stats.currentStreakCount}"

                    // 4. Last Detected Outcome
                    resultText.text = when (state.lastDetectionStatus) {
                        RecognitionStatus.CONFIRMED -> state.lastDetectedOutcome?.name ?: "—"
                        RecognitionStatus.INSUFFICIENT_DATA ->
                            if (state.lastDetectionRawText == "GAME_NOT_RECOGNIZED") {
                                "GAME NOT RECOGNIZED"
                            } else "INSUFFICIENT DATA"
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
                            val estimates = listOf(
                                Outcome.DRAGON to dEst,
                                Outcome.TIGER to tEst,
                                Outcome.TIE to eEst
                            ).sortedByDescending { it.second }
                            val leading = estimates[0]
                            val runnerUp = estimates[1]
                            val leadMargin = leading.second - runnerUp.second

                            estimateText.text = when {
                                rounds < 20 -> "Collecting evidence: $rounds/20 rounds"
                                leadMargin >= 8f -> "Historical lean: ${leading.first.name} (${leading.second.toInt()}%)"
                                else -> "No clear historical lean"
                            }
                            estimateText.setTextColor(
                                if (rounds >= 20 && leadMargin >= 8f) 0xFF38BDF8.toInt()
                                else 0xFF94A3B8.toInt()
                            )
                            estimateDisclaimer.text =
                                "Historical frequency only — not a prediction or a reliable edge in random rounds."
                        }

                        // Verified card-history signal: show only the single leading
                        // outcome, and only after a meaningful sample and clear margin.
                        if (state.cardRoundsRecorded >= 20) {
                            val cardEstimates = listOf(
                                Outcome.DRAGON to state.cardHistoryDragonPct,
                                Outcome.TIGER to state.cardHistoryTigerPct,
                                Outcome.TIE to state.cardHistoryTiePct
                            ).sortedByDescending { it.second }
                            val cardLeader = cardEstimates[0]
                            val cardMargin = cardLeader.second - cardEstimates[1].second
                            if (cardMargin >= 8f) {
                                estimateText.text =
                                    "Card-history lean: ${cardLeader.first.name} (${cardLeader.second.toInt()}%)"
                                estimateText.setTextColor(0xFF38BDF8.toInt())
                                estimateDisclaimer.text =
                                    "Based on ${state.cardRoundsRecorded} verified card rounds; historical frequency, not a forecast."
                            }
                        } else if (state.cardRoundsRecorded > 0) {
                            estimateDisclaimer.text = estimateDisclaimer.text.toString() +
                                " Verified card sample: ${state.cardRoundsRecorded}/20."
                        }
                    }

                    // 6. Minimized summary
                    val cardPair = if (state.lastDragonCardLabel != null && state.lastTigerCardLabel != null) {
                        " · Cards D:${state.lastDragonCardLabel} / T:${state.lastTigerCardLabel}"
                    } else {
                        " · Cards waiting"
                    }
                    miniSummary.text = "AI GDT · R#$rounds · ${leaderLabel.text} ${leaderPct.text} · Cards:${state.cardRoundsRecorded}"
                }
            }
        }
    }

    override fun onDestroy() {
        stateCollectJob?.cancel()
        if (overlayView != null) {
            try {
                windowManager?.removeView(overlayView)
            } catch (_: IllegalArgumentException) {
                // View was never attached or has already been removed.
            }
            overlayView = null
        }
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = false) }
        super.onDestroy()
    }
}
