package com.aigdt.companion.overlay

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.SmartOverlayDecision
import kotlin.math.roundToInt

/**
 * Pure, JVM-testable overlay geometry, Android 12+ touch-through opacity,
 * and prediction-to-overlay presentation policies.
 */
object OverlayLayoutPolicy {
    // Android 12+ (API 31) blocks touch pass-through when an obscuring window exceeds 0.80 alpha.
    const val ANDROID_MAX_OBSCURING_ALPHA = 0.80f
    const val TOUCH_THROUGH_ALPHA = 0.72f
    const val INTERACTIVE_ALPHA = 1.0f

    const val WINDOW_FLAG_NOT_FOCUSABLE = 0x00000008
    const val WINDOW_FLAG_NOT_TOUCHABLE = 0x00000010

    data class WindowTouchSpec(
        val flags: Int,
        val alpha: Float,
        val isTouchable: Boolean
    )

    data class OverlayPosition(
        val x: Int,
        val y: Int
    )

    fun resolveWindowTouchSpec(isTouchThroughEnabled: Boolean): WindowTouchSpec {
        return if (isTouchThroughEnabled) {
            WindowTouchSpec(
                flags = WINDOW_FLAG_NOT_FOCUSABLE or WINDOW_FLAG_NOT_TOUCHABLE,
                alpha = TOUCH_THROUGH_ALPHA,
                isTouchable = false
            )
        } else {
            WindowTouchSpec(
                flags = WINDOW_FLAG_NOT_FOCUSABLE,
                alpha = INTERACTIVE_ALPHA,
                isTouchable = true
            )
        }
    }

    fun clampPosition(
        x: Int,
        y: Int,
        viewWidthPx: Int,
        viewHeightPx: Int,
        screenWidthPx: Int,
        screenHeightPx: Int
    ): OverlayPosition {
        val safeW = viewWidthPx.coerceAtLeast(1)
        val safeH = viewHeightPx.coerceAtLeast(1)
        val maxX = (screenWidthPx - safeW).coerceAtLeast(0)
        val maxY = (screenHeightPx - safeH).coerceAtLeast(0)
        return OverlayPosition(
            x = x.coerceIn(0, maxX),
            y = y.coerceIn(0, maxY)
        )
    }

    fun resolvePrimaryObservationActionLabel(status: ObservationStatus): String = when (status) {
        ObservationStatus.STOPPED -> "START"
        ObservationStatus.OBSERVING -> "PAUSE"
        ObservationStatus.PAUSED -> "RESUME"
    }

    fun formatCompactPrediction(decision: SmartOverlayDecision): Pair<Outcome?, String> {
        if (decision.isWaiting || !decision.isLocked || decision.outcome == null || decision.evidencePct == null) {
            return null to "WAITING FOR SUFFICIENT DATA"
        }
        val pct = decision.evidencePct.coerceIn(1, 85)
        val text = when (decision.outcome) {
            Outcome.DRAGON -> "DRAGON · ${pct}%"
            Outcome.TIGER -> "TIGER · ${pct}%"
            Outcome.TIE -> "TIE · ${pct}%"
        }
        return decision.outcome to text
    }

    /**
     * Returns the highest current model share as a clearly-labelled provisional display
     * when there is enough history and the live table is in its pre-result betting phase.
     * This is not a locked prediction and must never be shown as a proven edge.
     */
    fun formatProvisionalPrediction(
        analysis: AnalysisSnapshot?,
        eligible: Boolean
    ): Pair<Outcome, String>? {
        if (!eligible || analysis == null || analysis.roundsAnalyzed < 5) return null

        val shares = listOf(
            Outcome.DRAGON to analysis.dragonModelShare,
            Outcome.TIGER to analysis.tigerModelShare,
            Outcome.TIE to analysis.tieModelShare
        ).filter { (_, share) -> share.isFinite() && share > 0f }

        val (outcome, share) = shares.maxByOrNull { it.second } ?: return null
        val pct = share.roundToInt().coerceIn(1, 85)
        val label = when (outcome) {
            Outcome.DRAGON -> "🐉 DRAGON · TOP SHARE $pct%"
            Outcome.TIGER -> "🐅 TIGER · TOP SHARE $pct%"
            Outcome.TIE -> "🟰 TIE · TOP SHARE $pct%"
        }
        return outcome to label
    }

    fun dpToPx(dp: Int, density: Float): Int = (dp * density).roundToInt().coerceAtLeast(1)
}
