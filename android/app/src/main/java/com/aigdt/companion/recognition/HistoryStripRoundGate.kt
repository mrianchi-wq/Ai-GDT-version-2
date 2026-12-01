package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome

/**
 * Deduplicates repeated screenshots while allowing a compact visible history
 * strip to advance to the same outcome on consecutive rounds.
 */
object HistoryStripRoundGate {
    fun shouldRecord(
        previousSignature: String?,
        nextSignature: String?,
        previousOutcome: Outcome?,
        nextOutcome: Outcome
    ): Boolean {
        if (!nextSignature.isNullOrBlank()) {
            return nextSignature != previousSignature
        }
        return previousOutcome != nextOutcome
    }
}
