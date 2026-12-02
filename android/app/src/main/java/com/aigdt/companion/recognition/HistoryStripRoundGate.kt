package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome

/**
 * Deduplicates repeated screenshots while allowing consecutive equal outcomes.
 * A history signature must be stable across multiple captures before it can
 * trigger a record. The last committed signature is never emitted twice.
 */
object HistoryStripRoundGate {
    fun shouldRecord(
        previousSignature: String?,
        nextSignature: String?,
        previousOutcome: Outcome?,
        nextOutcome: Outcome
    ): Boolean {
        if (!nextSignature.isNullOrBlank()) return nextSignature != previousSignature
        return previousOutcome != nextOutcome
    }

    class StabilityGate(private val requiredStableFrames: Int = 2) {
        init { require(requiredStableFrames >= 1) }

        private var candidateSignature: String? = null
        private var consecutiveFrames = 0
        private var committedSignature: String? = null

        /** Returns true once for each newly stable signature. */
        @Synchronized
        fun observe(signature: String?): Boolean {
            if (signature.isNullOrBlank()) {
                candidateSignature = null
                consecutiveFrames = 0
                return false
            }
            if (signature == candidateSignature) {
                consecutiveFrames += 1
            } else {
                candidateSignature = signature
                consecutiveFrames = 1
            }
            if (consecutiveFrames < requiredStableFrames || signature == committedSignature) return false
            committedSignature = signature
            return true
        }

        @Synchronized
        fun reset() {
            candidateSignature = null
            consecutiveFrames = 0
            committedSignature = null
        }
    }
}
