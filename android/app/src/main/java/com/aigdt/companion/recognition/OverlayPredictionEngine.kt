package com.aigdt.companion.recognition

import com.aigdt.companion.model.NextRoundSignal
import com.aigdt.companion.model.Outcome

/** Conservative signal based only on verified outcomes already observed. */
object OverlayPredictionEngine {
    private const val MIN_HISTORY = 30
    private const val MIN_TRANSITIONS = 8
    private const val PRIOR_WEIGHT = 12.0
    private val prior = mapOf(
        Outcome.DRAGON to 0.4626506,
        Outcome.TIGER to 0.4626506,
        Outcome.TIE to 0.0746988
    )

    fun evaluate(history: List<Outcome>): NextRoundSignal {
        val recent = history.takeLast(100)
        if (recent.size < MIN_HISTORY) {
            return NextRoundSignal(
                sampleSize = recent.size,
                status = "COLLECTING",
                explanation = "Collect ${MIN_HISTORY - recent.size} more verified rounds before directional analysis."
            )
        }

        val window = recent.takeLast(MIN_HISTORY)
        val counts = Outcome.values().associateWith { outcome -> window.count { it == outcome }.toDouble() }
        val globalDenominator = window.size + PRIOR_WEIGHT
        val global = Outcome.values().associateWith { outcome ->
            (counts.getValue(outcome) + prior.getValue(outcome) * PRIOR_WEIGHT) / globalDenominator
        }

        val previous = window.last()
        val transitions = window.zipWithNext().filter { it.first == previous }
        val transitionCounts = Outcome.values().associateWith { outcome ->
            transitions.count { it.second == outcome }.toDouble()
        }
        val transitionN = transitions.size

        if (transitionN < MIN_TRANSITIONS) {
            return signal(global, window.size, transitionN, "NO_CLEAR_EDGE",
                explanation = "Only $transitionN transitions follow the latest result; need at least $MIN_TRANSITIONS.")
        }

        // Shrink conditional transition estimates toward the session baseline.
        val shrinkage = 8.0
        val probabilities = Outcome.values().associateWith { outcome ->
            (transitionCounts.getValue(outcome) + global.getValue(outcome) * shrinkage) /
                (transitionN + shrinkage)
        }
        val ranked = probabilities.entries.sortedByDescending { it.value }
        val top = ranked[0]
        val second = ranked[1]
        val hasEdge = top.key != Outcome.TIE && top.value >= 0.50 &&
            (top.value - second.value) >= 0.035

        return signal(
            probabilities, window.size, transitionN,
            if (hasEdge) "LEAN" else "NO_CLEAR_EDGE",
            if (hasEdge) top.key else null,
            if (hasEdge) "Experimental lean from $transitionN transitions after ${previous.name.lowercase()}."
            else "Observed evidence is too close to distinguish a reliable directional lean."
        )
    }

    private fun signal(
        probabilities: Map<Outcome, Double>,
        sampleSize: Int,
        transitionSampleSize: Int,
        status: String,
        suggestedOutcome: Outcome? = null,
        explanation: String
    ) = NextRoundSignal(
        suggestedOutcome = suggestedOutcome,
        dragonPct = ((probabilities[Outcome.DRAGON] ?: 0.0) * 100.0).toFloat(),
        tigerPct = ((probabilities[Outcome.TIGER] ?: 0.0) * 100.0).toFloat(),
        tiePct = ((probabilities[Outcome.TIE] ?: 0.0) * 100.0).toFloat(),
        sampleSize = sampleSize,
        transitionSampleSize = transitionSampleSize,
        status = status,
        explanation = explanation
    )
}
