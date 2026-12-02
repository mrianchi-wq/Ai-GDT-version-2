package com.aigdt.companion.recognition

import com.aigdt.companion.model.Outcome

/**
 * Deduplicates repeated screenshots using the visible history-strip signature.
 *
 * A missing signature is deliberately NOT enough to create an automatic round:
 * a persistent outcome label can be present across many frames, and a changed
 * label alone cannot prove that a new round has completed. This conservative
 * rule prevents phantom/duplicate records. Manual entry remains available.
 */
object HistoryStripRoundGate {
    fun shouldRecord(
        previousSignature: String?,
        nextSignature: String?,
        previousOutcome: Outcome?,
        nextOutcome: Outcome
    ): Boolean {
        if (nextSignature.isNullOrBlank()) return false
        return nextSignature != previousSignature
    }
}
