package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome

/**
 * Prevents a persistent result banner from being counted as multiple rounds.
 * A result must be seen in two consecutive samples. The same result can only
 * be counted again after three consecutive samples with no recognized outcome.
 *
 * This is a conservative OCR transition guard, not a substitute for calibrated
 * game-round/card-region detection.
 */
class OutcomeRoundTransitionGate(
    private val requiredStableFrames: Int = 2,
    private val requiredClearFramesForSameOutcome: Int = 3
) {
    private var lastAcceptedOutcome: Outcome? = null
    private var pendingOutcome: Outcome? = null
    private var pendingFrames = 0
    private var clearFrames = 0

    init {
        require(requiredStableFrames >= 1)
        require(requiredClearFramesForSameOutcome >= 1)
    }

    fun reset() {
        lastAcceptedOutcome = null
        pendingOutcome = null
        pendingFrames = 0
        clearFrames = 0
    }

    /** Seed the last persisted result so a still-visible banner is not counted again after restart. */
    fun seedLastAcceptedOutcome(outcome: Outcome?) {
        reset()
        lastAcceptedOutcome = outcome
    }

    fun onFrame(candidate: Outcome?): Outcome? {
        if (candidate == null) {
            clearFrames = (clearFrames + 1).coerceAtMost(requiredClearFramesForSameOutcome)
            pendingOutcome = null
            pendingFrames = 0
            return null
        }

        if (pendingOutcome == candidate) {
            pendingFrames++
        } else {
            pendingOutcome = candidate
            pendingFrames = 1
        }

        if (pendingFrames < requiredStableFrames) return null
        if (candidate == lastAcceptedOutcome && clearFrames < requiredClearFramesForSameOutcome) {
            return null
        }

        lastAcceptedOutcome = candidate
        clearFrames = 0
        pendingOutcome = null
        pendingFrames = 0
        return candidate
    }
}
