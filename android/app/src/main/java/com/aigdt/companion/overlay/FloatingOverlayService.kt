package com.aigdt.companion.overlay

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.pm.ServiceInfo
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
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
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.aigdt.companion.MainActivity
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
    private val apiClient = AiGdtDataEngineClient()
    private var overlayAttached = false

    companion object {
        private const val NOTIFICATION_CHANNEL_ID = "ai_gdt_overlay_channel"
        private const val NOTIFICATION_ID = 4041
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP_FLOATING_OVERLAY") {
            stopSelf(startId)
            return START_NOT_STICKY
        }
        // Keep the user-requested overlay alive while another app is in the foreground.
        apiClient.updateBaseUrl(ObservationForegroundService.observationState.value.backendUrl)
        ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)

        if (!Settings.canDrawOverlays(this)) {
            stopSelf(startId)
            return START_NOT_STICKY
        }

        if (!overlayAttached) {
            try {
                setupOverlayView()
                overlayAttached = true
                observeCompanionState()
                ObservationForegroundService.updateState { it.copy(isOverlayShowing = true) }
            } catch (error: SecurityException) {
                stopSelf(startId)
                return START_NOT_STICKY
            } catch (error: WindowManager.BadTokenException) {
                stopSelf(startId)
                return START_NOT_STICKY
            } catch (error: IllegalStateException) {
                stopSelf(startId)
                return START_NOT_STICKY
            } catch (error: RuntimeException) {
                stopSelf(startId)
                return START_NOT_STICKY
            }
        }
        return START_STICKY
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "AI GDT Floating Companion",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps the floating companion available over other apps."
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): android.app.Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, FloatingOverlayService::class.java).apply { action = "STOP_FLOATING_OVERLAY" },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("AI GDT floating companion is active")
            .setContentText("The panel can remain visible while you use another app.")
            .setContentIntent(openIntent)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Close panel", stopIntent)
            .build()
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
                    lastDetectionStatus = RecognitionStatus.MANUAL_ENTRY,
                    lastDetectionConfidence = 1.0f,
                    lastDetectionTimestampMs = System.currentTimeMillis(),
                    totalRoundsObserved = newRounds,
                    stats = updatedStats
                )
            }

            scope.launch {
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
                    val pauseIntent = Intent(this, ObservationForegroundService::class.java).apply {
                        action = ObservationForegroundService.ACTION_PAUSE
                    }
                    startService(pauseIntent)
                }
                ObservationStatus.PAUSED -> {
                    val resumeIntent = Intent(this, ObservationForegroundService::class.java).apply {
                        action = ObservationForegroundService.ACTION_RESUME
                    }
                    startService(resumeIntent)
                }
                ObservationStatus.STOPPED -> {
                    // Android requires the MediaProjection consent flow to be launched
                    // from an Activity, so return the user to AI GDT to start observation.
                    startActivity(
                        Intent(this, MainActivity::class.java).addFlags(
                            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        )
                    )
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
                    pauseResumeBtn.text = when (state.observationStatus) {
                        ObservationStatus.OBSERVING -> "PAUSE"
                        ObservationStatus.PAUSED -> "RESUME"
                        ObservationStatus.STOPPED -> "OPEN APP"
                    }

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
                    miniSummary.text = "AI GDT · R#$rounds · D:${stats.dragonCount} T:${stats.tigerCount}"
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
                // The window may already have been detached by the system.
            }
            overlayView = null
        }
        overlayAttached = false
        ObservationForegroundService.updateState { it.copy(isOverlayShowing = false) }
        scope.coroutineContext[Job]?.cancel()
        super.onDestroy()
    }
}
