package com.aigdt.companion.recognition

import com.aigdt.companion.model.ObservationResult
import com.aigdt.companion.model.Outcome
import com.aigdt.companion.model.RecognitionStatus
import java.util.Locale

/**
 * Conservative parser for visible Dragon/Tiger/Tie result labels.
 *
 * Short fragments such as "HU" and "HE", and broad substrings such as
 * "LONG", are intentionally rejected because they create false positives
 * in ordinary screen text. Ambiguous captures must be confirmed manually.
 * Returned confidence values are parser match-strength heuristics only; they
 * are not calibrated OCR probabilities and never predict future outcomes.
 */
object OutcomeTextParser {
    private val dragonPattern = Regex("\\bDRAGON\\b")
    private val tigerPattern = Regex("\\bTIGER\\b")
    private val tiePattern = Regex("\\b(TIE|DRAW)\\b")

    fun parse(rawText: String): ObservationResult {
        val text = rawText.uppercase(Locale.ROOT)
        val hasDragon = dragonPattern.containsMatchIn(text) || text.contains("竜") || text.contains("龙")
        val hasTiger = tigerPattern.containsMatchIn(text) || text.contains("虎")
        val hasTie = tiePattern.containsMatchIn(text) || text.contains("和")

        val matchCount = listOf(hasDragon, hasTiger, hasTie).count { it }
        if (matchCount != 1) {
            return ObservationResult(
                outcome = null,
                rawText = rawText.take(64),
                confidence = 0f,
                status = RecognitionStatus.INSUFFICIENT_DATA
            )
        }

        return when {
            hasDragon -> ObservationResult(
                outcome = Outcome.DRAGON,
                rawText = "DRAGON",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED
            )
            hasTiger -> ObservationResult(
                outcome = Outcome.TIGER,
                rawText = "TIGER",
                confidence = 0.94f,
                status = RecognitionStatus.CONFIRMED
            )
            else -> ObservationResult(
                outcome = Outcome.TIE,
                rawText = "TIE",
                confidence = 0.91f,
                status = RecognitionStatus.CONFIRMED
            )
        }
    }
}
