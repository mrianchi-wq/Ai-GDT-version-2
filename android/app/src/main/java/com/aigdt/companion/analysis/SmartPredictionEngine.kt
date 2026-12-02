package com.aigdt.companion.analysis

import com.aigdt.companion.model.CompanionSessionStats
import com.aigdt.companion.model.Outcome

/**
 * Live overlay estimator. This is a smoothed summary of observed outcomes,
 * not a claim that independent random rounds are predictable.
 */
data class SmartEstimate(
    val dragonPercent: Int,
    val tigerPercent: Int,
    val tiePercent: Int,
    val strongest: Outcome?,
    val sampleSize: Int,
    val isEvidenceSufficient: Boolean,
    val explanation: String
)

object SmartPredictionEngine {
    private const val MINIMUM_SAMPLE = 30

    fun estimate(stats: CompanionSessionStats): SmartEstimate {
        val total = stats.dragonCount + stats.tigerCount + stats.tieCount
        if (total <= 0) {
            return SmartEstimate(0, 0, 0, null, 0, false, "No recorded rounds yet.")
        }

        // Laplace smoothing prevents zero-probability display for unseen outcomes.
        val d = stats.dragonCount + 1.0
        val t = stats.tigerCount + 1.0
        val tie = stats.tieCount + 1.0
        val denominator = d + t + tie
        val raw = listOf(d / denominator * 100.0, t / denominator * 100.0, tie / denominator * 100.0)
        val rounded = raw.map { it.toInt() }.toMutableList()
        val remainder = 100 - rounded.sum()
        val largest = raw.indices.maxByOrNull { raw[it] } ?: 0
        rounded[largest] += remainder

        val values = listOf(stats.dragonCount, stats.tigerCount, stats.tieCount)
        val maxCount = values.maxOrNull() ?: 0
        val strongest = if (values.count { it == maxCount } == 1) {
            when (values.indexOf(maxCount)) {
                0 -> Outcome.DRAGON
                1 -> Outcome.TIGER
                else -> Outcome.TIE
            }
        } else null

        val enough = total >= MINIMUM_SAMPLE
        val explanation = if (enough) {
            "Smoothed historical frequencies from $total recorded rounds; not a calibrated chance of the next result."
        } else {
            "Only $total recorded rounds. Need at least $MINIMUM_SAMPLE before showing a leading historical share."
        }
        return SmartEstimate(rounded[0], rounded[1], rounded[2],
            if (enough) strongest else null, total, enough, explanation)
    }
}
