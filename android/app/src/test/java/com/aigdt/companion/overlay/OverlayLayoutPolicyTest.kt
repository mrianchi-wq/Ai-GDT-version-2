package com.aigdt.companion.overlay

import com.aigdt.companion.model.AnalysisSnapshot
import com.aigdt.companion.model.ObservationStatus
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.SmartOverlayDecision
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OverlayLayoutPolicyTest {

    @Test
    fun touchThroughSpecAppliesNotTouchableFlagAndAndroid12SafeOpacity() {
        val touchThroughSpec = OverlayLayoutPolicy.resolveWindowTouchSpec(isTouchThroughEnabled = true)
        assertFalse(touchThroughSpec.isTouchable)
        assertTrue((touchThroughSpec.flags and OverlayLayoutPolicy.WINDOW_FLAG_NOT_FOCUSABLE) != 0)
        assertTrue((touchThroughSpec.flags and OverlayLayoutPolicy.WINDOW_FLAG_NOT_TOUCHABLE) != 0)
        assertTrue(touchThroughSpec.alpha <= OverlayLayoutPolicy.ANDROID_MAX_OBSCURING_ALPHA)
        assertEquals(OverlayLayoutPolicy.TOUCH_THROUGH_ALPHA, touchThroughSpec.alpha, 0.001f)

        val interactiveSpec = OverlayLayoutPolicy.resolveWindowTouchSpec(isTouchThroughEnabled = false)
        assertTrue(interactiveSpec.isTouchable)
        assertTrue((interactiveSpec.flags and OverlayLayoutPolicy.WINDOW_FLAG_NOT_FOCUSABLE) != 0)
        assertTrue((interactiveSpec.flags and OverlayLayoutPolicy.WINDOW_FLAG_NOT_TOUCHABLE) == 0)
        assertEquals(1.0f, interactiveSpec.alpha, 0.001f)
    }

    @Test
    fun clampsOverlayCoordinatesWithinPortraitAndRotatedScreenBounds() {
        val clampedNeg = OverlayLayoutPolicy.clampPosition(
            x = -40,
            y = -15,
            viewWidthPx = 440,
            viewHeightPx = 380,
            screenWidthPx = 1080,
            screenHeightPx = 2400
        )
        assertEquals(0, clampedNeg.x)
        assertEquals(0, clampedNeg.y)

        // Simulates rotation where height shrinks from 2400 to 1080
        val clampedRotated = OverlayLayoutPolicy.clampPosition(
            x = 900,
            y = 1900,
            viewWidthPx = 440,
            viewHeightPx = 380,
            screenWidthPx = 2400,
            screenHeightPx = 1080
        )
        assertEquals(900, clampedRotated.x)
        assertEquals(700, clampedRotated.y)
    }

    @Test
    fun provisionalTopShareIsVisibleOnlyWithEnoughRoundsAndEligibility() {
        val analysis = AnalysisSnapshot(
            dragonModelShare = 52.4f,
            tigerModelShare = 39.1f,
            tieModelShare = 8.5f,
            leadingSignal = "BALANCED / NEUTRAL",
            analyticalStrength = 12f,
            roundsAnalyzed = 8,
            isEvidenceLimited = true,
            disclaimer = "Statistical estimate only"
        )

        assertNull(OverlayLayoutPolicy.formatProvisionalPrediction(analysis, eligible = false))
        assertNull(
            OverlayLayoutPolicy.formatProvisionalPrediction(
                analysis.copy(roundsAnalyzed = 4),
                eligible = true
            )
        )
        assertEquals(
            Outcome.DRAGON to "🐉 DRAGON · TOP SHARE 52%",
            OverlayLayoutPolicy.formatProvisionalPrediction(analysis, eligible = true)
        )
    }

    @Test
    fun resolvesObservationActionLabelsAndCompactPredictions() {
        assertEquals("START", OverlayLayoutPolicy.resolvePrimaryObservationActionLabel(ObservationStatus.STOPPED))
        assertEquals("PAUSE", OverlayLayoutPolicy.resolvePrimaryObservationActionLabel(ObservationStatus.OBSERVING))
        assertEquals("RESUME", OverlayLayoutPolicy.resolvePrimaryObservationActionLabel(ObservationStatus.PAUSED))

        val waiting = SmartOverlayDecision(isWaiting = true, isLocked = false)
        val (waitOutcome, waitLabel) = OverlayLayoutPolicy.formatCompactPrediction(waiting)
        assertNull(waitOutcome)
        assertEquals("WAITING FOR SUFFICIENT DATA", waitLabel)

        val lockedTiger = SmartOverlayDecision(
            targetRoundNumber = 22,
            isWaiting = false,
            isLocked = true,
            outcome = Outcome.TIGER,
            evidencePct = 61
        )
        val (tigerOutcome, tigerLabel) = OverlayLayoutPolicy.formatCompactPrediction(lockedTiger)
        assertEquals(Outcome.TIGER, tigerOutcome)
        assertEquals("TIGER · 61%", tigerLabel)
    }
}
