package com.aigdt.companion.overlay

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.content.res.ColorStateList
import com.aigdt.companion.BuildConfig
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
import com.aigdt.companion.model.AnalysisStatus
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
 * - Experimental estimates and a historical leader, including during Learning Mode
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
        applyVariantTheme()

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
                    lastDetectionRawText = "MANUAL: ${outcome.name}",
                    stats = updatedStats,
                    learningMode = if (it.learningMode.isEnabled) {
                        it.learningMode.copy(
                            roundsCollectedDuringLearning = it.learningMode.roundsCollectedDuringLearning + 1
                        )
                    } else it.learningMode,
                    analysisStatus = AnalysisStatus.THINKING,
                    lastAnalysisDurationMs = 0L,
                    analysisDisclaimer = "Analysing Dragon, Tiger and Tie; comparing all 10 analytical modules."
                )
            }

            scope.launch {
                apiClient.updateBaseUrl(state.backendUrl)
                val startedAt = System.currentTimeMillis()
                val snapshot = apiClient.recordRoundWithAnalysis(
                    sessionId = state.activeSessionId,
                    outcome = outcome,
                    source = RecordSource.MANUAL,
                    recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                    confidence = 1.0f
                )
                val durationMs = System.currentTimeMillis() - startedAt
                ObservationForegroundService.updateState { current ->
                    if (snapshot != null) {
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
                            analysisDisclaimer = "No fresh analysis result returned. No new candidate is displayed."
                        )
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


    /**
     * Each APK flavor receives a genuinely different native Android overlay skin.
     * The prediction data remains shared and comes only from the observation engine.
     */
    private fun applyVariantTheme() {
        val root = overlayView ?: return
        val variant = BuildConfig.AI_OVERLAY_VARIANT
        data class ThemeSpec(
            val title: String,
            val accent: Int,
            val panel: Int,
            val radiusDp: Float,
            val dashed: Boolean
        )
        val theme = when (variant) {
            "A" -> ThemeSpec("TACTICAL HUD", Color.rgb(6, 182, 212), Color.rgb(8, 17, 28), 2f, false)
            "B" -> ThemeSpec("MINIMALIST GLASS", Color.rgb(52, 211, 153), Color.rgb(24, 32, 38), 24f, false)
            "C" -> ThemeSpec("NEON ARCADE", Color.rgb(217, 70, 239), Color.rgb(19, 6, 32), 14f, false)
            "D" -> ThemeSpec("CLASSIC LEDGER", Color.rgb(202, 138, 4), Color.rgb(30, 25, 18), 6f, false)
            else -> ThemeSpec("STEALTH RADAR", Color.rgb(20, 184, 166), Color.rgb(10, 20, 18), 16f, true)
        }
        val title = theme.title
        val accentColor = theme.accent
        root.background = GradientDrawable().apply {
            setColor(theme.panel)
            if (theme.dashed) setStroke(dp(2), accentColor, dp(5).toFloat(), dp(3).toFloat())
            else setStroke(dp(2), accentColor)
            cornerRadius = dp(theme.radiusDp)
        }
        root.elevation = if (variant == "C") dp(14).toFloat() else dp(8).toFloat()

        val header = root.findViewById<LinearLayout>(R.id.ll_overlay_header)
        (header?.getChildAt(1) as? TextView)?.apply {
            text = "AI-$variant  •  $title"
            setTextColor(accentColor)
            typeface = if (variant == "D") Typeface.SERIF else Typeface.create(
                if (variant == "A" || variant == "E") "monospace" else "sans-serif",
                Typeface.BOLD
            )
            textSize = 10f
        }
        root.findViewById<TextView>(R.id.tv_overlay_status)?.setTextColor(accentColor)
        root.findViewById<TextView>(R.id.tv_overlay_learning_badge)?.setTextColor(accentColor)
        root.findViewById<TextView>(R.id.tv_overlay_estimate_header)?.apply {
            text = "NEXT ROUND ADVANCE SIGNAL"
            setTextColor(accentColor)
        }
        root.findViewById<TextView>(R.id.tv_overlay_estimate_text)?.apply {
            textSize = 18f
            setTextColor(accentColor)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        root.findViewById<TextView>(R.id.tv_overlay_mini_summary)?.setTextColor(accentColor)

        val estimateCard = root.findViewById<LinearLayout>(R.id.ll_overlay_estimate_container)
        estimateCard?.background = GradientDrawable().apply {
            setColor(Color.argb(235, Color.red(accentColor) / 5, Color.green(accentColor) / 5, Color.blue(accentColor) / 5))
            setStroke(dp(1), accentColor)
            cornerRadius = dp(if (variant == "B") 14f else theme.radiusDp)
        }
        listOf(R.id.btn_overlay_d, R.id.btn_overlay_e, R.id.btn_overlay_t).forEach { id ->
            root.findViewById<Button>(id)?.backgroundTintList = ColorStateList.valueOf(
                Color.argb(70, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor))
            )
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun dp(value: Float): Float = value * resources.displayMetrics.density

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

                    val streakOutcome = stats.currentStreakOutcome?.name?.take(1) ?: "—"
                    streakText.text = "Streak: $streakOutcome × ${stats.currentStreakCount}"

                    // 4. Last Detected Outcome
                    resultText.text = when (state.lastDetectionStatus) {
                        RecognitionStatus.CONFIRMED -> state.lastDetectedOutcome?.name ?: "—"
                        RecognitionStatus.INSUFFICIENT_DATA -> "INSUFFICIENT DATA"
                        RecognitionStatus.MANUAL_ENTRY -> "MANUAL: ${state.lastDetectedOutcome?.name ?: "—"}"
                    }

                    // 5. The backend snapshot is computed after a verified result and
                    // describes the next round. Never promote historical frequency into
                    // a prediction or invent a countdown/lead-time value.
                    val hasExperimentalEstimate =
                        stats.experimentalDragonEstimate != null &&
                        stats.experimentalTigerEstimate != null &&
                        stats.experimentalTieEstimate != null
                    val dEst = stats.experimentalDragonEstimate ?: stats.dragonPct
                    val tEst = stats.experimentalTigerEstimate ?: stats.tigerPct
                    val eEst = stats.experimentalTieEstimate ?: stats.tiePct
                    val leader = listOf(
                        Outcome.DRAGON to dEst,
                        Outcome.TIGER to tEst,
                        Outcome.TIE to eEst
                    ).maxByOrNull { it.second }

                    when (state.analysisStatus) {
                        AnalysisStatus.THINKING -> {
                            estimateHeader.text = "THINKING..."
                            estimateText.text = "Analysing Dragon · Tiger · Tie"
                            estimateText.setTextColor(0xFF38BDF8.toInt())
                            estimateDisclaimer.text = "Comparing all 10 analytical modules and calculating the strongest model share."
                        }
                        AnalysisStatus.DELAYED -> {
                            estimateHeader.text = "ANALYSIS DELAYED"
                            estimateText.text = "NO FRESH CANDIDATE"
                            estimateText.setTextColor(0xFF94A3B8.toInt())
                            estimateDisclaimer.text = state.analysisDisclaimer
                        }
                        AnalysisStatus.READY_WAITING_FOR_TIMING -> {
                            estimateHeader.text = "NEXT ROUND #${rounds + 1} · ADVANCE SIGNAL"
                            if (rounds < 5 || leader == null || !hasExperimentalEstimate) {
                                estimateText.text = "INSUFFICIENT EVIDENCE"
                                estimateText.setTextColor(0xFF94A3B8.toInt())
                                estimateDisclaimer.text = "Waiting for a fresh next-round analysis from verified rounds. No result is fabricated."
                            } else {
                                val (label, resultColor) = when (leader.first) {
                                    Outcome.DRAGON -> "🐉 DRAGON" to 0xFFEF4444.toInt()
                                    Outcome.TIGER -> "🐅 TIGER" to 0xFFF59E0B.toInt()
                                    Outcome.TIE -> "🟢 TIE" to 0xFF10B981.toInt()
                                }
                                estimateText.text = "$label · ${leader.second.toInt()}% MODEL SHARE"
                                estimateText.setTextColor(resultColor)
                                estimateDisclaimer.text = if (stats.isEvidenceLimited) {
                                    "Next-round lead selected from the latest model allocation; evidence is limited. Model share is not a calibrated probability. Live countdown timing is not yet recognized."
                                } else {
                                    "Fresh next-round model allocation from verified history. Model share is not a calibrated probability; live countdown timing is not yet recognized."
                                }
                            }
                        }
                        AnalysisStatus.WAITING_FOR_DATA -> {
                            estimateHeader.text = "NEXT ROUND ADVANCE SIGNAL"
                            estimateText.text = "WAITING FOR VERIFIED RESULT"
                            estimateText.setTextColor(0xFF94A3B8.toInt())
                            estimateDisclaimer.text = "The next-round estimate appears only after a verified round has been recorded."
                        }
                    }

                    // Keep card-learning feedback inside the existing disclaimer line;
                    // preserve the established overlay layout and controls.
                    val cardNote = if (
                        state.cardRoundsRecorded > 0 &&
                        state.lastDragonCardLabel != null &&
                        state.lastTigerCardLabel != null
                    ) {
                        " · Cards D:${state.lastDragonCardLabel} T:${state.lastTigerCardLabel} · Verified ${state.cardRoundsRecorded}"
                    } else if (state.cardRoundsRecorded > 0) {
                        " · Verified card rounds: ${state.cardRoundsRecorded}"
                    } else {
                        ""
                    }
                    estimateDisclaimer.text = estimateDisclaimer.text.toString() + cardNote

                    // 6. Minimized summary
                    miniSummary.text = "AI GDT · R#$rounds · D:${stats.dragonCount} T:${stats.tigerCount}"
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
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = false) }
        super.onDestroy()
    }
}
