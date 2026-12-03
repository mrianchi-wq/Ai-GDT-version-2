package com.aigdt.companion.overlay

import android.app.Service
import android.content.ComponentCallbacks
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.aigdt.companion.MainActivity
import com.aigdt.companion.R
import com.aigdt.companion.analysis.PredictionPerformanceStore
import com.aigdt.companion.analysis.PredictionPerformanceTracker
import com.aigdt.companion.analysis.SessionHistoryMapper
import com.aigdt.companion.analysis.SmartAiCoordinator
import com.aigdt.companion.model.AnalysisStatus
import com.aigdt.companion.model.GameplayPhase
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.PipelineStage
import com.aigdt.companion.model.RecognitionStatus
import com.aigdt.companion.model.RecordSource
import com.aigdt.companion.model.SmartOverlayDecision
import com.aigdt.companion.network.AiGdtDataEngineClient
import com.aigdt.companion.recognition.CardRoundStore
import com.aigdt.companion.service.ObservationForegroundService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.abs

/**
 * Movable, Clearly Visible Floating AI GDT Companion Panel.
 * Occupies approximately 20% of usable phone screen (~220dp width).
 * Displays Smart AI pre-result locked suggestions with graphical Dragon/Tiger/Tie
 * badges and calibrated percentages, WAITING FOR SUFFICIENT DATA abstention,
 * Start / Pause / Resume / Stop observation controls, minimize/expand,
 * and Android 12+ compliant Touch-Through Mode paired with a compact unlock pill.
 */
class FloatingOverlayService : Service() {

    companion object {
        const val ACTION_TOGGLE_TOUCH_THROUGH = "ACTION_TOGGLE_TOUCH_THROUGH"
        const val ACTION_SET_TOUCH_THROUGH = "ACTION_SET_TOUCH_THROUGH"
        const val EXTRA_TOUCH_THROUGH_ENABLED = "EXTRA_TOUCH_THROUGH_ENABLED"
        const val ACTION_SET_MINIMIZED = "ACTION_SET_MINIMIZED"
        const val EXTRA_MINIMIZED = "EXTRA_MINIMIZED"
    }

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var overlayParams: WindowManager.LayoutParams? = null
    private var touchPillView: View? = null
    private var touchPillParams: WindowManager.LayoutParams? = null

    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    private var stateCollectJob: Job? = null
    private val apiClient by lazy { AiGdtDataEngineClient(applicationContext) }
    private val performanceStore by lazy { PredictionPerformanceStore(applicationContext) }
    private val cardRoundStore by lazy { CardRoundStore(applicationContext) }

    private val configCallback = object : ComponentCallbacks {
        override fun onConfigurationChanged(newConfig: Configuration) {
            reclampOverlayWindows()
        }

        override fun onLowMemory() = Unit
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return
        }
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        registerComponentCallbacks(configCallback)
        if (!setupOverlayView()) {
            stopSelf()
            return
        }
        observeCompanionState()
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = true) }

        val seq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
        scope.launch {
            apiClient.updateBaseUrl(ObservationForegroundService.observationState.value.backendUrl)
            val hydration = apiClient.fetchSessionSnapshot() ?: return@launch
            if (seq != ObservationForegroundService.sharedRequestSeq.get()) return@launch
            val perf = withContext(Dispatchers.IO) { performanceStore.read(hydration.sessionId) }
            val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }
            ObservationForegroundService.updateState { cur ->
                if (cur.totalRoundsObserved > hydration.rounds.size && cur.isObserving) {
                    return@updateState cur
                }
                val stats = SessionHistoryMapper.toSessionStats(hydration.rounds, hydration.analysis)
                val decision = SmartAiCoordinator.decideOrPreserveLock(
                    currentLock = cur.smartDecision,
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
                    stats = stats,
                    latestAnalysisSnapshot = hydration.analysis,
                    smartDecision = decision,
                    predictionPerformance = perf,
                    cardRoundsRecorded = cardSummary.totalRounds,
                    analysisStatus = if (hydration.analysis != null) {
                        AnalysisStatus.READY_WAITING_FOR_TIMING
                    } else {
                        AnalysisStatus.WAITING_FOR_DATA
                    }
                )
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_TOGGLE_TOUCH_THROUGH -> {
                val next = !ObservationForegroundService.observationState.value.isTouchThroughEnabled
                applyTouchThroughMode(next)
            }
            ACTION_SET_TOUCH_THROUGH -> {
                val enabled = intent.getBooleanExtra(EXTRA_TOUCH_THROUGH_ENABLED, false)
                applyTouchThroughMode(enabled)
            }
            ACTION_SET_MINIMIZED -> {
                val minimized = intent.getBooleanExtra(EXTRA_MINIMIZED, false)
                setMinimizedState(minimized)
            }
        }
        return START_NOT_STICKY
    }

    private fun overlayWindowType(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
    }

    private fun setupOverlayView(): Boolean {
        val layoutInflater = LayoutInflater.from(this)
        overlayView = layoutInflater.inflate(R.layout.layout_floating_companion, null)
        touchPillView = layoutInflater.inflate(R.layout.layout_overlay_touch_pill, null)

        val initialTouchThrough = ObservationForegroundService.observationState.value.isTouchThroughEnabled
        val initialSpec = OverlayLayoutPolicy.resolveWindowTouchSpec(initialTouchThrough)

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            initialSpec.flags,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 24
            y = 120
            alpha = initialSpec.alpha
        }
        overlayParams = params

        val pillParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            OverlayLayoutPolicy.WINDOW_FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 24
            y = 48
            alpha = OverlayLayoutPolicy.INTERACTIVE_ALPHA
        }
        touchPillParams = pillParams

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
                    val metrics = resources.displayMetrics
                    val viewW = overlayView?.width?.takeIf { it > 0 }
                        ?: OverlayLayoutPolicy.dpToPx(220, metrics.density)
                    val viewH = overlayView?.height?.takeIf { it > 0 }
                        ?: OverlayLayoutPolicy.dpToPx(200, metrics.density)
                    val clamped = OverlayLayoutPolicy.clampPosition(
                        x = initialX + (event.rawX - initialTouchX).toInt(),
                        y = initialY + (event.rawY - initialTouchY).toInt(),
                        viewWidthPx = viewW,
                        viewHeightPx = viewH,
                        screenWidthPx = metrics.widthPixels,
                        screenHeightPx = metrics.heightPixels
                    )
                    params.x = clamped.x
                    params.y = clamped.y
                    overlayView?.let { view ->
                        if (view.isAttachedToWindow) {
                            runCatching { windowManager?.updateViewLayout(view, params) }
                        }
                    }
                    true
                }
                else -> false
            }
        }

        overlayView?.findViewById<View>(R.id.ll_overlay_header)?.setOnTouchListener(dragListener)
        overlayView?.findViewById<ImageView>(R.id.iv_move_handle)?.setOnTouchListener(dragListener)
        overlayView?.findViewById<TextView>(R.id.tv_overlay_mini_summary)?.setOnTouchListener(dragListener)

        overlayView?.findViewById<Button>(R.id.btn_overlay_touch_through)?.setOnClickListener {
            applyTouchThroughMode(true)
        }

        overlayView?.findViewById<ImageButton>(R.id.btn_close_overlay)?.setOnClickListener {
            stopSelf()
        }

        overlayView?.findViewById<ImageButton>(R.id.btn_minimize_overlay)?.setOnClickListener {
            setMinimizedState(true)
        }

        overlayView?.findViewById<ImageButton>(R.id.btn_expand_overlay)?.setOnClickListener {
            setMinimizedState(false)
        }

        val touchSlop = ViewConfiguration.get(this).scaledTouchSlop
        var pillInitX = 0
        var pillInitY = 0
        var pillTouchX = 0f
        var pillTouchY = 0f
        var pillMoved = false

        touchPillView?.setOnTouchListener { view, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    pillInitX = pillParams.x
                    pillInitY = pillParams.y
                    pillTouchX = event.rawX
                    pillTouchY = event.rawY
                    pillMoved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - pillTouchX
                    val dy = event.rawY - pillTouchY
                    if (abs(dx) > touchSlop || abs(dy) > touchSlop) {
                        pillMoved = true
                    }
                    if (pillMoved) {
                        val metrics = resources.displayMetrics
                        val viewW = view.width.takeIf { it > 0 }
                            ?: OverlayLayoutPolicy.dpToPx(170, metrics.density)
                        val viewH = view.height.takeIf { it > 0 }
                            ?: OverlayLayoutPolicy.dpToPx(32, metrics.density)
                        val clamped = OverlayLayoutPolicy.clampPosition(
                            x = pillInitX + dx.toInt(),
                            y = pillInitY + dy.toInt(),
                            viewWidthPx = viewW,
                            viewHeightPx = viewH,
                            screenWidthPx = metrics.widthPixels,
                            screenHeightPx = metrics.heightPixels
                        )
                        pillParams.x = clamped.x
                        pillParams.y = clamped.y
                        if (view.isAttachedToWindow) {
                            runCatching { windowManager?.updateViewLayout(view, pillParams) }
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!pillMoved) {
                        applyTouchThroughMode(false)
                    }
                    true
                }
                else -> false
            }
        }

        fun recordManualOutcome(outcome: Outcome) {
            val snapshotState = ObservationForegroundService.observationState.value
            if (System.currentTimeMillis() - snapshotState.lastDetectionTimestampMs < 1500L &&
                snapshotState.lastDetectedOutcome == outcome
            ) {
                return
            }

            val newRounds = snapshotState.totalRoundsObserved + 1
            val updatedPerf = PredictionPerformanceTracker.evaluateRound(
                priorDecision = snapshotState.smartDecision,
                priorPerformance = snapshotState.predictionPerformance,
                recordedRoundNumber = newRounds,
                actualOutcome = outcome,
                recognitionStatus = RecognitionStatus.MANUAL_ENTRY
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

                cur.copy(
                    lastDetectedOutcome = outcome,
                    lastAutoRecordedOutcome = outcome,
                    lastDetectionStatus = RecognitionStatus.MANUAL_ENTRY,
                    lastDetectionConfidence = 1.0f,
                    lastDetectionTimestampMs = System.currentTimeMillis(),
                    totalRoundsObserved = newRounds,
                    lastDetectionRawText = "MANUAL: ${outcome.name}",
                    stats = updatedStats,
                    predictionPerformance = updatedPerf,
                    learningMode = if (cur.learningMode.isEnabled) {
                        cur.learningMode.copy(
                            roundsCollectedDuringLearning = cur.learningMode.roundsCollectedDuringLearning + 1
                        )
                    } else cur.learningMode,
                    analysisStatus = AnalysisStatus.THINKING,
                    lastAnalysisDurationMs = 0L,
                    analysisDisclaimer = "Analysing Dragon, Tiger and Tie for R#${newRounds + 1}."
                )
            }

            val reqSeq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
            scope.launch {
                withContext(Dispatchers.IO) {
                    performanceStore.write(activeSessionId, updatedPerf)
                }
                apiClient.updateBaseUrl(snapshotState.backendUrl)
                val startedAt = System.currentTimeMillis()
                val snapshot = apiClient.recordRoundWithAnalysis(
                    sessionId = activeSessionId,
                    outcome = outcome,
                    source = RecordSource.MANUAL,
                    recognitionStatus = RecognitionStatus.MANUAL_ENTRY,
                    confidence = 1.0f
                )
                val durationMs = System.currentTimeMillis() - startedAt
                if (reqSeq != ObservationForegroundService.sharedRequestSeq.get()) return@launch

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
                            analysisDisclaimer = "${snapshot.disclaimer} Completed in ${durationMs} ms."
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
                            analysisDisclaimer = "No fresh analysis result returned."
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

        overlayView?.findViewById<Button>(R.id.btn_overlay_pause_resume)?.setOnClickListener {
            val state = ObservationForegroundService.observationState.value
            when (state.observationStatus) {
                ObservationStatus.STOPPED -> {
                    val launchIntent = Intent(this, MainActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        putExtra(MainActivity.EXTRA_AUTO_START_OBSERVATION, true)
                    }
                    startActivity(launchIntent)
                }
                ObservationStatus.OBSERVING -> {
                    startService(Intent(this, ObservationForegroundService::class.java).apply {
                        action = ObservationForegroundService.ACTION_PAUSE
                    })
                }
                ObservationStatus.PAUSED -> {
                    startService(Intent(this, ObservationForegroundService::class.java).apply {
                        action = ObservationForegroundService.ACTION_RESUME
                    })
                }
            }
        }

        overlayView?.findViewById<Button>(R.id.btn_overlay_undo)?.setOnClickListener {
            val state = ObservationForegroundService.observationState.value
            val reqSeq = ObservationForegroundService.sharedRequestSeq.incrementAndGet()
            scope.launch {
                apiClient.updateBaseUrl(state.backendUrl)
                val hydration = apiClient.undoLastRoundWithSnapshot(state.activeSessionId)
                    ?: return@launch
                if (reqSeq != ObservationForegroundService.sharedRequestSeq.get()) return@launch
                val cardSummary = withContext(Dispatchers.IO) { cardRoundStore.summary() }
                ObservationForegroundService.updateState { cur ->
                    val stats = SessionHistoryMapper.toSessionStats(hydration.rounds, hydration.analysis)
                    val recomputedDecision = SmartAiCoordinator.decideOrPreserveLock(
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
                        smartDecision = recomputedDecision,
                        analysisStatus = if (hydration.analysis != null) {
                            AnalysisStatus.READY_WAITING_FOR_TIMING
                        } else {
                            AnalysisStatus.WAITING_FOR_DATA
                        }
                    )
                }
            }
        }

        overlayView?.findViewById<Button>(R.id.btn_overlay_stop)?.setOnClickListener {
            val stopIntent = Intent(this, ObservationForegroundService::class.java).apply {
                action = ObservationForegroundService.ACTION_STOP
            }
            startService(stopIntent)
        }

        val attached = runCatching {
            windowManager?.addView(overlayView, params)
            touchPillView?.visibility = if (initialTouchThrough) View.VISIBLE else View.GONE
            windowManager?.addView(touchPillView, pillParams)
            true
        }.getOrElse {
            overlayView?.let { v -> runCatching { windowManager?.removeViewImmediate(v) } }
            touchPillView?.let { v -> runCatching { windowManager?.removeViewImmediate(v) } }
            overlayView = null
            touchPillView = null
            false
        }
        return attached
    }

    private fun applyTouchThroughMode(enabled: Boolean) {
        val spec = OverlayLayoutPolicy.resolveWindowTouchSpec(enabled)
        overlayParams?.let { params ->
            params.flags = spec.flags
            params.alpha = spec.alpha
            overlayView?.let { view ->
                if (view.isAttachedToWindow) {
                    runCatching { windowManager?.updateViewLayout(view, params) }
                }
            }
        }
        touchPillView?.visibility = if (enabled) View.VISIBLE else View.GONE
        ObservationForegroundService.updateState { it.copy(isTouchThroughEnabled = enabled) }
    }

    private fun setMinimizedState(minimized: Boolean) {
        val contentContainer = overlayView?.findViewById<LinearLayout>(R.id.ll_overlay_content)
        val miniBar = overlayView?.findViewById<LinearLayout>(R.id.ll_overlay_minimized_bar)
        contentContainer?.visibility = if (minimized) View.GONE else View.VISIBLE
        miniBar?.visibility = if (minimized) View.VISIBLE else View.GONE
        ObservationForegroundService.updateState { it.copy(isOverlayMinimized = minimized) }
        overlayView?.post { reclampOverlayWindows() }
    }

    private fun reclampOverlayWindows() {
        val metrics = resources.displayMetrics
        overlayView?.let { view ->
            val params = overlayParams ?: return@let
            if (!view.isAttachedToWindow) return@let
            val viewW = view.width.takeIf { it > 0 } ?: OverlayLayoutPolicy.dpToPx(220, metrics.density)
            val viewH = view.height.takeIf { it > 0 } ?: OverlayLayoutPolicy.dpToPx(200, metrics.density)
            val clamped = OverlayLayoutPolicy.clampPosition(
                x = params.x,
                y = params.y,
                viewWidthPx = viewW,
                viewHeightPx = viewH,
                screenWidthPx = metrics.widthPixels,
                screenHeightPx = metrics.heightPixels
            )
            params.x = clamped.x
            params.y = clamped.y
            windowManager?.updateViewLayout(view, params)
        }
        touchPillView?.let { view ->
            val params = touchPillParams ?: return@let
            if (!view.isAttachedToWindow) return@let
            val viewW = view.width.takeIf { it > 0 } ?: OverlayLayoutPolicy.dpToPx(170, metrics.density)
            val viewH = view.height.takeIf { it > 0 } ?: OverlayLayoutPolicy.dpToPx(32, metrics.density)
            val clamped = OverlayLayoutPolicy.clampPosition(
                x = params.x,
                y = params.y,
                viewWidthPx = viewW,
                viewHeightPx = viewH,
                screenWidthPx = metrics.widthPixels,
                screenHeightPx = metrics.heightPixels
            )
            params.x = clamped.x
            params.y = clamped.y
            windowManager?.updateViewLayout(view, params)
        }
    }

    private fun observeCompanionState() {
        stateCollectJob = scope.launch {
            ObservationForegroundService.observationState.collectLatest { state ->
                overlayView?.let { view ->
                    val statusText = view.findViewById<TextView>(R.id.tv_overlay_status)
                    val learningBadge = view.findViewById<TextView>(R.id.tv_overlay_learning_badge)
                    val stageText = view.findViewById<TextView>(R.id.tv_overlay_pipeline_stage)
                    val pauseResumeBtn = view.findViewById<Button>(R.id.btn_overlay_pause_resume)
                    val miniSummary = view.findViewById<TextView>(R.id.tv_overlay_mini_summary)
                    val contentContainer = view.findViewById<LinearLayout>(R.id.ll_overlay_content)
                    val miniBar = view.findViewById<LinearLayout>(R.id.ll_overlay_minimized_bar)

                    val estimateHeader = view.findViewById<TextView>(R.id.tv_overlay_estimate_header)
                    val dragonPctText = view.findViewById<TextView>(R.id.tv_overlay_dragon_pct)
                    val tiePctText = view.findViewById<TextView>(R.id.tv_overlay_tie_pct)
                    val tigerPctText = view.findViewById<TextView>(R.id.tv_overlay_tiger_pct)
                    val dragonImage = view.findViewById<ImageView>(R.id.iv_overlay_dragon_estimate)
                    val tieImage = view.findViewById<ImageView>(R.id.iv_overlay_tie_estimate)
                    val tigerImage = view.findViewById<ImageView>(R.id.iv_overlay_tiger_estimate)

                    contentContainer.visibility = if (state.isOverlayMinimized) View.GONE else View.VISIBLE
                    miniBar.visibility = if (state.isOverlayMinimized) View.VISIBLE else View.GONE
                    touchPillView?.visibility = if (state.isTouchThroughEnabled) View.VISIBLE else View.GONE

                    statusText.text = when (state.observationStatus) {
                        ObservationStatus.OBSERVING -> if (state.isGameplayScreenDetected) {
                            "OBS: LIVE"
                        } else {
                            "OBS: ON"
                        }
                        ObservationStatus.PAUSED -> "OBS: PAUSED"
                        ObservationStatus.STOPPED -> "OBS: OFF"
                    }
                    pauseResumeBtn.text = OverlayLayoutPolicy.resolvePrimaryObservationActionLabel(state.observationStatus)

                    if (state.learningMode.isEnabled) {
                        learningBadge.text = "LEARN: ON"
                        learningBadge.setTextColor(0xFF38BDF8.toInt())
                    } else {
                        learningBadge.text = "LEARN: OFF"
                        learningBadge.setTextColor(0xFF94A3B8.toInt())
                    }

                    val decision = state.smartDecision
                    val (lockedOutcome, _) = OverlayLayoutPolicy.formatCompactPrediction(decision)
                    val isScreenUnreadable = state.observationStatus == ObservationStatus.OBSERVING &&
                        !state.isGameplayScreenDetected &&
                        (state.lastDetectionRawText == "GAME_NOT_RECOGNIZED" ||
                            state.lastDetectionRawText == "OCR processing failed")

                    // Prefer the coordinator's pre-result lock. If the lock has not yet
                    // arrived but the live table is in its betting phase, surface the
                    // strongest available model side instead of leaving the prediction
                    // area blank. This fallback is display-only; it never changes or
                    // fabricates the coordinator's locked decision.
                    val isLivePreResult = state.observationStatus == ObservationStatus.OBSERVING &&
                        state.isGameplayScreenDetected &&
                        state.gameplayPhase == GameplayPhase.BETTING_OR_IDLE
                    val provisional = if (lockedOutcome == null) {
                        OverlayLayoutPolicy.formatProvisionalPrediction(
                            analysis = state.latestAnalysisSnapshot,
                            eligible = isLivePreResult
                        )
                    } else null
                    val predictedOutcome = lockedOutcome ?: provisional?.first
                    val selectedPctValue = when {
                        lockedOutcome != null -> decision.evidencePct
                        provisional != null -> when (provisional.first) {
                            Outcome.DRAGON -> state.latestAnalysisSnapshot?.dragonModelShare?.roundToInt()
                            Outcome.TIGER -> state.latestAnalysisSnapshot?.tigerModelShare?.roundToInt()
                            Outcome.TIE -> state.latestAnalysisSnapshot?.tieModelShare?.roundToInt()
                        }?.coerceIn(1, 85)
                        else -> null
                    }
                    val hasSelection = predictedOutcome != null && selectedPctValue != null
                    val selectedPct = if (hasSelection) "${selectedPctValue}%" else ""
                    val dragonGroup = dragonImage.parent as? View
                    val tieGroup = tieImage.parent as? View
                    val tigerGroup = tigerImage.parent as? View
                    dragonGroup?.visibility = if (hasSelection && predictedOutcome == Outcome.DRAGON) View.VISIBLE else View.GONE
                    tieGroup?.visibility = if (hasSelection && predictedOutcome == Outcome.TIE) View.VISIBLE else View.GONE
                    tigerGroup?.visibility = if (hasSelection && predictedOutcome == Outcome.TIGER) View.VISIBLE else View.GONE
                    dragonPctText.visibility = if (hasSelection && predictedOutcome == Outcome.DRAGON) View.VISIBLE else View.GONE
                    tiePctText.visibility = if (hasSelection && predictedOutcome == Outcome.TIE) View.VISIBLE else View.GONE
                    tigerPctText.visibility = if (hasSelection && predictedOutcome == Outcome.TIGER) View.VISIBLE else View.GONE
                    when (predictedOutcome) {
                        Outcome.DRAGON -> dragonPctText.text = selectedPct
                        Outcome.TIGER -> tigerPctText.text = selectedPct
                        Outcome.TIE -> tiePctText.text = selectedPct
                        null -> Unit
                    }
                    val displayLabel = if (hasSelection) {
                        when (predictedOutcome) {
                            Outcome.DRAGON -> "🐉 D · ${selectedPctValue}%"
                            Outcome.TIGER -> "🐅 T · ${selectedPctValue}%"
                            Outcome.TIE -> "🤝 = · ${selectedPctValue}%"
                            null -> null
                        }
                    } else null

                    estimateHeader.text = "ADVANCE RESULT · NEXT ROUND R#${decision.targetRoundNumber}"
                    stageText.text = when {
                        lockedOutcome != null -> "PRE-RESULT PREDICTION LOCKED · ${decision.roundsAnalyzed} rounds analysed"
                        provisional != null -> "AI SELECTED TOP SIDE · LIVE PRE-RESULT ANALYSIS"
                        isScreenUnreadable -> "Screen cannot be read — open Dragon vs Tiger table"
                        state.analysisStatus == AnalysisStatus.THINKING -> "Analysing available information"
                        else -> state.pipelineStatusMessage.ifBlank { "Waiting for a supported side selection" }
                    }
                    stageText.setTextColor(
                        when {
                            isScreenUnreadable && predictedOutcome == null -> 0xFFFCA5A5.toInt()
                            state.pipelineStage == PipelineStage.PREDICTION_READY -> 0xFF6EE7B7.toInt()
                            state.pipelineStage == PipelineStage.ANALYSING -> 0xFF7DD3FC.toInt()
                            state.pipelineStage == PipelineStage.PREDICTION_UNAVAILABLE -> 0xFFFCA5A5.toInt()
                            else -> 0xFF94A3B8.toInt()
                        }
                    )

                    miniSummary.text = when {
                        displayLabel != null -> displayLabel
                        isScreenUnreadable -> "INSUFFICIENT RECOGNITION"
                        else -> "INSUFFICIENT EVIDENCE"
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        unregisterComponentCallbacks(configCallback)
        stateCollectJob?.cancel()
        scope.cancel()
        if (overlayView != null) {
            runCatching { windowManager?.removeView(overlayView) }
            overlayView = null
        }
        if (touchPillView != null) {
            runCatching { windowManager?.removeView(touchPillView) }
            touchPillView = null
        }
        ObservationForegroundService.updateState {
            it.copy(isOverlayShowing = false, isTouchThroughEnabled = false)
        }
        super.onDestroy()
    }
}
